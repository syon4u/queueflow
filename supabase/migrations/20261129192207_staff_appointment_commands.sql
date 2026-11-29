-- Commands from the staff appointments table retain the caller's table RLS.
CREATE FUNCTION public.staff_apply_appointment_action(p_id uuid, p_action text,
  p_expected_status text, p_expected_time timestamptz)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  prior public.appointments%ROWTYPE;
  changed public.appointments%ROWTYPE;
  target text;
  observed timestamptz;
BEGIN
  IF actor IS NULL OR NOT public.current_account_roles() && ARRAY['staff','admin'] THEN
    RAISE EXCEPTION 'Staff assignment required' USING ERRCODE = '42501';
  END IF;
  target := CASE p_action WHEN 'check_in' THEN 'checked_in' WHEN 'pause' THEN 'checked_in'
    WHEN 'start' THEN 'in_progress' WHEN 'complete' THEN 'completed' WHEN 'cancel' THEN 'cancelled' END;
  IF target IS NULL THEN RAISE EXCEPTION 'Unknown appointment action'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(actor::text, 2));
  SELECT * INTO prior FROM public.appointments WHERE id=p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Appointment unavailable'; END IF;
  IF prior.status::text = target AND (p_action NOT IN ('start','complete') OR prior.assigned_staff_id=actor) THEN
    RETURN false;
  END IF;
  observed := CASE prior.status WHEN 'scheduled' THEN prior.scheduled_time WHEN 'checked_in' THEN coalesce(prior.check_in_time, prior.created_at)
    WHEN 'in_progress' THEN prior.start_time END;
  IF prior.status::text IS DISTINCT FROM p_expected_status OR observed IS DISTINCT FROM p_expected_time THEN
    RAISE EXCEPTION 'Appointment changed. Refresh the table';
  END IF;
  IF p_action IN ('start','complete') THEN
    RETURN public.staff_queue_transition(p_id, CASE p_action WHEN 'start' THEN 'call_customer' ELSE 'mark_served' END);
  END IF;
  IF prior.status = 'in_progress' AND prior.assigned_staff_id IS DISTINCT FROM actor THEN
    RAISE EXCEPTION 'This ticket is not being served by you';
  END IF;
  IF p_action = 'check_in' AND prior.status='scheduled' THEN
    UPDATE public.appointments SET status='checked_in', check_in_time=clock_timestamp() WHERE id=p_id RETURNING * INTO STRICT changed;
  ELSIF p_action = 'pause' AND prior.status='in_progress' THEN
    -- A paused service rejoins the end of its office queue, as in the original form.
    UPDATE public.appointments SET status='checked_in', check_in_time=clock_timestamp(),
      start_time=NULL, end_time=NULL, assigned_staff_id=NULL WHERE id=p_id RETURNING * INTO STRICT changed;
  ELSIF p_action = 'cancel' AND prior.status IN ('scheduled','checked_in','in_progress') THEN
    UPDATE public.appointments SET status='cancelled' WHERE id=p_id RETURNING * INTO STRICT changed;
  ELSE
    RAISE EXCEPTION 'Action unavailable for this appointment';
  END IF;
  INSERT INTO public.staff_actions(staff_id,action_type,resource_type,resource_id,old_data,new_data,can_undo)
    VALUES(actor,p_action,'appointment',p_id,to_jsonb(prior),to_jsonb(changed),false);
  RETURN true;
END
$$;
REVOKE ALL ON FUNCTION public.staff_apply_appointment_action(uuid,text,text,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.staff_apply_appointment_action(uuid,text,text,timestamptz) TO authenticated;

-- Preserve the selected customer identity. An opaque request UUID is also the
-- appointment primary key. The audit receipt binds retries to the original inputs.
CREATE FUNCTION public.staff_book_existing_customer(p_id uuid, p_customer uuid, p_service uuid,
  p_location uuid, p_time timestamptz, p_reason text, p_notes text)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  digest text := encode(sha256(convert_to(jsonb_build_array(p_customer,p_service,p_location,
    extract(epoch FROM p_time),p_reason,p_notes)::text,'UTF8')),'hex');
  saved text;
BEGIN
  IF actor IS NULL OR NOT public.current_account_roles() && ARRAY['staff','admin'] THEN
    RAISE EXCEPTION 'Staff assignment required' USING ERRCODE = '42501';
  END IF;
  IF p_id IS NULL OR p_time IS NULL THEN RAISE EXCEPTION 'Booking ID and time are required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_id::text,3));
  SELECT new_data->>'input_digest' INTO saved FROM public.staff_actions
    WHERE staff_id=actor AND resource_type='appointment' AND resource_id=p_id AND action_type='book_appointment';
  IF FOUND THEN
    IF saved IS DISTINCT FROM digest THEN RAISE EXCEPTION 'Request used for a different booking'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.appointments WHERE id=p_id) THEN RAISE EXCEPTION 'Appointment unavailable'; END IF;
    RETURN p_id;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.customers WHERE id=p_customer) OR
     NOT EXISTS (SELECT 1 FROM public.locations WHERE id=p_location) OR
     NOT EXISTS (SELECT 1 FROM public.services WHERE id=p_service AND is_active AND (location_id IS NULL OR location_id=p_location)) THEN
    RAISE EXCEPTION 'Customer, service or location unavailable';
  END IF;
  INSERT INTO public.appointments(id,customer_id,service_id,location_id,scheduled_time,reason_for_visit,notes,status)
    VALUES(p_id,p_customer,p_service,p_location,p_time,p_reason,p_notes,'scheduled');
  INSERT INTO public.staff_actions(staff_id,action_type,resource_type,resource_id,new_data,can_undo)
    VALUES(actor,'book_appointment','appointment',p_id,jsonb_build_object('input_digest',digest),false);
  RETURN p_id;
