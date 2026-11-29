-- Each row carries only a visible location and a monotonically increasing counter.
CREATE TABLE public.queue_revisions (
  location_id uuid PRIMARY KEY REFERENCES public.locations(id) ON DELETE CASCADE,
  revision bigint NOT NULL
);
ALTER TABLE public.queue_revisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.queue_revisions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.queue_revisions TO anon, authenticated;
CREATE POLICY visible_location_revisions ON public.queue_revisions FOR SELECT TO anon, authenticated
  USING (EXISTS (SELECT 1 FROM public.locations l WHERE l.id = location_id));

CREATE FUNCTION queue_private.signal_queue_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  old_site uuid;
  new_site uuid;
BEGIN
  IF TG_OP <> 'INSERT' THEN old_site := OLD.location_id; END IF;
  IF TG_OP <> 'DELETE' THEN new_site := NEW.location_id; END IF;
  INSERT INTO public.queue_revisions AS r (location_id, revision)
    SELECT id, 1 FROM public.locations WHERE id IN (old_site, new_site) ORDER BY id
    ON CONFLICT (location_id) DO UPDATE SET revision = r.revision + 1;
  RETURN NULL;
END
$$;
REVOKE ALL ON FUNCTION queue_private.signal_queue_change() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER signal_appointment_queue_change
  AFTER INSERT OR DELETE OR UPDATE OF status, location_id, service_id, assigned_staff_id, check_in_time, start_time
  ON public.appointments FOR EACH ROW EXECUTE FUNCTION queue_private.signal_queue_change();
CREATE TRIGGER signal_service_duration_change AFTER UPDATE OF duration ON public.services
  FOR EACH ROW WHEN (OLD.duration IS DISTINCT FROM NEW.duration)
  EXECUTE FUNCTION queue_private.signal_queue_change();

ALTER PUBLICATION supabase_realtime ADD TABLE public.queue_revisions;
