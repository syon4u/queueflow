-- Keep the original office signal and include offices using a shared service.
-- Clients refetch their authorized view after this transaction commits.
CREATE FUNCTION queue_private.signal_service_duration_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.queue_revisions AS r (location_id, revision)
    SELECT l.id, 1 FROM public.locations l
    WHERE l.id IN (OLD.location_id, NEW.location_id)
       OR EXISTS (
         SELECT 1 FROM public.appointments a
         WHERE a.service_id = NEW.id AND a.location_id = l.id
           AND a.status IN ('scheduled', 'checked_in', 'in_progress')
       )
    ORDER BY l.id
    ON CONFLICT (location_id) DO UPDATE SET revision = r.revision + 1;
  RETURN NULL;
END
$$;
REVOKE ALL ON FUNCTION queue_private.signal_service_duration_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER signal_service_duration_change ON public.services;
CREATE TRIGGER signal_service_duration_change AFTER UPDATE OF duration ON public.services
  FOR EACH ROW WHEN (OLD.duration IS DISTINCT FROM NEW.duration)
  EXECUTE FUNCTION queue_private.signal_service_duration_change();