END
$$;
REVOKE ALL ON FUNCTION public.staff_book_existing_customer(uuid,uuid,uuid,uuid,timestamptz,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.staff_book_existing_customer(uuid,uuid,uuid,uuid,timestamptz,text,text) TO authenticated;

-- Totals and the requested page use one caller-visible snapshot. A busy
-- office can find an older appointment without downloading its whole history.
CREATE FUNCTION public.staff_appointment_page(p_page integer DEFAULT 0, p_name text DEFAULT NULL,
  p_service text DEFAULT NULL, p_status text DEFAULT NULL, p_from timestamptz DEFAULT NULL, p_until timestamptz DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.current_account_roles() && ARRAY['staff','admin'] THEN
    RAISE EXCEPTION 'Staff assignment required' USING ERRCODE='42501';
  END IF;
  RETURN (
    WITH matches AS MATERIALIZED (
      SELECT a.id,a.status,a.scheduled_time FROM public.appointments a
      LEFT JOIN public.customers c ON c.id=a.customer_id LEFT JOIN public.services s ON s.id=a.service_id
      WHERE (p_status IS NULL OR a.status::text=p_status)
        AND (p_from IS NULL OR a.scheduled_time>=p_from) AND (p_until IS NULL OR a.scheduled_time<p_until)
        AND (p_name IS NULL OR strpos(lower(concat_ws(' ',c.first_name,c.last_name)),lower(p_name))>0)
        AND (p_service IS NULL OR strpos(lower(s.name),lower(p_service))>0)
    ), counts AS (SELECT status,count(*) AS n FROM matches GROUP BY status),
    summary AS (SELECT coalesce(sum(n),0)::bigint AS total, coalesce(jsonb_object_agg(status,n),'{}'::jsonb) AS counts FROM counts),
    pager AS (SELECT *,least(greatest(coalesce(p_page,0),0),greatest((total-1)/25,0)) AS page FROM summary),
    slice AS (SELECT id FROM matches ORDER BY scheduled_time NULLS LAST,id LIMIT 25 OFFSET (SELECT page*25 FROM pager))
    SELECT jsonb_build_object('total',p.total,'counts',p.counts,'page',p.page,'rows',(
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id',a.id,'customer_id',a.customer_id,'service_id',a.service_id,'location_id',a.location_id,
        'staff_id',a.staff_id,'status',a.status,'scheduled_time',a.scheduled_time,'check_in_time',a.check_in_time,
        'start_time',a.start_time,'end_time',a.end_time,'created_at',a.created_at,'updated_at',a.updated_at,
        'customers',jsonb_build_object('first_name',c.first_name,'last_name',c.last_name),
        'services',jsonb_build_object('name',s.name,'duration',s.duration)
      ) ORDER BY a.scheduled_time NULLS LAST,a.id),'[]'::jsonb)
      FROM slice JOIN public.appointments a ON a.id=slice.id
      LEFT JOIN public.customers c ON c.id=a.customer_id LEFT JOIN public.services s ON s.id=a.service_id
    )) FROM pager p
  );
END
$$;
REVOKE ALL ON FUNCTION public.staff_appointment_page(integer,text,text,text,timestamptz,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.staff_appointment_page(integer,text,text,text,timestamptz,timestamptz) TO authenticated;

-- Keep the daily queue in one statement even when resolved customers exceed
-- the PostgREST table row limit. The roles and columns match the existing read.
CREATE FUNCTION public.employee_daily_queue(p_timezone text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  WITH day AS (
    SELECT (now() AT TIME ZONE p_timezone)::date AS local_date
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id',a.id,'status',a.status,'location_id',a.location_id,'check_in_time',a.check_in_time,
    'start_time',a.start_time,'created_at',a.created_at,'notes',a.notes,'assigned_staff_id',a.assigned_staff_id,
    'first_name',c.first_name,'last_name',c.last_name,'phone',c.phone,'email',c.email,
    'service_name',s.name,'duration',s.duration
  ) ORDER BY coalesce(a.check_in_time,a.created_at),a.id),'[]'::jsonb)
  FROM public.appointments a LEFT JOIN public.customers c ON c.id=a.customer_id
    LEFT JOIN public.services s ON s.id=a.service_id CROSS JOIN day
  WHERE (SELECT public.current_account_roles()) && ARRAY['staff','admin','power_user'] AND (
    (a.status IN ('checked_in','in_progress') AND coalesce(a.check_in_time,a.created_at) >= now()-interval '24 hours')
    OR (a.status='completed' AND coalesce(a.end_time,a.updated_at) >= day.local_date::timestamp AT TIME ZONE p_timezone
        AND coalesce(a.end_time,a.updated_at) < (day.local_date+1)::timestamp AT TIME ZONE p_timezone)
    OR (a.status='no_show' AND a.updated_at >= day.local_date::timestamp AT TIME ZONE p_timezone
        AND a.updated_at < (day.local_date+1)::timestamp AT TIME ZONE p_timezone)
  )
$$;
REVOKE ALL ON FUNCTION public.employee_daily_queue(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.employee_daily_queue(text) TO authenticated;
