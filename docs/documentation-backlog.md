# Documentation backlog

Behaviour decided and delivered that the future guides must describe. Each item names
its guide, what to say, and where the behaviour lives. Newest decisions first. When a
guide is written, move the item into it and delete it here.

Guides:
- **User Guide (UG)**: requesters, Business Owners, sponsors and reviewers.
- **Workspace Administrator Guide (WAG)**: workspace operations.
- **Service Administrator Guide (SAG)**: central configuration.

## 2026-12-24 · One person per browser window; place kept across sign-in; archive journey (UG, WAG)

- **Each window is one person.** Signing in or out in another window never changes who this window is. If
  this window's sign-in disappears, another account signs in here, or the service refuses a request as
  not this window's person, the window stops and asks: *Continue as <name>* (same person; the page carries
  on) or *Sign in again* (starts over; nothing of the previous page is kept). Sign-out signs out only this
  window's account.
- **A full-page sign-in returns to the same place** (page, section, workspace, library, folder, ticked
  files) when the same person comes back within 30 minutes; otherwise it starts on Home.
- **Archiving files:** the same files can't be sent twice while a job is running ("already being
  archived"). After a job, *View archived files* opens Archived items on that workspace.
- **Demonstration Mode** is labelled "Simulated" on every archive, reactivation and restore screen.

## 2026-12-24 · Owner and sponsor validity in the reports (SAG, WAG)

- **States, for each person:** Valid, Invalid, Not checked (no result, or one older than 48 hours), Missing
  (no second person named). Each shows when it was checked and how: *Nomination check at submission*,
  *… at enrolment approval*, *… at request*, *… at registration*, *… at sponsor change*, *Directory
  check* (daily owner check or guest lifecycle pass) or *Directory index*.
- **Pairs:** Both valid, One invalid, One invalid · one not checked, No valid owner/sponsor, Missing owner/sponsor,
  Missing · one not checked, None named, Partly checked, Not checked. Tiles count invalid and missing; not
  checked is shown separately and never counted as either.
- A result counts only for the person named now; a replaced owner's or sponsor's result is not shown.
- New workspaces take their owners' results from the check made at submission or enrolment approval, so they
  don't wait for the daily check.
- **Refresh now:** the page follows the refresh to its end and says whether it finished, finished with warnings
  or failed.
- The report reads saved results; it never checks the directory itself. Enforcement is unchanged.
- **Instant updates (from Phase 2):** a workspace's row updates straight after it is provisioned, registered,
  locked or released, renewed, or its owners change; a RENORYS-managed guest's row after any change RENORYS
  makes to it. Storage, activity, invitations and sign-ins update only with a full refresh. The page shows
  *Report updated* (any update) and *Microsoft 365 and Entra data as at* (the last full refresh).

## 2026-12-24 · Who sees which administrative page (SAG, WAG, UG)

