# ClearData backend

The backend package holds scanner/provider logic, account authentication, promo-code entitlements, and the local SQLite database. TanStack Start imports server functions from `lib/` and uses `server.ts` and `start.ts` for runtime integration.

Keep `backend/.env` private. It contains server-only provider and admin credentials. The account database and its backups contain personal data and must not be committed or publicly served.

Current persistence uses Node.js `node:sqlite` for a single persistent host. Use managed shared storage, migrations, backups, and restore procedures before scaling to multiple hosts.
