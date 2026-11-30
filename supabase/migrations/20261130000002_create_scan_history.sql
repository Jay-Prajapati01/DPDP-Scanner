-- User-owned scan reports and progress. Accessible only through the trusted backend.
CREATE TABLE IF NOT EXISTS public.scan_history (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  input_url TEXT NOT NULL,
  phase TEXT NOT NULL CHECK (phase IN ('validating','discovering','scanning','analyzing','done','error')),
  error TEXT,
  target_json TEXT,
  queue_json TEXT NOT NULL DEFAULT '[]',
  current_url TEXT,
  pages_json TEXT NOT NULL DEFAULT '[]',
  context_json TEXT,
  checks_json TEXT NOT NULL DEFAULT '[]',
  summary_json TEXT,
  log_json TEXT NOT NULL DEFAULT '[]',
  discovered INTEGER NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  completed_at BIGINT
);
CREATE INDEX IF NOT EXISTS scan_history_user_created_idx ON public.scan_history (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS scan_history_user_phase_idx ON public.scan_history (user_id, phase, updated_at DESC);

ALTER TABLE public.scan_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.scan_history FROM PUBLIC, anon, authenticated;
