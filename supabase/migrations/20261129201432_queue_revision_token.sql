-- Only the caller-visible revision counters contribute to this change detector.
CREATE FUNCTION public.queue_revision_token(p_location uuid DEFAULT NULL)
RETURNS text LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT md5(coalesce(string_agg(r.location_id::text || ':' || r.revision::text, ',' ORDER BY r.location_id), ''))
  FROM public.queue_revisions r
  WHERE p_location IS NULL OR r.location_id = p_location
$$;
REVOKE ALL ON FUNCTION public.queue_revision_token(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.queue_revision_token(uuid) TO anon, authenticated;
