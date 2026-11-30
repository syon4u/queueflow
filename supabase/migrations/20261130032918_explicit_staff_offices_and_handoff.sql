-- Create an empty ledger. Import only independently verified assignments at rollout.
CREATE TABLE queue_private.staff_offices (
  staff_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  location_id uuid NOT NULL REFERENCES public.locations(id) ON DELETE CASCADE,
  PRIMARY KEY (staff_id,location_id)
);
ALTER TABLE queue_private.staff_offices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON queue_private.staff_offices FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.my_staff_office_ids() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT CASE WHEN 'admin' = ANY(public.current_account_roles()) THEN ARRAY(SELECT id FROM public.locations)
    WHEN 'staff' = ANY(public.current_account_roles()) THEN ARRAY(
      SELECT location_id FROM queue_private.staff_offices WHERE staff_id=auth.uid())
    ELSE ARRAY[]::uuid[] END
$$;
REVOKE ALL ON FUNCTION public.my_staff_office_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_staff_office_ids() TO authenticated;

-- Intersect historical table policies with the clerk's explicit office assignments.
-- Public receipt functions and independently authorized non-clerk roles keep their contracts.
CREATE POLICY clerk_office_appointments ON public.appointments AS RESTRICTIVE TO authenticated
  USING (NOT ('staff'=ANY((SELECT public.current_account_roles())::text[]))
    OR location_id=ANY((SELECT public.my_staff_office_ids())::uuid[]))
  WITH CHECK (NOT ('staff'=ANY((SELECT public.current_account_roles())::text[]))
    OR location_id=ANY((SELECT public.my_staff_office_ids())::uuid[]));

-- A prior office's customer details cannot be recovered through a clerk's old audit rows.
CREATE POLICY clerk_office_appointment_history ON public.staff_actions AS RESTRICTIVE FOR SELECT TO authenticated
  USING (resource_type IS DISTINCT FROM 'appointment' OR NOT ('staff'=ANY((SELECT public.current_account_roles())::text[]))
    OR 'admin'=ANY((SELECT public.current_account_roles())::text[])
    OR EXISTS (SELECT 1 FROM public.appointments a WHERE a.id=staff_actions.resource_id));

-- The transfer trigger is the only browser-initiated source of handoff audit records.
CREATE POLICY server_records_visit_transfer ON public.staff_actions AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (action_type IS DISTINCT FROM 'take_over_visit');
CREATE POLICY keep_visit_transfer_updates ON public.staff_actions AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (action_type IS DISTINCT FROM 'take_over_visit') WITH CHECK (action_type IS DISTINCT FROM 'take_over_visit');
CREATE POLICY keep_visit_transfer_deletes ON public.staff_actions AS RESTRICTIVE FOR DELETE TO authenticated
  USING (action_type IS DISTINCT FROM 'take_over_visit');

