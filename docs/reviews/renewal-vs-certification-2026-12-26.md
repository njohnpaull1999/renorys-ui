# Workspace Renewal vs Certification: review (26 Dec 2026)

**Approved and implemented on 26 Dec 2026** (specification Part 10). The product owner decided there is no separate "Changes requested" outcome: outstanding issues are resolved within the renewal, which stays outstanding until then. The investigation below is kept as written.

## How they work today

| | Workspace renewal ("Review & Renew") | Certification ("Review & Certify") |
|---|---|---|
| Code | `workspace_renewal_service.complete` | `governance_service.complete_review` (Certifications page) |
| Who | Business Owners (or workspace reviewers) | Business Owners, workspace reviewers; a governance administrator for an escalated review |
| Business Owner validity | Checked: invalid owners must be replaced; minimum number of owners for the classification | Not checked |
| Membership | Owners, Members and Visitors read live; invalid people **must** be removed; others kept or removed | Per-category confirm/acknowledge decisions; nothing removed by the page |
| Permissions | Mandatory review categories confirmed automatically on completion; the permission-scan sign-off block applies (through the shared sign-off) | Per-category decisions; the same permission-scan sign-off block applies |
| Classification | Must be confirmed, or a change requested (governed change request) | Not asked |
| Outcomes | Completed (removals recorded) | No changes needed / Access removed / Changes requested / Escalated |
| Reminders | "Remind me later" (one interval, never past the due date) | None |
| At the deadline | Escalation; lock where the classification's policy says "lock"; completing releases the renewal lock | Can't certify a workspace locked for an overdue renewal |
| Emails | Workspace renewal due / overdue to Business Owners; escalation to administrators | Certification due / overdue to **reviewers who aren't Business Owners** only (since 25 Dec) |

## Answers

1. **Functional differences.** Renewal is a superset. It runs the certification sign-off itself (`complete_review(..., renewal=True)`, the same review record) and adds owner validity, removal of invalid people, classification confirmation, snooze, escalation and locking. Certification adds only the non-clean outcomes ("Changes requested", "Escalated" to a governance administrator) and explicit per-category decisions. The permission-scan sign-off block already applies to both.
2. **Same dates and policies.** Yes. Both use the same `workspace.certification_due` and the same next-due rule (`next_certification_due`: the classification's period in the lifecycle policy). A classification change that makes certification due at once affects both.
3. **Can completing one leave the other outstanding?**
   - Completing the renewal completes the certification (same record, new due date).
   - A clean certification on the Certifications page also moves the date, so the renewal cycle ends too. It skips the renewal's owner-validity, invalid-member and classification checks. This is a loophole, not a feature.
   - A non-clean certification (Changes requested / Escalated) leaves both outstanding.
   - A workspace locked for an overdue renewal can only be renewed.
4. **Standalone certification scenarios that need their own emails.** None found in practice.
   - The certification emails now go only to workspace *reviewers* who aren't Business Owners. Reviewers exist only in the in-memory demo data: the database doesn't store them and nothing in the product assigns them. In UAT and Production these two emails are never sent.
   - Escalated reviews are a step within the same review, handled by administrators. They don't need a separate due/overdue notice.
   - Agent, Power Platform and AI certifications are separate features and don't use these templates.
5. **Consolidation without losing function.** Yes, as below.

## Recommendation (needs approval before any change)

One **Workspace Renewal & Recertification** process, with Review & Renew as the single place to complete it:

1. **Emails.** Retire "Certification due" and "Certification overdue". Rename the renewal templates "Workspace renewal & recertification due / overdue" (and the escalation to match). Leave existing template customisations untouched: the renamed templates keep their content and branding.
2. **Terminology.** Use "Renewal & Recertification" in My Tasks, the workspace page, the Certifications page title, statuses ("Certification Due" → "Renewal due") and the reports. Dates keep their current meaning.
3. **Certifications page.** Keep it as the oversight view: tenant-wide states, history, escalations. Route the action to Review & Renew, so the owner, membership and classification checks can't be skipped.
4. **Keep** escalation to a governance administrator, offered on the renewal page as "Escalate". The permission-scan sign-off block already applies to renewal, so nothing is lost.
5. **No data change.** The review records, dates and lifecycle policy stay as they are, so there's no migration.

Open decision: should a "Changes requested" outcome remain? Today it records that a renewal needs follow-up without signing off. The renewal page could offer it alongside Complete.
