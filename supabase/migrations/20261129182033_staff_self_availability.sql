-- Queue availability is independent of account status and role assignments.
-- Only these columns on the caller's profile are writable through this command.
CREATE FUNCTION public.set_my_staff_availability(p_status text, p_reason text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  reason text := CASE WHEN p_status <> 'available' THEN nullif(btrim(p_reason), '') END;
BEGIN
  IF actor IS NULL OR NOT EXISTS (SELECT 1 FROM public.user_roles
      WHERE user_id = actor AND role::text IN ('staff','admin')) THEN
    RAISE EXCEPTION 'Staff assignment required' USING ERRCODE = '42501';
  END IF;
  IF p_status IS NULL OR p_status NOT IN ('available','on_break','unavailable','in_meeting')
     OR length(reason) > 500 THEN
    RAISE EXCEPTION 'Invalid availability' USING ERRCODE = '22023';
  END IF;
  -- Use the queue transition's lock so a break and a call serialize for this staff member.
  PERFORM pg_advisory_xact_lock(hashtextextended(actor::text, 2));
  UPDATE public.profiles SET availability_status = p_status, unavailable_reason = reason,
    unavailable_since = CASE WHEN p_status = 'available' THEN NULL
      WHEN availability_status = p_status THEN coalesce(unavailable_since, now()) ELSE now() END
  WHERE id = actor;
  IF NOT FOUND THEN RAISE EXCEPTION 'Staff profile unavailable'; END IF;
END
$$;
REVOKE ALL ON FUNCTION public.set_my_staff_availability(text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_my_staff_availability(text,text) TO authenticated;
