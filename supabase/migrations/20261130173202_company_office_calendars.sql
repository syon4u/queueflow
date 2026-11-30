-- Provision company, office and administrator mappings through a reviewed operator
-- process. The browser cannot grant membership. No existing office is enrolled.
CREATE SCHEMA calendar_private;
REVOKE ALL ON SCHEMA calendar_private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA calendar_private TO authenticated;

CREATE TABLE calendar_private.companies (id uuid PRIMARY KEY, name text NOT NULL);
CREATE TABLE calendar_private.administrators (
  company_id uuid NOT NULL REFERENCES calendar_private.companies, user_id uuid NOT NULL REFERENCES public.profiles ON DELETE CASCADE,
  PRIMARY KEY (company_id,user_id)
);
CREATE TABLE calendar_private.offices (
  location_id uuid PRIMARY KEY REFERENCES public.locations ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES calendar_private.companies,
  revision integer NOT NULL DEFAULT 0, schedule jsonb,
  CHECK ((revision=0 AND schedule IS NULL) OR (revision>0 AND schedule IS NOT NULL))
);
CREATE TABLE calendar_private.changes (
  location_id uuid NOT NULL, company_id uuid NOT NULL, revision integer NOT NULL,
  actor uuid NOT NULL, changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  previous_schedule jsonb, schedule jsonb NOT NULL, protected_bookings bigint NOT NULL,
  PRIMARY KEY(location_id,revision)
);
ALTER TABLE calendar_private.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendar_private.administrators ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendar_private.offices ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendar_private.changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA calendar_private FROM PUBLIC, anon, authenticated;

-- A null day is closed. A dated entry replaces the weekly entry for that date.
-- 00:00 as an endpoint means midnight at the end of the day.
CREATE FUNCTION calendar_private.valid_day(d jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path='' AS $$
  SELECT CASE WHEN d='null'::jsonb THEN true ELSE
    jsonb_typeof(d)='object' AND d ?& ARRAY['open','close','walkUntil']
    AND d - ARRAY['open','close','walkUntil']='{}'::jsonb
    AND (d->>'open') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    AND (d->>'close') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    AND (d->>'close'='00:00' OR d->>'open'<d->>'close')
    AND (d->'walkUntil'='null'::jsonb OR (
      (d->>'walkUntil') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      AND (d->>'walkUntil'='00:00' OR d->>'walkUntil'>=d->>'open')
      AND (d->>'close'='00:00' OR (d->>'walkUntil'<>'00:00' AND d->>'walkUntil'<=d->>'close'))))
    END
$$;

CREATE FUNCTION calendar_private.validate_schedule(s jsonb) RETURNS void
LANGUAGE plpgsql STABLE SET search_path='' AS $$
DECLARE entry record;
BEGIN
  IF s IS NULL OR jsonb_typeof(s)<>'object' OR NOT s ?& ARRAY['zone','finishByClose','week','dates']
    OR s - ARRAY['zone','finishByClose','week','dates']<>'{}'::jsonb
    OR jsonb_typeof(s->'finishByClose')<>'boolean' OR jsonb_typeof(s->'week')<>'array'
    OR jsonb_typeof(s->'dates')<>'object' OR octet_length(s::text)>131072 THEN
    RAISE EXCEPTION 'Invalid office calendar'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name=s->>'zone'
    AND (name='UTC' OR (name LIKE '%/%' AND name NOT LIKE 'posix/%' AND name NOT LIKE 'right/%'))) THEN
    RAISE EXCEPTION 'Select a valid office time zone'; END IF;
  IF jsonb_array_length(s->'week')<>7 OR EXISTS (SELECT 1 FROM jsonb_array_elements(s->'week') day
    WHERE calendar_private.valid_day(day) IS NOT TRUE) THEN RAISE EXCEPTION 'Invalid office hours'; END IF;
  FOR entry IN SELECT * FROM jsonb_each(s->'dates') LOOP
    IF entry.key !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR to_char(entry.key::date,'YYYY-MM-DD')<>entry.key
      OR calendar_private.valid_day(entry.value) IS NOT TRUE THEN RAISE EXCEPTION 'Invalid calendar exception'; END IF;
  END LOOP;
END
$$;

CREATE FUNCTION calendar_private.accepts(s jsonb, instant timestamptz, duration integer, walk boolean) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path='' AS $$
DECLARE
  zone text := s->>'zone';
  wall timestamp := instant AT TIME ZONE zone;
  day jsonb := coalesce(s->'dates'->to_char(wall,'YYYY-MM-DD'), s->'week'->(extract(isodow FROM wall)::integer-1));
  last_time text := CASE WHEN walk THEN day->>'walkUntil' ELSE day->>'close' END;
  close_wall timestamp;
BEGIN
  IF wall IS NULL OR last_time IS NULL OR instant < ((wall::date + (day->>'open')::time) AT TIME ZONE zone) THEN RETURN false; END IF;
  close_wall := wall::date + last_time::time + CASE WHEN last_time='00:00' THEN interval '1 day' ELSE interval '0' END;
  IF instant >= (close_wall AT TIME ZONE zone) THEN RETURN false; END IF;
  IF walk OR NOT (s->>'finishByClose')::boolean THEN RETURN true; END IF;
  RETURN duration>0 AND instant + make_interval(mins=>duration) <= (close_wall AT TIME ZONE zone);
END
$$;

