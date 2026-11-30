# ClearData backend

The backend package holds scanner/provider logic, account authentication, promo-code entitlements, and database access. TanStack Start imports server functions from `lib/` and uses `server.ts` and `start.ts` for runtime integration.

Keep `backend/.env` private. It contains server-only provider and admin credentials. The account database and its backups contain personal data and must not be committed or publicly served.

Runtime persistence requires Supabase PostgreSQL. Set `DATABASE_URL` to the project's Session Pooler connection string. The backend applies all SQL migrations in `supabase/migrations/` on startup and verifies TLS with Supabase's public root certificate in `backend/certs/`. Never put a database password, Supabase secret/service-role key, or provider API key in frontend variables.

Signed-in users' profile, sessions, provider choices and API keys, scan usage, scan history, and complete scan reports live in Supabase. API keys are encrypted with AES-256-GCM using `PROVIDER_SETTINGS_ENCRYPTION_KEY` before they reach the database. Generate a stable 32-byte key (for example, `openssl rand -base64 32`), keep it only in the backend environment, and back it up in your secret manager. Losing or changing this key makes previously saved provider keys unreadable. The browser receives only provider/model settings and connected status, never saved key values. Scan history can be cleared from the scanner page and is deleted automatically with its account.

To migrate local data, configure `DATABASE_URL` in `backend/.env`, confirm the target Supabase project is empty, and run `npm --prefix backend run db:import-sqlite` from the project root. The import copies users, sessions, promo codes/redemptions, login attempts, and scan usage in one transaction; it will stop if destination rows already exist and leaves the original SQLite file unchanged. Use encrypted backups and a tested restore process before production use.
