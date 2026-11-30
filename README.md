# ClearData

ClearData scans public websites for visible privacy and consent signals relevant to India’s DPDP Act. Its automated findings are informational, not legal advice or a compliance certification.

## Run locally

Requires Node.js 22.13 or newer. From the project root:

```powershell
npm run install:apps
Copy-Item frontend/.env.example frontend/.env
Copy-Item backend/.env.example backend/.env
```

Edit `backend/.env` to set the admin username and a unique password, then start the app:

```powershell
npm run dev
```

Open `http://127.0.0.1:8081`. The SQLite database is stored in `backend/data/cleardata.sqlite` and is ignored by Git.

## Project structure

- `frontend/src` contains routes, screens, styles, and UI components.
- `backend/lib` contains authentication, SQLite persistence, scanner functions, provider integrations, and DPDP checks.
- `backend/server.ts` and `backend/start.ts` integrate the backend with TanStack Start.
- `frontend/public` contains static assets and branding.

The admin portal is `/DPDP_admin`. Sign-up/login, profile correction, password changes, account export/deletion, plan quotas, and promo-code redemption are available. Google sign-in requires OAuth credentials in `backend/.env`; paid checkout is not connected. Promo codes grant a temporary scan-plan entitlement.

For a tunnel demo, keep the Node app running on the host laptop and forward the tunnel to `http://127.0.0.1:8081`. Set `COOKIE_SECURE=true` in `backend/.env` when users access it through HTTPS. The app uses Node's built-in SQLite and must run on a persistent Node host; it is not a Cloudflare Workers/Pages app.

## Privacy and deployment

`frontend/.env` contains public `VITE_OPERATOR_NAME` and `VITE_PRIVACY_CONTACT_EMAIL` values embedded in the frontend. Replace those placeholders before sharing the site. Never use `VITE_` variables for API secrets; keep them in `backend/.env` or the server's secret manager.

Review `docs/DATA_INVENTORY.md` and `docs/DPDP_READINESS.md`. Configure actual provider/host retention, backups, access, incident response, and privacy contact details. Obtain qualified legal and security review before claiming DPDP compliance.
