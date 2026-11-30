# ClearData personal-data incident runbook

**Owner:** the ClearData operator. **Applies to:** the local preview and its Supabase, Cloudflare Tunnel, scraper and AI-provider accounts. This is a response procedure, not evidence that monitoring or notifications are already configured.

## On detection

1. Record when and how the issue was detected, affected systems, suspected start time, who is responding, and a private incident reference. Do not place passwords, API keys, page contents or user identifiers in public tickets or chat.
2. Contain access: stop the affected scan/service, revoke exposed provider/OAuth/database credentials, disable compromised accounts or sessions, and restrict database or tunnel access. Preserve relevant host, Supabase and provider logs before they expire; record who accessed evidence.
3. Determine what personal data was involved, whose data it was, whether it was accessed, altered, lost or disclosed, likely impact, provider/subprocessor involvement, and whether the issue is continuing. Ask each affected provider to preserve evidence and confirm containment.
4. Restore safely: patch the cause, rotate secrets, invalidate sessions where appropriate, verify database permissions and backups, and monitor for recurrence. Record each decision and completion time.

## Notifications and follow-up

- Contact the privacy/grievance email in the published notice and assign one response owner. Notify affected Data Principals without delay and notify the Data Protection Board without delay, followed by the detailed update within 72 hours, where required by Rule 7 and applicable commencement/scope. Counsel should confirm the current legal trigger, required content and delivery method for the incident.
- Maintain a record of facts, affected data, likely consequences, containment, notices, delivery attempts and remediation. Respond to follow-up requests and provide the Board's requested information within the applicable period.
- Do not wait for perfect certainty before escalating a credible incident. Preserve the timeline and document what is unknown.
- Within 10 business days, review root cause, controls, vendor terms, retention and training; assign dated corrective actions and test the fix.

## Before public launch

- Configure a monitored contact channel and on-call owner.
- Set host/database/provider log access and retention; test that required audit records can be retrieved.
- Confirm provider breach-notification contacts and contractual timelines.
- Test encrypted backup restoration and secret rotation.
- Rehearse a credential exposure and a data disclosure scenario; record actions and gaps.
- Keep the current DPDP Act/Rules commencement notification and legal escalation contact available to the incident owner.