-- Use the private assignment join here to avoid recursive appointment/customer
-- RLS expansion on staff inserts. Expose only the caller's own visibility bit.
CREATE FUNCTION public.staff_knows_customer(p_customer uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT 'staff'=ANY(public.current_account_roles()) AND EXISTS (
    SELECT 1 FROM public.appointments a JOIN queue_private.staff_offices o ON o.location_id=a.location_id
    WHERE o.staff_id=auth.uid() AND a.customer_id=p_customer)
$$;
REVOKE ALL ON FUNCTION public.staff_knows_customer(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.staff_knows_customer(uuid) TO authenticated;
CREATE POLICY clerk_office_customers ON public.customers AS RESTRICTIVE TO authenticated
  USING (NOT ('staff'=ANY((SELECT public.current_account_roles())::text[]))
    OR 'admin'=ANY((SELECT public.current_account_roles())::text[]) OR public.staff_knows_customer(id));
CREATE INDEX IF NOT EXISTS appointments_customer_office_idx ON public.appointments(customer_id,location_id);

-- Other employee-facing copies of a visit can carry its receipt UUID, contact
-- details or notes. Apply the same scope to the historical base-table policies.
DO $$
DECLARE
  rel text;
  predicate text;
  staff_only text := 'NOT (''staff''=ANY((SELECT public.current_account_roles())::text[])) OR ''admin''=ANY((SELECT public.current_account_roles())::text[])';
BEGIN
  FOREACH rel IN ARRAY ARRAY['appointment_history','appointment_reminders','queue_positions',
      'customer_surveys','voice_notifications','notification_logs','customer_notes',
      'customer_communications','capacity_waitlist','capacity_events'] LOOP
    IF rel IN ('customer_notes','customer_communications') THEN
      predicate := 'public.staff_knows_customer(customer_id)';
    ELSIF rel IN ('capacity_waitlist','capacity_events') THEN
      predicate := 'location_id=ANY((SELECT public.my_staff_office_ids())::uuid[])';
    ELSE
      predicate := format('EXISTS (SELECT 1 FROM public.appointments a WHERE a.id=%I.appointment_id)',rel);
      IF rel IN ('voice_notifications','notification_logs','customer_surveys') THEN
        predicate := format('((%s) OR (appointment_id IS NULL AND public.staff_knows_customer(customer_id))) AND (customer_id IS NULL OR public.staff_knows_customer(customer_id))',predicate);
      ELSIF rel='queue_positions' THEN
        predicate := format('(%s) AND (location_id IS NULL OR location_id=ANY((SELECT public.my_staff_office_ids())::uuid[]))',predicate);
      END IF;
    END IF;
    EXECUTE format('CREATE POLICY clerk_office_records ON public.%I AS RESTRICTIVE TO authenticated USING ((%s) OR (%s))',rel,staff_only,predicate);
  END LOOP;
END
$$;
CREATE FUNCTION queue_private.signal_staff_office_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE former uuid; assigned uuid;
BEGIN
  IF TG_OP<>'INSERT' THEN former:=OLD.location_id; END IF;
  IF TG_OP<>'DELETE' THEN assigned:=NEW.location_id; END IF;
  UPDATE public.queue_revisions SET revision=revision+1 WHERE location_id IN (former,assigned);
  RETURN NULL;
END
$$;
REVOKE ALL ON FUNCTION queue_private.signal_staff_office_change() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER signal_staff_office_change AFTER INSERT OR UPDATE OR DELETE ON queue_private.staff_offices
  FOR EACH ROW EXECUTE FUNCTION queue_private.signal_staff_office_change();

-- Prevent direct writes from attaching an unrelated customer to a clerk's office.
-- All supported anonymous booking/check-in entry points use receipt-bound definer RPCs.
CREATE POLICY clerk_book_visible_customer ON public.appointments AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK ('admin'=ANY((SELECT public.current_account_roles())::text[]) OR (
    'staff'=ANY((SELECT public.current_account_roles())::text[]) AND
    EXISTS (SELECT 1 FROM public.customers c WHERE c.id=appointments.customer_id)));
CREATE POLICY public_booking_via_receipt ON public.appointments AS RESTRICTIVE FOR INSERT TO anon WITH CHECK (false);

CREATE FUNCTION queue_private.keep_visit_identity() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF current_user='authenticated' AND 'staff'=ANY(public.current_account_roles())
     AND NOT ('admin'=ANY(public.current_account_roles())) THEN
    IF (OLD.id,OLD.customer_id,OLD.location_id) IS DISTINCT FROM (NEW.id,NEW.customer_id,NEW.location_id) THEN
      RAISE EXCEPTION 'Visit identity and office cannot be changed' USING ERRCODE='42501';
    END IF;
    IF OLD.status='in_progress' AND (NEW.status,NEW.assigned_staff_id,NEW.start_time,NEW.end_time)
        IS DISTINCT FROM (OLD.status,OLD.assigned_staff_id,OLD.start_time,OLD.end_time)
        AND NOT (OLD.status=NEW.status AND NEW.assigned_staff_id IS NOT DISTINCT FROM auth.uid() AND OLD.assigned_staff_id IS DISTINCT FROM NEW.assigned_staff_id)
        AND (OLD.assigned_staff_id IS DISTINCT FROM auth.uid()
             OR (NEW.assigned_staff_id IS NOT NULL AND NEW.assigned_staff_id IS DISTINCT FROM OLD.assigned_staff_id)) THEN
      RAISE EXCEPTION 'Use the authorized visit handoff' USING ERRCODE='42501';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION queue_private.keep_visit_identity() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER keep_visit_identity BEFORE UPDATE ON public.appointments
  FOR EACH ROW EXECUTE FUNCTION queue_private.keep_visit_identity();

-- Each transfer advances a version without restarting service. This also
-- distinguishes a round trip A -> B -> A from the original assignment.
ALTER TABLE public.appointments ADD COLUMN handoff_version bigint NOT NULL DEFAULT 0;
CREATE FUNCTION queue_private.keep_handoff_version() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF OLD.handoff_version IS DISTINCT FROM NEW.handoff_version THEN RAISE EXCEPTION 'Invalid handoff version'; END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION queue_private.keep_handoff_version() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER keep_handoff_version BEFORE UPDATE OF handoff_version ON public.appointments
  FOR EACH ROW EXECUTE FUNCTION queue_private.keep_handoff_version();

-- Eligibility discloses one boolean and requires both clerks' verified assignments.
CREATE FUNCTION public.staff_handoff_available(p_visit uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.appointments a
    JOIN queue_private.staff_offices giver ON giver.location_id=a.location_id AND giver.staff_id=a.assigned_staff_id
    JOIN queue_private.staff_offices taker ON taker.location_id=a.location_id AND taker.staff_id=auth.uid()
    JOIN public.profiles g ON g.id=giver.staff_id AND g.availability_status='on_break'
    JOIN public.profiles t ON t.id=taker.staff_id AND t.availability_status='available'
    WHERE a.id=p_visit AND a.status='in_progress' AND giver.staff_id<>taker.staff_id
      AND coalesce(a.check_in_time,a.created_at)>=now()-interval '24 hours'
      AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=g.id AND role::text='staff')
      AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=t.id AND role::text='staff')
      AND NOT EXISTS (SELECT 1 FROM public.appointments busy WHERE busy.assigned_staff_id=t.id
        AND busy.status='in_progress' AND coalesce(busy.check_in_time,busy.created_at)>=now()-interval '24 hours')
  )
