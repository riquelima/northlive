-- Individual app accounts managed by the administrator.
-- Replaces the shared team PIN login.

CREATE TABLE IF NOT EXISTS public.nl_users (
  email TEXT PRIMARY KEY,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'team',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.nl_users ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Deny public access on nl_users" ON public.nl_users
  FOR ALL USING (FALSE) WITH CHECK (FALSE);
