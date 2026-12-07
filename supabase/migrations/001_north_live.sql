-- North Live Supabase Schema (with Row Level Security enabled)
-- Run this migration if provisioning on Supabase in production.

CREATE TABLE IF NOT EXISTS public.nl_state (
  id TEXT PRIMARY KEY DEFAULT 'default',
  gmail_connected BOOLEAN NOT NULL DEFAULT FALSE,
  gmail_email TEXT,
  last_sync_at TIMESTAMPTZ,
  last_full_sync_at TIMESTAMPTZ,
  last_sync_status TEXT,
  last_sync_error TEXT,
  messages JSONB NOT NULL DEFAULT '{}'::jsonb,
  teams JSONB NOT NULL DEFAULT '{}'::jsonb,
  recurring JSONB NOT NULL DEFAULT '[]'::jsonb,
  paid_manual JSONB NOT NULL DEFAULT '{}'::jsonb,
  hidden_bookings JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.nl_oauth_tokens (
  id TEXT PRIMARY KEY DEFAULT 'gmail_primary',
  provider TEXT NOT NULL DEFAULT 'google',
  email TEXT,
  client_id TEXT,
  refresh_token TEXT,
  access_token TEXT,
  expires_at BIGINT,
  scope TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.nl_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nl_oauth_tokens ENABLE ROW LEVEL SECURITY;

-- Deny all direct anon/authenticated browser access; only service_role server routes read/write.
CREATE POLICY "Deny public access on nl_state" ON public.nl_state
  FOR ALL USING (FALSE) WITH CHECK (FALSE);

CREATE POLICY "Deny public access on nl_oauth_tokens" ON public.nl_oauth_tokens
  FOR ALL USING (FALSE) WITH CHECK (FALSE);