CREATE FUNCTION calendar_private.enforce_hours() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s jsonb; mins integer; walk boolean := NEW.status IN ('checked_in','in_progress');
BEGIN
  IF NEW.status NOT IN ('scheduled','checked_in','in_progress') OR NEW.location_id IS NULL THEN RETURN NEW; END IF;
  IF TG_OP='UPDATE' AND (OLD.location_id,OLD.service_id,OLD.scheduled_time)
       IS NOT DISTINCT FROM (NEW.location_id,NEW.service_id,NEW.scheduled_time)
    AND OLD.status IN ('scheduled','checked_in','in_progress') THEN
    -- An existing reservation may arrive and be served after a calendar change.
    RETURN NEW;
  END IF;
  SELECT schedule INTO s FROM calendar_private.offices WHERE location_id=NEW.location_id FOR SHARE;
  IF s IS NULL THEN RETURN NEW; END IF;
  SELECT duration INTO mins FROM public.services WHERE id=NEW.service_id;
  IF calendar_private.accepts(s,CASE WHEN walk THEN statement_timestamp() ELSE NEW.scheduled_time END,mins,walk) IS NOT TRUE THEN
    IF walk THEN RAISE EXCEPTION 'Walk-ins are closed at this office'; END IF;
    RAISE EXCEPTION 'Outside office booking hours';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER office_calendar_hours BEFORE INSERT OR UPDATE OF status,location_id,service_id,scheduled_time
  ON public.appointments FOR EACH ROW EXECUTE FUNCTION calendar_private.enforce_hours();

CREATE FUNCTION calendar_private.admin_offices() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',o.location_id,'name',l.name,'company',c.name,
    'revision',o.revision,'schedule',o.schedule) ORDER BY c.name,l.name,o.location_id),'[]'::jsonb)
  FROM calendar_private.offices o JOIN public.locations l ON l.id=o.location_id
  JOIN calendar_private.companies c ON c.id=o.company_id
  JOIN calendar_private.administrators m ON m.company_id=o.company_id AND m.user_id=auth.uid()
  WHERE 'admin'=ANY(public.current_account_roles())
$$;

-- A null receipt previews. Applying recomputes the affected future bookings under
-- the same office lock used by booking, then checks both version and preview.
CREATE FUNCTION calendar_private.change_office(p_office uuid,p_revision integer,p_schedule jsonb,p_receipt text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o calendar_private.offices%ROWTYPE; affected jsonb; booking_ids text; receipt text; actor uuid := auth.uid();
BEGIN
  IF actor IS NULL OR NOT EXISTS (SELECT FROM public.user_roles WHERE user_id=actor AND role::text='admin' FOR SHARE) THEN
    RAISE EXCEPTION 'Office calendar unavailable' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS (SELECT FROM calendar_private.administrators m JOIN calendar_private.offices a USING(company_id)
    WHERE m.user_id=actor AND a.location_id=p_office FOR SHARE OF m) THEN
    RAISE EXCEPTION 'Office calendar unavailable' USING ERRCODE='42501'; END IF;
  PERFORM 1 FROM public.locations WHERE id=p_office FOR NO KEY UPDATE;
  SELECT a.* INTO o FROM calendar_private.offices a JOIN calendar_private.administrators m USING(company_id)
    WHERE m.user_id=actor AND a.location_id=p_office FOR UPDATE OF a FOR SHARE OF m;
  IF NOT FOUND THEN RAISE EXCEPTION 'Office calendar unavailable' USING ERRCODE='42501'; END IF;
  IF p_revision IS DISTINCT FROM o.revision THEN RAISE EXCEPTION 'Office calendar changed; reload and review'; END IF;
  PERFORM calendar_private.validate_schedule(p_schedule);
  SELECT coalesce(jsonb_agg(jsonb_build_object('ticket',upper(right(a.id::text,8)),'scheduled',extract(epoch FROM a.scheduled_time))
    ORDER BY a.scheduled_time,a.id),'[]'::jsonb), string_agg(a.id::text,',' ORDER BY a.id) INTO affected,booking_ids
  FROM public.appointments a LEFT JOIN public.services sv ON sv.id=a.service_id
  WHERE a.location_id=p_office AND a.status='scheduled' AND a.scheduled_time>=statement_timestamp()
    AND calendar_private.accepts(p_schedule,a.scheduled_time,sv.duration,false) IS NOT TRUE;
  receipt := encode(sha256(convert_to(jsonb_build_array(actor,p_office,o.revision,p_schedule,affected,booking_ids)::text,'UTF8')),'hex');
  IF p_receipt IS NULL THEN RETURN jsonb_build_object('receipt',receipt,'affected',affected); END IF;
  IF p_receipt<>receipt THEN RAISE EXCEPTION 'Preview changed; review again'; END IF;
  INSERT INTO calendar_private.changes VALUES(p_office,o.company_id,o.revision+1,actor,clock_timestamp(),o.schedule,p_schedule,jsonb_array_length(affected));
  UPDATE calendar_private.offices SET schedule=p_schedule,revision=revision+1 WHERE location_id=p_office;
  RETURN jsonb_build_object('revision',o.revision+1);
END
$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA calendar_private FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION calendar_private.admin_offices(), calendar_private.change_office(uuid,integer,jsonb,text) TO authenticated;

CREATE FUNCTION public.admin_calendar_offices() RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT calendar_private.admin_offices() $$;
CREATE FUNCTION public.admin_office_calendar(p_office uuid,p_revision integer,p_schedule jsonb,p_receipt text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='' AS $$
  SELECT calendar_private.change_office(p_office,p_revision,p_schedule,p_receipt)
$$;
REVOKE ALL ON FUNCTION public.admin_calendar_offices(),public.admin_office_calendar(uuid,integer,jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_calendar_offices(),public.admin_office_calendar(uuid,integer,jsonb,text) TO authenticated;
