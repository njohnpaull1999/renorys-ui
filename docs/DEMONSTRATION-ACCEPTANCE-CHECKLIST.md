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
| D4 | **Guest User creation** | Request guests with Primary and Secondary sponsors; sponsor approval; the guest is invited and the Entra account created; Resend invitation and Copy invitation link. The invitation **email** may not arrive (external dependency below): use Copy invitation link | §23, §24 | `guest-lifecycle.spec.ts` | | |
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
| UAT web and API (scale to zero) | About 20–25 s on the first request after idle (web 21 s measured on 23 December). A request that arrives during scale-up can fail once | Warm up 2 minutes before (above), or keep UAT warm on demonstration days (recommendation below) |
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

- **Guest invitation emails:** RENORYS invites the guest (Microsoft Graph accepts it and creates the Entra
  account), but Microsoft's invitation email is not arriving. The same happens when inviting directly from
  Microsoft's admin centre, so it is treated as a suspected Microsoft issue pending a support case
  (external dependency below). Sponsor approvals, notifications, Resend invitation and Copy invitation
  link all work. Last sign-in is unavailable (no `AuditLog.Read.All`).
- **Locks and guest disabling are recorded only:** their enforcement is switched off (G6, G7). The same
  applies to technical ownership enforcement.
- **Agent 365 data** is shown as unavailable (no Agent 365 licence).
- **Private and shared Teams channels:** deferred to RenSpace V2.
- **Real Blob Archive on UAT:** not set up. Demonstrate Blob Archive in Demonstration Mode. Real testing
  waits for the isolation steps you have not yet approved.
- **Real migrations on UAT:** UAT has no migration engine. Demonstrate migrations in Demonstration Mode.
- **Email rendering** in delivered emails has not yet been checked by RENORYS staff (§26.5, §27).

### External dependencies outstanding

| Dependency | Status | Effect on demonstrations | Workaround |
|---|---|---|---|
| **Microsoft Entra B2B invitation email delivery** | Failing for RENORYS and for invitations sent directly from Microsoft's admin centre. Suspected Microsoft issue; **support case to be raised by RENORYS** | The guest doesn't receive Microsoft's email | Copy invitation link (sponsor or administrator; audited) and send it, or show the guest's status in Guest Users. Nothing in RENORYS was changed for this |

### Demonstration dependencies

- The UAT tenant (`CloudAventa.onmicrosoft.com`) with the test accounts and their roles.
- The UAT app registration's Graph and SharePoint permissions, as they are.
- The shared Neon database server (UAT has its own database on it).
- The shared container registry (UAT and live images).
- For live Microsoft 365 Archive: the Syntex billing link in `polaris-spmt-poc`. **Do not delete that
  resource group.** The SPMT clean-up is deferred until after the demonstrations.

## Protecting the live features (Production)

The live Microsoft 365 Archive & Restore (validated 23 December) and the live Blob Archive (enabled 23
December with `BLOB_ARCHIVE_ACCOUNTS=polmigdstqhcnxibi`, approved) must not be lost through UAT work:

| Risk | Protection |
|---|---|
| UAT deployments | `deploy/uat/deploy-uat-image.sh` changes only the two UAT apps' images. It never touches the live API |
| A later production deployment removing hand-set settings (the template's settings list replaces the app's whole list) | **Fixed 23 December:** `services/api/infra/deploy.sh` now reads the live app's settings and carries every one the template doesn't define (`BLOB_ARCHIVE_ACCOUNTS`, `M365_ARCHIVE_ENABLED` and any other) into the deployment, printing names only |
| The new Demonstration Mode code reaching Production later | The three mode settings default to the live behaviour wherever the feature is set up (tested), and Demonstration Mode is refused in Production. Only a Service Administrator can switch a feature off in Settings, with a reason, and it is audited and reversible |
| Removing the Syntex billing link or `polaris-spmt-poc` | Deferred; nothing is deleted without your confirmation |
| Any production deployment | Only with your explicit approval, and after a health and feature check |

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

## Session stability and identity isolation: signed-in UAT checks (24 Dec release)

Not yet signed off: the session issue counts as resolved only once it has been reproduced and retested
signed in. Use two InPrivate windows of the same browser, as when it was seen. Open the browser's developer
tools (Console, with *Preserve log*) in each window, to capture the MSAL messages if anything goes wrong.

