# QuickDPDP

QuickDPDP scans public websites for visible privacy and consent signals relevant to India’s DPDP Act. Its automated findings are informational, not legal advice or a compliance certification.

## Run locally

Requires Node.js 22.13 or newer. From the project root:

```powershell
npm run install:apps
Copy-Item frontend/.env.example frontend/.env
Copy-Item backend/.env.example backend/.env
```

Edit `backend/.env` and set the Supabase `DATABASE_URL`, provider encryption key, admin username, and a unique admin password, then start the app:

```powershell
npm run dev
```

Open `http://127.0.0.1:8081`. Runtime persistence requires Supabase PostgreSQL; the app will stop with a clear configuration error if `DATABASE_URL` is missing.

## Project structure

- `frontend/src` contains routes, screens, styles, and UI components.
- `backend/lib` contains authentication, Supabase persistence, scanner functions, provider integrations, and DPDP checks.
- `backend/server.ts` and `backend/start.ts` integrate the backend with TanStack Start.
- `frontend/public` contains static assets and branding.

The admin portal is `/DPDP_admin`. Sign-up/login, profile correction, password changes, account export/deletion, plan quotas, and promo-code redemption are available. Google sign-in requires OAuth credentials in `backend/.env`; paid checkout is not connected. Promo codes grant a temporary scan-plan entitlement.

Set `DATABASE_URL` in `backend/.env` to the project's Supabase PostgreSQL Session Pooler connection string. On startup, the backend applies the versioned SQL migrations in `supabase/migrations/`. User accounts, sessions, provider settings, promo records, scan usage, scan history, and full scan reports are stored in Supabase. Browser storage is not used for app data; a one-time migration moves old device-only scan history into the signed-in account. The Supabase publishable/anon key is not used by this server-side database connection, and a service-role/database credential must never be placed in frontend code or committed. An older SQLite import script remains only for transferring legacy local account data into an empty Supabase project.

For a tunnel demo, keep the Node app running on the host laptop and forward the tunnel to `http://127.0.0.1:8081`. Set `COOKIE_SECURE=true` in `backend/.env` when users access it through HTTPS. The app requires Supabase PostgreSQL and a persistent Node host; it is not a Cloudflare Workers/Pages app.

Cookie preferences are available in the bottom notice and `/cookies`; the choice is stored in Supabase. The app currently loads no analytics or advertising scripts. Essential authentication and OAuth cookies remain enabled for account security.

## Privacy and deployment

`frontend/.env` contains public `VITE_OPERATOR_NAME` and `VITE_PRIVACY_CONTACT_EMAIL` values embedded in the frontend. Replace those placeholders before sharing the site. Never use `VITE_` variables for API secrets; keep them in `backend/.env` or the server's secret manager.

Review `docs/DATA_INVENTORY.md` and `docs/DPDP_READINESS.md`. Configure actual provider/host retention, backups, access, incident response, and privacy contact details. Obtain qualified legal and security review before claiming DPDP compliance.
