-- Saved checklist state and generated export artifacts are user-owned Supabase data.
CREATE TABLE IF NOT EXISTS public.scan_checklists (
  scan_id TEXT PRIMARY KEY REFERENCES public.scan_history(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  checklist_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.scan_reports (
  id UUID PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  scan_id TEXT NOT NULL REFERENCES public.scan_history(id) ON DELETE CASCADE,
  format TEXT NOT NULL CHECK (format IN ('pdf','md','txt','docx')),
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  content BYTEA NOT NULL,
  report_json JSONB NOT NULL,
  checklist_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  score DOUBLE PRECISION,
  grade TEXT,
  status_counts JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS scan_reports_user_created_idx ON public.scan_reports (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS scan_reports_user_scan_idx ON public.scan_reports (user_id, scan_id, created_at DESC);
ALTER TABLE public.scan_checklists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scan_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.scan_checklists FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.scan_reports FROM PUBLIC, anon, authenticated;
