# Combined implementation plan: Workspace Renewal and Recertification, Guest User Creation and Renewal (19 December 2026)

Status: **plan for approval. Nothing is built.**

The requirements come from the Part 6 lifecycle specification, sections D4 to D14, and addendum B. Both are in
`docs/specs/RENSPACE-V1-SPECIFICATION.md`. This plan also takes in the instruction of 19 December:
- renewal periods for INT, CONF, SCONF and EXT, each set independently;
- configurable email lead times, reminder counts and intervals;
- workspace locking that leaves existing permissions in place.

It follows the delivery sequence and gates in [lifecycle-delivery-sequence.md](lifecycle-delivery-sequence.md)
and doesn't replace them.

## 1. What already exists and is reused

| Existing | Used for |
|---|---|
| Certification records, `complete_review`, the Escalated and Changes-requested states, review scope, administrator oversight (R5) | The renewal record and its decisions. Manual recertification in Manage Workspaces is kept, and both routes follow one rule set |
| Months between certifications for each classification (Settings: INT 12, CONF 8, SCONF 4, EXT 4; 1 to 36 months; audited) | Becomes the renewal period in the policy record, with days as well as months |
| `remind_certifications`, `notification_service.notify` (de-duplicated, retried), Graph `sendMail` | Becomes the reminder schedule (count, interval, lead time) |
| My Tasks (three tabs; each item listed once), counters | Renewal, remediation and guest renewal tasks in the existing tabs. No new tab |
| Access view, group view (AD groups, nested groups, owners kept apart from members), Unique Permissions, sharing-link labels | Renewal stages 3 and 4 |
| Ownership change requests, delegated approver, administrator exception with justification, no self-approval | Replacing an invalid Business Owner or Guest Sponsor |
| Guest Access (`GET /me/renspace/guests`, sponsors and expiry for each workspace, `lapse_guests`) | Stays as it is: adding guests who are already approved to workspaces. The guest identity lifecycle is new and kept separate from it |
| Archive (reversible runs that are recorded) | The pattern for lock and unlock runs |

## 2. Policy model (configurable; nothing hard-coded)

One versioned, audited policy record, in Administration → Lifecycle policies (an extension of the existing
Settings page). Each renewal cycle stores the policy version it started under. **A change applies from each
workspace's or guest's next cycle**; the preview shows which cycles are affected.

### 2.1 Workspace renewal, by classification (each set independently)

| Setting | INT | CONF | SCONF | EXT | Allowed |
|---|---|---|---|---|---|
| Renewal period | 12 months | 8 months | 4 months | 4 months | 1 day to 36 months, in days or months |
| First notice before the due date (lead time) | 14 days | 14 days | 14 days | 14 days | 1 hour to 90 days, and shorter than the period |
| Number of notices | 2 | 2 | 2 | 2 | 1 to 10 |
| Interval between notices | 7 days | 7 days | 7 days | 7 days | 1 hour to 30 days |
| Grace period after the due date | 0 days | 0 days | 0 days | 0 days | 0 to 90 days |
| Overdue reminders during grace | Every 7 days | Every 7 days | Every 7 days | Every 7 days | Count and interval, as above |
| Escalation recipients | Workspace administrators | as INT | as INT | as INT | Named people or groups |
| Action at the deadline | **Record only** (off) | Record only | Record only | Record only | Record only / Lock (needs G7 and your approval) |

The EXT default of 4 months is today's certification setting. The specification gives no EXT value, so please
confirm it (decision P2).

A workspace type can override its classification's period where required, for example a stricter period for
Teams. There are no overrides unless you add them.

### 2.2 Guest renewal

| Setting | Default | Allowed |
|---|---|---|
| Guest renewal period | 120 days | 1 day to 365 days |
| Strictest-workspace cap (optional) | Off | When on, a guest's period is capped by the shortest renewal period among the workspaces they can reach, for example SCONF |
| Notices, interval, lead time, grace | 2 notices, 7 days apart, first 14 days before, no grace | As in 2.1 |
| Sponsors | Primary and secondary required | A second sponsor can be made optional |
| Action at the deadline | **Record only** (off) | Record only / Disable account (needs G6 and your approval) |
| Protected guests | None | Named guests are never disabled automatically |

### 2.3 Timing validation (on save)

- The first notice must fall inside the period: lead time < period.
- All notices must fit before the due date: (count − 1) × interval ≤ lead time.
- A new cycle may not start before the previous one has finished.
- The page shows the resulting timeline, for example "Notices on day 351 and day 358; due on day 365; locked on
  day 365 + grace".

### 2.4 UAT testing

Periods can be as short as 1 day, and intervals and lead times as short as 1 hour, so a full cycle can run in
an afternoon. A dry-run preview lists before anything runs:
- workspaces and guests coming due;
- invalid owners and sponsors;
- every notice that would be sent;
- every lock or disablement that would happen.

## 3. Workspace renewal and recertification

