-- Issue an arrival-only bearer on demand, including for previously booked appointments.
-- Neither the tracking UUID nor a customer-wide code is encoded in the QR.
CREATE TABLE queue_private.arrival_receipts (
  appointment_id uuid PRIMARY KEY REFERENCES public.appointments(id) ON DELETE CASCADE,
  token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid()
);
ALTER TABLE queue_private.arrival_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON queue_private.arrival_receipts FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.scheduled_arrival_receipt(p_appointment_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  receipt uuid;
BEGIN
  -- Possession of the appointment UUID is the existing customer receipt contract.
  PERFORM 1 FROM public.appointments WHERE id = p_appointment_id AND status = 'scheduled' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Scheduled confirmation unavailable'; END IF;
  INSERT INTO queue_private.arrival_receipts (appointment_id) VALUES (p_appointment_id)
    ON CONFLICT (appointment_id) DO NOTHING;
  SELECT token INTO STRICT receipt FROM queue_private.arrival_receipts WHERE appointment_id = p_appointment_id;
  RETURN 'QF-ARRIVAL:1:' || receipt::text;
END
$$;

CREATE FUNCTION public.kiosk_check_in(p_location_id uuid, p_receipt text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  receipt text := upper(btrim(p_receipt));
  candidates uuid[];
  visit uuid;
  site uuid;
  result jsonb;
BEGIN
  IF receipt ~ '^QF-ARRIVAL:1:[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$' THEN
    SELECT appointment_id INTO visit FROM queue_private.arrival_receipts
      WHERE token = substr(receipt,14)::uuid;
  ELSIF receipt ~ '^APT-[0-9A-F]{8}$' THEN
    -- Use the UUID primary key index. Refuse ambiguous short codes across all offices.
    SELECT ARRAY(SELECT id FROM public.appointments
      WHERE id BETWEEN (right(receipt,8) || '-0000-0000-0000-000000000000')::uuid
                   AND (right(receipt,8) || '-ffff-ffff-ffff-ffffffffffff')::uuid LIMIT 2)
    INTO candidates;
    IF cardinality(candidates) = 1 THEN visit := candidates[1]; END IF;
  END IF;
  SELECT location_id INTO site FROM public.appointments WHERE id = visit FOR UPDATE;
  IF NOT FOUND OR p_location_id IS NULL OR site IS DISTINCT FROM p_location_id THEN
    RAISE EXCEPTION 'Arrival receipt unavailable at this office';
  END IF;
  -- Hold the office check and the existing idempotent capacity-checked transition in one transaction.
  result := public.public_check_in(visit, visit::text);
  RETURN jsonb_build_object('ticket_number',result->'ticket_number','status',result->'status','position',result->'position');
END
$$;
REVOKE ALL ON FUNCTION public.scheduled_arrival_receipt(uuid), public.kiosk_check_in(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.scheduled_arrival_receipt(uuid), public.kiosk_check_in(uuid,text) TO anon, authenticated;
