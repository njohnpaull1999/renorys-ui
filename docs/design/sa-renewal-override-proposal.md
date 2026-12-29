# Service Administrator renewal override — design proposal

Status: **proposal, not implemented** (28 Dec 2026). Built only after approval. UAT first; no Production.

## 1. Why

Since 28 Dec 2026 workspace renewal tasks are personal actions **only** for a valid Primary or Secondary
Business Owner. Service Administrators keep estate-wide oversight in Administration (Certifications,
Workspace oversight), but they don't get renewal tasks and they can't complete a renewal. The 26 Dec 2026
rule "an administrator cannot renew for the owners" still applies (`test_there_is_no_manual_escalation_and_an_administrator_cannot_renew_for_the_owners`).

Sometimes the Business Owners can't act in time, for example both are on long leave or a takeover is in
progress, and the organisation accepts that a Service Administrator completes the renewal under a recorded
Service Desk request. The override covers that case. It isn't a shortcut around the checks.

## 2. Principles

1. **Off by default.** Nothing changes until a Service Administrator turns it on in Settings, with a
   reason, and that change is itself audited.
2. **Same checks.** The override goes through the same `complete()` as a Business Owner, with every
   mandatory check: valid owners (or a replacement already asked), invalid people removed, classification
   confirmed or a change asked, the unique-permissions acknowledgements, the lock rules. Nothing is skipped.
3. **Named and ticketed.** Every use records a justification and a Service Desk ticket reference.
4. **Visible.** The Business Owners are told. The certification is marked as completed by override wherever
   it's shown. Administration lists every use.
5. **No personal tasks.** Service Administrators still get no renewal tasks in My Tasks. The override is
   started from Administration only.

## 3. Setting

The setting goes in **Settings → Workspace Renewal & Recertification**, the single configuration source.
It's stored in the lifecycle policy (`lifecycle_policy_service`) beside the workspace schedules. No new
store and no database migration.

| Field | Default | Meaning |
|---|---|---|
| `adminOverride.enabled` | `false` | Turns the override on. |
| `adminOverride.when` | `overdue-or-owners-unavailable` | When it may be used: (a) only once the renewal is **Overdue**, or the owner check shows no valid owner who can act; or (b) `any-time-due` from the Due date. Recommended: (a). |
| `adminOverride.ticketPattern` | empty | Optional pattern for the ticket reference (for example `^INC\d{7}$`). Empty: any non-empty reference of 3 or more characters. |
| `adminOverride.minJustification` | 20 characters | Smallest justification accepted. |
| `adminOverride.certifyFor` | `full` | The period it certifies for: `full` (the classification's normal period) or `shortened` (90 days, so the owners must renew themselves next time). Recommended: `shortened`. |

Saving needs a Service Administrator and a reason, like every other lifecycle policy change. The audit entry
is "changed the renewal override setting". The Settings APIs stay restricted to Service Administrators.

## 4. Flow

1. In **Administration → Certifications** (or Workspace oversight), a workspace that qualifies shows
   **Renew on behalf of owners**. It appears only when the setting is on, the caller is a Service
   Administrator, and `when` is met. Otherwise there's no button, or it's disabled with a reason, for example
   "Override is turned off in Settings" or "Available once the renewal is overdue".
2. The renewal page opens in **override mode**. An amber banner says: "You are completing this renewal for
   the Business Owners under a Service Desk request."
3. Before anything else, the Service Administrator enters the **Service Desk ticket** and the
   **justification**. Then they review people, groups, unique permissions and classification exactly as an
   owner does. The page blocks Complete with the same reasons.
4. On **Complete**, the server re-checks the setting, the role, `when`, the ticket and the justification, then
   runs the normal `complete()`.

## 5. Audit and records

- An audit entry, "renewed on behalf of the Business Owners", with the ticket, the justification and the
  checks passed. The existing entries for the renewal, each removal and the certification are still written.
- The renewal record's `completed` block carries `override: {by, ticket, justification, at}`.
- The certification shows "Certified by Service Administrator override (ticket …)" on the Certifications
  page, in the review history and in reports.
- Both Business Owners get an email and an in-app notification naming the administrator and the ticket.
- **Administration → Renewal overrides** lists every use, with date, workspace, administrator and ticket.
  It can be exported.

## 6. Not changed

- Business Owners' renewal and its checks. The governance findings review ("Mark findings reviewed") stays
  owner-only and never certifies.
- Automatic Overdue escalation and locking. The override doesn't unlock a site that is locked in SharePoint;
  the existing unlock-with-ticket route is still the way to do that.
- No Graph permission, no tenant or Conditional Access change, no new enforcement rule.

## 7. Decisions needed

1. **When:** (a) Overdue or no valid owner able to act (recommended), or (b) any time from the Due date?
2. **Certification period:** full, or shortened to 90 days (recommended)?
3. **Ticket format:** free text, or a pattern your Service Desk uses?
4. **Second approver:** should another Service Administrator approve each override (a four-eyes rule)?
   Not in the proposal by default.

## 8. Build estimate (after approval)

- Backend:
  - setting validation and defaults;
  - an `override` path in `complete()`, gated by role, setting and `when`;
  - an audit entry and a notification;
  - the overrides list route.
- Front end:
  - the Settings fields;
  - the Administration button with its disabled reasons;
  - the page's override mode;
  - the overrides list.
- Tests:
  - off by default (refused);
  - on (same checks still block);
  - ticket and justification required;
  - audit entry and notification written;
  - a non-Service Administrator is refused;
  - no personal task for Service Administrators;
  - all four themes.