Behaviour on UAT from `3b0fbb2`. Enforced in the menu, on the page (a direct address shows "For
administrators only") and by the API.

| Page | Normal user | Workspaces Administrator | Service Administrator |
|---|---|---|---|
| Overview, Service Management, Users & Access, Licensing, Customer Branding, Email Templates, Terms of Use, Templates, Policies, Taxonomy, Settings, Identity & Roles, Reports, AI & Platform | No | No | Yes |
| Workspace Registration, Ownership Reconciliation, Workspace Renewal & Ownership, Access Governance | No | Yes, within the role's scope | Only if also a Workspaces Administrator |
| Audit | No | Operational history | Full history |
| All Requests | No | Yes | Yes |
| The Administration menu | Hidden when nothing in it applies | Shown | Shown |
| Environments, Agents | Only with the service assigned and switched on | Same | Same: Service Administrator status grants no service |

- **SAG:** AI & Platform is read only and for Service Administrators; Agent Governance administrators use
  the Agents pages. Some configuration (templates, workspace types, lifecycle policy, taxonomy terms,
  terms of use, feature switches) is still read by everyone's self-service screens, such as Create
  Workspace; only Service Administrators can change it.
- **WAG:** Access Governance lists the workspaces in your role's scope; a division-scoped administrator sees
  that division.
- **UG:** a person sees only the services assigned to them. Business Owners find their workspaces' access
  on My Workspaces, not Access Governance.
- Code: `hooks/use-entitlements.ts`, `components/app-shell/nav-visibility.ts`,
  `components/shared/entitlement-gate.tsx`, `services/api/app/api/routes/governance.py` (`/governance/access`),
  `services/api/app/api/routes/administration.py` (`/administration/ai-platform`).

## 2026-12-23 · Governance Reports (agreed; not built; move to the guides once delivered)

- **SAG: Administration › Reports.**
  - Two tabs, Workspace Governance and Guest User Governance, under separate report permissions (Service Administrators only at first).
  - Each tab has: summary tiles and charts that filter the table; trends from 12 months of daily counts; configurable columns; search, filters and sorting; CSV and Excel export (audited); and a details panel per row.
- **SAG: Data freshness.**
  - The "Data as at" time comes from the overnight refresh (02:00 UK by default, configurable). Manual refresh is rate-limited.
  - Locked workspaces show last-known data marked *Locked — not refreshed*.
- **SAG: Entra-only guests.**
  - Reported only.
  - Sponsors come from Entra, if recorded.
  - Workspace access is limited to workspaces RENORYS has scanned, and other access may exist.
  - No actions are offered for them.
- **SAG: Guest sign-in.**
  - The last successful sign-in comes from Microsoft Entra: it needs `AuditLog.Read.All` and Entra ID P1/P2, and may lag up to 24 hours.
  - The inactivity threshold is configurable (120 days by default).
  - *No sign-in data* is never counted as inactive.
- **SAG: Refresh schedule and limits.**
  - The time is set per tenant (02:00 by default).
  - Only one refresh runs at a time.
  - Manual refresh is limited per tenant, shared by all administrators.
  - Locked workspaces show their last successful refresh.
- **SAG: Exports.** Filtered results or the complete report, in CSV or Excel. The Excel export of the complete report includes summary and 12-month trend sheets.
- **SAG: Without sign-in data.**
  - If `AuditLog.Read.All` isn't granted or there's no Entra ID P1/P2 licence, sign-in figures show as *not available*.
  - Nothing is counted as inactive.
  - The rest of the guest report works.
- **SAG: Guest states.** *Pending invitation*, *No sign-in recorded*, *Sign-in data not available*, *Inactive* and *Active* are shown separately; only *Inactive* means a recorded sign-in older than the threshold.
- **SAG: Report filters.** The filters above the tiles apply to every tile, chart, trend, the table and filtered exports. The complete export ignores them.
- **SAG: Unique Permissions detail storage (after migration 0027).**
  - Each scan keeps only the latest complete detail per workspace: at most 500 items by default, about 1.1 KB each.
  - Scans run only when an administrator starts one.
  - Deleting a workspace doesn't yet remove its scan detail.
- **Operations: UAT migration backup and rollback.**
  - Back up with `pg_dump` of `renorys_uat` only, never a Neon branch: a branch includes Production.
  - Roll back with `alembic downgrade 0025`, or restore the dump into `renorys_uat`.
- **SAG: Unique permissions scan results (Workspace Governance).**
  - *Complete*: every item detailed.
  - *Capped*: counts exact, details held for the first 500.
  - *Failed*: the last scan failed; figures are from the previous complete scan, if any.
  - *Not scanned*: never reported as having no unique permissions.
- **SAG: Refresh off by default.** A Service Administrator turns the scheduled refresh on per tenant.
- **SAG: Refresh results (Phase 1, 2026-12-24).**
  - Each run shows *Succeeded* or *Partial*, with a note per stage that didn't finish (for example "the usage report couldn't be read; storage and activity keep their last values").
  - A partial run resumes where it stopped at the next refresh.
  - An overnight refresh more than six hours late waits for the next night, rather than running in the working day.
  - A refresh that stops responding for 30 minutes is marked failed.
- **SAG: Sign-in read window.** Each refresh re-reads the last 48 hours of sign-ins, so late-arriving ones are counted. A recorded sign-in never moves backwards.
- **SAG: Sponsor validity (RENORYS-managed guests).** Checked against RENORYS's directory index. Before the directory has been synced it shows as *not available*, never as invalid.
- **Acceptance tests:** `docs/reports/governance-reports-acceptance-tests.md`.
- **SAG: Report exports (Phase 2).**
  - The export uses the columns currently chosen.
  - CSV opens in Excel with accented names intact.
  - Values that look like formulas are prefixed with an apostrophe.
  - Every export is audited with its format, scope, filters and number of columns (no row content).
- **SAG: Administration › Reports › Workspace Governance (Phase 3).**
  - **Tiles:** total, renewal due in 30 days, overdue, invalid or missing owners, locked (in force or pending), and open policy violations.
  - **Charts:** classification, issues, renewal status and Unique Permissions scan results; overdue and owner trends; compliance rate over 12 months.
  - **Using them:** select a tile, segment or bar to narrow the table, and select it again to clear it. Choose columns (remembered in the browser). The details panel links to Workspace Renewal & Ownership and Audit.
  - **Refresh and schedule:** *Schedule* switches the overnight refresh on (off by default). *Refresh now* is limited per organisation.
  - **Guest User Governance** shows as "in preparation" until it is released.
- **SAG: Storage and activity figures** come from Microsoft's daily usage report (Reports.Read.All). Without that permission, or if the tenant conceals site names in usage reports, they stay empty and the refresh notes why.
- **SAG: Guest sign-in column.** It shows the last *successful* sign-in only, never the account's creation date. A disabled account is shown as Disabled whatever its sign-in activity.
- **Where:** specification Part 7 and addenda A and B; `docs/reports/governance-reports-proposal.md`; `docs/reports/governance-reports-migration-safety.md`.

## 2026-12-23 · Nominated-owner approval message

- **UG: Approval message for nominated Business Owners.**
  - The message says who requested the workspace, who is Primary and who is Secondary, by display name.
  - It asks the reader to approve to accept their responsibility, and says what happens next: the Secondary is asked after the Primary; the request moves on once both have approved.
  - A requester who nominated themselves reads "You requested … and nominated yourself as …".
  - Where: `workspace_service._ask_for_decision`.

## 2026-12-23 · Guest invitation emails; demonstration days

- **UG/SAG: Guest invitation email (known issue).** Microsoft's invitation email may not arrive; this also happens when inviting from Microsoft's admin centre, and is with Microsoft. The guest's account is still created. Use **Copy invitation link** (sponsor or administrator; audited) and send the link, or **Resend invitation**. Nothing else changes.
- **Demonstration guide additions:** keeping UAT responsive on demonstration days (one replica per app, set and put back by an administrator); the demonstration dataset (existing UAT workspaces, guests and documents) and what to make live on the day. Where: `docs/DEMONSTRATION-ACCEPTANCE-CHECKLIST.md`.

## 2026-12-23 · Blob Archive Demonstration Mode; demonstration checklist

- **SAG: Settings → Blob Archive mode.** Disabled, Demonstration Mode or Live Mode, changed by a Service Administrator with a reason (audited). Demonstration Mode only in testing and demonstration environments. **Reset the Blob Archive demonstration** removes the simulated jobs and files only.
- **UG/WAG: Blob Archive in Demonstration Mode.** The form says "Simulated: Demonstration Mode". The site's files are listed from SharePoint, but nothing is written to or removed from SharePoint and nothing is stored in Azure. Jobs, archived files and the rehydrate page say "Simulated". The storage is the demonstration account `renorysdemoarchive` / `renorys-demo-archive`. The permissions hold applies as live.
- **SAG: Microsoft 365 Archive Demonstration Mode** no longer shows a page banner or storage total; simulated items and dialogs still say "Simulated".
- **Demonstration guide:** `docs/DEMONSTRATION-ACCEPTANCE-CHECKLIST.md` (warm-up, modes, resets, limits, dataset).

## 2026-12-23 · Migration Demonstration Mode

- **SAG: Settings → Migration mode.** Disabled, Demonstration Mode or Live Mode, changed by a Service Administrator with a reason (audited). Demonstration Mode is offered only in testing and demonstration environments, never production; Live Mode only where the migration engine is connected. **Reset the migration demonstration** removes the simulated migrations only.
- **WAG: Migrations in Demonstration Mode.** A banner on New Migration and Migration History; each migration is labelled "Simulated" and kept apart from real history. The form's **Simulated outcome** chooses how it ends (completes, needs approval, partly succeeds, fails, blocked by policy; approval and blocked for file shares). About a minute from start to finish. File shares use the demonstration account `renorysdemofiles` (shares finance, hr-share, projects). Nothing is read or written, and the production engine is not used.
- Where: `components/shared/migration-demonstration.tsx`; `app/services/migration_mode_service.py`, `app/services/migration_demo.py`.

## 2026-12-23 · Workspace Sort menu

- **UG: My Workspaces and Manage Workspaces → Sort.**
  - The options are Newest first (the default), Oldest first, Name (A–Z), Name (Z–A) and Recently active.
  - Newest and oldest go by when the workspace came into RENORYS: the workspace request or enrolment for a RENORYS workspace, the administrator registration for an existing site, or failing both, when RENORYS first recorded it.
  - Recently active uses the last SharePoint activity RENORYS already reads in the background, which exists for RENORYS workspaces only. Others come last, newest first.
  - The order holds across Load more, search and filters, and the CSV export follows it.
  - One choice applies to both lists, in both themes, and this browser remembers it. A column-header sort on the My Workspaces table applies until the Sort menu is changed.
  - Opening a workspace from Access Reviews still shows the review list.
  - Where: `components/shared/my-workspaces/inventory.tsx` (`useWorkspaceSort`, `WorkspaceSortMenu`); the `sort` parameter of `GET /me/workspaces`.

## 2026-12-22 · Email button refinement

- **SAG: Customer Branding.** Email buttons take the brand colour automatically (RENORYS navy when none is set): compact, rounded, white text, not underlined. They are the same in previews, test emails and notifications, and in Outlook for Windows, new Outlook and Gmail. There is no separate button colour setting.

## 2026-12-22 · Approval badges and email buttons

- **UG: My Tasks badges.** Opening Approvals or pressing Refresh brings the list and every badge (Approvals tab, My Tasks, sidebar) up to date together. Changes made elsewhere also show at the next notification check (about a minute) or when you come back to the tab. A tab left open across an update should be reloaded once.
- **SAG: email buttons.** Every notification email's action (Review & Approve, View Request, View Workspace, Review & Renew, Review & Certify) is a solid button in the brand colour that Outlook for Windows, Outlook on the web and Gmail show as a button. The preview shows the same email. Custom template text is unchanged.

## 2026-12-22 · Microsoft 365 Archive & Restore Demonstration Mode

- **SAG: Settings → Microsoft 365 Archive mode.**
  - Disabled, Demonstration Mode or Live Mode. A Service Administrator changes it, with a reason of at least 10 characters; every change is audited.
  - Live Mode is offered only where the deployment already allows live archiving (`M365_ARCHIVE_ENABLED`). The setting never switches live archiving or its charges on.
  - Demonstration Mode is offered only in a designated testing or demonstration environment, never production.
  - With nothing chosen, the deployment behaves as before: Live where archiving is enabled, otherwise Disabled.
  - **Reset the archive demonstration** removes every simulated record; nothing else changes. Audited.
  - Where it lives: `archive_mode_service`, `archive_demo`; `GET`/`PUT /governance/m365-archive-mode`, `POST …/reset-demonstration`.
- **UG: Archive & Restore in Demonstration Mode.**
  - A banner says archive and restore are simulated: nothing is archived in Microsoft 365, no charges, no emails. It gives the accelerated timings and the simulated storage total.
  - Archive a site or files exactly as in Live Mode. Stages: Archiving → Recently archived → Archived; Reactivating → Active. Restore jobs and file job history are kept.
  - Simulated items are labelled "Simulated" with a simulated size. The real workspace stays Active and usable everywhere else.
  - Where it lives: `components/shared/archive-demonstration.tsx`; both Archive & Restore pages.
- **SAG: limitations to state.** Timings are accelerated. A file job interrupted by a service restart is not resumed. Site facts and sizes, and library contents, are read from Microsoft 365 (reads only) where the deployment has Graph credentials. Blob Archive and Migration have no demonstration mode.

## 2026-12-22 · Group details refresh; counts that follow decisions; email footer tagline

- **UG and WAG: Entra group details.**
  - A small Refresh icon sits beside the Owners and Members tabs (for a SharePoint group, beside the member list).
  - It reads that one group's owners and members from Microsoft 365 now: no workspace or directory scan.
  - It spins while reading and can't be pressed twice; nothing refreshes on a timer.
  - After adding or removing someone, the list and the counts show the change at once.
  - Same in the workspace and AI agent group dialogs, both themes.
  - Where it lives: `components/workspace/group-members-dialog.tsx` (Classic copy too); `group_service.with_added` and `without`.
- **UG: My Tasks counts and lists.**
  - The Approvals badge, the My Tasks tab and sidebar counts, the Home and RenSpace figures and the Approvals list all count the same items: what is waiting on your decision now.
  - A request still waiting on someone else first isn't counted, and a decided one leaves every count at once.
  - A decision made elsewhere (another approver, another window) shows within about a minute without refreshing the page, and straight away when you come back to the RENORYS tab.
  - Where it lives: `my_work_service.open_decisions`, `page_cache`, `lib/work-changed.ts` (raised by the notification bell's existing poll).
- **SAG: email footer.**
  - Every email (notifications, template previews, test emails) ends with a centred RENORYS footer: "Create. Govern. Protect." over "Sent by RENORYS | Powered by REN-IT".
  - It replaces "Sent by RENORYS on behalf of <company>".
  - The customer's header (logo, company name, header text), footer text and support contact are unchanged and sit above it.
  - Where it lives: `email_render.TAGLINE`, `SENT_BY`; the Branding page preview.

## 2026-12-21 · Nomination eligibility and exclusion list; email template fields (gap 6)

- **Service Administrator Guide:**
  - Settings → **Accounts that can't be nominated as Business Owner or Guest Sponsor**: find the account, give a reason (at least 10 characters) and choose Exclude; Remove, with a reason, restores it.
    - Use it for shared mailboxes and for service, automation and generic support accounts, which Entra ID can't tell from people.
    - It affects nominations only: membership and group access are unchanged. Existing owners and sponsors stay and are flagged for review in Administration and at renewal.
    - Every change is audited.
  - Who can never be nominated, without any list: external guests, disabled accounts, accounts not in the directory, technical ownership identities. Nothing is decided by a name.
  - Email Templates:
    - Separate templates for Guest User creation, Guest Sponsor nomination and Business Owner changes (each to decide, and its outcome).
    - New fields: `recipient.first_name`, `recipient.last_name`, `recipient.display_name`, `workspace.url`; and, where they apply, `guest.name`, `due_date` and `role`. Only the fields that apply to a notification are offered.
    - Names come from the directory; one that isn't recorded is left out.
    - The preview can show a recipient without names. A test email uses your own names.
  - Workspace renewal escalation: says the workspace is locked only when locks are carried out.
  - Approval request emails (workspace, Business Owner change, Guest User creation, Guest Sponsor nomination) open "Hello <first name>," by default; a customised template keeps its own wording.
  - Email Templates: "Insert dynamic field" puts a field where the cursor is, in the subject or the text. Workspace name and classification are filled from the request before the workspace exists, and the workspace address once it is created.
  - Administration → Templates → a template's details → **Allowed classifications**: choose which of Internal, Confidential and Strictly Confidential new workspaces of that type may use (with a reason); Restore default returns to the RENORYS list (Microsoft Teams: Internal and Confidential). External Collaboration is always External Limited. Existing workspaces keep their classification; Strictly Confidential still can't be shared externally.
- **User Guide:**
  - The people pickers for Business Owners and Guest Sponsors say why someone can't be chosen.
  - Owner fields in enrolment, Create Environment, agents and documents search the whole directory.
  - Approval notices for your own request say "Your request"; others name who asked and the role you're nominated for.
  - The classifications offered when creating a workspace are the ones your Service Administrator allows for that type.
  - Sequential approvals: a Secondary Business Owner or sponsor is told, and sees the task, only once the Primary has approved.
  - Email buttons say what they open (Review & Approve, View Request, View Workspace, Review & Renew); approving always happens in RENORYS after sign-in.

## 2026-12-21 · Testing/Demo automatic approval; approvals for every type; default Primary; editable answers; notification links

- **Service Administrator Guide:**
  - Settings → **Testing and Demonstration: approve new workspaces automatically**. Only in an environment designated for testing or demonstration (`TESTING_DEMO_ENVIRONMENT=true`), never in production. Off by default; changing it needs a reason and is audited.
    - While on, a new workspace request is approved at once and provisioned. The history and audit log say "Testing/Demo – Auto-approved"; the requester and both owners are told no action is needed; no Terms of Use acceptance is recorded.
    - Policy, naming and guest checks still apply. Requests already waiting, guest requests, access requests and owner changes are not affected.
    - It is not Override Approval, which is one administrator's justified decision on one request.
  - New emails: workspace created (name and address) and workspace creation failed. Both can be customised under Email Templates.
- **User Guide:**
  - Every workspace type needs the Primary, then the Secondary Business Owner's approval, also when the requester is the Primary.
  - You are the Primary Business Owner or Primary Guest Sponsor of what you ask for, unless you choose someone else with **Edit**. You always name a Secondary.
  - Creating a workspace: **Edit** beside an answer, or in the summary, changes it without starting again, until you submit. Name, address and policy are checked again.
  - Find people by first name, surname, full name or email. Guests can't be a Business Owner or Guest Sponsor.
  - Email and bell links open the request, task or workspace they are about, after sign-in.
  - My Tasks → Approvals appears whenever you have an approval to give, whether or not you own a workspace.

## 2026-12-21 · Terms of Use (built); email on in UAT; guest CSV template

- **Service Administrator Guide:**
  - Administration → **Terms of Use** has three tabs: **Workspace**, **Guest User** and **Acceptances**.
    - Edit the title and the formatted text. Text can include https/mailto links to intranet policies and fields: `workspace.name`, `workspace.classification`, `company.name`, `role`, `guest.name`.
    - Save a draft, preview the text as the reader sees it, then publish it as a new version with a reason (at least 10 characters). The previous version is retired.
    - **Retire** withdraws the current version. With no published version, no acceptance is asked.
    - The version history opens any earlier version read-only.
  - **Acceptances:** filter by template, person, workspace, guest or request, and version; export to CSV. Each row is kept as recorded. How long rows are kept is still to be decided.
  - Publishing asks nothing of existing Business Owners or Guest Sponsors: there is no retrospective acceptance.
  - A Service Administrator may still approve by override. The audit log then records that the nominee did not accept the terms; no acceptance is recorded for them.
  - Email: on in UAT from the `renorys-notifications` shared mailbox.
- **User Guide:**
  - When a published version applies, the following people read and accept it (tick the box, then **Accept & Approve**):
    - **Business Owners**, when approving their own nomination for a new workspace, or as an added or replacement Business Owner;
    - **Guest Sponsors**, when approving their nomination on a guest request or a sponsor change.
  - **Reject** in the card goes to the usual rejection, which asks for a reason; rejecting never needs acceptance.
  - If the terms changed while the card was open, the new version is shown to read and accept.
  - **Renewing a guest:** the sponsor acknowledges the Guest User Terms (**Acknowledge & Renew**) before the renewal is saved.
  - **Asking for guests:** "Download CSV template" next to "From a CSV file" gives a file with the columns `Email, First name, Last name, Organisation`.
    - Only Email is required.
    - Columns are read in that order.
    - The header row is ignored.

## 2026-12-20 · Customer Branding and Email Templates (built); Terms of Use override decision

- **Service Administrator Guide:**
  - Administration → **Customer Branding**: company name (blank: the deployment's customer name), logo (PNG or JPEG, up to 256 KB and 600 × 200 px; SVG refused), brand colour (must pass WCAG AA contrast with white text, 4.5:1), email header text, footer text (up to 500 characters) and support contact (email or https link). A live preview shows the email header and footer. "Restore RENORYS default" removes it all. Every email ends "Sent by RENORYS on behalf of {company}" (this replaces "Sent by Polaris Workspace Governance"). Every change is in the Administration audit with the previous and new values.
  - Administration → **Email Templates**: every customer-facing notification email is listed by family with its RENORYS default. Select one to customise its subject and text (formatting, links, fields: `notification.title`, `notification.message`, `recipient.email`, `workspace.name`, `workspace.classification`, `company.name`, `link`). Preview shows the branded email in HTML and plain text with sample values. **Send test email** goes only to your own mailbox, at most 5 an hour, and only when email is on. **Restore default** removes the customisation. RENORYS administration notices (licence, subscription) are not editable.
  - Turning email on: set `NOTIFICATION_SENDER` to the notification shared mailbox; the app can send only as that mailbox (Exchange application access policy). Notifications created while email was off are not sent later.
  - Terms of Use (when built): a Service Administrator may approve by override even when the nominee has not accepted the terms. The audit log records the override, the administrator, the justification and comments, and that the terms were not accepted by the nominee; acceptance is never recorded on their behalf.

## 2026-12-20 · Governance approval by template; sole-owner replacement; branding, email templates, Terms of Use

- **Service Administrator Guide:**
  - Settings → "Governance approval by workspace template": choose the templates (for example GADD Deal Site) that need a Governance approval after the Primary and Secondary Business Owners. A delegated Workspace Approver decides it; never the requester or a nominee who approved. A reason is required and the change is audited. It applies to new requests only. None are chosen by default.
- **User Guide:**
  - Replacing a workspace's only Business Owner needs a Secondary Business Owner nominated in the same request, so the workspace has two afterwards. The new Primary approves first, then the Secondary, and both join together.
  - A template with governance approval shows "Awaiting Governance Approval" after both owners have approved.
- **To be written once built (design proposed, `docs/design/customer-branding-email-templates-terms.md`):**
  - **Service Administrator Guide:** (Customer Branding and Email Templates: now built, see the entry above.) Terms of Use: exactly two templates, **Workspace Terms of Use** and **Guest User Terms of Use**, each edited with HTML formatting and hyperlinks (only https and mailto links; other HTML is removed), previewed, published with a reason and versioned. There are no separate terms per classification or workspace template: link to the intranet for classification requirements and company policies. Acceptance records: how long they are kept is still to be decided (revised 20 Dec 2026).
  - **User Guide:** (Terms of Use now built: see the 2026-12-21 entry.)

## 2026-12-20 · Sequential nominee approval, approval stage display, override presentation

- **User Guide:**
  - Business Owner and sponsor nominations are approved in order: the Primary first, then the Secondary. The Secondary is asked, and can act, only once the Primary has approved. Both must approve before the operation takes effect. This applies to workspace creation, Business Owner additions and replacements, guest creation, and sponsor changes. A requester who is a nominee approves in their own turn.
  - Every request shows the same approval stage (Awaiting Primary Approval, Awaiting Secondary Approval, Approved – Processing, Completed, Rejected), each approver's status with date and time, and who it is waiting for. This is the same in My Requests, Approvals, All Requests and the request details.
  - A third or later Business Owner is approved by the Primary first, then by the nominee ("Awaiting Additional Business Owner Approval").
- **Service Administrator Guide:**
  - Approve by override is available at either stage, with a mandatory justification, where the environment setting allows it. It approves every outstanding stage.
  - The administrators' audit log records who overrode the request, when, why, the stage it was waiting at, and that the approvals were recorded by override, not by the nominees.
  - All Requests shows "Approved by Override" to Service Administrators. The people involved see the normal result ("Approved", no decider named) and a neutral notification.

## 2026-12-20 · My Tasks → Approvals layout

- **User Guide:**
  - Approvals lists everything waiting for your decision in one list at the top, oldest first, each labelled with its category: Workspace Creation, Workspace Access, Workspace Enrolment, Business Owner Change, Workspace Guest Access, Guest User Creation or Guest Sponsor Change.
  - The counters "Awaiting approval" and "You can decide" count that list.
  - Completed decisions are in one table below it. Failed workspace requests appear only when there are some.

## 2026-12-20 · Nominee approval (supersedes the "independent approval" items below)

- **User Guide (requesters, Business Owners, sponsors):**
  - When you ask for a workspace, a guest, a Business Owner addition or replacement, or a change of a guest's sponsors, you are proposed as the Primary Business Owner or Primary sponsor. You may nominate someone else. The Primary and the Secondary must be two different people.
  - Both nominated people approve their nomination, in either order: you too, if you are one of them. Nothing takes effect until both have approved. Either of them may reject, with a reason.
  - Each nominee finds the request under My Tasks → Approvals and is notified in RENORYS. Email follows where the organisation has configured a sender.
  - My Requests shows who is still to approve. The requester can cancel while the request waits.
  - A change of a guest's sponsors no longer happens at once: it waits for both nominated sponsors, and the guest's page shows the pending change.
  - For a Business Owner addition, the two who approve are the person nominated and the Primary Business Owner. For a replacement, they are the successor and the remaining owner of the pair; the owner being replaced does not approve.
- **Workspace Administrator Guide:**
  - Workspace Approvers and Workspaces Administrators are not asked to approve nominations.
  - Administrator exceptions remain only for removing a Business Owner, or transferring the Primary role, when no uninvolved owner or delegated approver can decide.
- **Service Administrator Guide:**
  - A Service Administrator can approve any waiting request by override from All Requests, with a justification of at least 20 characters, where Override Approval is switched on. This covers workspace creation, guest creation, ownership changes, guest sponsor changes and workspace access requests.
  - Each override is audited ("approved by override …") and shown as "Approved by Override" in the request's stages.
  - Requests that were waiting under the earlier rules were moved onto nominee approval with their history kept (event "Approval rules updated"; the earlier stages are kept in the record).

## 2026-12-20 · Policy governance, remediation and administration (UAT decisions)

### Service Administrator Guide

- **The policy catalogue.** Service Administration → Policies lists every governance
  rule (`app.domain.policy.CATALOGUE`). For each rule it shows:
  - code, name and description;
  - severity;
  - what it applies to;
  - where it is evaluated (at request, on live workspaces, or both);
  - the remediation;
  - whether it is enabled.

  One catalogue drives both the request-time checks and the live violations. A switch
  takes effect at once for new requests and for violations shown on existing workspaces.
- **Switchable policies:** POL-001, POL-002, POL-004, GUEST, SHARE, CERT and PII.
  - Always on: POL-003 (two valid Business Owners), CTRL (required controls), and the
    request basics and records.
  - Every change is audited ("changed policy").
- **POL-003, two valid Business Owners.**
  - Applies to every workspace, every classification, Internal and External Limited
    included.
  - A missing or invalid (departed or disabled) Primary or Secondary Business Owner is a
    **High** violation, listed first.
  - It can't be switched off.
- **Optional governance questions.** AI-ready answer and file-archiving decision.
  - Listed in the catalogue apart from the rules, and never violations.
  - Editing the AI-ready answer after creation waits for the AI governance module.
- **Separation of duties.** Service Administrators configure the central rules.
  Workspace Administrators and Business Owners resolve violations but can't change the
  rules (enforced by the API: `may_configure`).
- **Roles.**
  - A Service Administrator does not automatically hold Workspace Administrator access;
    both roles can be assigned to one person.
  - The designated provider break-glass administrator keeps both.
- **Override Approval.** Available in UAT; off by default in Production. Configured under
  Settings.
- **Guest lifecycle enforcement.**
  - Automatic disablement and deletion are separate switches under Policies → Lifecycle
    policies → Carrying out in Microsoft 365. Both are **off**.
  - While a switch is off, the action is recorded as pending and nothing changes in
    Entra ID.
  - The inactivity threshold (default 120 days) and recovery period (default 30 days) are
    set there too.
- **Microsoft Graph permissions.**
  - Sign-in activity needs AuditLog.Read.All plus Entra ID P1/P2. Under separate review.
  - Disabling needs User.EnableDisableAccount.All and deleting needs User.ReadWrite.All.
    Both are deferred until controlled testing and a review of the application
    registration that UAT and Production share.
  - None is requested automatically.

### Workspace Administrator Guide

- **Policy Violations.** Workspace Administrators see violations on every workspace in
  their scope (tenant-wide, or their divisions) and can open each one's remediation:
  - Workspace Renewal & Ownership opens on that workspace.
  - There they can record a missing or replacement Business Owner (recorded in RENORYS
    only), escalate to the owners, or lock the workspace.
  - This gives no access to the workspace's content and bypasses no approval of
    ownership changes owners request.
  - After a Business Owner is recorded, RENORYS returns to Policy Violations.
- **Access Governance.** It remains the administrators' read-only overview of access.
  Access reviews themselves are completed in My Tasks.
- **Operational audit.** Workspace Administrators see workspace, guest, request and
  review activity. Central configuration changes are shown to Service Administrators
  only.

### User Guide

- **My Tasks.** The one task centre, with three tabs: My Requests, Approvals and Access
  Reviews (with renewals above the list).
  - Access Reviews has no separate menu entry; old links open the My Tasks tab.
  - My Tasks lists only workspaces needing your review: ones you own, co-own or review,
    with a reason (new access, unique permissions, guests, sharing on, certification due
    within 30 days), not reviewed in the last 90 days.
  - Manage Workspaces lists every workspace you belong to. The two counts differ by
    design.
- **Fixing a violation or task.** Each one opens its corrective action directly:
  - Nominate Business Owner opens the ownership change on the workspace's Members tab.
  - Review access opens the Access tab.
  - Record the answer opens Overview.
  - Recertify opens Workspace Renewal.

  A "Back to …" link returns to Policy Violations or My Tasks (Access Reviews tab).
  After an ownership change is sent, RENORYS returns there automatically.
- **Severity.**
  - A red panel means a High severity violation.
  - Medium and Low violations are shown in amber.
  - Unanswered optional questions are a separate grey panel and are not violations.
- **Two Business Owners.** Every workspace needs a Primary and a Secondary Business
  Owner. Removing one that would leave fewer than two is refused; nominate a
  replacement first.
- **Guest renewal (sponsors).** The renewal email and task show:
  - the guest's last successful sign-in, or that it is unavailable (never counted as
    inactivity);
  - the days since it, highlighted at 120 days or more;
  - the workspaces the guest can reach, with a statement of what that list covers;
  - both sponsors, the invitation status and the deadline;
  - any recovery date.

## Additions from UAT feedback on 9dc0c65

- **User Guide:**
  - Opening a workspace from My Tasks → Access Reviews lists only the workspaces in that review list. "Show all workspaces" returns to the full list.
  - An ownership change request shows who can approve it.
  - (Superseded 20 Dec: the person nominated approves their own nomination; see "Nominee approval".)
  - The My Requests counter counts every open request on the My Requests page, in all modules.
- **Workspace Administrator Guide:** (superseded 20 Dec for additions and replacements, which the two nominees approve; see "Nominee approval".) An owner removal or a transfer of the Primary role that no uninvolved owner can decide goes to a delegated Workspace Approver for the division. When there is none, it goes to a Workspaces administrator as an audited exception, with a business justification.
- **Service Administrator Guide:**
  - A request that no one independent could approve is refused when it is raised, and the requester is told why.
  - To prevent this, assign at least one Workspace Approver for each division (Administration → Users & Access), or a second Workspaces administrator whose scope reaches the division.

## Guest invitations (UAT, 20 Dec)

- **User Guide:**
  - Microsoft sends the invitation email from invites@microsoft.com. RENORYS records what Microsoft 365 answered (the guest's Entra object id and the invitation status), but it cannot see whether the email arrived.
  - While the guest has not accepted, a sponsor can use "Resend invitation".
- **Service Administrator Guide:** to check an invitation, open the guest in Guest Users and compare the Entra object id and the Microsoft Graph answer with Entra ID's audit log ("Invite external user").

## Invitation link and guest record deletion (UAT, 20 Dec)

- **User Guide (sponsors):**
  - If the invitation email does not arrive, open the guest and choose "Copy invitation link", then send the link yourself. It works only for the invited address, and each use is recorded.
  - "Delete record" removes a guest who was never created in Entra ID, for example one entered by mistake. Give a reason. The history is kept in the audit log.
- **Service Administrator Guide:**
  - Neither action is available for a guest whose account exists in Entra ID. Such guests are disabled or renewed through the lifecycle instead.
  - The audit log shows "was given the invitation link of" and "deleted the record of a guest never created in Entra ID".
- **Workspace Administrator Guide:** (superseded 20 Dec; see "Nominee approval".) A Business Owner addition in a single-owner workspace is approved by the owner and the nominee. Override Approval now applies to ownership changes.