**Lifecycle states**, kept apart from governance status and ownership health:
Active → Renewal Due → Renewal Pending (started, saved) → Renewal Overdue → Lock Pending → Locked → Unlock Pending
→ Active. Enforcement Failed is a separate state.

**Scheduling.** Each governed workspace (created through RENORYS, or registered with governance enabled) gets a
due date from its classification's period, counted from its last completed renewal or from its creation.
Registered-only workspaces are scheduled only if their policy says so. A new indexed date column (migration, decision P1) lets
a daily pass find what is coming due without reading 15,000 records.

**Guided recertification** (addendum B), opened from the email link or from My Tasks; progress is saved and can be
resumed:

| Stage | What the Business Owner does | Built on |
|---|---|---|
| 1. Overview | Sees name, type, URL, division, classification and label, geography, owners, technical ownership status, members, visitors and externals, last activity, storage, last renewal, next due date, policy. "Unavailable" is shown apart from zero | The workspace record and the existing reads |
| 2. Business Owners | Confirms the primary and secondary owners | Ownership card |
| 3. Invalid owners | Replaces an owner who is disabled, deleted or ineligible, through an ownership change request. Renewal can't complete until this is done | Owner validity check (L2) and ownership change requests |
| 4. Membership and permissions | Decides retain or remove for each person and group. Groups expand in place. For a shared AD group, the decision is "ask the group's owner", never a removal | The existing review dialog, the Access view and Unique Permissions |
| 5. Guests and external access | Decides retain or remove for each guest; sharing links shown as links | Guest Access and sharing-link labels |
| 6. Classification and metadata | Confirms or changes them. A downgrade goes through the existing approval | Existing classification controls |
| 7. Review and submit | Sees a summary, then submits | `complete_review` records the reviewer, decisions, date, policy version and next due date |

On completion, the task closes and the remaining reminders for that cycle are cancelled. Duplicate reminders are
already prevented by de-duplication.

**Notifications.** Both Business Owners get one message per notice (one per person, even if a person is on
several roles). Each message carries:
- the deadline;
- the action required;
- what happens if the workspace isn't renewed;
- a direct link to the task.

The link carries no token. The task's authorisation is checked again when it opens. Escalation goes to the
policy's recipients once the workspace is overdue. Until a sender mailbox is approved (G3), notices are recorded
in RENORYS and shown in-app, not emailed.

### 3.1 Locking without removing permissions (Phase 5; needs G7 and your approval)

| Surface | Lock | Permissions | Unlock |
|---|---|---|---|
| SharePoint site (group-connected or standalone) | Site lock state **NoAccess**, set through the SharePoint admin endpoint. Option: **ReadOnly** as a softer lock | **Untouched**: groups, members, unique permissions and sharing links stay as they are. Content, retention and legal holds are kept | Lock state set back to Unlocked. Nothing needs restoring, because nothing was removed |
| Microsoft Team | The Team is archived (read-only) | Membership untouched | The Team is unarchived |
| What a lock can't stop | Team chats and channel messages stay readable to members while archived. The group mailbox, Planner and Loop are not blocked | — | — |

Because of the last row, a locked Team is reported as **"SharePoint locked; Team read-only"**, never as fully
locked.

Before unlocking, RENORYS checks:
- that owners are valid now;
- that Information Barriers and labels are satisfied.

Unlocking never widens access, because nothing was taken away. Anything revoked during renewal stays revoked.

**To be proven first, on a disposable site (G7):**
- that the existing app-only `Sites.FullControl.All` may set the lock state through the admin endpoint;
- what NoAccess does to site administrators and to RENORYS's own reads;
- whether archiving a Team needs `TeamSettings.ReadWrite.All`, which would be a new permission.

The tenant-wide "no access redirect" setting is not changed.

## 4. Guest user creation and renewal

**Guest identity record** (new). It is separate from workspace guest access, and holds:
- name and email;
- organisation;
- justification;
- primary and secondary sponsors;
- invitation state;
- Entra state;
- created, last renewed and next due dates;
- policy version.

Existing directory guests are enrolled only when an administrator brings them into scope, never just because they
appear in a workspace.

**Creation** (Phase 4; needs G5, User.Invite.All):
- one request for many guests, entered as rows, as pasted addresses or from a CSV;
- one sponsor pair for all, with overrides for individual guests;
- inline checks: domain allowed or blocked, duplicates, an existing guest account found;
- one approval;
- a result for each guest.

Creating a guest **never** grants workspace access. Workspace access remains the existing Guest Access request.

**My Guest Users:** what a sponsor sees, for the guests they sponsor:
- status;
- invitation state;
- last sign-in;
- renewal dates;
- governed workspaces;
- pending actions.

Placement: a view inside the existing Guest Access page, not a new navigation entry (decision P6).