| # | Do | Expect |
|---|---|---|
| S1 | Window A: sign in as Aisha, open Archive & Restore → Microsoft 365 Archive: files, choose GA-Neo-SCONF, tick a file | — |
| S2 | Window B: sign in as John Smith (*Sign in with Microsoft*, pick another account) | Window B is John |
| S3 | Window A: wait a minute (the bell's poll), or click anything | Window A stays Aisha. No page shows John's data. If Entra makes A's renewal pick an account, choosing John is refused ("That sign-in wasn't …") |
| S4 | Window B: sign out | Window A shows "You were signed out in another window" over its unchanged page, and sends nothing |
| S5 | Window A: *Continue as Aisha* (sign in as Aisha) | The notice closes; the page, workspace and ticked file are as they were |
| S6 | Repeat S4, then in A choose *Sign in again* and sign in as John | A starts on Home as John. Nothing of Aisha's page is restored |
| S7 | Allow a full-page renewal (block popups for the site, then *Renew sign-in*) as Aisha | Returns to Archive & Restore with the same section and selections; no `#code=` left in the address |
| S8 | Archive the ticked file; click *Archive* twice quickly | One job. Then *View archived files* opens Archived items on GA-Neo-SCONF; move to Restore jobs and back, and it is still selected |
| S9 | Demonstration Mode labels | "Simulated: Demonstration Mode" on the file form, the job, each archived file, the reactivation result, the site picker and dialog, and Restore jobs (both themes) |

## Keeping UAT responsive on demonstration days (recommendation)

**Recommendation: set both UAT apps to keep one replica running on demonstration days only, and put them
back afterwards.** This uses the existing Azure setting, needs no code and no redeployment, and leaves
Production alone.

| | |
|---|---|
| Before (the evening before, or the morning) | `az containerapp update -n ca-renorys-uat-api -g rg-polaris-api --min-replicas 1` and the same for `ca-renorys-uat-web` |
| Check | The UAT web page opens in under a second; `/health` answers at once |
| After the demonstration | The same commands with `--min-replicas 0` |
| Takes effect | About a minute. A new revision with the same image is started; nothing is rebuilt |
| Cost | About £0.60–1 a day for both apps while idle (0.5 vCPU and 1 GiB each, at the idle rate; partly within the monthly free allowance). About £20–25 a month if left on |
| Deployments | A UAT deploy changes only the image, so the setting stays until it is put back |
| Side benefit | The scheduled renewal and guest notices run all day (G4) |

Rejected: a periodic "keep-alive" request (it keeps the app in the more expensive active state and still
risks a cold start if a request is missed); leaving one replica on permanently (deferred cost decision, N6).

The setting is a UAT infrastructure change with a small cost, so it is made only with your approval, per
demonstration day.

## Demonstration dataset (UAT, from existing workspaces, accounts and documents)

Taken from a read-only look at UAT on 23 December. Nothing was created or changed. Names are the UAT
workspace names.

| Scenario | Reuse | Notes |
|---|---|---|
| Workspace management, Sort menu, permissions (Team) | **IT-AmherstProject-INT** (Microsoft Team, Internal) and **IT-TalentRecognition-CONF** (Microsoft Team, Confidential) | Show Internal and Confidential side by side |
| Workspace management (SharePoint site) | **FIN-LenovoProject-INT** (site with a second library, "Policies and Procedures") | |
| An existing site brought under governance | **NonRenSpaceTeams** (registered existing Team) | Administrative registration and governance |
| Microsoft 365 Archive & Restore (site, Demonstration Mode) | **IT-VSCodeProject-INT** or **IT-MyUATTestDec-CONF** | The real workspace stays usable (1A) |
| Microsoft 365 file archive and Blob Archive (Demonstration Mode) | **IT-ProjectAlpha-INT**: Documents → *Finance* (2 files), *Meeting Records* (2), *Confidential Documents* (2); file archiving is on | The only workspace with documents today. A governed site, so no permissions hold unless a file has its own permissions |
| SharePoint migration (Demonstration Mode) | Source **IT-ProjectAlpha-INT** → Documents / Finance; destination **FIN-LenovoProject-INT** → Documents / Working | Nothing is copied |
| Azure File Share migration (Demonstration Mode) | Demonstration account `renorysdemofiles`: *finance* → *projects*, or → a workspace | Choose "Plan needs approval by a second person" to show the approval |
| Guest users and renewal | The **two existing governed guests** (sponsor: CloudAventa) | Invitation email: use Copy invitation link (above) |
| Access requests | Seven completed requests exist (history) | A new one is made live during the demonstration (below) |
| Test accounts | As in "Test roles" in the main checklist | |

**Made live on the day (about 5 minutes, signed in), because UAT has none open today and they are better
shown fresh:**

1. **Sequential approval and counters:** as Owner B, request a new workspace naming Owner A as Primary
   and the Service admin as Secondary. During the demonstration, approve as Owner A (the counters move to
   the Secondary), then either approve as the Secondary to show provisioning (a real workspace is created
   in the UAT tenant) or reject at that step so none is created.
2. **Access request:** as the Ordinary user, request access to IT-AmherstProject-INT; approve it as its
   owner during the demonstration.
3. **Access Review:** an owner opens Access Reviews → the workspace → Complete review at any time (main
   checklist §11), so nothing needs preparing. Use IT-AmherstProject-INT, as its owner.
4. **Renewal:** none is due in UAT today. Showing a due renewal needs a shorter renewal period in the
   lifecycle policy before the demonstration, restored afterwards. That is a settings change, so it is
   made only with your agreement; otherwise describe it from the Renewal page.

**Between demonstrations:** the three Settings resets remove the simulated archive, Blob and migration
records. Workspaces, guests and documents are reused as they are.
