-- Each key identifies one submission, including ambiguous network retries.
-- Receipts live outside the Data API and contain only a digest of the input.
CREATE SCHEMA IF NOT EXISTS queue_private;
REVOKE ALL ON SCHEMA queue_private FROM PUBLIC, anon, authenticated;
CREATE TABLE queue_private.booking_requests (
  request_id uuid PRIMARY KEY,
  input_digest bytea NOT NULL,
  appointment_id uuid REFERENCES public.appointments(id) ON DELETE SET NULL
);
CREATE INDEX booking_requests_appointment_idx ON queue_private.booking_requests(appointment_id);
REVOKE ALL ON queue_private.booking_requests FROM PUBLIC, anon, authenticated;

CREATE INDEX appointments_slot_capacity_idx ON public.appointments(location_id, service_id, scheduled_time)
  WHERE status NOT IN ('cancelled','no_show');
CREATE INDEX appointments_active_arrival_idx ON public.appointments(location_id, coalesce(check_in_time, created_at), id)
  WHERE status IN ('checked_in','in_progress');

-- Serialize seat acquisition across RPCs, direct writes, rescheduling and undo.
-- Use NO KEY UPDATE so foreign-key checks on locations can still take KEY SHARE.
CREATE FUNCTION queue_private.guard_queue_entry()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET TimeZone FROM CURRENT AS $$
DECLARE
  loc public.locations%ROWTYPE;
  slot_limit integer;
  hour_limit integer;
  at_hour timestamp := statement_timestamp() AT TIME ZONE current_setting('TimeZone');
  needs_seat boolean := NEW.status IN ('checked_in','in_progress');
  needs_slot boolean := NEW.status = 'scheduled';
BEGIN
  IF TG_OP = 'UPDATE' THEN
    needs_seat := needs_seat AND (OLD.status NOT IN ('checked_in','in_progress') OR
      (OLD.location_id, OLD.service_id) IS DISTINCT FROM (NEW.location_id, NEW.service_id));
    needs_slot := (NEW.status = 'scheduled' OR NEW.status IN ('checked_in','in_progress')) AND (
      OLD.status IN ('cancelled','no_show') OR
      (OLD.location_id, OLD.service_id, OLD.scheduled_time) IS DISTINCT FROM
      (NEW.location_id, NEW.service_id, NEW.scheduled_time));
  END IF;
  IF NOT (needs_seat OR needs_slot) OR NEW.location_id IS NULL THEN RETURN NEW; END IF;

  SELECT * INTO STRICT loc FROM public.locations WHERE id = NEW.location_id FOR NO KEY UPDATE;
  IF needs_slot THEN
    SELECT max_appointments_per_slot INTO slot_limit FROM public.services WHERE id = NEW.service_id;
    IF slot_limit IS NOT NULL AND (SELECT count(*) FROM public.appointments
       WHERE location_id = NEW.location_id AND service_id = NEW.service_id AND scheduled_time = NEW.scheduled_time
         AND id <> NEW.id AND status NOT IN ('cancelled','no_show')) >= slot_limit
    THEN RAISE EXCEPTION 'This appointment slot is full'; END IF;
  END IF;
  IF needs_seat THEN
    IF loc.queue_status = 'closed' THEN RAISE EXCEPTION 'This queue is closed'; END IF;
    SELECT min(max_capacity) INTO hour_limit FROM public.capacity_settings
     WHERE location_id = NEW.location_id AND (service_id IS NULL OR service_id = NEW.service_id)
       AND is_active AND day_of_week = extract(dow FROM at_hour) AND hour_of_day = extract(hour FROM at_hour);
    IF (SELECT count(*) FROM public.appointments
         WHERE location_id = NEW.location_id AND id <> NEW.id AND status IN ('checked_in','in_progress')
           AND coalesce(check_in_time, created_at) >= now() - interval '24 hours')
       >= least(loc.max_capacity - coalesce(loc.capacity_buffer, 0), hour_limit)
    THEN RAISE EXCEPTION 'This queue is at capacity'; END IF;
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION queue_private.guard_queue_entry() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_queue_entry BEFORE INSERT OR UPDATE OF status, service_id, location_id, scheduled_time
  ON public.appointments FOR EACH ROW EXECUTE FUNCTION queue_private.guard_queue_entry();

-- Maintain the counter even for staff who can serve a ticket but cannot edit locations.
-- Exclude the affected row and add its new contribution explicitly. This works for
-- both BEFORE and AFTER bindings in older installations, including transfers.
CREATE OR REPLACE FUNCTION public.update_location_capacity()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  old_site uuid;
  new_site uuid;
  ticket uuid;
  site uuid;
