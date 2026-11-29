-- Account activation does not start a shift. Preserve all existing shift values.
ALTER TABLE public.profiles ALTER COLUMN availability_status SET DEFAULT 'unavailable';
