# ClearData development notes

- User interface source is in `frontend/`; server and compliance logic is in `backend/`.
- Route entry points and framework bootstrapping remain in `src/`.
- Do not claim legal compliance from automated scans alone.
- Keep provider API keys out of persistent browser storage and browser bundles.
- Scan history is device-local and expires after 30 days.
