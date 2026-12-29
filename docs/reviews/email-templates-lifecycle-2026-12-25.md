# Email templates review: certification, ownership, locking and guest lifecycle

25 December 2026 · CloudAventa UAT · prepared for product-owner approval before any template is added.

## How templates work today

- **One template per notification kind.** Customer Branding → Email Templates lists every customer-facing kind. A Service Administrator can customise the subject and body. "Restore default" removes the customisation.
- **The wording itself is fixed.** The default subject is `{{notification.title}}` and the default body is `{{notification.message}}`. Both are written in code at the point of sending.
  - A customer can replace them with their own text, using fields such as `{{workspace.name}}`, `{{recipient.first_name}}`, `{{due_date}}` and `{{link}}`.
  - But one kind serves several situations (see "Shared kinds" below). A customised template then applies to all of them, whether or not its wording fits.
- **In UAT**, none of the templates below is customised. The 11 customised templates are all approval and access-request ones.
- **Email and the bell.** Every notice also appears in the RENORYS bell, and is emailed when email is on (UAT: on).
- **Each notice is sent once** per dedupe key (for example once per certification date).

## Existing templates and every use of them

**Configurable** below means "the customer can customise the template". The message under `{{notification.message}}` is always fixed wording.

### Workspace certification and renewal

| Template (kind) | Sent by, when | Recipients | Fixed wording (subject) |
|---|---|---|---|
| Certification due (`certification_due`) | Tenant sync: certification within its window | Business Owners **and reviewers** | "Certification of {ws} is due in N days" |
| Certification overdue (`certification_overdue`) | Tenant sync: certification date passed | Business Owners and reviewers | "Certification of {ws} is overdue" |
| Workspace renewal due (`workspace_renewal_due`) | Lifecycle pass: each pre-due notice by the classification's schedule | Business Owners | "Renew {ws} by {date}" |
| ↳ same kind, **another use** | Renewal completed with a classification change asked for | **Service Administrators** | "Classification change asked for {ws}" |
| Workspace renewal overdue (`workspace_renewal_overdue`) | Lifecycle pass: overdue reminders | Business Owners | "Your renewal of {ws} is overdue" |
| ↳ same kind, **another use** | Lifecycle pass: deadline passed (escalation; says whether it's locked) | **Workspace escalation list** (else governance admins) | "Workspace renewal overdue: {ws}" |
| ↳ same kind, **another use** | Administrator escalation (Workspace renewal and ownership → Escalate) | Valid Business Owners (else admins) | "Action needed on {ws}" |

### Invalid or missing Business Owners

| Template (kind) | Sent by, when | Recipients | Fixed wording (subject) |
|---|---|---|---|
| Business Owner no longer valid (`workspace_owner_invalid`) | Daily owner check: one owner invalid | The remaining valid owner | "Nominate a replacement Business Owner for {ws}" |
| Workspace has no valid owners (`workspace_no_valid_owners`) | Daily owner check: no valid owner. **Locks immediately.** | Service Administrators / governance admins | "No valid Business Owners: {ws}". The text says it is locked. |
| Business Owner change: awaiting (`owner_change_awaiting`) | Owner replacement nominated | Nominee or approver whose decision it is | from the change request |
| Business Owner change: decided (`owner_change_decided`) | Replacement approved, applied or rejected | Requester (and the new owner when applied) | from the change request |

### Workspace locking and unlocking

| Template (kind) | Sent by, when | Recipients |
|---|---|---|
| Workspace locked (`workspace_locked`) | **Nothing sends it.** The template exists, but the lock service only writes the audit log. | (catalogue says: Business Owners and administrators) |

- A lock for an overdue renewal is mentioned only inside the admin escalation above.
- A lock for no valid owners is mentioned only in the admin notice above.
- **Nobody is told when a workspace is unlocked.**

### Guest renewal

| Template (kind) | Sent by, when | Recipients | Fixed wording (subject) |
|---|---|---|---|
| Guest renewal due (`guest_renewal_due`) | Lifecycle pass: pre-due notices | Guest Sponsors | "Renew the guest {name} by {date}" |
| Guest renewal overdue (`guest_renewal_overdue`) | Lifecycle pass: overdue reminders | Guest Sponsors | "Renewal of the guest {name} is overdue" |
| ↳ same kind, **another use** | Deadline passed (escalation; says whether disabled) | **Guest escalation list** (else admins) | "Guest renewal overdue: {name}" |
| ↳ same kind, **another use** | Recovery period ended: account deleted, or deletion recorded | Sponsors **and** escalation list | "The guest {name} was deleted / is to be deleted" |

### Guest sponsors, disabling and deletion

All of these use **one** template, "Sponsor attention needed" (`guest_sponsor_attention`):

| Situation | Recipients | Fixed wording (subject) |
|---|---|---|
| A sponsor is no longer valid (daily check) | The other sponsor (else escalation list) | "Replace a sponsor of {name}" |
| A sponsor stepped down; a sponsor is needed | Remaining sponsors (else escalation list, else admins) | "{name} needs a sponsor" |
| Sponsors changed (nomination completed) | Requester, new and old sponsors | "Sponsors of {name} changed" |
| Sponsor asks a Business Owner to remove the guest from a workspace | That workspace's Business Owners | "Remove the guest {name} from {ws}?" |
| Sponsor asks for removal from the organisation | Escalation list (else admins) | "Remove the guest {name} from the organisation?" |
| **Account disabled** (deadline, inactivity or manual), or disablement recorded while the switch is off | Sponsors | "The guest {name} was disabled / is to be disabled" |
| Guest hasn't signed in for N days (below the disable threshold) | Sponsors (else escalation list) | "The guest {name} hasn't signed in for N days" |

- Guest Sponsor nomination awaiting and decided (`sponsor_nomination_awaiting` / `_decided`) are separate templates, used for sponsor changes.
- **Re-enabled guest** (on renewal or by an administrator): audited only. Nobody is told.

## Findings

1. **Shared kinds make customisation unreliable.**
   - `workspace_renewal_overdue` carries Business Owner reminders, the deadline escalation to administrators, and the administrators' "Action needed" message.
   - `workspace_renewal_due` also carries a classification-change request to administrators.
   - `guest_renewal_overdue` also carries the deletion notice.
   - `guest_sponsor_attention` carries seven different situations, including account disablement.
   - A customer who rewords one of these rewords all its uses.
2. **Two overlapping certification streams.**
   - "Certification due/overdue" comes from tenant sync and goes to owners **and reviewers**.
   - "Workspace renewal due/overdue" comes from the lifecycle pass and goes to Business Owners.
   - An owner can get both for the same date.
3. **"Workspace locked" is defined but never sent.** No lock or unlock email exists for Business Owners.
4. **Missing notifications** (needed by the agreed locking design):
   - workspace locked (to Business Owners, with the Service Desk instructions);
   - temporarily unlocked (period and deadline);
   - temporary unlock ending soon;
   - re-locked automatically;
   - unlocked or restored by a Service Administrator;
   - lock or unlock detected outside RENORYS (to Service Administrators);
   - re-lock or unlock failed (to Service Administrators);
   - ownership remediation started (High violation; 7 days), reminder, and "remediation period ended: locked";
   - guest account re-enabled.
5. **Behaviour that doesn't match the agreed design** (not email, listed so nothing is missed):
   - No valid owner locks immediately, with no 7-day period and no High violation.
   - A workspace with one invalid owner gets a notice but no violation.
   - The owners lock releases itself when an owner becomes valid again.
   - Renewal completion and the Certifications sign-off release a renewal lock.
6. **Recipients are mostly right**, with two exceptions:
   - administrator escalations travel on Business Owner templates;
   - reviewers receive "Certification due" even though they are not accountable for the lock.

## Proposed changes (for approval: nothing built)

**A. Use existing templates where they already fit (no new template):**
- `workspace_locked`: start sending it to the Business Owners when a workspace is locked. The body includes the Service Desk instructions from Settings.
- `workspace_no_valid_owners` and `workspace_owner_invalid`: keep. Reword the fixed message for the 7-day remediation, so it no longer says "locked" at detection.

**B. New templates, one per situation, in the existing families:**

| Family | New template | Recipients |
|---|---|---|
| Governance | Workspace temporarily unlocked | Business Owners (deadline, what to complete) |
| Governance | Temporary unlock ending soon | Business Owners |
| Governance | Workspace re-locked | Business Owners and Service Administrators |
| Governance | Workspace unlocked | Business Owners |
| Governance | Lock change detected outside RENORYS | Service Administrators |
| Governance | Lock or unlock failed | Service Administrators |
| Governance | Ownership remediation: deadline reminder | Valid Business Owners |
| Renewals | Workspace renewal escalated (deadline passed) | Escalation list |
| Guest management | Guest account disabled | Sponsors |
| Guest management | Guest account deleted | Sponsors and escalation list |
| Guest management | Guest account re-enabled | Sponsors |

Each of the last four is split out of a shared kind, which keeps its other uses unchanged. The administrator "Action needed" and classification-change messages would move to the new escalation template and an existing Governance kind respectively.

**C. Decide on the overlap in finding 2:** keep both streams, or stop "Certification due/overdue" going to Business Owners who already receive the renewal notices.

**D. New template fields**:
- `{{service_desk}}`: the Service Desk instructions;
- `{{unlock_until}}`: the temporary-unlock deadline;
- `{{lock_reason}}`.

They follow the existing escaping rules.

No template already customised by the customer would change. New templates start from RENORYS default wording and can be customised like the others.
