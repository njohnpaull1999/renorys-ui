# Microsoft 365 Archive for workspaces — Requirements

Status: **Draft for review** · 2026-10-03 · Owner: product owner (decisions below)

Scope: archiving and reactivating a governed workspace's **SharePoint site** with
Microsoft 365 Archive (Microsoft's cold-storage tier inside the tenant).
Polaris orchestrates, tracks, explains and audits; the content never leaves
Microsoft 365. Blob archive, file-level archive and storage optimisation are
out of scope (see §6).

Acceptance criteria use EARS form (*When / While / If … the system shall …*).
Each requirement has an ID that `design.md` and `tasks.md` trace to.

## 1. Decisions taken (product owner, 2026-10-03)

| ID | Decision |
|---|---|
| D1 | **Owners archive directly.** A workspace's primary or secondary owner archives it without an approval step. Audited. |
| D2 | **Manual archiving plus inactivity suggestions.** Polaris never archives on its own; it flags inactive workspaces as candidates for their owners. |
| D3 | **Owners reactivate directly**, without approval. Audited. |
| D4 | **The tenant enables Microsoft 365 Archive itself** (pay-as-you-go billing + the Archive toggle in the Microsoft 365 admin center). Polaris detects whether it is on; it never enables it. |
| D5 | **Site level only** in this release (proposed — see Q1). |

## 2. Roles

- **Owner** — the workspace's primary or secondary owner (`can_manage`).
- **Member / reader** — anyone else with access to the site.
- **Operator** — whoever runs Polaris (configuration, the tenant toggle).

## 3. User stories and acceptance criteria

### R1 — Archive a workspace

*As an owner, I want to archive a workspace nobody uses, so it stops consuming
active storage and stops cluttering search and Copilot, without losing it.*

1. When an owner asks to archive an eligible workspace (R2), the system shall archive its SharePoint site in Microsoft 365 and record the workspace as **Archiving**.
2. Before archiving, the system shall show the owner what will happen — every member loses access; the Microsoft 365 group, mailbox and Team stay active; retention and eDiscovery still apply; reactivation is instant for 7 days and up to 24 hours afterwards; a reactivated workspace can't be archived again for 4 months — and shall require explicit confirmation.
3. The system shall accept an optional reason (≤ 1000 characters) and record it.
4. When Microsoft 365 accepts the archive, the system shall record who archived it, when, and why, and write an audit event.
5. If the actor is not an owner, the system shall refuse with "not permitted" and change nothing.
6. If Microsoft 365 refuses or can't be reached, the system shall leave the workspace as it was, report the reason in plain words, and never answer with an unexplained server error.
7. Archiving the same workspace twice shall not issue a second archive call (idempotent).

### R2 — Eligibility

*As an owner, I want to know before I confirm whether a workspace can be archived, and why not.*

1. The system shall expose, per workspace, whether it can be archived now and, if not, every reason.
2. The system shall refuse to archive when any of these holds, giving the reason:
   1. Microsoft 365 Archive isn't enabled for the tenant (with the remedy: the operator turns it on).
   2. The workspace isn't fully provisioned (request not Completed) or has no site.
   3. The workspace is already Archiving, Archived or Reactivating.
   4. A migration into or out of the workspace is in progress.
   5. The site is a hub site (Microsoft requires unregistering it first).
   6. The workspace's Team has private or shared channels (Microsoft would archive only part of it — see Q2).
   7. The site was reactivated less than 4 months ago (Microsoft blocks re-archiving; the date it becomes possible is shown).
   8. The site template isn't one Microsoft 365 Archive supports.
3. Eligibility shall be computed from Polaris's record plus live Microsoft 365 reads; if a live read fails, the workspace shall be reported as "can't be checked right now", not as eligible.

### R3 — Reactivate a workspace

*As an owner, I want to bring an archived workspace back when someone needs its content.*

1. When an owner reactivates an archived workspace, the system shall reactivate its site and record the workspace as **Reactivating** (or **Active** if Microsoft 365 completes immediately).
2. The system shall tell the owner how long it will take: instant while **Recently archived** (first 7 days), up to 24 hours once **Archived**.
3. The system shall record who reactivated it and when, write an audit event, and record the date from which it may be archived again (4 months later).
4. If the actor is not an owner, the system shall refuse with "not permitted".
5. If Microsoft 365 refuses or can't be reached, the system shall keep the archived state, report the reason, and allow a retry.

### R4 — State tracking

*As anyone looking at a workspace, I want its archive state to be true to Microsoft 365.*

1. The system shall track each workspace's archive state as one of: **Active, Archiving, Recently archived, Archived, Reactivating**.
2. While a workspace is Archiving, Recently archived or Reactivating, the system shall re-read its state from Microsoft 365 at least every 15 minutes and update Polaris.
3. When a site has been archived for 7 days, the system shall show it as **Archived** (reactivation up to 24 hours).
4. If Microsoft 365 reports a state Polaris didn't initiate (archived or reactivated in the SharePoint admin center), the system shall adopt it and audit the change as made outside Polaris.
5. Workspace lists, the manage page and the dashboard shall show the archive state.

### R5 — Inactivity suggestions

*As an owner, I want to be told which of my workspaces look unused, so I can decide.*

1. The system shall mark a workspace as an **archive candidate** when it is Active, eligible (R2), and its last activity is older than a configurable threshold (default **180 days**; workspaces never read are not candidates).
2. The system shall show candidates to their owners in "Needs your attention" and as a filter in My Workspaces, with the last-activity date.
3. When an owner chooses **Keep active**, the system shall stop suggesting that workspace for a configurable period (default **90 days**) and audit the choice.
4. The system shall never archive a workspace because it is a candidate.

### R6 — Effect on the rest of Polaris while archived

1. While a workspace is not Active, the system shall refuse access changes (grant/revoke), template application, new migrations and certification campaigns for it, each with the reason "the workspace is archived".
2. While archived, the system shall pause certification due dates and policy-drift checks for it and resume them on reactivation.
3. The system shall not treat an archived workspace as a policy violation for being unreachable.
4. Reading a workspace's record and audit history shall keep working while archived.

### R7 — Audit and transparency

1. Every archive, reactivation, state change seen from Microsoft 365, refusal and "keep active" shall be in the audit log with actor, workspace, time and detail.
2. The workspace page shall show who archived it, when, why, its current state and, for Archived, that reactivation may take up to 24 hours.

### R8 — Operability

1. The feature shall be off unless configured (`M365_ARCHIVE_ENABLED`); while off, the UI shall show it as unavailable rather than offering actions that will fail.
2. The system shall work against the mock provider locally and in tests, and never call Microsoft 365 from the test suite.
3. Microsoft's beta API shall be used only behind an adapter, so a move to v1.0 or another route changes one module.
4. `/health` shall report whether archiving is configured.

## 4. Non-functional requirements

- **N1 Security** — only owners act (D1, D3); the API identity is the existing app (`Sites.FullControl.All`, already granted); no new user privileges.
- **N2 No raw 500s** — every Microsoft 365 failure maps to a 4xx/503 with a reason (consistent with 2026-10-03 "No raw 500s").
- **N3 Idempotent & resumable** — repeated requests and timer runs converge on Microsoft 365's real state.
- **N4 Tested** — domain rules and service flows unit-tested first; Graph adapter tested against a mock transport; one end-to-end run against the tenant before release.
- **N5 Cost transparency** — the UI states that storage above the tenant's quota is billed at Microsoft's archive rate; Polaris doesn't estimate cost in this release.

## 5. Open questions (non-blocking unless marked)

- **Q1** — Is file-level archive (users archiving individual files) wanted later? It has known client gaps (Word/PowerPoint for the web, mobile apps, Mac sync). Proposed: out of scope now.
- **Q2** — Teams with private/shared channels: block (proposed, R2.2.6) or allow with a warning that channel sites stay active?
- **Q3** — Should members be emailed before/after archiving? Proposed: not in this release; the confirmation and audit cover it.
- **Q4** — Should anyone other than owners (e.g. a governance admin role) be able to archive? Polaris has no admin role model yet; proposed: owners only now.
- **Q5** — Inactivity threshold (180 days) and snooze (90 days) defaults — confirm.

## 6. Out of scope

Blob archive and restore; file-level Microsoft 365 Archive; automatic archiving;
deleting archived sites; cost estimation; OneDrive; Teams private/shared channel
sites; email notifications.