BEGIN
  IF TG_RELID <> 'public.appointments'::regclass THEN RAISE EXCEPTION 'Invalid capacity trigger binding'; END IF;
  IF TG_OP <> 'INSERT' AND OLD.status IN ('checked_in','in_progress') THEN old_site := OLD.location_id; END IF;
  IF TG_OP <> 'DELETE' AND NEW.status IN ('checked_in','in_progress') THEN new_site := NEW.location_id; END IF;
  ticket := coalesce(NEW.id, OLD.id);
  FOR site IN SELECT id FROM public.locations WHERE id IN (old_site,new_site) ORDER BY id FOR NO KEY UPDATE LOOP
    UPDATE public.locations SET current_capacity = (
      SELECT count(*) FROM public.appointments WHERE location_id = site AND id <> ticket
       AND status IN ('checked_in','in_progress') AND coalesce(check_in_time, created_at) >= now() - interval '24 hours'
    ) + CASE WHEN site = new_site AND coalesce(NEW.check_in_time, NEW.created_at) >= now() - interval '24 hours'
             THEN 1 ELSE 0 END WHERE id = site;
  END LOOP;
  RETURN coalesce(NEW, OLD);
END
$$;
REVOKE ALL ON FUNCTION public.update_location_capacity() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.public_create_appointment(
  p_first_name text, p_last_name text, p_phone text,
  p_email text DEFAULT NULL, p_service_id uuid DEFAULT NULL, p_location_id uuid DEFAULT NULL,
  p_scheduled_time timestamptz DEFAULT now(), p_reason text DEFAULT NULL, p_notes text DEFAULT NULL,
  p_check_in boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_customer uuid;
  v_appt uuid;
  v_phone text := normalize_phone(p_phone);
BEGIN
  IF coalesce(trim(p_first_name), '') = '' OR coalesce(trim(p_last_name), '') = '' THEN
    RAISE EXCEPTION 'First and last name are required';
  END IF;
  IF length(v_phone) < 7 THEN
    RAISE EXCEPTION 'A valid phone number is required';
  END IF;
  IF p_service_id IS NULL OR p_location_id IS NULL THEN
    RAISE EXCEPTION 'Service and location are required';
  END IF;
  PERFORM 1 FROM public.locations WHERE id = p_location_id FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unknown location';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM services WHERE id = p_service_id AND is_active AND (location_id IS NULL OR location_id = p_location_id)) THEN
    RAISE EXCEPTION 'Unknown or inactive service';
  END IF;

  -- The same person may book at different locations concurrently.
  PERFORM pg_advisory_xact_lock(hashtextextended(v_phone || ':' || lower(trim(p_last_name)), 1));
  SELECT id INTO v_customer FROM customers
   WHERE normalize_phone(phone) = v_phone AND lower(last_name) = lower(trim(p_last_name))
   ORDER BY created_at DESC LIMIT 1;

  IF v_customer IS NULL THEN
    INSERT INTO customers (first_name, last_name, phone, email)
    VALUES (trim(p_first_name), trim(p_last_name), trim(p_phone), nullif(trim(coalesce(p_email, '')), ''))
    RETURNING id INTO v_customer;
  ELSIF nullif(trim(coalesce(p_email, '')), '') IS NOT NULL THEN
    UPDATE customers SET email = trim(p_email) WHERE id = v_customer AND email IS NULL;
  END IF;

  INSERT INTO appointments (customer_id, service_id, location_id, scheduled_time, check_in_time, status, reason_for_visit, notes)
  VALUES (v_customer, p_service_id, p_location_id, coalesce(p_scheduled_time, now()),
          CASE WHEN p_check_in THEN now() END,
          (CASE WHEN p_check_in THEN 'checked_in' ELSE 'scheduled' END)::appointment_status,
          nullif(trim(coalesce(p_reason, '')), ''), nullif(trim(coalesce(p_notes, '')), ''))
  RETURNING id INTO v_appt;

  RETURN public_appointment_payload(v_appt);
END
$$;

-- Separate name avoids PostgREST overload ambiguity for existing clients.
CREATE FUNCTION public.public_create_appointment_once(
  p_request_id uuid, p_first_name text, p_last_name text, p_phone text,
  p_email text DEFAULT NULL, p_service_id uuid DEFAULT NULL, p_location_id uuid DEFAULT NULL,
  p_scheduled_time timestamptz DEFAULT NULL, p_reason text DEFAULT NULL, p_notes text DEFAULT NULL,
  p_check_in boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  fingerprint bytea := sha256(convert_to(jsonb_build_array(
    p_first_name, p_last_name, p_phone, p_email, p_service_id, p_location_id,
    extract(epoch FROM p_scheduled_time), p_reason, p_notes, p_check_in)::text, 'UTF8'));
  receipt queue_private.booking_requests%ROWTYPE;
  result jsonb;
BEGIN
  INSERT INTO queue_private.booking_requests(request_id, input_digest)
    VALUES (p_request_id, fingerprint) ON CONFLICT (request_id) DO NOTHING;
  IF NOT FOUND THEN
    SELECT * INTO STRICT receipt FROM queue_private.booking_requests WHERE request_id = p_request_id;
    IF receipt.input_digest <> fingerprint THEN RAISE EXCEPTION 'Request key already used for a different booking'; END IF;
    IF receipt.appointment_id IS NULL THEN RAISE EXCEPTION 'This appointment no longer exists'; END IF;
    RETURN public.public_appointment_payload(receipt.appointment_id);
  END IF;

  result := public.public_create_appointment(p_first_name, p_last_name, p_phone, p_email,
    p_service_id, p_location_id, p_scheduled_time, p_reason, p_notes, p_check_in);
  UPDATE queue_private.booking_requests SET appointment_id = (result->>'appointment_id')::uuid
   WHERE request_id = p_request_id;
  RETURN result;
END
$$;
REVOKE ALL ON FUNCTION public.public_create_appointment_once(uuid,text,text,text,text,uuid,uuid,timestamptz,text,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_create_appointment_once(uuid,text,text,text,text,uuid,uuid,timestamptz,text,text,boolean) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.public_check_in(p_appointment_id uuid, p_code text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  r record;
  v_code text := upper(trim(coalesce(p_code, '')));
BEGIN
  SELECT a.id, a.status, a.location_id, a.service_id, c.confirmation_number INTO r
    FROM appointments a JOIN customers c ON c.id = a.customer_id
   WHERE a.id = p_appointment_id FOR UPDATE OF a;
  IF NOT FOUND THEN RAISE EXCEPTION 'Appointment not found'; END IF;
  IF v_code <> ''
     AND v_code <> 'APT-' || upper(left(r.id::text, 8))
     AND v_code <> upper(left(r.id::text, 8))
     AND v_code <> coalesce(r.confirmation_number, '')
     AND v_code <> upper(r.id::text) THEN
    RAISE EXCEPTION 'Confirmation code does not match this appointment';
  END IF;
  IF r.status IN ('checked_in', 'in_progress') THEN
    RETURN public_appointment_payload(r.id);
  END IF;
  IF r.status <> 'scheduled' THEN
    RAISE EXCEPTION 'This appointment is % and cannot be checked in', replace(r.status::text, '_', ' ');
  END IF;
  UPDATE appointments SET status = 'checked_in', check_in_time = now() WHERE id = r.id;
  RETURN public_appointment_payload(r.id);
END
$$;

-- Customer self-service cancel of a not-yet-started appointment.
CREATE OR REPLACE FUNCTION public.public_cancel_appointment(p_appointment_id uuid, p_code text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  r record;
  v_code text := upper(trim(coalesce(p_code, '')));
BEGIN
  SELECT a.id, a.status, a.notes, c.confirmation_number INTO r
    FROM appointments a JOIN customers c ON c.id = a.customer_id
   WHERE a.id = p_appointment_id FOR UPDATE OF a;
  IF NOT FOUND THEN RAISE EXCEPTION 'Appointment not found'; END IF;
  IF v_code <> ''
     AND v_code <> 'APT-' || upper(left(r.id::text, 8))
     AND v_code <> upper(left(r.id::text, 8))
     AND v_code <> coalesce(r.confirmation_number, '')
     AND v_code <> upper(r.id::text) THEN
    RAISE EXCEPTION 'Confirmation code does not match this appointment';
  END IF;
  IF r.status NOT IN ('scheduled', 'checked_in') THEN
    RAISE EXCEPTION 'This appointment is % and cannot be cancelled', replace(r.status::text, '_', ' ');
  END IF;
  UPDATE appointments
     SET status = 'cancelled',
         notes = concat_ws(E'\n\n', nullif(r.notes, ''), 'Cancelled by customer via portal')
   WHERE id = r.id;
  RETURN public_appointment_payload(r.id);
END
$$;

-- RLS continues to govern the appointment and the actor's audit record.
-- Serialize two tabs operated by the same staff member, then lock the ticket.
CREATE FUNCTION public.staff_queue_transition(p_appointment_id uuid, p_action text)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  prior public.appointments%ROWTYPE;
  changed public.appointments%ROWTYPE;
  target public.appointment_status;
BEGIN
  IF actor IS NULL THEN RAISE EXCEPTION 'Sign in to manage the queue'; END IF;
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

-- Undo the staff dashboard's three queue operations under the same actor/ticket
-- locks. Only restore fields the operation owned, preserving subsequent notes.
CREATE FUNCTION public.undo_staff_queue_transition(p_action_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  entry public.staff_actions%ROWTYPE;
  ticket public.appointments%ROWTYPE;
  prior public.appointments%ROWTYPE;
BEGIN
  IF actor IS NULL THEN RAISE EXCEPTION 'Sign in to manage the queue'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(actor::text, 2));
  SELECT * INTO entry FROM public.staff_actions
   WHERE id = p_action_id AND staff_id = actor AND resource_type = 'appointment'
     AND action_type IN ('call_customer','mark_served','mark_no_show') FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Queue action unavailable'; END IF;
  IF entry.undone_at IS NOT NULL OR entry.can_undo IS FALSE THEN RETURN false; END IF;
  SELECT * INTO ticket FROM public.appointments WHERE id = entry.resource_id FOR UPDATE;
  IF NOT FOUND OR ticket.assigned_staff_id IS DISTINCT FROM actor OR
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

-- Use the same tie-break and in-service workload on each public board.
CREATE OR REPLACE FUNCTION public.public_appointment_payload(p_appointment_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  r record;
  v_position int;
  v_wait int;
  v_total int;
  v_window timestamptz := now() - interval '24 hours';
BEGIN
  SELECT a.id, a.status, a.scheduled_time, a.check_in_time, a.created_at,
         a.location_id, a.service_id, a.reason_for_visit, a.notes,
         c.first_name, c.last_name, c.phone, c.email, c.confirmation_number,
         l.name AS location_name, l.address AS location_address,
         s.name AS service_name, s.duration AS service_duration, s.description AS service_description
    INTO r
    FROM appointments a
    JOIN customers c ON c.id = a.customer_id
    LEFT JOIN locations l ON l.id = a.location_id
    LEFT JOIN services s ON s.id = a.service_id
   WHERE a.id = p_appointment_id;
  IF NOT FOUND THEN RETURN NULL; END IF;

  SELECT count(*) INTO v_total
    FROM appointments
   WHERE location_id = r.location_id
     AND status IN ('checked_in', 'in_progress')
     AND coalesce(check_in_time, created_at) >= v_window;

  IF r.status = 'checked_in' AND coalesce(r.check_in_time,r.created_at) >= v_window THEN
    SELECT count(*) + 1, coalesce(sum(coalesce(s2.duration, 15)), 0)
      INTO v_position, v_wait
      FROM appointments a2
      LEFT JOIN services s2 ON s2.id = a2.service_id
     WHERE a2.location_id = r.location_id
       AND a2.id <> r.id
       AND coalesce(a2.check_in_time, a2.created_at) >= v_window
       AND (a2.status = 'in_progress'
            OR (a2.status = 'checked_in'
                AND (coalesce(a2.check_in_time, a2.created_at), a2.id) < (coalesce(r.check_in_time, r.created_at), r.id)));
  END IF;

  RETURN jsonb_build_object(
    'appointment_id', r.id,
    'confirmation_code', 'APT-' || upper(left(r.id::text, 8)),
    'customer_confirmation', r.confirmation_number,
    'ticket_number', upper(right(r.id::text, 8)),
    'status', r.status,
    'scheduled_time', r.scheduled_time,
    'check_in_time', r.check_in_time,
    'location_id', r.location_id,
    'location_name', r.location_name,
    'location_address', r.location_address,
    'service_id', r.service_id,
    'service_name', r.service_name,
    'service_duration', r.service_duration,
    'service_description', r.service_description,
    'first_name', r.first_name,
    'last_name', r.last_name,
    'phone', r.phone,
    'email', r.email,
    'reason_for_visit', r.reason_for_visit,
    'notes', r.notes,
    'position', v_position,
    'total_in_queue', v_total,
    'estimated_wait_minutes', coalesce(v_wait, 0)
  );
END
$$;

CREATE OR REPLACE FUNCTION public.public_queue_snapshot(p_location_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT jsonb_build_object(
    'waiting', count(*) FILTER (WHERE a.status = 'checked_in'),
    'in_progress', count(*) FILTER (WHERE a.status = 'in_progress'),
    'estimated_wait_minutes', coalesce(sum(coalesce(s.duration, 15)), 0)
  )
  FROM appointments a LEFT JOIN services s ON s.id = a.service_id
  WHERE a.location_id = p_location_id
    AND a.status IN ('checked_in', 'in_progress')
    AND coalesce(a.check_in_time, a.created_at) >= now() - interval '24 hours'
$$;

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
           'service_name', coalesce(s.name, 'Service')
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
           'service_name', coalesce(w.service_name, 'Service'),
           'position', w.rn,
           'estimated_wait_minutes', w.wait_minutes,
           'current_wait_time_minutes', floor(extract(epoch FROM (now() - w.arrived)) / 60)::int
         ) ORDER BY w.rn), '[]'::jsonb), count(*)
    INTO v_waiting, v_waiting_n
    FROM (SELECT a.id, c.first_name, c.last_name, s.name AS service_name,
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
