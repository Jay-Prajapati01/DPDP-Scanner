-- Provider API keys are encrypted by the backend before storage. These rows are
-- server-only; browser roles cannot read or write provider credentials.
CREATE TABLE IF NOT EXISTS public.user_provider_settings (
  user_id TEXT PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  encrypted_config TEXT NOT NULL,
  iv TEXT NOT NULL,
  auth_tag TEXT NOT NULL,
  updated_at BIGINT NOT NULL
);

ALTER TABLE public.user_provider_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.user_provider_settings FROM PUBLIC, anon, authenticated;
