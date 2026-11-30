# DPDP readiness and production gate

QuickDPDP is a website assessment tool. Its scanner output is informational and is not a legal certification. The app's own obligations depend on the operating entity, actual infrastructure, purposes, and data subjects. This checklist is an implementation handoff, not legal advice.

## Implemented in this preview

- A linked privacy notice identifies app data categories, purposes, recipients, Supabase scan-history storage, deletion controls, and known limits.
- Accounts, sessions, provider/model preferences, encrypted API keys, scan usage, scan history, and full reports are stored in Supabase. The backend requires `DATABASE_URL` and does not fall back to local SQLite. The server decrypts keys only for provider calls; the browser receives connection status, never key values. Keep `PROVIDER_SETTINGS_ENCRYPTION_KEY` stable and backed up.
- The scanner displays provider data-flow information and requires an acknowledgement before scanning.
- Sign-up, Google sign-in and scan-start acknowledgements are validated by server functions and recorded with a notice version in the security-event log. These are evidence of notice display/acknowledgement, not a blanket legal basis for processing.
- Security event records cover account creation/login/logout, privacy-notice acknowledgement, provider-setting changes and scan starts; account-linked events are included in the user's JSON export and are detached on account deletion. Event rows expire after 365 days.
- Scan reports, monthly usage timestamps and promo-redemption records are automatically purged after 365 days; users may delete scan reports earlier. The app purges records at startup and on a daily timer.
- Scan history is account-linked in Supabase and can be cleared from the scanner. Account provider settings can be changed or saved API keys removed from Provider settings; account deletion cascades scan history and provider settings.
- Detailed scan exports are generated at `/reports`; the separate `/saved-reports` page browses the full saved export history and lets users download files again. PDF, Markdown, text, and Word include all finding statuses, evidence, scan coverage, unknowns, suggested fixes and remediation progress. Checklist progress, generated file bytes and export history are stored in owner-checked Supabase tables, with cascading deletion and the scan-history retention period. See [REPORTS_AND_EXPORTS.md](REPORTS_AND_EXPORTS.md).
- A cookie notice offers accept, reject optional, and settings. Optional choices and a hash of a random browser lookup token are stored in Supabase for up to 365 days; only the token is in an HttpOnly cookie. No analytics/advertising scripts are installed. Essential auth/OAuth cookies remain required and are disclosed in `/cookies`.
- Separate server-loaded URLs exist for scanner, history, provider settings, account, pricing, privacy notice and terms. Account/provider loaders return persisted state before the page renders. History merges a just-finished worker snapshot while its final database write is completing.
- Discovery supplements external crawler maps with same-site links parsed from the validated homepage; zero-map results no longer automatically mean the site has no other pages.
- Legal checklists are generated from fixed checks and visible evidence, not an AI model. The scanner no longer estimates statutory penalty exposure or infers child audience/SDF status from an LLM. It labels scores as public-evidence scores and flags incomplete coverage.
- Findings are described as automated observations, not compliance advice or certification.
- Local account flows support sign-up, sign-in, profile correction, password changes, account-data export, and account deletion. Passwords are salted scrypt hashes; opaque session tokens are stored hashed and sent in HttpOnly cookies.
- An admin-only `/DPDP_admin` route can create, disable, and review time-limited Starter/Pro plan promo codes. Server functions enforce admin authorization; promo redemption updates the user's account plan.
- Signed-in accounts are limited to 3/20/100 validated scan starts per UTC month for Free/Starter/Pro; scan-use timestamps are stored against the account until account deletion.
- A Google OpenID Connect sign-in flow is implemented, but remains unavailable until a Google OAuth client and exact callback URL are configured.
- Server responses add basic security headers; logs omit error stacks and request/provider details; URL validation checks redirect destinations for private DNS addresses.
- Google-hosted fonts were removed to avoid an additional third-party browser request.

## Required before public launch

1. Confirm that the configured operator identity and contact email are legally correct and actively monitored. Verify the complete notice with counsel.
2. Confirm and document purpose, lawful basis, data categories, subject groups, provider/host/subprocessor roles, processing locations, transfer restrictions, and deletion/backup timelines.
3. Review and contractually approve each selected scraper, AI provider, DNS resolver, and hosting provider. Configure provider training, retention, region, subprocessors, security, deletion, and breach notification terms.
4. Add a monitored rights-request case tracker for requests that cannot be handled in account settings, identity verification, deadlines, and completion evidence. Configure and verify the privacy/grievance email channel.
5. Set a documented retention schedule for host logs, backups, support records, security logs, and provider records; configure actual expiry and verified deletion.
6. Before accepting untrusted/public traffic, add a distributed job queue for reliable multi-instance scans, distributed rate limits and abuse protection, email verification and password recovery, MFA for admins, monitoring, encrypted backups and restore testing, patching, and security review. Configure server-side secret rotation. Current login throttling is username-based and database-local.
7. Exercise the written response steps in `docs/INCIDENT_RESPONSE.md`, assign a response owner, confirm breach-notification duties/timelines with counsel and verify provider escalation contacts.
8. Assess children's data, Significant Data Fiduciary designation, and any sector-specific or cross-border requirements with qualified counsel; implement age/parental or SDF controls if applicable.
9. Obtain qualified Indian privacy counsel review and a security review. Recheck commencement dates and rules before launch; no code change can establish legal compliance by itself.

## Deployment values

Set the two public `VITE_` notice values at build time. Set the Supabase PostgreSQL `DATABASE_URL`, provider encryption key, API keys, `DPDP_ADMIN_USERNAME`, and `DPDP_ADMIN_PASSWORD` only as server environment secrets. Change the bootstrap admin password on first login. Set `COOKIE_SECURE=true` when served over HTTPS, including through a secure tunnel. Google sign-in additionally needs `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and an exact registered `GOOGLE_REDIRECT_URI`. Confirm environment values are not exposed in build artifacts or logs. Keep `.env` and encrypted Supabase backups private.
