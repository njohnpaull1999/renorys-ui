# RENORYS customer demonstration: end-to-end acceptance checklist

23 December 2026 · For UAT sign-off before the customer demonstrations.

Written for the product owner and the UAT testers. It brings every capability available today into one
run-through. The detailed steps stay in [RENSPACE-V1-ACCEPTANCE-CHECKLIST.md](RENSPACE-V1-ACCEPTANCE-CHECKLIST.md)
(sections are referenced as "§n").

## How to read the status columns

- **Local automated:** automated tests on a developer machine against a local API and database. These show
  the code behaves as designed. **They do not show that a capability is ready to demonstrate.**
- **UAT signed in:** a person signed in to UAT with the test accounts and carried out the step. **This is
  the only column that counts for demonstration readiness.** It is blank until a tester fills it in (date,
  initials, Pass or Fail with a note).
- **Live:** checked by the product owner on the live service (`renorys.renit.co.uk`).

No capability below has yet been signed off signed in on UAT, except where the "UAT signed in" column
says so.

## Environments

| | Address | Notes |
|---|---|---|
| UAT web | `https://ca-renorys-uat-web.delightfulstone-1994ed23.uksouth.azurecontainerapps.io` | Scales to zero when idle |
| UAT API | `https://ca-renorys-uat-api.delightfulstone-1994ed23.uksouth.azurecontainerapps.io` | Scales to zero when idle |
| Live service | `renorys.renit.co.uk` | Not changed by this work. Live Microsoft 365 Archive & Restore validated there by the product owner on 23 December (§30) |

Test accounts and the one-off set-up are in the main checklist under "Test roles".

## Before each demonstration (about 10 minutes)

1. **Wake UAT up.** Open the UAT web address and sign in **at least 2 minutes before** the demonstration.
   Open Home, My Workspaces, My Tasks, Archive & Restore and Migrations once each. A cold start takes about
   20–25 seconds for the web app (21 s measured on 23 December) and a similar time for the API. After that,
   pages answer at once.
2. **Check the modes** in Settings → Microsoft 365: Microsoft 365 Archive mode, Migration mode and Blob
   Archive mode are set to what the demonstration needs (normally Demonstration Mode on UAT).
3. **Reset the simulations** used last time (the three Reset buttons in Settings), so the lists start empty.
4. **Check the demonstration dataset** (below) is in place: the pending request, the review due, the guest.
5. **No deployment** to UAT in the 48 hours before a demonstration unless it corrects a critical defect.

## Checklist

| # | Capability | What to show | Detailed steps | Local automated | UAT signed in | Live |
|---|---|---|---|---|---|---|
| D1 | **Both themes** | Repeat each step below in Modern and in Classic (user menu → theme) | Each section's "Classic" row | Theme variants in each spec | | |
| D2 | Navigation and service activation | Sidebar by entitlement; RenSpace on; unentitled user refused and recorded | §2, §3, §15 | `administration.spec.ts`, `renspace.spec.ts` | | |
| D3 | **Workspace creation** | Request a workspace (template, classification, Business Owners), approval, provisioning to a SharePoint site or Team | §4 | `create-workspace.spec.ts`, `template-classifications.spec.ts` | | |
| D4 | **Guest User creation** | Request guests with Primary and Secondary sponsors; sponsor approval. Invitations are **not sent** (see limits) | §23, §24 | `guest-lifecycle.spec.ts` | | |
| D5 | **Sequential approvals** | Primary, then Secondary Business Owner; rejection; Service Administrator override | §8, §26.3 | `approval-rules.spec.ts`, `all-requests.spec.ts` | | |
| D6 | **Counters** | Approvals tab, My Tasks, sidebar and list agree after Refresh or a decision, in two browsers | §26.1–26.4 | `approval-counters-sync.spec.ts` | | |
| D7 | **Notifications** | Bell within about a minute; email with the brand-colour button in Outlook and Gmail | §26.5, §27 | `test_email_button.py`, `notification-links.spec.ts` | | |
| D8 | **Workspace management** | My Workspaces and Manage Workspaces with the Sort menu; open a workspace; owners, members, unique permissions | §5, §21, Sort (backlog 23 Dec) | `workspace-sort.spec.ts`, `my-workspaces.spec.ts`, `manage-workspace.spec.ts` | | |
| D9 | **Access requests** | Find a workspace, request access, owner approves | §6, §7 | `find-access.spec.ts`, `my-requests.spec.ts` | | |
| D10 | **Permissions** | Members view, groups opened in place, revoke a direct grant, sharing links shown and never removable | §19, §21, §22 | `personalised-access.spec.ts`, `renspace-governed-changes.spec.ts` | | |
| D11 | **Governance** | Policies, classifications, Policy Violations badge equal to the page, Business Owner change | §9, §20 | `workspace-governance.spec.ts`, `policy-remediation.spec.ts` | | |
| D12 | **Access Reviews** | A review due, certify, Access Review → workspace with its filtered context | §11 | `renspace.spec.ts`, `renspace-refinement.spec.ts` | | |
| D13 | **Renewals** | Workspace renewal (single page), guest renewal by the sponsor | §23, §24 | `guest-lifecycle.spec.ts` | | |
| D14 | **Microsoft 365 Archive & Restore: Demonstration Mode** | Archive a site, Archived items moving through the stages, reactivate, file archive by rule, reset | §25 | `archive-demonstration.spec.ts` (both themes) | | |
| D15 | **Microsoft 365 Archive & Restore: live** | The real archive and restore on the live service | §30 | – | – | **Passed 23 Dec (product owner)** |
| D16 | **Blob Archive & Restore** (Demonstration Mode) | Archive a folder, progress, archived files, rehydrate, permissions hold, reset | §29 | `test_blob_demonstration.py`; `blob-demonstration.spec.ts` (both themes) | | |
| D17 | **Azure File Share migration** (Demonstration Mode) | Source and destination, options, start, stages, plan needing a second person's approval, completion, history | §28.6–28.8 | `migration-demonstration.spec.ts` (both themes) | | |
| D18 | **SharePoint migration** (Demonstration Mode) | Source site, library and folder, destination workspace, start, stages, Succeeded, history | §28.5 | `migration-demonstration.spec.ts` (both themes) | | |
| D19 | **Service Administrator configuration** | Settings (the three modes and resets, auto-approval, branding, email preview), Users & Access | §13, §25.1–25.3, §28.1–28.3, §29.1–29.3 | `administration.spec.ts`, `auto-approval.spec.ts`, `branding-email-templates.spec.ts` | | |
| D20 | **Licensing** | Licences and entitlements; a user without a licence sees no service and is refused | §3, §15 | `identity.spec.ts`, `administration.spec.ts` | | |

