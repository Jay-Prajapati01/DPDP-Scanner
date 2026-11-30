-- Per-browser cookie choices. Only the hash of the random HttpOnly browser token is stored.
CREATE TABLE IF NOT EXISTS public.cookie_consents (
  token_hash TEXT PRIMARY KEY CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  choice TEXT NOT NULL CHECK (choice IN ('accept_all','reject_optional','custom')),
  analytics BOOLEAN NOT NULL DEFAULT FALSE,
  advertising BOOLEAN NOT NULL DEFAULT FALSE,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  expires_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS cookie_consents_expires_idx ON public.cookie_consents (expires_at);
ALTER TABLE public.cookie_consents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.cookie_consents FROM PUBLIC, anon, authenticated;
