-- Only the signature-verifying Edge Function calls this RPC. A provider retry
-- must return the first result even after the appointment has been cancelled.
CREATE TABLE queue_private.sms_receipts (
  message_sid text PRIMARY KEY,
  request_hash bytea NOT NULL,
  response text,
  created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON queue_private.sms_receipts FROM PUBLIC, anon, authenticated;

CREATE FUNCTION queue_private.sms_phone(input text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  SELECT CASE
    WHEN digits ~ '^1?[0-9]{10}$' THEN '+1' || right(digits, 10)
    WHEN ltrim(input) LIKE '+%' AND digits ~ '^[1-9][0-9]{7,14}$' THEN '+' || digits
  END FROM (SELECT regexp_replace(input, '[^0-9]', '', 'g') AS digits) cleaned
$$;
REVOKE ALL ON FUNCTION queue_private.sms_phone(text) FROM PUBLIC, anon, authenticated;

-- Use built-in functions for index maintenance by existing authorized writers.
-- The RPC checks the full international number after the indexed lookup.
CREATE INDEX customers_sms_phone_idx ON public.customers
  (right(regexp_replace(phone, '[^0-9]', '', 'g'), 10));
CREATE INDEX appointments_sms_scheduled_idx ON public.appointments(customer_id, scheduled_time, id)
  WHERE status = 'scheduled';

CREATE FUNCTION public.process_verified_sms(p_sid text, p_from text, p_body text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_phone text := queue_private.sms_phone(p_from);
  command text := upper(trim(p_body));
  fingerprint bytea;
  saved queue_private.sms_receipts%ROWTYPE;
  ticket public.appointments%ROWTYPE;
  matches uuid[];
  reply text;
  delay_minutes integer;
BEGIN
  IF v_phone IS NULL OR p_sid IS NULL OR p_sid !~ '^(SM|MM)[0-9a-fA-F]{32}$'
     OR p_body IS NULL OR length(p_body) > 1600 THEN
    RAISE EXCEPTION 'Invalid SMS request' USING ERRCODE = '22023';
  END IF;
  fingerprint := sha256(convert_to(v_phone || ':' || command, 'UTF8'));
  INSERT INTO queue_private.sms_receipts(message_sid, request_hash) VALUES (p_sid, fingerprint)
    ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN
    SELECT * INTO STRICT saved FROM queue_private.sms_receipts WHERE message_sid = p_sid;
    IF saved.request_hash <> fingerprint THEN RAISE EXCEPTION 'Message receipt conflict'; END IF;
    RETURN saved.response;
  END IF;

  IF command <> 'R' AND command <> 'CANCEL' AND command !~ '^LATE( (5|10|15|20|30))?$' THEN
    reply := 'Reply R for status, LATE 5, 10, 15, 20 or 30 for a delay, or CANCEL.';
  ELSE
    SELECT array_agg(x.id) INTO matches FROM (
      SELECT a.id FROM public.appointments a JOIN public.customers c ON c.id = a.customer_id
      WHERE a.status = 'scheduled' AND a.scheduled_time >= now()
        AND right(regexp_replace(c.phone, '[^0-9]', '', 'g'), 10) = right(substr(v_phone, 2), 10)
        AND queue_private.sms_phone(c.phone) = v_phone
      ORDER BY a.scheduled_time, a.id LIMIT 2
    ) x;
    IF coalesce(cardinality(matches), 0) <> 1 THEN
      reply := 'Use your confirmation code in the appointment portal to select your appointment.';
    ELSE
      SELECT a.* INTO ticket FROM public.appointments a JOIN public.customers c ON c.id = a.customer_id
        WHERE a.id = matches[1] AND a.status = 'scheduled' AND a.scheduled_time >= now()
          AND queue_private.sms_phone(c.phone) = v_phone FOR UPDATE OF a FOR SHARE OF c;
      IF NOT FOUND THEN
        reply := 'Your appointment changed. Check its current status in the appointment portal.';
      ELSIF command = 'R' THEN
        reply := 'Your appointment is scheduled for ' ||
          to_char(ticket.scheduled_time AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI') || ' UTC.';
      ELSIF command = 'CANCEL' THEN
        UPDATE public.appointments SET status = 'cancelled', updated_at = now(),
          notes = concat_ws(E'\n', nullif(notes, ''), 'Cancelled by customer via SMS') WHERE id = ticket.id;
        reply := 'Your appointment has been cancelled.';
      ELSE
        delay_minutes := coalesce(nullif(split_part(command, ' ', 2), '')::integer, 5);
        UPDATE public.appointments SET updated_at = now(), notes = concat_ws(E'\n', nullif(notes, ''),
          'Customer reported a ' || delay_minutes || ' minute delay via SMS') WHERE id = ticket.id;
        reply := 'Your ' || delay_minutes || ' minute delay has been recorded.';
      END IF;
    END IF;
  END IF;
  UPDATE queue_private.sms_receipts SET response = reply WHERE message_sid = p_sid;
  RETURN reply;
END
$$;
REVOKE ALL ON FUNCTION public.process_verified_sms(text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_verified_sms(text,text,text) TO service_role;