## What to know before demonstrating

### Cold-start delays

| Where | Delay | Mitigation |
|---|---|---|
| UAT web and API (scale to zero) | About 20–25 s on the first request after idle (web 21 s measured on 23 December). A request that arrives during scale-up can fail once | Warm up 2 minutes before (above). Keeping one replica running (N6) removes it but has a running cost; deferred, as you asked |
| UAT background work (renewal and guest notices, schedulers) | Runs only while UAT is awake (G4) | Wake UAT before showing notices or renewals |
| Bell notifications | Up to about a minute after the event | Use Refresh, or open Approvals, which updates the list and all badges together |
| Live service API and migration engine | None: always on and always ready (kept, as agreed) | – |

### Intermittent failures seen or possible

- **First request during scale-up** can fail once (seen on 23 December when calling into UAT). Retrying works.
- **SharePoint and Graph latency:** site and Team provisioning can take a minute or more, and Graph can
  throttle under load. The page shows progress; avoid creating many workspaces in a row during a
  demonstration.
- **Local test data:** one archive file-job test failed locally because file archiving was off for the
  test workspace (a data condition, not a code fault). Use a workspace with file archiving turned on.

### Not available or not finished (say so if asked)

- **Guest invitations are not sent** (no `User.Invite.All`). Last sign-in is unavailable (no
  `AuditLog.Read.All`).
- **Locks and guest disabling are recorded only:** their enforcement is switched off (G6, G7). The same
  applies to technical ownership enforcement.
- **Agent 365 data** is shown as unavailable (no Agent 365 licence).
- **Private and shared Teams channels:** deferred to RenSpace V2.
- **Real Blob Archive on UAT:** not set up. Demonstrate Blob Archive in Demonstration Mode. Real testing
  waits for the isolation steps you have not yet approved.
- **Real migrations on UAT:** UAT has no migration engine. Demonstrate migrations in Demonstration Mode.
- **Email rendering** in delivered emails has not yet been checked by RENORYS staff (§26.5, §27).

### Demonstration dependencies

- The UAT tenant (`CloudAventa.onmicrosoft.com`) with the test accounts and their roles.
- The UAT app registration's Graph and SharePoint permissions, as they are.
- The shared Neon database server (UAT has its own database on it).
- The shared container registry (UAT and live images).
- For live Microsoft 365 Archive: the Syntex billing link in `polaris-spmt-poc`. **Do not delete that
  resource group.** The SPMT clean-up is deferred until after the demonstrations.

## Stable demonstration release (after UAT acceptance)

Once every row above passes signed in on UAT:

1. **Freeze:** tag the accepted commit `demo-2026-12` in git (local tag, no push) and record the UAT
   revisions (API `ca-renorys-uat-api--NNNNNNN`, web `ca-renorys-uat-web--NNNNNNN`) and image tags in the
   development log.
2. **Rollback point:** the previous accepted commit and its revisions are recorded next to it. Rolling back is
   `bash deploy/uat/deploy-uat-image.sh <previous commit>`, about 10 minutes, with no database change (none
   of the demonstration work changes the schema). Images stay in the registry by commit, so a rollback
   rebuilds nothing.
   - Current UAT before this release: commit `bb57e7a` (API `--0000061`, web `--0000056`).
3. **No deployments** to the frozen release before a demonstration, except for a critical defect, and then
   only after re-running the affected rows.
4. **Production stays untouched.**

## Demonstration dataset (to prepare after acceptance)

A small, named set in the UAT tenant, prepared once and reset between demonstrations:

| Item | Purpose |
|---|---|
| Workspaces: one Team, one group-connected site, one confidential workspace, all with clear names (for example "Demo – Finance Team") | Workspace management, permissions, governance |
| One request waiting for the Primary Business Owner, and one waiting for the Secondary | Sequential approvals and counters |
| One access request waiting for the owner | Access requests |
| One Access Review due, and one workspace renewal due | Reviews and renewals |
| One guest with Primary and Secondary sponsors, renewal due | Guest renewal |
| A workspace site with a small folder of 5–10 files, with file archiving turned on | Microsoft 365 file archive and Blob Archive (Demonstration Mode). A governed site avoids the permissions hold, which can also be shown deliberately |
| The demonstration file share account `renorysdemofiles` (finance, hr-share, projects) | File-share migration (Demonstration Mode) |
| A source SharePoint site and a destination workspace | SharePoint migration (Demonstration Mode) |

Between demonstrations, the three Settings resets remove the simulated records. Requests and reviews are
re-created as needed. Creating this data writes to the UAT tenant, so it is prepared with your agreement
once UAT is accepted.
