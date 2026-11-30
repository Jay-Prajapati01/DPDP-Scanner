ALTER TABLE public.scan_history
  ADD COLUMN IF NOT EXISTS worker_token TEXT,
  ADD COLUMN IF NOT EXISTS lease_until BIGINT,
  ADD COLUMN IF NOT EXISTS resume_phase TEXT;

CREATE INDEX IF NOT EXISTS scan_history_recovery_idx ON public.scan_history (lease_until, created_at)
  WHERE phase IN ('validating','discovering','scanning','analyzing');
