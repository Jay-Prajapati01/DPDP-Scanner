# DPDP readiness and production gate

ClearData is a website assessment tool. Its scanner output is informational and is not a legal certification. The app's own obligations depend on the operating entity, actual infrastructure, purposes, and data subjects. This checklist is an implementation handoff, not legal advice.

## Implemented in this preview

- A linked privacy notice identifies app data categories, purposes, recipients, local history retention, deletion controls, and known limits.
- Provider/model preferences and scan history are kept in browser local storage; entered keys are excluded from saved settings. Background scan jobs hold keys and temporary scan/report data in server process memory for refresh recovery, up to 24 hours after completion; this is not durable across restarts or shared across instances.
- The scanner displays provider data-flow information and requires an acknowledgement before scanning.
- History is bounded to 50 entries and 30 days; a control clears saved settings, history, and current-tab provider keys.
- Findings are described as automated observations, not compliance advice or certification.
- Local account flows support sign-up, sign-in, profile correction, password changes, account-data export, and account deletion. Passwords are salted scrypt hashes; opaque session tokens are stored hashed and sent in HttpOnly cookies.
- An admin-only `/DPDP_admin` route can create, disable, and review time-limited Starter/Pro plan promo codes. Server functions enforce admin authorization; promo redemption updates the user's account plan.
- Signed-in accounts are limited to 3/20/100 validated scan starts per UTC month for Free/Starter/Pro; usage timestamps are stored against the account and expire after 400 days.
- A Google OpenID Connect sign-in flow is implemented, but remains unavailable until a Google OAuth client and exact callback URL are configured.
- Server responses add basic security headers; logs omit error stacks and request/provider details; URL validation checks redirect destinations for private DNS addresses.
- Google-hosted fonts were removed to avoid an additional third-party browser request.

## Required before public launch

1. Replace `VITE_OPERATOR_NAME` and `VITE_PRIVACY_CONTACT_EMAIL` with the actual legal operator and a monitored privacy/grievance channel. Verify the complete notice with counsel.
2. Confirm and document purpose, lawful basis, data categories, subject groups, provider/host/subprocessor roles, processing locations, transfer restrictions, and deletion/backup timelines.
3. Review and contractually approve each selected scraper, AI provider, DNS resolver, and hosting provider. Configure provider training, retention, region, subprocessors, security, deletion, and breach notification terms.
4. Add a monitored rights-request case tracker for requests that cannot be handled in account settings, identity verification, deadlines, and completion evidence. Configure and verify the privacy/grievance email channel.
5. Set a documented retention schedule for host logs, backups, support records, security logs, and provider records; configure actual expiry and verified deletion.
6. Before accepting untrusted/public traffic, replace the local SQLite file with managed persistent storage if deploying multiple instances, add distributed rate limits and abuse protection, email verification and password recovery, MFA for admins, monitoring, encrypted backups and restore testing, patching, and security review. Configure server-side secret rotation. Current login throttling is username-based and database-local.
7. Establish a written incident plan with detection, containment, evidence preservation, risk assessment, escalation, required notices, contact ownership, and exercises. Confirm applicable notification duties and timelines with counsel.
8. Assess children's data, Significant Data Fiduciary designation, and any sector-specific or cross-border requirements with qualified counsel; implement age/parental or SDF controls if applicable.
9. Obtain qualified Indian privacy counsel review and a security review. Recheck commencement dates and rules before launch; no code change can establish legal compliance by itself.

## Deployment values

Set the two public `VITE_` notice values at build time. Set API keys, `DPDP_ADMIN_USERNAME`, and `DPDP_ADMIN_PASSWORD` only as server environment secrets. Change the bootstrap admin password on first login. Set `COOKIE_SECURE=true` when served over HTTPS, including through a secure tunnel. Google sign-in additionally needs `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and an exact registered `GOOGLE_REDIRECT_URI`. Confirm environment values are not exposed in build artifacts or logs. Keep `.env`, `data/`, and SQLite backups private.