**Guest renewal** in four stages:
1. overview;
2. sponsor review, where an invalid sponsor must be replaced;
3. access review across the governed workspaces, with access outside RENORYS shown as "outside RENORYS's
   inventory";
4. confirmation: renew, remove access to a workspace, ask for a new sponsor, ask for disablement, "no longer my
   responsibility", or remind me later within the policy.

Renewing sets the next due date and records the review.

**Disablement and re-enablement** (Phase 4; needs G6, User.EnableDisableAccount.All, and optionally
User.RevokeSessions.All). Off by default. Before acting, RENORYS:
- checks that the account is a guest, in scope and not protected;
- rechecks that the guest hasn't been renewed in the meantime;
- shows that the effect is tenant-wide.

Disabling never deletes the account. Re-enabling finds the existing identity first and needs approval. Access that
was removed earlier is not restored automatically.

**Sponsors.** These are kept in RENORYS. Writing them to Entra ID's own sponsor field needs User.ReadWrite.All,
which isn't proposed (decision P7).

## 5. Shared pieces

- **Scheduler (G4).** UAT runs with minimum replicas 0, so background work runs only while the app is awake.
  Reminders, escalations and enforcement deadlines need a **scheduled Container Apps job** (for example, hourly),
  which is an infrastructure change and needs your approval. Until then, timings are honoured whenever the app
  next wakes, and the product says so.
- **Owner and sponsor validity (L2).** Directory delta queries, reconciled daily. An account that is disabled,
  deleted or no longer eligible flags every workspace or guest it is responsible for, raises a remediation task
  and notifies the other owner or sponsor. Detection runs on the next scheduled pass, not instantly.
- **My Tasks.** New task types fit into the existing tabs:
  - renewal and remediation tasks go under **Access Reviews**;
  - approvals (unlock, guest creation, re-enablement) under **Approvals**;
  - the person's own requests under **My Requests**.

  Each tab gets type, status, due-date and priority filters, and the counters stay consistent.
- **Governance dashboard.** Counts that open the matching list: workspaces due, overdue or locked; invalid
  owners; orphaned workspaces; guests due; invalid sponsors; disabled guests; failed enforcement; pending
  remediation.
- **Scale.** Indexed due dates, incremental passes, batched and throttling-aware Graph calls, operations that are
  safe to repeat, and protection against duplicate emails and actions. No tenant-wide scan when a page loads.

## 6. Delivery sequence and gates

| Step | Content | Gate (your approval) | Changes in Microsoft 365 |
|---|---|---|---|
| 1. Foundation | Policy record (2.1–2.4) with dry run; owner and sponsor validity monitoring; remediation tasks; migration for due-date columns and indexes; administrator counters read from pre-computed figures | G1 (scope), G2 (migrations 0026, 0027 and the new one, UAT) | None (records only) |
| 2. Workspace renewal | Scheduling, the seven-stage guided recertification, notices recorded in-app, My Tasks and links | — | Only what a reviewer approves, through the existing revoke routes |
| 3. Email and scheduler | Real email from an approved mailbox; scheduled job | G3 (mailbox, Mail.Send scoped to it), G4 (scheduled job) | Email only |
| 4. Guest inventory and renewal | Guest identity record, My Guest Users, sponsor checks, guest renewal (record only) | — | None |
| 5. Guest creation | Bulk invitations | G5 (User.Invite.All) | Guest accounts created on approval |
| 6. Enforcement | Workspace lock and unlock; guest disable and re-enable. Each is off by default and switched on per policy | G6, G7, and a separate decision to switch each one on | Lock state, Team archive, account enabled flag |

Steps 1 and 2 need no new permission. Rough effort: step 1, 4 to 6 days; step 2, 6 to 8 days; step 4, 4 to 5 days;
steps 3, 5 and 6, 2 to 4 days each once their gate is approved. Each step is tested in both themes, deployed
image-only to UAT and reported before the next one starts.

## 7. Decisions for the product owner

| # | Decision | Recommendation |
|---|---|---|
| P1 | Approve steps 1 and 2 (G1) and migrations 0026, 0027 and the new one on UAT (G2) | Approve |
| P2 | EXT default renewal period | 4 months (today's setting) |
| P3 | Whether a policy change affects a renewal cycle already running | From each workspace's or guest's next cycle. A cycle in progress keeps its due date and notices; the preview lists what changes when |
| P4 | What happens at the deadline while enforcement is unapproved | Record and escalate only (status Renewal Overdue) |
| P5 | Lock type when approved: NoAccess or ReadOnly | NoAccess for SCONF and CONF; ReadOnly for INT and EXT. Configurable |
| P6 | My Guest Users placement | Inside the Guest Access page |
| P7 | Sponsors held in RENORYS only, or also in Entra ID (needs User.ReadWrite.All) | RENORYS only |
| P8 | Guest period capped by the strictest workspace classification | Off at first |
| P9 | Scheduled Container Apps job for UAT (G4) | Approve, so that reminders don't depend on someone using the app |