$$;
REVOKE ALL ON FUNCTION public.staff_handoff_available(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.staff_handoff_available(uuid) TO authenticated;

-- Caller RLS must expose the ticket before this narrow owner-changing command runs.
-- A separate definer function is accessible only as the trigger on a visible row.
CREATE FUNCTION queue_private.transfer_visit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid := auth.uid();
BEGIN
  IF OLD.status='in_progress' AND NEW.status='in_progress' AND OLD.assigned_staff_id IS DISTINCT FROM NEW.assigned_staff_id THEN
    IF NEW.assigned_staff_id IS DISTINCT FROM actor OR actor IS NULL OR OLD.assigned_staff_id IS NULL
      OR (to_jsonb(OLD)-'assigned_staff_id'-'updated_at') IS DISTINCT FROM (to_jsonb(NEW)-'assigned_staff_id'-'updated_at') THEN
      RAISE EXCEPTION 'Handoff unavailable' USING ERRCODE='42501';
    END IF;
    -- Serialize with each shift change and with competing claims on the new clerk.
    PERFORM pg_advisory_xact_lock(hashtextextended(actor::text,2));
    PERFORM 1 FROM public.profiles WHERE id IN (actor,OLD.assigned_staff_id) ORDER BY id FOR SHARE;
    PERFORM 1 FROM queue_private.staff_offices WHERE location_id=OLD.location_id
      AND staff_id IN (actor,OLD.assigned_staff_id) ORDER BY staff_id FOR SHARE;
    PERFORM 1 FROM public.user_roles WHERE role::text='staff' AND user_id IN (actor,OLD.assigned_staff_id)
      ORDER BY user_id FOR SHARE;
    IF NOT public.staff_handoff_available(OLD.id) THEN
      RAISE EXCEPTION 'Handoff unavailable' USING ERRCODE='42501';
    END IF;
    NEW.handoff_version := OLD.handoff_version+1;
    INSERT INTO public.staff_actions(staff_id,action_type,resource_type,resource_id,old_data,new_data,can_undo)
      VALUES(actor,'take_over_visit','appointment',OLD.id,to_jsonb(OLD),to_jsonb(NEW),false);
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION queue_private.transfer_visit() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER validate_visit_transfer BEFORE UPDATE OF assigned_staff_id ON public.appointments
  FOR EACH ROW EXECUTE FUNCTION queue_private.transfer_visit();

CREATE FUNCTION public.staff_take_over_visit(p_visit uuid,p_from uuid,p_started timestamptz,p_version bigint) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE a public.appointments%ROWTYPE; actor uuid := auth.uid();
BEGIN
  IF actor IS NULL OR NOT ('staff'=ANY(public.current_account_roles())) THEN
    RAISE EXCEPTION 'Staff assignment required' USING ERRCODE='42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(actor::text,2));
  SELECT * INTO a FROM public.appointments WHERE id=p_visit FOR UPDATE;
  IF NOT FOUND OR a.status<>'in_progress' OR a.start_time IS DISTINCT FROM p_started
    OR p_from IS NULL OR p_from=actor THEN RAISE EXCEPTION 'Handoff unavailable'; END IF;
  IF a.assigned_staff_id=actor AND a.handoff_version=p_version+1 THEN RETURN false; END IF;
  IF a.handoff_version IS DISTINCT FROM p_version OR a.assigned_staff_id IS DISTINCT FROM p_from THEN RAISE EXCEPTION 'Visit assignment changed'; END IF;
  UPDATE public.appointments SET assigned_staff_id=actor WHERE id=a.id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Handoff unavailable'; END IF;
  RETURN true;
END
$$;
REVOKE ALL ON FUNCTION public.staff_take_over_visit(uuid,uuid,timestamptz,bigint) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.staff_take_over_visit(uuid,uuid,timestamptz,bigint) TO authenticated;

-- Notify offices with a visit affected by the break/return decision. No employee
-- or customer information enters the public revision feed.
CREATE FUNCTION queue_private.signal_staff_handoff() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  INSERT INTO public.queue_revisions AS r(location_id,revision)
    SELECT DISTINCT location_id,1 FROM public.appointments WHERE assigned_staff_id=NEW.id
      AND status='in_progress' AND location_id IS NOT NULL ORDER BY location_id
    ON CONFLICT(location_id) DO UPDATE SET revision=r.revision+1;
  RETURN NULL;
END
$$;
REVOKE ALL ON FUNCTION queue_private.signal_staff_handoff() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER signal_staff_handoff AFTER UPDATE OF availability_status ON public.profiles
  FOR EACH ROW WHEN (OLD.availability_status IS DISTINCT FROM NEW.availability_status)
  EXECUTE FUNCTION queue_private.signal_staff_handoff();

CREATE OR REPLACE FUNCTION public.staff_queue_transition(p_appointment_id uuid, p_action text)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  prior public.appointments%ROWTYPE;
  changed public.appointments%ROWTYPE;
  target public.appointment_status;
BEGIN
  IF actor IS NULL OR NOT public.current_account_roles() && ARRAY['staff','admin'] THEN
    RAISE EXCEPTION 'Ticket unavailable' USING ERRCODE='42501';
  END IF;
  target := CASE p_action WHEN 'call_customer' THEN 'in_progress'
                          WHEN 'mark_served' THEN 'completed'
                          WHEN 'mark_no_show' THEN 'no_show' END;
  IF target IS NULL THEN RAISE EXCEPTION 'Unknown queue action'; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(actor::text, 2));
  SELECT * INTO prior FROM public.appointments WHERE id = p_appointment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Ticket unavailable'; END IF;
  IF prior.status = target AND prior.assigned_staff_id = actor THEN RETURN false; END IF;

  IF p_action = 'call_customer' THEN
    IF prior.status <> 'checked_in' OR coalesce(prior.check_in_time, prior.created_at) < now() - interval '24 hours'
    THEN RAISE EXCEPTION 'This ticket is no longer waiting'; END IF;
    IF EXISTS (SELECT 1 FROM public.appointments a
                WHERE a.location_id IS NOT DISTINCT FROM prior.location_id AND a.status = 'checked_in'
                  AND coalesce(a.check_in_time, a.created_at) >= now() - interval '24 hours'
                  AND (coalesce(a.check_in_time, a.created_at), a.id) < (coalesce(prior.check_in_time, prior.created_at), prior.id))
    THEN RAISE EXCEPTION 'An earlier ticket is waiting. Refresh the queue'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = actor AND availability_status = 'available')
    THEN RAISE EXCEPTION 'Mark yourself available before calling a ticket'; END IF;
    IF EXISTS (SELECT 1 FROM public.appointments WHERE assigned_staff_id = actor AND status = 'in_progress'
                 AND coalesce(check_in_time, created_at) >= now() - interval '24 hours')
    THEN RAISE EXCEPTION 'Finish your current ticket first'; END IF;
    UPDATE public.appointments SET status = target, start_time = clock_timestamp(), assigned_staff_id = actor
     WHERE id = prior.id RETURNING * INTO STRICT changed;
  ELSE
    IF prior.assigned_staff_id IS DISTINCT FROM actor OR prior.status <> 'in_progress'
    THEN RAISE EXCEPTION 'This ticket is not being served by you'; END IF;
    UPDATE public.appointments SET status = target, end_time = clock_timestamp()
     WHERE id = prior.id RETURNING * INTO STRICT changed;
  END IF;
  INSERT INTO public.staff_actions(staff_id, action_type, resource_type, resource_id, old_data, new_data, can_undo)
    VALUES (actor, p_action, 'appointment', prior.id, to_jsonb(prior), to_jsonb(changed), true);
  RETURN true;
