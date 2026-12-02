-- Visitor text belongs to a service at a specific enrolled office. Moving a
-- service never transfers the previous office's text to its new office.
CREATE TABLE public.service_translations (
  service_id uuid NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
  location_id uuid NOT NULL REFERENCES calendar_private.offices(location_id) ON DELETE CASCADE,
  language text NOT NULL CHECK (language IN ('en','es','ht','pt')),
  name text CHECK (length(btrim(name)) BETWEEN 1 AND 250),
  description text CHECK (length(btrim(description)) BETWEEN 1 AND 4000),
  revision uuid NOT NULL DEFAULT gen_random_uuid(),
  PRIMARY KEY (service_id,location_id,language),
  CHECK (name IS NOT NULL OR description IS NOT NULL)
);
ALTER TABLE public.service_translations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.service_translations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.service_translations TO anon, authenticated;
GRANT INSERT(service_id,location_id,language,name,description), UPDATE(name,description), DELETE
  ON public.service_translations TO authenticated;

CREATE POLICY visible_service_text ON public.service_translations FOR SELECT TO anon,authenticated USING (
  EXISTS (SELECT FROM public.services s WHERE s.id=service_translations.service_id
    AND s.location_id=service_translations.location_id)
);

CREATE FUNCTION calendar_private.translation_office_scope(office uuid) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS (SELECT FROM calendar_private.offices o
    JOIN calendar_private.administrators a USING(company_id)
    JOIN public.user_roles r ON r.user_id=a.user_id AND r.role::text='admin'
    WHERE a.user_id=auth.uid() AND o.location_id=office FOR SHARE OF o,a,r)
$$;
-- The locking read runs as the caller and applies the current service UPDATE
-- privileges and policies in addition to the explicit company/office scope.
CREATE FUNCTION calendar_private.may_edit_service_text(service uuid, office uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $$
BEGIN
  IF NOT calendar_private.translation_office_scope(office) THEN RETURN false; END IF;
  RETURN EXISTS (SELECT FROM public.services s WHERE s.id=service AND s.location_id=office FOR NO KEY UPDATE);
END
$$;
REVOKE ALL ON FUNCTION calendar_private.translation_office_scope(uuid),
  calendar_private.may_edit_service_text(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION calendar_private.translation_office_scope(uuid),
  calendar_private.may_edit_service_text(uuid,uuid) TO authenticated;
CREATE POLICY insert_office_text ON public.service_translations FOR INSERT TO authenticated
  WITH CHECK (calendar_private.may_edit_service_text(service_id,location_id));
CREATE POLICY update_office_text ON public.service_translations FOR UPDATE TO authenticated
  USING (calendar_private.may_edit_service_text(service_id,location_id))
  WITH CHECK (calendar_private.may_edit_service_text(service_id,location_id));
CREATE POLICY delete_office_text ON public.service_translations FOR DELETE TO authenticated
  USING (calendar_private.may_edit_service_text(service_id,location_id));
CREATE FUNCTION calendar_private.advance_service_text_revision() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  NEW.revision := gen_random_uuid();
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION calendar_private.advance_service_text_revision() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER advance_service_text_revision BEFORE UPDATE ON public.service_translations
  FOR EACH ROW EXECUTE FUNCTION calendar_private.advance_service_text_revision();

-- Add the public catalog ID to each existing board entry, retaining the
-- original fallback label, privacy projection, order and duration math.
SELECT 'public.public_signage_board(uuid)'::regprocedure;
CREATE OR REPLACE FUNCTION public.public_signage_board(p_location_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  loc record;
  v_window timestamptz := now() - interval '24 hours';
  v_day timestamptz := date_trunc('day', now());
  v_waiting jsonb;
  v_serving jsonb;
  v_waiting_n int;
  v_serving_n int;
  v_serving_minutes int;
  v_completed int;
  v_avg int;
BEGIN
  SELECT id, name, max_capacity, queue_status
    INTO loc FROM locations WHERE id = p_location_id;
  IF NOT FOUND THEN RETURN NULL; END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'ticket_number', upper(right(a.id::text, 8)),
           'customer_name', c.first_name || ' ' || left(coalesce(c.last_name, ''), 1) || '.',
           'service_id', s.id, 'service_name', coalesce(s.name, 'Service')
         ) ORDER BY a.start_time NULLS LAST), '[]'::jsonb), count(*), coalesce(sum(coalesce(s.duration, 15)), 0)
    INTO v_serving, v_serving_n, v_serving_minutes
    FROM appointments a
    JOIN customers c ON c.id = a.customer_id
    LEFT JOIN services s ON s.id = a.service_id
   WHERE a.location_id = p_location_id
     AND a.status = 'in_progress'
     AND coalesce(a.check_in_time, a.created_at) >= v_window;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'ticket_number', upper(right(w.id::text, 8)),
           'customer_name', w.first_name || ' ' || left(coalesce(w.last_name, ''), 1) || '.',
           'service_id', w.service_id, 'service_name', coalesce(w.service_name, 'Service'),
           'position', w.rn,
           'estimated_wait_minutes', w.wait_minutes,
           'current_wait_time_minutes', floor(extract(epoch FROM (now() - w.arrived)) / 60)::int
         ) ORDER BY w.rn), '[]'::jsonb), count(*)
    INTO v_waiting, v_waiting_n
    FROM (SELECT a.id, c.first_name, c.last_name, s.id AS service_id, s.name AS service_name,
                 coalesce(a.check_in_time, a.created_at) AS arrived,
                 v_serving_n + row_number() OVER queue_order AS rn,
                 v_serving_minutes + coalesce(sum(coalesce(s.duration, 15)) OVER
                   (queue_order ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0) AS wait_minutes
            FROM appointments a
            JOIN customers c ON c.id = a.customer_id
            LEFT JOIN services s ON s.id = a.service_id
           WHERE a.location_id = p_location_id
             AND a.status = 'checked_in'
             AND coalesce(a.check_in_time, a.created_at) >= v_window
          WINDOW queue_order AS (ORDER BY coalesce(a.check_in_time, a.created_at), a.id)) w;

  SELECT count(*),
         coalesce(round(avg(extract(epoch FROM (a.start_time - a.check_in_time)) / 60))::int, 15)
    INTO v_completed, v_avg
    FROM appointments a
   WHERE a.location_id = p_location_id
     AND a.status = 'completed'
     AND coalesce(a.end_time, a.updated_at) >= v_day;

  RETURN jsonb_build_object(
    'location_id', loc.id,
    'location_name', loc.name,
    'currently_serving', v_serving_n,
    'total_waiting', v_waiting_n,
    'completed_today', v_completed,
    'average_wait_time_minutes', greatest(v_avg, 0),
    'queue_status', CASE WHEN loc.queue_status = 'closed' THEN 'closed'
                         WHEN v_waiting_n + v_serving_n = 0 THEN 'empty'
                         ELSE 'active' END,
    'capacity', jsonb_build_object(
      'current', v_waiting_n + v_serving_n,
      'maximum', coalesce(loc.max_capacity, 0),
      'utilization_percentage', CASE WHEN coalesce(loc.max_capacity, 0) > 0
                                     THEN round(100.0 * (v_waiting_n + v_serving_n) / loc.max_capacity)::int
                                     ELSE 0 END),
    'queue', jsonb_build_object('waiting', v_waiting, 'currently_serving', v_serving),
    'last_updated', now()
  );
END
$$;
