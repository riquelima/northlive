-- Add Web Push subscriptions and zero-PII Realtime sync signal table
CREATE TABLE IF NOT EXISTS public.nl_push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  subscription JSONB NOT NULL,
  user_email TEXT,
  user_role TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.nl_sync_events (
  id TEXT PRIMARY KEY DEFAULT 'default',
  revision BIGINT NOT NULL DEFAULT 1,
  event_type TEXT NOT NULL DEFAULT 'sync',
  summary TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.nl_sync_events (id, revision, event_type, summary)
VALUES ('default', 1, 'init', 'Initialized')
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.nl_push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nl_sync_events ENABLE ROW LEVEL SECURITY;

-- Push subscriptions contain endpoint secrets: deny public access.
CREATE POLICY "Deny public access on nl_push_subscriptions" ON public.nl_push_subscriptions
  FOR ALL USING (FALSE) WITH CHECK (FALSE);

-- Realtime signal table contains zero PII (only revision counter + event_type): allow read for Realtime subscribers.
CREATE POLICY "Allow read on nl_sync_events" ON public.nl_sync_events
  FOR SELECT USING (TRUE);

-- Automatically bump nl_sync_events whenever nl_state changes
CREATE OR REPLACE FUNCTION public.nl_bump_sync_event()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  INSERT INTO public.nl_sync_events (id, revision, event_type, updated_at)
  VALUES ('default', 1, 'state_updated', NOW())
  ON CONFLICT (id) DO UPDATE
    SET revision = public.nl_sync_events.revision + 1,
        event_type = 'state_updated',
        updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_nl_state_bump_sync ON public.nl_state;
CREATE TRIGGER trg_nl_state_bump_sync
  AFTER INSERT OR UPDATE ON public.nl_state
  FOR EACH ROW
  EXECUTE FUNCTION public.nl_bump_sync_event();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'nl_sync_events'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.nl_sync_events;
  END IF;
END $$;
