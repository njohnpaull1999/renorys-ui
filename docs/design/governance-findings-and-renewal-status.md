# Governance findings and renewal status (28 December 2026)

Requested by the product owner on 28 December 2026. Keep the early governance alerts, but distinguish them from
the actual renewal status. CloudAventa UAT only.

## 1. The problem

My Tasks → Access Reviews put every workspace that had unique permissions, guests, external sharing or newly
granted access into the **Due** state, whatever its renewal date. Home's "Access reviews due" counted the same
rows. A workspace whose renewal was months away (for example PermCheck, Project Mercury or GramaProject) therefore
looked due.

## 2. What changed

**Two independent things per workspace.**

- **Governance findings.** These are the early alerts, kept, and each finding is marked with one status:

  | Status | Meaning |
  |---|---|
  | **New** | Detected since the owners last reviewed findings or completed a renewal. |
  | **Reviewed** | Seen in a findings review or a full renewal, and unchanged since. |
  | **Authorised** | External sharing the owners confirmed, or approved when the workspace was created for external collaboration. |

  A workspace with any new finding is under **Needs attention**.
- **Renewal status.** It comes from the renewal date and the lifecycle policy only:

  | Status | Badge colour | Rule |
  |---|---|---|
  | **Overdue** | Red | The renewal date has passed (the lifecycle's Renewal Overdue). |
  | **Due** | Amber | The renewal task is open (the policy's first notice reached), a classification change requires renewal now, or the workspace is flagged Certification Due. |
  | **Upcoming** | Blue | Due within the 30-day Needs certification window, but the task isn't open yet. |
  | **Certified** | Green | Renewed in full, and none of the above applies. |
  | **Not due** | Grey | Never certified yet, or not scheduled, and none of the above applies. |

  The badge colours are the same in all four themes, and the status is always written out.

**The Access Reviews list.**
- Filters: All, Needs attention, Due or overdue (the default), Upcoming, Due, Overdue, Certified, Not due.
- The five renewal statuses add up to All. Needs attention overlaps them.
- Columns: Workspace, Classification, Governance findings, Renewal date, Renewal status, Last review, actions.

**Mark findings reviewed.** Only a Business Owner or reviewer can do this.
- `POST /governance/access-reviews/{id}/findings-review` records what they have seen: unique-permission items,
  guests and the sharing setting, by whom and when. It is audited as "reviewed the governance findings of".
- It does **not** move the renewal date, change the renewal status, release a lock or write an access review. It is
  not a certification.
- Full certification remains Review & Renew (`workspace_renewal_service.complete`). A completed renewal also records
  the findings baseline, so it counts as a review.
- Stored as JSON records of kind `governance-findings-review`. No migration.

**Escalation and locking are unchanged.** They follow the lifecycle's overdue state in
`workspace_renewal_service.tick`; findings were never an input and still aren't.

**Counters reconcile.** Each Home figure counts exactly the rows of the filter it opens, over the rows the person
sees there:
- **Access reviews due** (`m-renewals`) opens "Due or overdue".
- **New governance findings to review** (`m-findings`, new) opens "Needs attention".

The My Tasks badge (`m-reviews`) still counts the person's own renewal work plus the guest renewals they sponsor.
Findings no longer inflate it.

**Certifications page.** "Upcoming" is now a separate state there too, under the same rule. Its renewal-based tab is
renamed "Renewal required", so that "Needs attention" means new findings everywhere.

**Workspaces renewed before this change.** They have no recorded baseline. For them, items in the latest scan count
as reviewed when that scan finished before the last full renewal, and as new otherwise. Access granted after the
last renewal is new.

## 3. Not changed

- The lifecycle policies and the Workspace Renewal & Recertification process: still one certification process.
- Information Barriers, approvals, locks and the renewal notices.

## 4. Code

- `services/api/app/services/governance_findings_service.py`
- `governance_service.access_reviews` and `certifications`
- `home_service`
- `components/shared/governance/access-reviews-page.tsx`
- `components/shared/governance/certifications-page.tsx`
- `components/dashboard/renorisx-home.tsx`

Tests:
- `services/api/tests/test_governance_findings.py`
- `e2e/tests/renewal-findings.spec.ts`
