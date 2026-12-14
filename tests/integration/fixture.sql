-- The repository's migration history begins after these base tables existed.
-- Reconstruct only the columns and foreign keys used by the queue portals.
CREATE ROLE service_role;
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE authenticator LOGIN NOINHERIT;
GRANT anon, authenticated TO authenticator;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'sub')::uuid
$$;
GRANT USAGE ON SCHEMA auth TO authenticated;
CREATE TYPE appointment_status AS ENUM ('scheduled','checked_in','in_progress','completed','cancelled','no_show');
CREATE TABLE locations (
  id uuid PRIMARY KEY, name text, address text, queue_status text,
  max_capacity integer, capacity_buffer integer, current_capacity integer DEFAULT 0
);
CREATE TABLE services (
  -- Both foreign keys exist in the released catalog. Bare locations(name)
  -- embeds from services are ambiguous, even though the columns match.
  id uuid PRIMARY KEY, name text, location_id uuid REFERENCES locations ON DELETE SET NULL, duration integer,
  CONSTRAINT fk_services_location FOREIGN KEY (location_id) REFERENCES locations ON DELETE CASCADE,
  description text, is_active boolean DEFAULT true, max_appointments_per_slot integer
);
CREATE TABLE customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), first_name text, last_name text, phone text, email text,
  confirmation_number text DEFAULT ('CUST-' || upper(left(gen_random_uuid()::text,8))),
  created_at timestamptz DEFAULT now()
);
CREATE TABLE profiles (id uuid PRIMARY KEY, availability_status text, unavailable_reason text, unavailable_since timestamptz, first_name text, last_name text, email text, status text, updated_at timestamptz);
ALTER TABLE profiles ADD COLUMN location_id uuid REFERENCES locations;
CREATE TABLE user_roles (user_id uuid REFERENCES profiles, role text, PRIMARY KEY(user_id, role));
CREATE FUNCTION public.get_current_user_role() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce((SELECT role FROM public.user_roles WHERE user_id = auth.uid() LIMIT 1), 'customer')
$$;
CREATE TABLE appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), status appointment_status NOT NULL,
  location_id uuid REFERENCES locations, service_id uuid REFERENCES services, customer_id uuid REFERENCES customers,
  assigned_staff_id uuid REFERENCES profiles, staff_id uuid, scheduled_time timestamptz,
  check_in_time timestamptz, start_time timestamptz, end_time timestamptz, reason_for_visit text, notes text,
  created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now()
);
CREATE TABLE capacity_settings (
  location_id uuid REFERENCES locations, service_id uuid REFERENCES services, is_active boolean DEFAULT true,
  day_of_week integer, hour_of_day integer, max_capacity integer
);
CREATE TABLE staff_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), staff_id uuid REFERENCES profiles,
  resource_type text, resource_id uuid, action_type text, old_data jsonb, new_data jsonb,
  can_undo boolean, undone_at timestamptz, created_at timestamptz DEFAULT now()
);
CREATE TABLE staff_notification_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), staff_id uuid, type text, title text,
  message text, data jsonb, status text, expires_at timestamptz, read_at timestamptz, created_at timestamptz DEFAULT now()
);
CREATE TABLE customer_location_services (
  id uuid, custom_location_name text, custom_location_address text, is_custom_location boolean, created_at timestamptz
);

ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE services ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_notification_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE capacity_settings ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON services, locations, customer_location_services TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON appointments, customers TO anon, authenticated;
GRANT UPDATE ON locations, services TO authenticated;
GRANT SELECT ON user_roles, profiles TO authenticated;
GRANT SELECT, INSERT ON staff_notification_queue TO authenticated;

CREATE PUBLICATION supabase_realtime FOR TABLE appointments;
CREATE TABLE auth.users (id uuid PRIMARY KEY, email text UNIQUE, raw_user_meta_data jsonb, raw_app_meta_data jsonb,
  email_confirmed_at timestamptz);


-- Historical profile policies allow self-read, with admin management. Synthetic
-- tests exercise both an allowed update and an RLS-filtered zero-row update.
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
GRANT UPDATE ON profiles TO authenticated;
CREATE POLICY fixture_read_profile ON profiles FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.get_current_user_role() IN ('admin','power_user'));
CREATE POLICY fixture_admin_profile ON profiles FOR ALL TO authenticated
  USING (public.get_current_user_role() = 'admin');

CREATE VIEW user_profiles WITH (security_invoker = true) AS
  SELECT p.id, p.first_name, p.last_name, p.email, p.status, ur.role
  FROM profiles p LEFT JOIN user_roles ur ON p.id = ur.user_id;
GRANT SELECT ON user_profiles TO authenticated;

-- Reproduce the checked-in directory SELECT boundary. Ordinary staff can read
-- their assignments through the self-only RPC even when direct SELECT is filtered.
ALTER TABLE user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY fixture_role_directory ON user_roles FOR SELECT TO authenticated
  USING (public.get_current_user_role() IN ('admin','power_user'));

-- Project the linkage columns of the historical staff detail tables used by office RLS.
CREATE TABLE appointment_history (appointment_id uuid);
ALTER TABLE appointment_history ENABLE ROW LEVEL SECURITY;
CREATE TABLE appointment_reminders (appointment_id uuid);
ALTER TABLE appointment_reminders ENABLE ROW LEVEL SECURITY;
CREATE TABLE queue_positions (appointment_id uuid, location_id uuid);
ALTER TABLE queue_positions ENABLE ROW LEVEL SECURITY;
CREATE TABLE customer_surveys (appointment_id uuid, customer_id uuid);
ALTER TABLE customer_surveys ENABLE ROW LEVEL SECURITY;
CREATE TABLE voice_notifications (appointment_id uuid, customer_id uuid);
ALTER TABLE voice_notifications ENABLE ROW LEVEL SECURITY;
CREATE TABLE notification_logs (appointment_id uuid, customer_id uuid);
ALTER TABLE notification_logs ENABLE ROW LEVEL SECURITY;
CREATE TABLE customer_notes (customer_id uuid);
ALTER TABLE customer_notes ENABLE ROW LEVEL SECURITY;
CREATE TABLE customer_communications (customer_id uuid);
ALTER TABLE customer_communications ENABLE ROW LEVEL SECURITY;
CREATE TABLE capacity_waitlist (location_id uuid, customer_id uuid);
ALTER TABLE capacity_waitlist ENABLE ROW LEVEL SECURITY;
CREATE TABLE capacity_events (location_id uuid);
ALTER TABLE capacity_events ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON appointment_history, appointment_reminders, queue_positions, customer_surveys, voice_notifications, notification_logs, customer_notes, customer_communications, capacity_waitlist, capacity_events TO authenticated;