END
$$;
REVOKE ALL ON FUNCTION public.staff_queue_transition(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_queue_transition(uuid, text) TO authenticated;


CREATE OR REPLACE FUNCTION public.employee_daily_queue(p_timezone text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  WITH day AS (
    SELECT (now() AT TIME ZONE p_timezone)::date AS local_date
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id',a.id,'status',a.status,'location_id',a.location_id,'check_in_time',a.check_in_time,
    'start_time',a.start_time,'created_at',a.created_at,'notes',a.notes,'assigned_staff_id',a.assigned_staff_id,
    'handoff_version',a.handoff_version,
    'handoff_available',CASE WHEN a.status='in_progress' THEN public.staff_handoff_available(a.id) ELSE false END,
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

CREATE OR REPLACE FUNCTION public.undo_staff_queue_transition(p_action_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  entry public.staff_actions%ROWTYPE;
  ticket public.appointments%ROWTYPE;
  prior public.appointments%ROWTYPE;
BEGIN
  IF actor IS NULL OR NOT public.current_account_roles() && ARRAY['staff','admin'] THEN
    RAISE EXCEPTION 'Queue action unavailable' USING ERRCODE='42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(actor::text, 2));
  SELECT * INTO entry FROM public.staff_actions
   WHERE id = p_action_id AND staff_id = actor AND resource_type = 'appointment'
     AND action_type IN ('call_customer','mark_served','mark_no_show') FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Queue action unavailable'; END IF;
  IF entry.undone_at IS NOT NULL OR entry.can_undo IS FALSE THEN RETURN false; END IF;
  SELECT * INTO ticket FROM public.appointments WHERE id = entry.resource_id FOR UPDATE;
  IF NOT FOUND OR ticket.handoff_version<>coalesce((entry.new_data->>'handoff_version')::bigint,0) OR ticket.assigned_staff_id IS DISTINCT FROM actor OR
     ticket.status::text IS DISTINCT FROM (entry.new_data->>'status')
  THEN RAISE EXCEPTION 'The ticket has changed since this action'; END IF;

  -- New logs contain the exact committed timestamps. Historical logs contained
  -- a partial patch with a browser-generated start time, so also check history.
  IF (entry.new_data ? 'id' AND (ticket.start_time, ticket.end_time)
      IS DISTINCT FROM ((entry.new_data->>'start_time')::timestamptz, (entry.new_data->>'end_time')::timestamptz)) OR
     EXISTS (SELECT 1 FROM public.staff_actions
              WHERE resource_id = ticket.id AND resource_type = 'appointment'
                AND created_at > entry.created_at AND can_undo AND undone_at IS NULL)
  THEN RAISE EXCEPTION 'The ticket has changed since this action'; END IF;
  prior := jsonb_populate_record(NULL::public.appointments, entry.old_data);
  IF prior.id IS DISTINCT FROM ticket.id THEN RAISE EXCEPTION 'Invalid queue action history'; END IF;
  IF prior.status = 'in_progress' AND EXISTS (
    SELECT 1 FROM public.appointments WHERE assigned_staff_id = actor AND status = 'in_progress' AND id <> ticket.id
      AND coalesce(check_in_time, created_at) >= now() - interval '24 hours'
  ) THEN RAISE EXCEPTION 'Finish your current ticket first'; END IF;

  UPDATE public.appointments SET status = prior.status, start_time = prior.start_time,
    end_time = prior.end_time, assigned_staff_id = prior.assigned_staff_id
   WHERE id = ticket.id RETURNING * INTO STRICT prior;
  UPDATE public.staff_actions SET undone_at = clock_timestamp(), can_undo = false
   WHERE id = entry.id RETURNING * INTO STRICT entry;
  INSERT INTO public.staff_actions(staff_id, action_type, resource_type, resource_id, old_data, new_data, can_undo)
    VALUES (actor, 'undo_action', 'appointment', ticket.id, to_jsonb(ticket), to_jsonb(prior), false);
  RETURN true;
END
$$;
REVOKE ALL ON FUNCTION public.undo_staff_queue_transition(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.undo_staff_queue_transition(uuid) TO authenticated;
