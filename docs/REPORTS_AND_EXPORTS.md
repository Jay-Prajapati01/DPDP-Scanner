# Scan reports, exports, and remediation checklist

## User-facing behavior

The `/reports` page opens the user's most recent saved scan (or a scan selected from the URL/query or dropdown). It groups every criterion into Pass, Fail, Partial, and N/A, and shows the criterion, reference, observed evidence, and suggested remediation. It separately lists coverage gaps and matters a public-page scan cannot establish. Those unknowns are clearly described as unverified, not as proven violations.

Users can choose PDF, Markdown, plain text, or Word (`.docx`). A generated report includes scan scope and timestamps, the counts and score, all criteria and evidence, unknowns/limitations, and the remediation checklist. It explicitly says the result is an automated public-evidence assessment and not legal advice, an audit, or a compliance certification. Score is an evidence signal and not a legal readiness guarantee.

Checklist updates are saved to Supabase as the user checks items. Each action shows why it was raised and a suggested solution. `/saved-reports` is a separate library page for the user's complete saved export history, with search, format filters, scan links and repeat downloads. A browser download is created only on an explicit user action; the browser is not used as persistent report storage.

## Storage and access control

- `scan_checklists` stores checklist JSON and its last update time, keyed to the scan and the owning account.
- `scan_reports` stores the exported file bytes, format, filename, MIME type, report snapshot, checklist snapshot, score/count metadata, owner, scan ID, and generation timestamp.
- Both tables reference the owning user/scan with cascading deletion. RLS is enabled and direct `anon`/`authenticated` table access is revoked. The trusted server checks the session and scan ownership on read and write.
- Clearing a scan deletes linked checklists and exported reports through the scan foreign key; account deletion cascades all three data sets. Purge of expired scan history also cascades them.
- Export history is limited to the latest 100 rows returned by the app. Database-level time retention follows scan history: 365 days, with deletion sooner when the user clears scan history or deletes the account.
- No checklist or generated report is persisted in browser storage. No `localStorage` is used for report history.

## Deployment

Apply `supabase/migrations/20261201000400_scan_reports_and_checklists.sql` to the configured Supabase PostgreSQL project before deploying this version. The migration is intentionally not applied automatically by the application. Then deploy the backend and frontend together so the `/reports` route and report server functions are available. PDF and Word generation are backend dependencies (`pdfkit`, `docx`).

## Important limitations

Public pages cannot prove internal governance, lawful basis, records, operational security, incident response, actual audience/age, Significant Data Fiduciary designation, vendor contract terms, or vendor-side deletion. Some evidence checks can miss dynamic behavior, inaccessible pages, or controls behind authentication. Review unknowns manually and validate findings with the operator and qualified counsel. Checking a checklist item records the user's progress; it is not an independent verification that the fix is effective.
