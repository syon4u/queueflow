-- Elapsed time uses both recorded endpoints, including overnight sessions.
-- Preserve the existing arithmetic mean and its zero fallback for API consumers.
-- Require the predecessor so replacement retains its reviewed execute privileges.
SELECT 'public.performance_report(timestamptz,timestamptz,text,uuid)'::regprocedure;
CREATE OR REPLACE FUNCTION public.performance_report(p_start timestamptz, p_end timestamptz,
  p_timezone text, p_location uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
DECLARE assignments text[] := public.current_account_roles();
BEGIN
  IF NOT assignments && ARRAY['admin','power_user','staff'] AND 'manager' = ANY(assignments) THEN
    -- A home office profile and a caller-supplied filter are not reporting grants.
    RAISE EXCEPTION 'Manager report location scope is not configured' USING ERRCODE = '42501';
  END IF;
  IF NOT assignments && ARRAY['admin','power_user','staff'] THEN
    RAISE EXCEPTION 'Employee assignment required' USING ERRCODE = '42501';
  END IF;
  IF p_start IS NULL OR p_end IS NULL OR p_end <= p_start OR p_timezone IS NULL THEN
    RAISE EXCEPTION 'Invalid report period' USING ERRCODE = '22023';
  END IF;
  RETURN (
    WITH visible AS (
      SELECT a.service_id, coalesce(a.assigned_staff_id, a.staff_id) AS employee,
        a.scheduled_time, a.updated_at, a.status, coalesce(a.end_time, a.updated_at) AS finished,
        CASE WHEN a.status = 'completed' AND a.start_time >= a.check_in_time
          THEN extract(epoch FROM a.start_time - a.check_in_time) / 60 END AS wait_minutes,
        CASE WHEN a.end_time >= a.start_time
          THEN extract(epoch FROM a.end_time - a.start_time) / 60 END AS service_minutes
      FROM public.appointments a
      WHERE (p_location IS NULL OR a.location_id = p_location)
        AND ((a.scheduled_time >= p_start AND a.scheduled_time < p_end)
          OR (a.status = 'completed' AND coalesce(a.end_time, a.updated_at) >= p_start AND coalesce(a.end_time, a.updated_at) < p_end)
          OR (a.status = 'no_show' AND a.updated_at >= p_start AND a.updated_at < p_end))
    ), scheduled AS (
      SELECT * FROM visible WHERE scheduled_time >= p_start AND scheduled_time < p_end
    ), outcomes AS (
      SELECT *, CASE WHEN status = 'completed' THEN finished ELSE updated_at END AS outcome_time
      FROM visible
      WHERE (status = 'completed' AND finished >= p_start AND finished < p_end)
         OR (status = 'no_show' AND updated_at >= p_start AND updated_at < p_end)
    ), day_events AS (
      SELECT (scheduled_time AT TIME ZONE p_timezone)::date AS day, 1 AS appointments,
        wait_minutes, 0 AS completed, 0 AS no_shows FROM scheduled
      UNION ALL
      SELECT (outcome_time AT TIME ZONE p_timezone)::date, 0, NULL::numeric,
        (status = 'completed')::int, (status = 'no_show')::int FROM outcomes
    ), daily AS (
      SELECT day, to_char(day, 'Mon DD') AS date, sum(appointments) AS appointments,
        coalesce(avg(wait_minutes), 0) AS wait_time, sum(completed) AS completed, sum(no_shows) AS no_shows
      FROM day_events GROUP BY day
    ), services AS (
      SELECT s.id AS service_id, s.name AS service_name, count(*) AS appointments_count,
        count(a.wait_minutes) AS wait_samples, coalesce(avg(a.wait_minutes), 0) AS average_wait_time
      FROM scheduled a JOIN public.services s ON s.id = a.service_id GROUP BY s.id, s.name
    ), staff AS (
      SELECT a.employee AS staff_id, coalesce(nullif(btrim(concat_ws(' ', p.first_name, p.last_name)), ''), 'Unknown') AS staff_name,
        count(*) FILTER (WHERE a.status = 'completed') AS appointments_served,
        coalesce(avg(a.service_minutes) FILTER (WHERE a.status = 'completed'), 0) AS average_service_time,
        count(a.service_minutes) FILTER (WHERE a.status = 'completed') AS duration_samples,
        percentile_cont(0.5) WITHIN GROUP (ORDER BY a.service_minutes)
          FILTER (WHERE a.status = 'completed') AS median_elapsed_minutes,
        count(*) FILTER (WHERE a.status = 'no_show') AS no_shows
      FROM outcomes a LEFT JOIN public.profiles p ON p.id = a.employee
      WHERE a.employee IS NOT NULL GROUP BY a.employee, p.first_name, p.last_name
    )
    SELECT jsonb_build_object(
      'daily', coalesce((SELECT jsonb_agg(to_jsonb(daily) - 'day' ORDER BY day) FROM daily), '[]'::jsonb),
      'services', coalesce((SELECT jsonb_agg(to_jsonb(services) ORDER BY service_name, service_id) FROM services), '[]'::jsonb),
      'staff', coalesce((SELECT jsonb_agg(to_jsonb(staff) ORDER BY appointments_served DESC, staff_name, staff_id) FROM staff), '[]'::jsonb)
    )
  );
END
$$;
