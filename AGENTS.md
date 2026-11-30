# QuickDPDP development notes

- User interface source is in `frontend/`; server and compliance logic is in `backend/`.
- Route entry points and framework bootstrapping remain in `src/`.
- Do not claim legal compliance from automated scans alone.
- Keep all application data out of browser storage; account data, provider settings, scan usage, history, and reports belong in Supabase.
- Provider API keys must stay encrypted at rest and out of browser bundles/responses.
