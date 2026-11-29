-- Self-introspection for Auth and Edge middleware. Existing RLS controls all
-- directory reads and operational writes. No target user argument is accepted.
CREATE FUNCTION public.current_account_roles() RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(array_agg(DISTINCT r.role::text ORDER BY r.role::text), ARRAY[]::text[])
  FROM public.user_roles AS r
  WHERE r.user_id = (SELECT auth.uid())
$$;
REVOKE ALL ON FUNCTION public.current_account_roles() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_account_roles() TO authenticated;
