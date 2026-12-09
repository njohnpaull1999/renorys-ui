# RenSpace V1: consolidated delivery report

**Date:** 9 December 2026 (Part 5); 8 December 2026 (Parts 3 and 4); 7 December 2026 (Part 2) · **Branch:** `feature/renspace-v1` (not merged, not pushed) · **UAT version:** `5f72fb9`

The module is called **Workspaces** again from Part 5 onward; "RenSpace" in the earlier parts below is the name it had then.

**Status: Implemented — Pending UAT Acceptance.** Nothing in this report is production-ready.
Production was not changed, and production deployment is not authorised.

## Part 5: final targeted UAT refinements (9 December 2026)

This section reports the "Workspaces V1: Final Targeted UAT Refinements" instruction (saved verbatim as Part 5
of the specification). It continues from UAT version `556f374`. It is a targeted correction, not new
development: the four-tab My Workspaces, its filters and access sources, the inventory architecture, the
synchronisation limits and SaaS Administration are unchanged. Where Part 5 changes something Part 4 says (the
module's name, the navigation, the My Requests tab), this section is the current statement.

**Commits (local, not pushed, not merged):** `7f0c77d` (code and tests), `5f72fb9` (browser test
expectations for the name), and the documentation commit that follows.
**UAT:** `5f72fb9`, image-only deployment. **Production:** not touched. **Technical ownership enforcement:** OFF.

### P5.1 Changes completed

| # | Instruction | What was done | Evidence |
|---|---|---|---|
| 1 | Restore "Workspaces" as the module name (§2) | Every customer-facing "RenSpace" now reads **Workspaces**: the sidebar group, the landing page, Administration (service and role names: Workspaces User, Workspaces Reviewer, Workspaces Administrator; Workspace Approver unchanged), licensing, messages from the API. Internal services, endpoints, routes, entities, tables, entitlement ids and permission identifiers are unchanged (module id `workspace`, `/api/v1/...` paths, `workspace.*` permissions). Built-in role names are defined in code, so no migration | `renspace.spec.ts` (no "RenSpace" in the sidebar or hero); `administration.spec.ts`; `test_user_access.py` |
| 2 | Staging navigation (§3) | Both themes: Home; **Workspaces** (My Workspaces, Create Workspace, Manage Workspaces, Find & Request Access, My Tasks); **SharePoint & Teams Governance** (Access Reviews, Certifications, Policy Violations, Guest Access, Taxonomy); **Operations** (Migrations, Archive & Restore); Environments; Agents; Administration; Training Materials. Each entry keeps the role, entitlement and service rule it had. A sub-heading moves to the first entry the person can see, and disappears with its section: someone with neither Migration nor Archive & Restore sees no "Operations" | `renspace.spec.ts` (order, headings, hidden Operations); `personalised-access.spec.ts` |
| 3 | Retain every icon (§3) | No icon changed. Compared entry by entry with `452b842`: every icon reference is the same in both themes, including Migration (`I.migration`) and Archive & Restore (the original Azure Storage artwork in Modern, `I.archive` in Classic). The only icon no longer in the sidebar is Approvals', because Approvals has been a tab of My Tasks since `556f374`. The sidebar itself was not redesigned | `git diff 452b842 7f0c77d` of both `nav-config.ts` files |
| 4 | My Tasks: three tabs, no nested tabs, each request once (§4) | My Tasks keeps exactly My Requests, Approvals, Access Reviews. **My Requests** is now one list read from `/me/requests` only. The nested tabs and the sections it used to repeat (approvals waiting for you, enrolment requests, workspace changes, failed requests) were removed: each of those was already a row of the same list. **Approvals** no longer lists a request the person raised themselves (they cannot decide it; it is in My Requests). Access Reviews unchanged | `my-requests.spec.ts` (one row, no tabs, seen once on Approvals by the approver); `renspace-refinement.spec.ts` |
| 5 | Opening a request (§4) | "Open" on a row shows the request: type, workspace, requester, submitted, status, who can decide or the role required, the approval stage, the next action and the history. The details are read only when opened, from the request's own record through the endpoint its own page uses (access request, workspace request with its approval stages, enrolment, ownership or guest change). The enrolment and change cards are the existing ones, with their existing buttons and checks. No new request or approval mechanism | `request-details.tsx`; `my-requests.spec.ts`; `renspace-refinement.spec.ts`; `renspace-governed-changes.spec.ts` |
| 6 | Four-tab My Workspaces, filters, access sources (§5) | Unchanged | `my-workspaces.spec.ts`; `renspace-refinement.spec.ts` |
| 7 | Create Workspace on another computer (§6) | Root cause and fix: P5.2 | P5.2 |
| 8 | Performance (§7) | P5.3 | P5.3 |
| 9 | Enrolment authority (§8) | Investigated and a route recommended; **nothing implemented**: P5.4 | P5.4 |

`?view=access-reviews` now opens the governance Access Reviews page (it is a governance entry again);
`?view=my-requests` and `?view=approvals` still open their My Tasks tab, so links in notifications keep working.

### P5.2 Create Workspace: root cause and fix

**What was measured.** The Create Workspace page was captured (`e2e/perf/create-capture.mjs`, not part of the
suite) for an ordinary user and an administrator, in Modern, in Classic and with **no theme saved**, at
1440 × 900, 1366 × 768 and 1229 × 614 at 125% zoom: 14 captures for each build. The page's code is unchanged
since `452b842`; every capture made the same 10 API calls and reached the start button in 0.25–0.5 s on production builds.

**Root cause.** The theme is a per-browser choice saved in local storage. A browser that has never chosen one
(another computer, a new browser profile, a cleared browser) got **Classic**, while the product owner works in
Modern. Classic has the long flat sidebar and a full-height dashed start box, so the same page looked long and
different. Signing out and in does not change it, because the choice belongs to the browser, not the account.
Nothing in the page, the data or the account differed.

**Fix.**
1. A browser with no saved choice now gets **Modern** (`components/ui-theme.tsx`, `app/layout.tsx`). A saved
   choice is kept, and the switch in the user menu is unchanged.
2. Classic's start box no longer stretches to the full height of the window (`create-workspace-page.tsx`).

| | Before (`556f374`) | After |
|---|---|---|
| No theme saved (another computer) | [before](renspace-v1/final-create-workspace-before-unset.png) Classic | [after](renspace-v1/final-create-workspace-after-unset.png) Modern |
| Classic chosen | [before](renspace-v1/final-create-workspace-before-classic.png) | [after](renspace-v1/final-create-workspace-after-classic.png) |
| Modern chosen, 125% zoom | [before](renspace-v1/final-create-workspace-before-modern-zoom125.png) | [after](renspace-v1/final-create-workspace-after-modern-zoom125.png) |

### P5.3 Performance

**How it was measured.** Production builds (`next build`, `next start`) of `556f374` and of this release
(`5f72fb9`), one after the other, against the same local API and the same local PostgreSQL database
(`e2e/perf/journeys.mjs`, not part of the suite). Each step is timed from the action to the moment the API has
been quiet for 400 ms. Three people (administrator, owner, ordinary user), one warm-up pass, then the median of
three passes. Earlier on 9 December the same journeys were run on `452b842` against `556f374`, with the same
result: no step was materially slower in `556f374`. Local caveat: every SQL statement is a round trip of about
0.1 s to the database container on this laptop, so the local figures are higher than a server beside its
database would see. Warm UAT request timings could not be measured: UAT requires sign-in and the API does not
log request durations.

**Warm, local, median of three (ms; API calls in brackets):**

| Step | Person | `556f374` | This release | Target |
|---|---|---|---|---|
| My Workspaces, opened directly | administrator / owner / user | 874 / 1432 / 1473 | 832 / 1412 / 1384 | < 2 000 ✔ |
| My Workspaces, from the sidebar | administrator / owner / user | 862 / 913 / 881 | 800 / 904 / 842 | < 2 000 ✔ |
| Tab switch | administrator / owner / user | 579 / 881 / 811 | 618 / 904 / 767 | < 500 ✘ |
| Search | administrator / owner / user | 854 / 1112 / 1087 | 926 / 1110 / 1049 | < 1 000: administrator ✔, owner and user ✘ (about 1.1 s) |
| Workspace details (`/me/workspaces/sites/{id}`, owner) | owner | — | 920–970 | < 1 000 ✔ (narrowly) |
| Sidebar counters (`/me/counters`) | owner, user | first call 1 290–1 340 | first call 1 250–1 850 | < 1 000: once cached (under 0.25 s in both) ✔; first call ✘ |
| Administrator's landing view, full load | administrator | 1 900 | 1 885 | < 2 000 ✔ (narrowly) |
| Home for an owner or user (`/me/home`) | owner / user | 2 588 / 2 626 | 2 562 / 2 552 | < 2 000 ✘ |
| My Tasks from the sidebar | administrator / owner / user | 693 (5) / 716 (5) / 760 (5) | 672 (1) / 680 (1) / 660 (1) | — |
| `?view=my-requests` | administrator / owner / user | 862 (11) / 841 (11) / 842 (11) | 816 (7) / 803 (7) / 800 (7) | — |
| `?view=approvals` | administrator / owner / user | 678 (16) / 663 (16) / 625 (16) | 582 (12) / 517 (12) / 387 (12) | — |
| Create Workspace, opened directly | administrator / owner / user | 382 / 352 / 367 | 367 / 334 / 321 | — |

**What changed, and what did not.** My Tasks now makes 1 call instead of 5 when opened, My Requests 7 instead
of 11, and Approvals 12 instead of 16. The time a person waits is set by the slowest call, so the wait is a
little shorter (Approvals) or about the same. The 14 Create Workspace captures of each build in P5.2 reached the start
button in 0.25–0.5 s in both builds. Nothing was cached more aggressively and no check was removed: security,
access accuracy and tenant isolation are as they were.

**Root cause of "slower than before".**
1. **My Tasks loaded twice (fixed).** It drew the My Requests tab, with its own five calls, before it knew
   whether the person had Approvals, then drew Approvals as well. The My Requests tab also fetched
   `/me/approvals` to repeat the approvals below the person's own requests. Both are gone.
2. **UAT goes to sleep (not a code regression; configuration not changed).** Over the last 7 days of UAT logs
   (Log Analytics, read only), both apps scaled to zero several times a day; the API was activated 15 times on
   8 December alone. The first visit after a quiet spell waits for the containers to start: the web app
   measured **23.5 s cold against 0.09 s warm**. Start-up probe failures (about 3 for each start) are the same in
   every revision since before `452b842`, so start-up itself did not get slower. This is the most likely
   reason the product owner saw slow pages after a deployment or a break. **Recommendation:** at least one
   replica for each UAT app (`minReplicas 1`). It costs a continuously running replica and needs your approval;
   it was not changed.
3. **Steps that miss their target in both releases:** `/me/home` (about 26 statements one after another, 2.4 s
   locally), the uncached sidebar counters (1.3 s or more), tab switch (0.6–0.9 s) and search for owners and users
   (about 1.1 s). Each list request takes 0.6–0.8 s locally because of the database round trips; at UAT's
   database distance it should be lower, but that has not been measured. Reducing `/me/home` to a few
   statements is a separate piece of work, not done here.

Measurements only; no improvement is claimed beyond the call counts and the figures in the table.

### P5.4 Enrolment authority: Nithish, platform administrators and the Service Administrator

**Who may approve an enrolment.** The decision needs `workspace.enrolment.approve` at a scope that covers the
workspace, and the requester is always excluded. It is held by:

| Holder | Scope | Notes |
|---|---|---|
| Platform administrators (`GOVERNANCE_ADMINS` setting) | Tenant | In UAT that setting has one entry, the Cloud Aventa administrator, who raised the pending request and is therefore excluded from it |
| Workspaces Administrator | Tenant or a division | Every Workspaces permission except the explicit-only ones |
| Workspace Approver | A division (for example IT) or one workspace | |
| A custom role with "Decide site enrolments" | Its scope | |
| **RENORYS Service Administrator** | — | **Not an approver.** The role manages RENORYS (services, licences, users and roles) and carries no Workspaces permission |

**Why Nithish is eligible.** Nithish is not in UAT's `GOVERNANCE_ADMINS` and not in `RENORYS_LICENSING_ADMINS`
(both are ordinary, non-secret UAT settings; they were read only to check whether Nithish is listed, and their values are not reproduced here). The only remaining way to hold the permission is an
RBAC assignment: Workspaces Administrator (tenant or the workspace's division), Workspace Approver (that
division or that workspace), or a custom role that includes it. Which one is recorded in the UAT database. It
was not read: reading it needs the database secret, and the instruction forbids retrieving secrets. To confirm:
**Administration → Users & Access → Nithish → Roles and scope.** That is the correct behaviour, not a defect:
whoever gave Nithish that role made Nithish an approver.

**Why the Service Administrator cannot enrol a workspace.** By design, administering RENORYS and governing
workspaces are separate duties. A Service Administrator can assign Workspaces roles to other people but cannot
assign one to themselves ("Ask another Service Administrator"), so a sole Service Administrator cannot make
themselves an approver. Where an organisation has a single Service Administrator who also raised the request,
nobody is eligible; the request says so and names the remedy (give a second person the Workspaces
Administrator or Workspace Approver role). Nothing is bypassed and no role is granted automatically.

**Recommendation (not implemented; needs product owner approval before any work).** An *administrative
enrolment* route, for the case where an administrator must bring a registered workspace under management
without a second approver:

1. A new explicit-only permission, for example `workspace.enrolment.direct`, not part of any built-in role.
2. A tenant setting, **off by default**, that a Service Administrator must turn on.
3. Only a person who already holds Workspaces Administrator for the workspace may use it; Service Administrator
   alone is never enough, and nobody can grant it to themselves.
4. The same mandatory governance details as an approval (division, sensitivity, personal data, external
   sharing) plus a mandatory business justification.
5. An audit event naming the actor, the justification and that the second-person check was not used, and a
   notification to the other Service Administrators and the workspace's owners.
6. Any pending request for the same workspace (including the person's own) is closed with a reference to the
   administrative enrolment, never approved by it.
7. Optionally, a "two people" policy that turns the route off whenever a second eligible approver exists.
8. No change to Microsoft 365 permissions, as with an ordinary approval.

Work if approved: an API endpoint and service method, the permission and setting, an action in Workspace
Registration, and tests. This is a change to the security model; it was not built.

The pending `NonRenSpaceTeams` request was not approved, changed or read. Nithish's and John Smith's
permissions were not changed.

### P5.5 Tests

| Suite | Result |
|---|---|
| API, full (`pytest`, final tree) | **1409 passed, 33 skipped.** The 33 are PostgreSQL-only tests, unchanged since Part 4 (they passed there against a throwaway PostgreSQL database; not re-run, since no query changed) |
| API, focused | `test_my_requests.py` 9 passed (adds: each item's `family`; the requester can read their access request; `?mine=true` enrolments); `test_user_access.py` 37 passed (Workspaces role names) |
| Browser, **full suite from start to finish** (86 tests, Modern and Classic, the outstanding Part 4 requirement) | **77 passed, 2 failed, 2 skipped, 5 did not run.** Both failures, and the 5 that did not run (the rest of the same serial Administration file), were tests still expecting the text "RenSpace". The expectations were changed to "Workspaces" (`5f72fb9`) and those two files run again: **8 passed.** Overall: **84 passed, 2 skipped** (the two opt-in tests explained in section 4 below). No product code changed after the full run |
| Browser, focused (during the work) | `renspace.spec.ts`, `renspace-refinement.spec.ts`, `my-requests.spec.ts`: 25 passed. New or changed checks: the order and headings of the navigation, Operations hidden without its services, no "RenSpace" in the sidebar or landing page, `?view=access-reviews` opens the governance page, My Requests has one row per request and no tabs, the details show every required fact and the history, the approver sees the request once on Approvals |
| Type check (`tsc --noEmit`) | Clean |
| Design check (`npm run check:design`) | The same 2 older findings in `components/shared/restore-jobs.tsx`; nothing new |

### P5.6 UAT deployment

Deployed with `deploy/uat/deploy-uat-image.sh 5f72fb9`, once (images only; no secret read, no setting changed,
no migration). ACR runs `db4q` and `db4r`, both Succeeded. The legacy `deploy-uat.sh` was not run, and no
rollback exercise was carried out.

| | Before | After |
|---|---|---|
| API image | `renorys-uat-api:556f374` (`--0000024`) | `renorys-uat-api:5f72fb9` (`ca-renorys-uat-api--0000025`) |
| Web image | `renorys-uat-web:556f374` (`--0000022`) | `renorys-uat-web:5f72fb9` (`ca-renorys-uat-web--0000023`) |

Verified afterwards: both apps Running on the new image; the new revisions Healthy with 100% of traffic (the
previous revisions kept, traffic 0). `/health` ok (storage postgres, database ready, sign-in required).
`/api/v1/me/workspaces`, `/api/v1/me/requests` and `/api/v1/me/approvals` answer 401 without sign-in. The web
answers 200 and serves the Modern default. The API's environment-setting **names** are unchanged (35, the same
fingerprint before and after) and so are its secret **names** (`azure-client-secret`, `database-url`,
`sharepoint-cert-pem`, `sharepoint-key-pem`). There is no `RENORYS_OWNERSHIP_MODEL` setting, so the ownership
model is the default `native` and **technical ownership enforcement is OFF**. Min replicas are still 0 on both
apps (not changed). No secret value was read.

**UAT URL:** https://ca-renorys-uat-web.delightfulstone-1994ed23.uksouth.azurecontainerapps.io

### P5.7 Screenshots

In [renspace-v1/](renspace-v1/), from the local demo data:

| | Modern | Classic |
|---|---|---|
| Navigation (administrator) | [modern](renspace-v1/final-modern-navigation.png) | [classic](renspace-v1/final-classic-navigation.png) |
| My Tasks: My Requests | [modern](renspace-v1/final-modern-my-tasks-my-requests.png) | [classic](renspace-v1/final-classic-my-tasks-my-requests.png) |
| My Tasks: a request opened | [modern](renspace-v1/final-modern-request-details.png) | [classic](renspace-v1/final-classic-request-details.png) |
| My Tasks: Approvals | [modern](renspace-v1/final-modern-my-tasks-approvals.png) | [classic](renspace-v1/final-classic-my-tasks-approvals.png) |
| My Tasks: Access Reviews | [modern](renspace-v1/final-modern-my-tasks-access-reviews.png) | [classic](renspace-v1/final-classic-my-tasks-access-reviews.png) |

Create Workspace before and after: P5.2.

### P5.8 Limitations and what is still open

1. Nothing in this phase has been seen in UAT by a signed-in account; the retest list is P5.9.
2. UAT's API does not log request durations and cannot be called without sign-in, so warm UAT timings were not
   measured; local measurements stand in for them (P5.3).
3. UAT scales to zero when idle: the first visit after a quiet spell waits for the containers to start (P5.3).
   Keeping one replica warm is a configuration and cost decision, not made here.
4. `/me/home` and the uncached sidebar counters miss their targets, in this release and in `452b842` alike (P5.3).
5. The administrative enrolment route is a recommendation only (P5.4).
6. A browser that saved Classic keeps Classic; that is the person's choice.
7. Still open from Part 4: migration `0026` not applied to UAT; caches and throttles per API instance; site-level
   permission changes not within five minutes at 10,000+ workspaces without Refresh.

**Deferred (§12), not started:** RenSpace branding, white-labelling, platform-wide My Tasks, Multi-Geo,
multi-tenant organisations, and the other items listed in the instruction. **Separate blockers, each needing its
own approval:** live Microsoft 365 technical ownership validation; production RBAC remediation; credential
rotation; legacy deployment retirement; production release approval.

### P5.9 Short retest checklist

The full list is section 17 of the [acceptance checklist](../RENSPACE-V1-ACCEPTANCE-CHECKLIST.md). The short form:

1. The module reads **Workspaces** everywhere (sidebar, landing page, Administration). No "RenSpace".
2. The sidebar: Home; Workspaces (5 entries); SharePoint & Teams Governance; Operations; Environments; Agents; Administration; Training Materials. Icons as before.
3. As someone with neither Migration nor Archive & Restore: no Operations heading.
4. My Tasks: three tabs, no tabs inside My Requests, each request once.
5. Open a request: type, workspace, requester, submitted, status, who can decide, stage, next action, history.
6. As Cloud Aventa: `NonRenSpaceTeams` is in My Requests, not in Approvals.
7. Create Workspace in a new private window on another computer: Modern, compact.
8. My Workspaces, a tab switch, search and a details panel, timed once warm.
9. Both themes.

## Part 4: consolidated UAT findings and targeted refinement (8 December 2026)

This section reports the "Consolidated UAT Findings and Targeted Refinement" instruction (saved verbatim as
Part 4 of the specification). It is a refinement of the Part 3 baseline, not a new development cycle: nothing
accepted was rewritten, no second permission engine or inventory was added, and the sections below it are kept
as the record of the earlier phases. Where Part 4 changes something they say (the tab names, the navigation,
the governance labels), this section is the current statement.

**Commits (local, not pushed, not merged):** `58951e5` (API), `76f834b` (UI and the rest of the API),
`556f374` (tests and benchmark), and the documentation commit that follows.
**UAT:** `556f374`, image-only deployment. **Production:** not touched. **Technical ownership enforcement:** OFF.

### P4.1 UAT findings addressed

| # | Finding (instruction section) | What was done | Evidence |
|---|---|---|---|
| 1 | My Workspaces had seven tabs (§4) | Exactly four: All Workspaces, Owned by Me, Shared with Me, Favourites. A workspace is in Owned by Me or Shared with Me by the person's highest role, never both. Search, sorting, paging, export, Refresh and counters kept | `test_my_workspaces.py::test_the_four_tabs_partition_by_the_highest_role`; `my-workspaces.spec.ts`; `renspace-refinement.spec.ts` |
| 2 | Sites/Teams tabs and "Manage My Other Sites" (§4) | Replaced by filters: workspace type, governance, your role, division, sensitivity, needs attention. "Manage My Other Sites" is Owned by Me → Governance → Registered only. Earlier addresses and landing cards open the matching tab and filter | `renspace-refinement.spec.ts` ("the Registered only filter…"); `renspace.spec.ts` |
| 3 | A favourite must not expose a workspace after access is removed (§4) | Confirmed by design and now tested: Favourites is the person's stars joined to their current access. Once access is gone the row, its counter and its details (404) are gone; the star itself is kept | `test_my_workspaces.py::test_a_favourite_is_not_shown_once_access_is_gone` |
| 4 | Navigation too long (§5) | Four entries for everyone: My Workspaces, Create Workspace, Find & Request Access, My Tasks. My Tasks has the tabs My Requests, Approvals and Access Reviews (the last two only for people who hold that responsibility). The earlier addresses (`?view=my-requests`, `approvals`, `access-reviews`) open My Tasks on their tab. Each tab is the existing page, unchanged | `renspace.spec.ts`; `renspace-refinement.spec.ts`; `my-requests.spec.ts` |
| 5 | Guest access (§5) | In the workspace, for its owners (the same request, approval and expiry as before). The tenant-wide Guest Access page stays for administrators, under Governance. Role-controlled administrative navigation unchanged | `renspace-governed-changes.spec.ts`; `renspace.spec.ts` |
| 6 | Governance wording (§6) | "Managed", "Registered only", "Enrolment pending", each with a tooltip saying what it means. The row action follows the person's authority: View request, View, Review or Manage | `my-workspaces.spec.ts`; `manage-workspace.spec.ts` |
| 7 | "How do I have access?" (§7) | "Access via" on every row (Direct, the group's name, a Microsoft 365 group role, or "Multiple sources (n)"). The details list each way in: the chain from the person to the permission, whether it is nested, the effective role and the permission levels. One owner recorded twice is one line | `test_access_via_names_the_group_that_was_read`; `test_one_owner_keyed_twice_is_one_line_and_many_ways_are_counted`; screenshots below |
| 8 | SharePoint visitor shown as a Team member (§8) | Being in a Team is read from Microsoft 365 group membership only. "Open Teams" is offered to people in the Team; a person with site-only access gets "Open SharePoint" and a line saying they are not in the Team. A licence is never used as evidence of access | `test_my_workspaces.py` (team membership and team-link tests); `renspace-refinement.spec.ts` |
| 9 | Find & Request Access offered a request to people who already have access (§9) | Results say what access the person already has and how, and offer Open SharePoint, Open Teams (Team members) and Review or Manage instead of a request. Nothing is widened: the same search scope and information barriers | `test_access_requests.py::test_search_recognises_access_the_person_already_has`; `renspace-refinement.spec.ts` |
| 10 | "When was this checked?" (§10) | Three separate times beside Refresh: last refreshed by you, last inventory synchronisation, last membership check. Each workspace's details keep "Permissions last verified". Manual Refresh is unchanged | `test_the_three_times_are_separate`; `renspace-refinement.spec.ts` |
| 11 | Enrolment request with no approval action (§11) | Root cause found and fixed: P4.3 | `test_my_workspaces.py` (six enrolment tests); `renspace-refinement.spec.ts` |
| 12 | Access Governance counters did not match My Workspaces (§12) | The page now says it covers managed workspaces only. Scope not widened | `access-governance-page.tsx` |
| 13 | Access Reviews returned 36 MB (§13) | Paged on the server, 50 a page, searched and counted on the server: P4.6 | `test_my_requests.py` (paged reviews); benchmark below |

### P4.2 Functionality preserved

Not rewritten, and covered by the regression run in P4.7: workspace creation, registration by an administrator
(single and CSV), the permission resolution and its one inventory, direct, group and nested-group access,
access removal followed by Refresh, access requests and their approvals, Business Owner change requests,
guest requests, access reviews and their decisions, licence and service-entitlement enforcement and its audit,
Ownership Reconciliation, SaaS Administration, the RENORYS branding, colours and both themes. Service ON/OFF
configuration was not changed. No migration was added.

The inventory boundary is unchanged: a workspace is in the inventory only because it was created through
RenSpace or registered by an administrator. Enrolment is a change of state of a registered row, not a third
way in. There is still no tenant-wide discovery, no import, and no permission read of an unregistered
workspace (`test_normal_navigation_reads_nothing_from_the_tenant`, `test_an_unregistered_tenant_site_appears_nowhere`).

### P4.3 Enrolment approval: root cause, route and roles

**What was found.** The cause was not permissions and not the `NonRenSpaceTeams` request itself:

1. **The approval screen was never connected.** The API had "list enrolment requests" and "decide" endpoints,
   and nothing in the UI called them. A request could be raised and then seen by nobody.
2. **The requester is excluded by design** (no self-approval), so the person who raised it could not have
   decided it even with a screen. Cloud Aventa raised the UAT request, so Cloud Aventa is correctly not its approver.
3. **Approval did not finish the job.** The old decision left the workspace in "onboarding" for good; nothing
   ever made it Managed.

**The route now.**

| Step | Who | Where |
|---|---|---|
| Request | An owner of the registered workspace | The workspace's details → Request enrolment |
| Track | The requester | My Tasks → My Requests: stage, who can decide, what happens next. If the approver asks a question, the requester answers it here |
| Decide | An approver who is not the requester | My Tasks → Approvals: Approve, Reject (reason required) or Request information |
| Onboard | The approver, at approval | Division, sensitivity, personal data and external sharing are confirmed in the approval dialog. Anything mandatory that is missing is listed and blocks approval (two verified owners for Confidential and Strictly Confidential) |
| Result | The system | The workspace becomes **Managed** only when onboarding succeeds. Every step is audited |

**Who may approve** (permission `workspace.enrolment.approve`, resolved by the existing RBAC, never the
requester): a platform administrator; a RenSpace Administrator; a Workspace Approver whose scope (division or
workspace) covers this workspace. Not every administrator is an approver, and no role is granted
automatically. **If nobody is eligible**, the request says so, to the requester and to administrators, with
the remedy: a Service Administrator gives another person the RenSpace Administrator or Workspace Approver role
for the workspace's division under Administration → Users & Access.

**What approval does and does not do.** It creates the governance record from what was verified and
confirmed, and marks the row Managed. It changes **nothing** in Microsoft 365: no permissions, no external
sharing setting, no label, no retention, no ownership. Technical ownership enforcement stays OFF.

**The pending `NonRenSpaceTeams` request was not touched.** It was neither approved nor changed, and UAT data
was not read or edited to investigate it; the cause was established from the code and reproduced in tests.
After this deployment it should appear under My Tasks → My Requests for Cloud Aventa, and under My Tasks →
Approvals for an eligible approver who is not Cloud Aventa. **Not verified in UAT with a signed-in account.**
If Cloud Aventa is the only person holding an approving role in UAT, the request will show "nobody else is
authorised" with the remedy above: that is the control working, and it needs a second approver, not a bypass.

Limitation: a workspace that an administrator approved under the *old* flow (before this release) is still
"Enrolment pending" with no open request. It has no completion path in the UI; none is known to exist in UAT.

### P4.4 Teams access against SharePoint-only access

- In the Team: an owner or member of the Team's Microsoft 365 group, read from the group. Shown as
  "You are in the Team"; Open Teams and Open SharePoint are both offered.
- Site only: access through a SharePoint group or a direct grant on the Team's site (a Visitor, for example).
  Shown as site-only, with Open SharePoint and no Teams button. The Team link endpoint refuses such a person (403).
- The Team's link is read from Microsoft 365 when the button is pressed (`/teams/{id}`), not stored.
  **That read has not been run against the real tenant**; in tests it is the in-memory provider.
- The earlier UAT observation (a Team visible to someone not in it) is treated as a display matter, as
  instructed, not as a confirmed permission-engine defect. The resolution engine was not changed.

### P4.5 Synchronisation: design and measured freshness

Nothing was replaced. What exists, and what each time on the page means:

| What changed in Microsoft 365 | When RenSpace shows it | How |
|---|---|---|
| The person was added to or removed from a group (including a nested one) | Within 5 minutes, or at once on Refresh | The person's own memberships are read once (one paged `transitiveMemberOf`) and kept for 300 s per person. Refresh re-reads them, at most once every 20 s |
| A workspace's own permissions changed (a direct grant, a SharePoint group, a group given access) | At that workspace's next verification, or at once with "Verify now" in its details | A rotation re-verifies the 300 registered workspaces verified longest ago every 10 minutes |
| A workspace was created through RenSpace, or registered | At once | Written to the inventory by that action |
| RenSpace's own workspaces list | Daily | One listing a day of RenSpace's own workspaces; never the tenant |

**Achievable freshness, honestly.** Group membership changes: 5 minutes or better. Site-level permission
changes: the rotation covers 300 workspaces every 10 minutes, so **10,000 registered workspaces take about
5.6 hours for a full pass and 15,000 about 8.3 hours**. The five-minute target is therefore met for membership
changes and **not met** for site-level changes at this scale without Refresh or Verify now. There is no
Microsoft Graph change notification or delta query in use. Getting site-level changes to minutes needs one of
those, which is a design change and was not undertaken.

Two more limits. The membership cache and the Refresh throttle are per API instance (UAT runs at most one).
The UAT API scales to zero when idle, and the rotation only runs while it is awake, so after a quiet period
the "last inventory synchronisation" time can be old; it is shown, not hidden.

A list row is a cached view. It is never the authority for a sensitive action: managing a workspace, deciding
a request and opening a Team each re-check the caller's authority at the time, and management is refused when
a workspace's permissions could not be verified.

**Not measured:** the actual delay in UAT against the live tenant. The figures above are the configured
intervals and the arithmetic that follows from them.

### P4.6 Performance at 10,000 and 15,000 registered workspaces

**Method.** A throwaway local PostgreSQL database at schema head, synthetic data (two owners a workspace; one
person owns 1% and is a member of another 1%; a quarter are Teams), the real application in-process, the
scheduled sync disabled so it does not contend. `scripts/bench/renspace_pg_bench.py` with
`BENCH_SET=refinement`. The database was dropped afterwards. **In this environment every SQL round trip costs
about 0.1 s** (a local container on a laptop), so each time is close to the statement count times 0.1 s. The
statement and Microsoft 365 call counts carry over to a deployment; the times do not, and **no time was
measured in UAT**. The targets in the instruction are assessed against the local times, which is the harsher test.

*Owner of 1% (150 owned and 150 shared at 15,000), a running process. Cold is the first request for that page
and person; warm is the best of five repeats.*

| Journey | Target | 10,000 | 15,000 | SQL | Microsoft 365 calls | Payload | Met locally |
|---|---|---|---|---|---|---|---|
| My Workspaces, first load (All) | < 2 s | 0.85 s cold, 0.80 s warm | 0.87 s cold, 0.79 s warm | 9 | 0 | 41 KB | Yes |
| My Workspaces counters | — | 0.80 s cold, 0.67 s warm | 0.68 s, 0.67 s | 7 | First request for a person only: their own memberships. 0 after | 0.3 KB | — |
| Tab switch (Owned by Me, Shared with Me) | < 500 ms | 0.80 s, 0.79 s | 0.81 s, 0.76 s | 9 | 0 | 40 to 42 KB | **No** (see below) |
| Tab switch (Favourites, none starred) | < 500 ms | 0.60 s | 0.60 s | 6 | 0 | 66 B | **No** |
| Search by name | < 1 s | 0.62 s | 0.62 s | 6 | 0 | 66 B | Yes |
| Filter (Teams, Managed, owner) | < 1 s | 0.61 s | 0.62 s | 6 | 0 | 66 B | Yes |
| Access details, one workspace | < 1 s | 0.74 s | 0.74 s | 8 | 0 (stored grants; group names are resolved live only for group paths) | 1.2 KB | Yes |
| Find & Request Access search | — | 0.40 s | 0.41 s | 4 | 0 | 2.3 KB | — |
| My Tasks: My Requests | — | 1.0 s cold, 0.58 s warm | 0.97 s, 0.59 s | 6 warm | 0 warm | 21 B | — |
| My Tasks: enrolment approvals | — | 0.10 s | 0.10 s | 1 | 0 | 2 B | — |
| Access Reviews, one page | — | 0.44 s | 0.45 s | 5 | 0 | 23 to 31 KB | — |
| Landing figures | < 2 s | 1.6 s cold, 3 ms warm | 2.2 s cold, 5 ms warm | 16 to 21 cold, 0 warm | 0 to 1 cold | 1.5 KB | Cold at 15,000: **No**, by 0.2 s |
| Sidebar counters | < 1 s | 1.7 s cold, 3 ms warm | 1.3 s cold, 4 ms warm | 13 to 17 cold, 0 warm | 0 to 1 cold | 76 B | Cold: **No**. Warm: yes |

*Administrator (owns nothing; sees every workspace in the governance pages):*

| Journey | Target | 10,000 | 15,000 | SQL | Payload | Met locally |
|---|---|---|---|---|---|---|
| Administrative landing figures | < 2 s | 2.5 s cold, 2 ms warm | 5.5 s cold, 5 ms warm | 18 to 23 cold, 0 warm | 1.6 KB | **No** when cold. Yes for the 30 s it is cached |
| Sidebar counters | < 1 s | 2.3 to 3.7 s cold, 3 ms warm | 3.4 s cold, 4 ms warm | 13 to 27 cold, 0 warm | 84 B | **No** when cold |
| Access Reviews, one page of 50 | — | 0.95 s | 1.2 s | 5 | **30 KB** | — |
| Access Reviews, page 5; search | — | 0.88 s; 0.86 s | 1.05 s; 1.24 s | 5 | 30 KB; 6 KB | — |
| Access Reviews, the previous unpaged answer | — | 1.1 s | 1.8 s | 5 | **12.0 MB**; **18.1 MB** | — |

**Access Reviews payload.** The page the browser now loads is 30 KB at any estate size (50 rows), against
12 MB at 10,000, 18 MB at 15,000 and the 36 MB measured at 30,000. Search, the Due / Reviewed filter and the
counts are worked out on the server. The unpaged endpoint is kept for the callers that only count, and they
now ask for a slim answer. Honest limit: the server still reads every workspace in the caller's scope to
build a page, so an administrator's page time grows with the estate (0.95 s at 10,000, 1.2 s at 15,000). The
browser no longer pays for it; moving that filter into the database is the remaining step.

**Zero tenant discovery and zero site-by-site enumeration on sign-in: confirmed.** No list, tab, search,
filter, counter or landing request made a call to a Microsoft 365 provider, except the first request for a
person, which reads that person's own group memberships (one paged Graph call in a real tenant; the in-memory
stand-in used here counts as 13). No request enumerated sites.

**Concurrency: 20 people at once**, each making the same request (median, local):

| Request | 10,000 first / following | 15,000 first / following |
|---|---|---|
| My Workspaces counters | 5.7 s / 2.7 s | 4.6 s / 4.4 s |
| My Workspaces, All | 3.2 s / 2.2 s | 3.5 s / 4.3 s |
| Owned by Me | 3.1 s / 2.9 s | 4.0 s / 4.1 s |
| Access Reviews, one page | 1.4 s / 1.2 s | 2.9 s / 2.0 s |
| Sidebar counters | 5.9 s / 0.45 s | 7.9 s / 0.08 s |

These are queueing figures: the API holds at most 10 database connections, and here each statement takes
0.1 s, so 20 simultaneous requests of 6 to 9 statements wait on each other. They say the design is bound by
database round trips, not by the size of the estate (10,000 and 15,000 are alike). They do not predict UAT.

**What is not met, and why nothing more was changed.**

1. **Tab switch under 500 ms: not met locally** (0.6 to 0.8 s). It is 6 to 9 statements at 0.1 s each, not a
   scan: the time is the same at 10,000 and 15,000. With the database beside the API it should be well under
   the target, but that is an expectation, **not a measurement**.
2. **An administrator's first landing view and counters: not met when cold** (2.5 to 5.5 s), then served from
   the 30-second cache. This is the open finding from Part 3: the figures are still counted from every
   registered workspace. Database-side counting is the fix. It was not done here because it reaches into the
   landing and policy services, which is beyond a targeted refinement.
3. No distributed cache or queue was introduced: nothing measured calls for one.
4. Two readings in the first 10,000 run were spoiled when the laptop slept mid-run; those two were measured
   again and the second readings are the ones reported.

**Migration `0026`** (one index, "find a person's workspaces without reading every workspace") is still
**not applied to UAT**. The image-only deployment runs no migration and none was run. Purpose: owner lookups on
a large estate. Impact: one `CREATE INDEX` on `workspace_owners`; no data change. Backup: a database backup or
point-in-time restore point before applying. Rollback: `alembic downgrade 0025` drops the index. It needs your
separate approval. The release works without it. No new migration was added in this phase.

### P4.7 Tests

| Suite | Result |
|---|---|
| API (`pytest tests`) | **1409 passed, 33 skipped** (the 33 need PostgreSQL) |
| The 33, against a throwaway local PostgreSQL at schema head | **33 passed**, including the new store queries (four views, role filter, `access_many`, `due_sites`, `set_governance`) checked for the same answers as the in-memory store |
| Browser (Playwright, both themes), full suite of 84 | **76 passed, 6 failed, 2 skipped** (the two opt-in tests), on the code before the last three fixes. The six are explained below |
| Browser, after the fixes | Every spec that failed or touches the changed code was run again and **passes**: `find-access`, `my-requests`, `renspace-governed-changes`, `renspace`, `renspace-refinement` (now 10 tests), `my-workspaces`, `manage-workspace`, `workspace-registration`, `personalised-access`. **The whole suite (now 86 tests) was not run again from start to finish after the last fixes** |
| Type check | Clean |
| Design-system check | The same 2 older findings in `components/shared/restore-jobs.tsx` |

**The six failures, and what they found.** All six opened My Tasks straight after another person had made a
change. A recorded trace showed why: the page made about a dozen calls at once, two of them heavier than they
needed to be, and in this slow local database the list had not arrived within the test's 15 seconds. Later
tests then failed on the requests the earlier ones had left open. Three things were fixed (`556f374`):

1. My Tasks asked for the whole requests list a second time only to show a count. It now uses the figure the
   navigation has already loaded.
2. The enrolment list checked authority again for every decided request, and read other people's requests even
   on My Requests. Decided requests are no longer re-checked, My Requests reads only the person's own, and
   requests decided more than 30 days ago are left out (the page already hid them). Locally the approver's list
   went from 2.9 s to 0.5 s.
3. A small real defect in the workspace details: pressing the star before the details had finished loading
   acted on the list's older state, so a favourite could be set twice instead of cleared. The button now waits
   for the details. (The test that found it also had a loose button name, corrected.)

Targeted tests added or changed: enrolment (approver's view, self-approval refused, no eligible approver and
the remedy, missing onboarding details, approval to Managed with Microsoft 365 untouched, reject, request
information and answer); the four tabs and the role filter; access via, nested paths, duplicate owner, multiple
sources; Team membership against site-only access and the Team link; the three times; favourites after access
is removed; search recognising existing access; the own-requests-only enrolment list; paged Access Reviews; the
new `renspace-refinement.spec.ts` (five tests in each theme).

Covered by API tests and not in the browser: approving an enrolment through to Managed (the browser test
opens the approval dialog and then rejects, so the demo data is left as found). **Not covered by any
automated test:** anything against the live tenant.

No live Microsoft 365 permission or ownership was changed to produce any of this evidence.

### P4.8 UAT deployment

Deployed with `deploy/uat/deploy-uat-image.sh 556f374` (images only; no secret read, no setting
changed, no migration). The legacy `deploy-uat.sh` was not run. No rollback drill was repeated. The first attempt (8 December, about 23:48 UTC) built both images (ACR runs `db4n` API and `db4p` web, both Succeeded) and then lost its network connection (a DNS failure in the Azure CLI while polling, the laptop having slept) before updating the apps; nothing in UAT had changed. The state was checked (both runs Succeeded, both apps still on `452b842`) and the script run once more on 9 December: it found both images already built, built nothing, and updated the two apps. API `--0000023` to `--0000024`, web `--0000021` to `--0000022`.

| | Before | After |
|---|---|---|
| API image | `renorys-uat-api:452b842` (`--0000023`) | `renorys-uat-api:556f374` (`ca-renorys-uat-api--0000024`) |
| Web image | `renorys-uat-web:452b842` (`--0000021`) | `renorys-uat-web:556f374` (`ca-renorys-uat-web--0000022`) |

Verified afterwards: both apps Running on the new image, the new revisions Healthy with 100% of traffic (the previous revisions kept, inactive traffic 0); `/health` ok, storage postgres, database ready; `/api/v1/me/workspaces`, `/api/v1/inventory/enrolments?mine=true` and `/api/v1/governance/access-reviews/page` answer 401 without sign-in; the web answers 200; the API's environment-setting **names** are unchanged (fingerprint `be7398566378ef9c` before and after) and its secret **names** are unchanged (`azure-client-secret`, `database-url`, `sharepoint-cert-pem`, `sharepoint-key-pem`); no `RENORYS_OWNERSHIP_MODEL` setting, so the ownership model is the default `native` and technical ownership enforcement is OFF. No secret value was read.

**UAT URL:** https://ca-renorys-uat-web.delightfulstone-1994ed23.uksouth.azurecontainerapps.io

### P4.9 Screenshots

In [renspace-v1/](renspace-v1/), from the local demo data, Modern and Classic:

| | Modern | Classic |
|---|---|---|
| Four-tab My Workspaces | [modern](renspace-v1/refinement-modern-my-workspaces-four-tabs.png) | [classic](renspace-v1/refinement-classic-my-workspaces-four-tabs.png) |
| Simplified navigation | [modern](renspace-v1/refinement-modern-navigation.png) | [classic](renspace-v1/refinement-classic-navigation.png) |
| Shared with Me, "Access via" | [modern](renspace-v1/refinement-modern-shared-with-me-access-via.png) | [classic](renspace-v1/refinement-classic-shared-with-me-access-via.png) |
| Access-source details (nested group, site only) | [modern](renspace-v1/refinement-modern-access-source-details.png) | [classic](renspace-v1/refinement-classic-access-source-details.png) |
| A Team: two ways in, Open Teams | [modern](renspace-v1/refinement-modern-team-access-details.png) | [classic](renspace-v1/refinement-classic-team-access-details.png) |
| The three "last checked" times | [modern](renspace-v1/refinement-modern-last-checked-times.png) | [classic](renspace-v1/refinement-classic-last-checked-times.png) |
| Owned by Me, Registered only | [modern](renspace-v1/refinement-modern-owned-registered-only.png) | [classic](renspace-v1/refinement-classic-owned-registered-only.png) |
| My Tasks: My Requests | [modern](renspace-v1/refinement-modern-my-tasks-my-requests.png) | [classic](renspace-v1/refinement-classic-my-tasks-my-requests.png) |
| My Tasks: Approvals | [modern](renspace-v1/refinement-modern-my-tasks-approvals.png) | [classic](renspace-v1/refinement-classic-my-tasks-approvals.png) |
| My Tasks: Access Reviews | [modern](renspace-v1/refinement-modern-my-tasks-access-reviews.png) | [classic](renspace-v1/refinement-classic-my-tasks-access-reviews.png) |
| Find & Request Access: access already held | [modern](renspace-v1/refinement-modern-find-access-existing-access.png) | [classic](renspace-v1/refinement-classic-find-access-existing-access.png) |
| Enrolment: the requester's view | [modern](renspace-v1/refinement-modern-enrolment-requester.png) | [classic](renspace-v1/refinement-classic-enrolment-requester.png) |
| Enrolment: the approver's view | [modern](renspace-v1/refinement-modern-enrolment-approver.png) | [classic](renspace-v1/refinement-classic-enrolment-approver.png) |
| Enrolment: approval and onboarding dialog | [modern](renspace-v1/refinement-modern-enrolment-approve-dialog.png) | [classic](renspace-v1/refinement-classic-enrolment-approve-dialog.png) |

"Light and dark themes" in the instruction is read as the two themes the product has, Modern and Classic. The
application has no separate dark-mode switch; none was added or removed.

### P4.10 Limitations and what is still open

1. Nothing in this phase has been seen in UAT with a signed-in account. The retest list is P4.11.
2. The live "Open Teams" link and live group-name resolution have only run against the in-memory provider.
3. "Access via" names the group from the workspace's next verification onward. A workspace last verified
   before this release shows "Security group" in the list until it is verified again; its details resolve the
   name live (bounded to 4 seconds and 12 groups; a group beyond that keeps the stored description).
4. Site-level permission changes are not within five minutes at this scale without Refresh or Verify now (P4.5).
5. Tab switch and the administrator's cold landing view miss their targets locally (P4.6).
6. A workspace approved under the old enrolment flow has no completion path (P4.3).
7. Migration `0026` is not applied to UAT.
8. Caches and throttles are per API instance.

**Separate blockers, not undertaken in this phase, each needing its own approval:** live Microsoft 365
technical ownership validation; technical identity configuration; legacy deployment retirement and the shared
registry decision; production RBAC remediation; credential rotation; production release approval.

### P4.11 Short retest checklist

The full list is section 16 of the [acceptance checklist](../RENSPACE-V1-ACCEPTANCE-CHECKLIST.md). The short form:

1. My Workspaces shows four tabs; Owned by Me plus Shared with Me equals All Workspaces.
2. Owned by Me → Filter → Governance → Registered only shows what "Manage My Other Sites" showed.
3. A row's "Access via" names how you reach it; its details list each way in, once.
4. As a site Visitor of a Team's site: no "Open Teams", and it says you are not in the Team.
5. Find & Request Access for a workspace you already reach offers Open, not Request.
6. The sidebar has My Workspaces, Create Workspace, Find & Request Access, My Tasks. My Tasks has My Requests, Approvals, Access Reviews.
7. As Cloud Aventa: `NonRenSpaceTeams` is under My Tasks → My Requests with its stage and who can decide. No Approve button for you.
8. As an eligible approver who is not Cloud Aventa: it is under My Tasks → Approvals. Approve asks for division, sensitivity, personal data and external sharing; after approval the workspace is Managed and its Microsoft 365 permissions are unchanged.
9. Remove someone from a group in Microsoft 365, then Refresh as that person: the workspace leaves their list (or within 5 minutes without Refresh).
10. Access Reviews pages 50 at a time and loads quickly.
11. Both themes.

## Part 3: final closure and UAT acceptance preparation (8 December 2026)

This section reports the "Final Closure and UAT Acceptance Preparation" instruction. Sections 1 to 11 below
are the Part 2 report as delivered on 7 December and are kept as the record of that phase; where Part 3
changes something they say, it is corrected here. The instruction's last sentence arrived cut off ("Provide
one consolidated final report identifying only completed outstanding items, genuine"); this section is
written to what that sentence most plainly asks for: what was completed, and what is still open.

**Commits (local, not pushed, not merged):** `6ff0eb5`, `452b842`, and the documentation commit that follows.
**UAT:** `452b842`, image only.

### P3.1 Completed

| # | Instruction | What was done | Evidence |
|---|---|---|---|
| 1 | Technical ownership identity | The identity can be supplied by UPN or object ID. Ownership Reconciliation shows, for each configured identity, how it was supplied, whether the directory has it, and any problem. Enforcement is off everywhere. The proposed account was **not** looked up, created or configured | `tests/test_standalone_ownership.py`; `renspace-closure.spec.ts`; design document, "Technical ownership identity" |
| 2 | Single-owner workspaces | Approval precedence is: another eligible Business Owner; then a delegated Workspace Approver in scope; then an administrator **exception**. The exception needs `workspace.inventory.manage` at a scope that reaches the workspace, a justification of at least 20 characters, is never the requester or the person concerned, records the decision, and re-checks the minimum-owner rule when applied. Administrators are not approvers while an owner or delegate exists | `tests/test_workspace_changes.py` (45); `renspace-closure.spec.ts` |
| 3 | Standalone SharePoint sites | In V1. Model: the technical identity in the site's Owners group; Business Owners in the Members group; a Business Owner's direct Full Control removed. Site collection administrators are shown and never changed. Other privilege that undermines the separation is reported as an exception. Preview, controlled execution and rollback | `tests/test_standalone_ownership.py` (27), in-memory provider. **The SharePoint provider has never run against a tenant** |
| 4 | Teams channels | Deferred to V2 and recorded in the register. A Team's preview says that private and shared channels are not governed by reconciling the Team. No channel owner or member is changed | `tests/test_ownership.py`; register, "Deferred" |
| 5 | Security audit correction | Every refusal by the service-entitlement guard is audited: disabled service, missing entitlement, no licence seat, licence not valid, unauthorised service access. Recorded: actor, tenant, operation (method and route template), reason, time, correlation id. One event per person, operation and reason per 10 minutes, with a count of repeats. No URL, body, header or token is stored | `tests/test_denial_audit.py` (10); [../security/service-refusal-audit.md](../security/service-refusal-audit.md) |
| 6 | Performance | See P3.2 | Benchmark, P3.2 |
| 7 | UAT deployment security | Controlled retirement plan written (security document, section 7.4, steps P-0 to P-7). Rollback verified for the current release (section 7.6). No Azure identity, role, secret or setting was created or changed. The old script was not run | P3.4 |
| 8 | Live Microsoft 365 validation | Plan only: four scenarios (S1 to S4), the seven items to be shown to you before any change, and the permissions needed. **No live change was made** | Design document, "Validation plan" |
| 9 | Acceptance checklist | Rewritten: 15 sections, with the UAT URL, roles, exact steps and expected results. No step bypasses sign-in or MFA | [../RENSPACE-V1-ACCEPTANCE-CHECKLIST.md](../RENSPACE-V1-ACCEPTANCE-CHECKLIST.md) |

Section 5's row "Audit of denied operations — Partial" is superseded by row 5 above: **Verified (local)**.
Decisions D2 and D4 in section 9 are answered by rows 2, 3 and 4.

### P3.2 Performance at 30,000 registered workspaces, PostgreSQL

**Guest Access.** The limit is applied by PostgreSQL, not after loading. The database filters by the person's
scope and the search text, counts every match and returns one page (100 by default, 200 at most). The count is
of every match, so "Showing 1 to 100 of N" is exact. An owner's query can only return workspaces they own.
The previous release built every row and cut the list afterwards.

**Landing page.** Found by measuring: on the previous release the landing figures and the sidebar counters
**did not finish**, for an administrator or for anyone else. The cause was outside RenSpace: the AI-agent rule
context read each registered workspace's permission scan with its own query, on every page that counts policy
violations. That is fixed (one read; not built when there is no agent). Figures for someone who is not an
administrator are now worked out from their own workspaces. Landing figures and badge counts are cached for 30
seconds per tenant, person and exact permission set, and are dropped on any successful change through the API.
No page lists or scans the tenant.

**Method.** A throwaway local PostgreSQL database at schema head with 30,000 registered workspaces, the API
in-process, the scheduled tenant sync disabled so it does not contend. In this environment every SQL round
trip costs about 0.1 s, so time is close to the statement count times 0.1 s; a deployment with the database
alongside will be faster, in proportion. The database was dropped afterwards.

*Before and after, one cold request in a fresh process (so each figure includes about 1.2 s of first-request
start-up and 12 to 16 start-up statements):*

| Page | Person | Previous release (`1884aa6`) | This release (`452b842`) |
|---|---|---|---|
| Landing figures | Administrator | Not finished after 90 s (566 statements so far) | 7.1 s, 30 statements, 1.5 KB |
| Landing figures | Owner of 1% | Not finished after 90 s (499) | 3.7 s, 29 statements |
| Landing figures | Owns nothing | Not finished after 90 s (800) | 3.6 s, 29 statements |
| Sidebar counters | Administrator | Not finished after 90 s (588) | 5.0 s, 27 statements |
| Sidebar counters | Owner of 1% | Not finished after 90 s (782) | 2.5 s, 27 statements |
| Sidebar counters | Owns nothing | Not finished after 90 s (806) | 2.7 s, 26 statements |
| Guest Access, first page | Administrator | 4.3 s, 17 statements, 46 KB | 2.9 s, 21 statements, 46 KB |
| Guest Access, first page | Owner of 1% | 5.1 s, 16 statements | 2.3 s, 20 statements |
| Ownership Reconciliation list | Administrator | 3.8 s, 15 statements, 13.6 KB | 1.4 s, 16 statements, 14.5 KB |

An earlier, unbounded run of the previous release was stopped after 20 minutes without the first page
returning; it was issuing about one statement per registered workspace.

*This release, in a running process (cold: first request for that page and person; warm: best of five repeats):*

| Page | Person | Cold | Warm | Payload |
|---|---|---|---|---|
| Landing figures | Administrator | 8.4 s, 31 statements | 6 ms, 0 statements (cached) | 1.5 KB |
| Landing figures | Owner of 1% | 2.2 s, 20 | 4 ms, 0 | 1.5 KB |
| Landing figures | Owns nothing | 2.4 s, 20 | 4 ms, 0 | 0.3 KB |
| Sidebar counters | Administrator | 6.0 s, 14 | 4 ms, 0 | 70 B |
| Sidebar counters | Owner of 1% | 1.3 s, 13 | 4 ms, 0 | 64 B |
| Guest Access, first page | Administrator | 0.95 s, 9 | 0.94 s, 9 (not cached) | 46 KB |
| Guest Access, first page | Owner of 1% | 0.87 s, 9 | 0.81 s, 9 | 46 KB |
| Guest Access, page 5 | Administrator | 0.89 s, 9 | 0.91 s, 9 | 46 KB |
| Guest Access, search | Administrator | 0.89 s, 9 | 0.88 s, 9 | 4.7 KB |
| Guest Access | Owns nothing | 0.11 s, 1 | 0.10 s, 1 | 0.1 KB |
| Access Reviews | Administrator | 5.1 s, 6 | 4.6 s, 5 | **36 MB** |
| Access Reviews | Owner of 1% | 0.66 s, 7 | 0.48 s, 5 | 388 KB |
| My Workspaces | Owner of 1% | 3.2 s, 8 | 3.2 s, 8 | 36 KB |
| Approvals (ownership changes) | Anyone | 0.1 to 0.3 s, 1 | 0.1 s, 1 | 12 B |

The running-process figures for the Ownership Reconciliation list (3.3 s cold, 2.9 s warm, 2 statements) were
taken **before** that list was moved to database paging. After the change only the fresh-process figure above
(1.4 s including start-up) was taken; the running-process figure was not re-measured.

**Open performance findings (not fixed, not hidden):**

1. **An administrator's first view after a restart or a change is slow at this scale** (5 to 8 s here): the
   figures are still worked out from every registered workspace. The cache hides it for 30 seconds at a time.
   Database-side counting is the fix; it was not done in this phase.
2. **The administrator's Access Reviews list returns every workspace in one answer (36 MB at 30,000).** The page
   is older than this phase and was not redesigned. It needs the same paging Guest Access now has.
3. **My Workspaces for an owner of 300 workspaces takes 3.2 s.** Not investigated in this phase.
4. **The cache and the audit throttle are per API instance.** With two instances a person can see figures up to
   30 seconds old after a change made through the other instance, and a refusal can be recorded once per instance.
5. **Migration `0026` (one index) is not applied to UAT.** The image-only deployment runs no migration. The
   release works without it; owner lookups on a large estate are slower without it. Applying it is a schema
   change to the UAT database and was left for your go-ahead.

### P3.3 Tests

| Suite | Result |
|---|---|
| API (`pytest`) | **1397 passed, 33 skipped** (the skipped need PostgreSQL) |
| The 33 skipped, against a throwaway local PostgreSQL at migration `0026` | **33 passed** |
| Browser (Playwright, both themes) | **76 tests: 74 passed, 2 skipped** (the same two opt-in tests as in section 4) |
| Type check | Clean |
| Design-system check | The same 2 older findings in `components/shared/restore-jobs.tsx` |

Regression testing found two defects in this phase's own work, both fixed before the commit: the new
technical-identities route was missing from the permission map (it would have answered 403 with enforcement
on), and the administrator's list search failed on PostgreSQL after the paging change.

### P3.4 UAT deployment and rollback

| | |
|---|---|
| Mechanism | `deploy/uat/deploy-uat-image.sh` (image only). The old script was not run |
| Version | `452b842`; revisions `ca-renorys-uat-api--0000023`, `ca-renorys-uat-web--0000021` |
| Health | `status: ok`, `storage: postgres`, `databaseReady: true`, `authMode: required` |
| Without a token | 401, including the new routes |
| Settings and secrets | Names unchanged before and after. No value was read. No ownership setting is set |
| Rollback, current release | `452b842` → `4c3cff3` → `452b842`, each about 2 to 5 minutes, healthy after each (security document, section 7.6) |
| Not applied | Migration `0026` |

The first attempt to deploy built both images and then failed on a DNS error on this machine before either
app was changed; it was run again and completed.

### P3.5 Still outstanding

| | What | Waiting on |
|---|---|---|
| O1 | Signed-in UAT acceptance (the checklist) | You: it needs your sign-in and MFA |
| O2 | Live Microsoft 365 ownership validation (S1 to S4), including the first real run of the standalone-site provider | You: the technical ownership identity (verified to exist, with no administrator role) and the approved test workspaces. Before each change you will be shown the seven items the instruction lists |
| O3 | Retirement steps P-1 to P-3 and P-6 for the old UAT script | Your go-ahead (P-2: registry scope; P-3: a database role on the shared server) |
| O4 | Steps P-4 and P-7 (production RBAC; production credential rotation) | **Separate, explicit approval.** Production release blockers |
| O5 | Migration `0026` on the UAT database | Your go-ahead |
| O6 | Performance findings 1 to 4 in P3.2 | A decision on whether they are in V1 |
| O7 | Private and shared channel ownership | V2 |

**RenSpace V1 is not production-ready.** O1, O2 and O4 are each enough to prevent that.

### P3.6 Screenshots added

| | Modern | Classic |
|---|---|---|
| Administrator exception | ![](renspace-v1/modern-administrator-exception.png) | ![](renspace-v1/classic-administrator-exception.png) |
| Standalone site ownership and the technical identity check | ![](renspace-v1/modern-standalone-site-ownership.png) | ![](renspace-v1/classic-standalone-site-ownership.png) |

## 1. Summary

_Sections 1 to 11: Part 2, as delivered on 7 December (UAT `4c3cff3` at the time)._

Everything in the "Outstanding Implementation and UAT Acceptance" instruction that does not depend on
something only you can supply is built, tested and on UAT.

| | |
|---|---|
| Built since UAT `91d1072` | Navigation restored; RenSpace labels in Administration; ownership change requests; guest access requests and removal; access reviews that decide every kind of access; ownership preview, rollback and the administrator's reconciliation page; standalone-site assessment; restriction of the old UAT deployment script |
| Switched off, everywhere | Technical ownership enforcement. No workspace's Microsoft 365 owners were changed |
| Waiting on you | The UAT technical ownership identity and test workspaces (to run the Microsoft 365 validation plan); signed-in acceptance in UAT; four decisions (section 9) |
| Not verified | Anything that needs a signed-in UAT session or a live Microsoft 365 change. Each is marked below; none is described as verified |
| Still blocking production | The credential exposure of 7 December and its rotation; the new finding in section 7 |

## 2. What you can do in UAT now

1. **Change a Business Owner by request.** Manage Workspaces → a workspace → Access → "Request an ownership change". Another owner approves it under Approvals. Nothing changes before that.
2. **Ask for a guest to be given access,** or remove one, from Guest Access. Only for guests already in the directory, and only where the workspace's sharing policy allows it.
3. **Complete an access review** with a decision for each kind of access, and see what could not be reviewed and why.
4. **Preview an ownership reconciliation** under Administration → Ownership Reconciliation. It shows what would change and how it would be undone. It can't be run while the model is off.

The step-by-step acceptance script, with roles and expected results, is
[../RENSPACE-V1-ACCEPTANCE-CHECKLIST.md](../RENSPACE-V1-ACCEPTANCE-CHECKLIST.md).

## 3. Traceability matrix

Statuses: **Verified** = Implemented and verified by automated tests (local) · **Not verified** = Implemented but not
verified in the way that matters for the requirement (usually live in UAT or against Microsoft 365) ·
**Partial** = Partially implemented · **Blocked** = Blocked by a genuine external dependency · **Not implemented**.

"UAT evidence" is what was observed on UAT without signing in. No signed-in UAT session was available to
this work, so every signed-in check is "Pending: checklist section N".

| § | Requirement | Status | Component | Automated test evidence | UAT evidence | Known limitation | Outstanding action |
|---|---|---|---|---|---|---|---|
| 1 | Status wording "Implemented — Pending UAT Acceptance"; nothing incomplete called production-ready | Verified (documents) | `FEATURE-COMPLETION-REGISTER.md`, specification header, this report | n/a | n/a | — | — |
| 2 | "RenSpace" in customer-facing service labels in Administration; identifiers, contracts and assignments unchanged | Verified | `lib/renspace.ts`; role and service display names | `administration.spec.ts`, `personalised-access.spec.ts`; API suite unchanged for ids | Pending: checklist 1.1, 1.5 | Display names only. Role ids are still `builtin:workspace-*` | Visual acceptance |
| 3 | Darker accessible text shades; brand palette for fills; both themes | Verified | `app/globals.css` | Contrast measured and recorded in the stylesheet; `renspace.spec.ts` | Pending: checklist 1.3 | — | Visual acceptance |
| 4a | Migration and Archive & Restore keep their previous place | Verified | `components/app-shell/nav-config.ts`, `components/classic/app-shell/nav-config.ts` | `personalised-access.spec.ts`; Classic compared with the baseline tag | Pending: checklist 2.2 | — | — |
| 4b | Sidebar screenshots for four kinds of person | Verified (local) | `e2e/tests/renspace-evidence.spec.ts` | Asserts what each person is and isn't offered, with enforcement on | Not captured on UAT (needs sign-in) | Local demo identities | Section 10 |
| 5a | Reviews cover direct, Microsoft 365 group, security group, nested group, unique permissions, guests, Business Owners, technical ownership exceptions | Verified | `review_scope_service.py`, `governance_service.py`, `access-reviews-page.tsx` | `test_review_scope.py`, `test_governance.py`, `renspace-governed-changes.spec.ts` | Pending: checklist 5 | Private and shared channel membership is not read, so not reviewed; the review says so | Decision D4 |
| 5b | Cycles 12 / 8 / 4 months, configurable | Verified | Existing settings | `test_governance.py`, `workspace-governance.spec.ts` | Pending: checklist 5.5 | — | — |
| 5c | Completion needs every mandatory decision; unsupported kinds not silently left out | Verified | `review_scope_service.check` | `test_review_scope.py`; browser test refuses an incomplete sign-off | Pending: checklist 5.2, 5.3 | — | — |
| 6a | Owner sees guests, access, status, sponsor, expiry; no tenant guest directory | Verified | `renspace_service.guests`, `guest-access-page.tsx` | `test_renspace.py`, `renspace.spec.ts` | Pending: checklist 6 | Guests come from the last permission scan; a workspace never scanned says so. Shared-channel external participants are not shown | — |
| 6b | Request new guest access; request removal; recertification | Verified (API) / Not verified (live) | `workspace_change_service.py` | `test_workspace_changes.py` (approve, domain rules, expiry lapse, removal) | Pending: checklist 7 | Existing directory guests only: no invitation. The approved path is tested at the API, not in the browser. Removal applies at once (it reduces access) | Live check in UAT |
| 6c | Never bypass Microsoft 365 policy; never enable sharing | Verified | `guest_rule`, `guest_block` | `test_workspace_changes.py` | Pending: checklist 7.3 | — | — |
| 7 | Business Owner is not a native owner; group-connected → Member; primary and secondary kept; last owner protected; audited | Verified (in-memory) / Not verified (Microsoft 365) | `domain/ownership.py`, `access_service.py` | `test_ownership.py`, `test_workspace_changes.py` | UAT runs the native model: nothing to observe | **Enforcement is off.** Against Microsoft Graph it is unproven | Blocked on D1 |
| 8 | Owner changes by request and approval; no self-approval; nothing applied early; My Requests and Approvals; administrator exception only by policy | Verified (API and browser) / Not verified (live) | `workspace_change_service.py`, `workspace-changes.tsx` | `test_workspace_changes.py` (34), `renspace-governed-changes.spec.ts` | Pending: checklist 4 | A workspace with one owner and no delegated approver can't change its owner | Decision D2 |
| 9a | No global enforcement; no hard-coded accounts; no passwords stored | Verified | `config.py` (identities only) | `test_ownership.py` | UAT setting names read: none of the ownership settings is set | — | — |
| 9b | Microsoft 365 validation plan | Blocked | `design/renspace-ownership.md` | n/a | Not run | Needs the UAT technical identity and test workspaces | D1 |
| 9c | Preview before changing native ownership; rollback; no production workspace touched | Verified (in-memory) / Not verified (Microsoft 365) | `ownership_service.preview`, `rollback` | `test_ownership.py` | Pending: checklist 8 | Reconcile and rollback have never run against Microsoft Graph | Blocked on D1 |
| 10 | Standalone sites assessed, not assumed equivalent; limitations documented | Partial | `ownership_service.standalone_assessment` | `test_ownership.py` | Pending: checklist 8 | Assessment only. Site collection administrators aren't read. RENORYS changes nothing on these sites | Decision D4 |
| 11 | Teams channels assessed (standard, private, shared); nothing destructive | Partial (assessment and documentation only) | `design/renspace-ownership.md` | n/a | n/a | Private and shared channel owners and members are not read or changed | Decision D4 |
| 12 | Administrator reconciliation without using the API | Verified (local) | `ownership-reconciliation-page.tsx` | `renspace-governed-changes.spec.ts` | Pending: checklist 8 | Run and Roll back are unavailable while the model is off | — |
| 13 | Registered-inventory architecture unchanged; suitable for about 30,000 sites | Verified (unchanged) / Partial (scale) | Inventory code | No inventory or store file changed since `552fac8` (`git diff`); section 6 | n/a | RenSpace pages were timed with 30,000 *registered* workspaces in memory only, not on Postgres | Section 6 |
| 14 | Security, licensing and audit validation | See section 5 | | | | Entitlement-guard refusals are not audited | Section 5 |
| 15 | Usable at narrow widths; nothing published in Teams | Verified (local) | Shared pages | `renspace-governed-changes.spec.ts` at 390 and 820 px, both themes | Pending: checklist 10 | Not tested inside the Teams client | — |
| 16a | Record the deploy-script finding in the security workstream | Verified (document) | `security/credential-rotation-procedure.md` §7 | n/a | n/a | — | — |
| 16b | Image-only UAT deployment preserved and validated; needs no production secret or resource | Verified | `deploy/uat/deploy-uat-image.sh` | Script reads only the registry, the environment's domain and two identifiers from UAT's own plain settings | Used for the drill and this release; setting names and secret names identical before and after | It shares the resource group with production, so the operator's Azure role still spans both | D3 (R-2) |
| 16c | Retire or restrict the obsolete mechanism | Partial: restricted, retirement proposed | `deploy/uat/deploy-uat.sh` guard | Guard checked by reading and a syntax check. **The script was not executed** | n/a | A guard, not an access control | D3 |
| 16d | Rollback restores the intended images and stays compatible | Verified on UAT | Image-only script | n/a | Drill: `91d1072` → `552fac8` → `91d1072`, about two minutes each way; `/health` ok each time; settings and secret names unchanged | Signed-in behaviour after rollback not checked | — |
| 17 | Explain every skipped test; don't call an untested control verified; authenticated UAT acceptance or exact manual steps | Verified (document) | Section 4; the checklist | n/a | No signed-in session: manual steps supplied instead. MFA was not bypassed | — | Your acceptance run |
| 18 | Documents updated; matrix; UAT deployment; screenshots in both themes | Verified | This report | n/a | Section 8 | Screenshots are from the local build with demo data | — |

## 4. Tests

| Suite | Result |
|---|---|
| API (`pytest`) | **1331 passed, 27 skipped** |
| The 27 skipped, run against a throwaway local Postgres | **27 passed** |
| Browser (Playwright, both themes) | **70 tests: 68 passed, 2 skipped (explained below)** |
| Type check | Clean |
| Design-system check | 2 findings, both in `components/shared/restore-jobs.tsx`, both older than RenSpace |

### The 27 skipped API tests

All 27 skip for one reason: they need a PostgreSQL database, and the default run uses the in-memory store.

| Tests | Count | What they cover | Security, ownership or entitlements? |
|---|---|---|---|
| `test_repositories.py` | 25 | The Postgres repositories: workspaces, requests and their approval stages, migrations, audit, bootstrap, the cross-instance record lock | **Partly.** Three matter for security: "only one caller moves a request out of approval" (no double decision), the audit trail tests, and the record lock across instances |
| `test_inventory_pg.py` | 1 | Postgres inventory gives the same answers as the in-memory one, including who can see which site | **Yes:** per-person visibility |
| `test_directory_pg.py` | 1 | Postgres directory index matches the in-memory one | Indirectly: identity lookups |

They were run locally against a throwaway database with the schema at head: all 27 passed. So these controls are
verified on local Postgres. They are **not** verified against the UAT database, and nothing was run against it.

### The 2 skipped browser tests

| Test | Why it skips | Security, ownership or entitlements? |
|---|---|---|
| `live-external-collaboration.spec.ts` | Opt-in only. It creates a real Microsoft 365 group, site and security groups that can't be deleted by the API | **Yes: external sharing and guest configuration against live Microsoft 365. Not verified in this phase** |
| `migration.spec.ts` "a migration started from the UI runs to completion" | Needs a real source and a migration engine | No. Not RenSpace |

`production.spec.ts` is excluded from local runs by configuration, and `renspace-evidence.spec.ts` (the screenshots) runs only when asked for.

## 5. Security, licensing and audit validation

| Control | How it was checked | Status |
|---|---|---|
| Service entitlement | `test_entitlements.py`, `test_rbac.py`; browser test with enforcement on: API refuses unassigned services with 403, navigation hides them | Verified (local). UAT: checklist 3, 9.1, 9.2 |
| Licence allocation (seats) | `test_licence_seats.py`, `test_rbac.py` (one seat per person, none left for the next) | Verified (local) |
| Time-limited roles | `test_rbac.py` (expired, future, suspended and pending grant nothing; an expired role releases its entitlement) | Verified (local). UAT: checklist 9.7 |
| Resource-level permissions | `test_workspace_changes.py`, `test_ownership.py` route tests, `test_api_authorisation.py` | Verified (local) |
| Tenant isolation | `test_auth.py` (token from another tenant refused), `test_entitlements.py` (licence for another tenant rejected), `test_service_admin.py` | Verified (local). Each deployment serves one tenant |
| Provider and customer administrator separation | `test_service_admin.py` | Verified (local); unchanged by RenSpace |
| Direct API authorisation | `test_auth_everywhere.py` (every route has an identity check), `test_api_authorisation.py`; UAT returns 401 without a token | Verified (local); unauthenticated refusal verified on UAT |
| Manual URL denial | `personalised-access.spec.ts` ("an unassigned module can't be opened directly"); `renspace-governed-changes.spec.ts` (owners are not offered Ownership Reconciliation) | Verified (local). UAT: checklist 3.3, 8.4 |
| Hidden means not found | `test_workspace_changes.py` (someone with no part in a request or workspace gets not-found), `test_ethical_wall.py` | Verified (local). UAT: checklist 9.3 |
| Notification visibility | `test_request_notifications.py`; new `test_only_the_people_who_can_decide_are_notified` | Verified (local) |
| Audit of successful operations | Change, decision, apply, removal, lapse, reconciliation steps: asserted in `test_workspace_changes.py`, `test_ownership.py` | Verified (local) |
| Audit of denied operations | Refused decisions, refused direct owner changes and the refused administrator exception are asserted | **Partial.** A refusal by the shared service-entitlement guard returns 403 and is **not** audited. Older than RenSpace; in a frozen area; not changed |
| No duplicate roles or entitlements | No role or entitlement was added: `git diff` of the role catalogue shows display names only | Verified |
| No credential or token exposure | No secret was read, printed or written in this phase. Command output was filtered | Verified for this phase |
| External sharing against live Microsoft 365 | — | **Not verified** (the live test is opt-in and was not run) |

## 6. Inventory architecture and scale

- **Unchanged.** No file under the inventory service, the store or the migrations changed since `552fac8`. RenSpace
  reads registered workspaces only; it never lists or scans the tenant.
- **Why 30,000 tenant sites don't reach RenSpace pages:** the tenant's sites live in the inventory tables, which
  were benchmarked at 30,000 sites earlier (development log). RenSpace pages work from the registered subset.
- **Measured, 30,000 registered workspaces, in-memory store, best of three:**

| Page | An owner of 1% | An administrator |
|---|---|---|
| RenSpace landing figures | 0.20 s | 1.55 s |
| Guest Access | 0.03 s | 0.34 s (was 0.44 s and a **13.5 MB** answer; now bounded to 100 with search, 45 KB) |
| Access Reviews | 0.09 s | 0.56 s |
| Ownership Reconciliation list | refused | 0.25 s (bounded to 50 with search) |

- **Limits of this measurement:** it is not Postgres, and it has no permission scans. The administrator's landing
  figures recompute over every registered workspace on each load; at 30,000 registered workspaces that should be
  cached or counted in the database before production. Not done; recorded as a follow-up.

## 7. Credential and UAT deployment workstream

- **Finding recorded** ([../security/credential-rotation-procedure.md](../security/credential-rotation-procedure.md), section 7):
  the original `deploy/uat/deploy-uat.sh` reads the production Function App's settings, secrets included, into
  the operator's shell and copies them into UAT. Severity high.
- **Restricted:** it now refuses to run unless explicitly approved for the run. It was not executed.
- **Proposed retirement** (section 7.4): UAT-only credentials, remove UAT deployers' right to read production
  settings, a Key Vault-based settings script, delete the old script, then rotate production. Each step needs your approval.
- **Image-only deployment** is the normal mechanism, was used for everything here, and reads no secret and no
  production resource.
- **Rollback drill on UAT:** `91d1072` → `552fac8` → `91d1072` with the image-only script. Both directions took
  about two minutes. `/health` was ok after each. Setting names and secret names were identical before and after.
  No migration separates the two versions, and RenSpace's new settings are optional, so the image swap is compatible.
- **Not done, by instruction:** no production credential rotated, no production configuration changed.

## 8. UAT deployment

| | |
|---|---|
| Mechanism | `deploy/uat/deploy-uat-image.sh` (image only) |
| Version | `4c3cff3` |
| Health | `status: ok`, `storage: postgres`, `databaseReady: true`, `graphConfigured: true`, `authMode: required` |
| Without a token | API returns 401 |
| Settings and secrets | Unchanged: same names before and after. None of the ownership settings is set |
| Rollback | `deploy/uat/deploy-uat-image.sh 91d1072` (or `552fac8`) |

## 9. Decisions needed from you

| # | Decision | Why it matters |
|---|---|---|
| D1 | The UAT technical ownership identity (a UPN or object id, never a password) and the test workspaces | Without them the ownership model can't be validated against Microsoft 365, and stays off |
| D2 | Single-owner workspaces with no delegated Workspace Approver: delegate approvers, or enable the audited administrator exception | Today such a workspace can't change its owner |
| D3 | Approve the retirement steps for the old UAT deployment script | It is restricted, not removed |
| D4 | Standalone sites and private or shared channel owners: bring them into the model, and when | Today they are assessed or documented, not managed |

## 10. Screenshots

Local build, demo data. Sidebars were taken with entitlement enforcement on.

### Sidebars

| Person | Modern | Classic |
|---|---|---|
| RenSpace-only user | ![](renspace-v1/sidebar-renspace-only-modern.png) | ![](renspace-v1/sidebar-renspace-only-classic.png) |
| Multi-service user (RenSpace, Migration, Archive & Restore) | ![](renspace-v1/sidebar-multi-service-modern.png) | ![](renspace-v1/sidebar-multi-service-classic.png) |
| RenSpace administrator | ![](renspace-v1/sidebar-renspace-administrator-modern.png) ![](renspace-v1/sidebar-renspace-administrator-modern-administration.png) | ![](renspace-v1/sidebar-renspace-administrator-classic.png) |
| Platform administrator | ![](renspace-v1/sidebar-platform-administrator-modern.png) ![](renspace-v1/sidebar-platform-administrator-modern-administration.png) | ![](renspace-v1/sidebar-platform-administrator-classic.png) |

Modern opens one group at a time, so administrators have a second picture with Administration open.

### Pages

| Page | Modern | Classic |
|---|---|---|
| RenSpace landing | ![](renspace-v1/modern-01-landing.png) | ![](renspace-v1/classic-01-landing.png) |
| My Workspaces | ![](renspace-v1/modern-02-my-workspaces.png) | ![](renspace-v1/classic-02-my-workspaces.png) |
| Create Workspace | ![](renspace-v1/modern-03-create-workspace.png) | ![](renspace-v1/classic-03-create-workspace.png) |
| Find & Request Access | ![](renspace-v1/modern-04-find-request-access.png) | ![](renspace-v1/classic-04-find-request-access.png) |
| My Requests | ![](renspace-v1/modern-05-my-requests.png) | ![](renspace-v1/classic-05-my-requests.png) |
| Approvals | ![](renspace-v1/modern-06-approvals.png) | ![](renspace-v1/classic-06-approvals.png) |
| Access Reviews | ![](renspace-v1/modern-07-access-reviews.png) | ![](renspace-v1/classic-07-access-reviews.png) |
| Guest Access | ![](renspace-v1/modern-08-guest-access.png) | ![](renspace-v1/classic-08-guest-access.png) |
| Ownership Reconciliation | ![](renspace-v1/modern-09-ownership-reconciliation.png) | ![](renspace-v1/classic-09-ownership-reconciliation.png) |
| Ownership on a workspace | ![](renspace-v1/modern-ownership.png) | ![](renspace-v1/classic-ownership.png) |
| Ownership change request | ![](renspace-v1/modern-ownership-change-request.png) | ![](renspace-v1/classic-ownership-change-request.png) |
| The request awaiting approval | ![](renspace-v1/modern-ownership-change-approval.png) | ![](renspace-v1/classic-ownership-change-approval.png) |
| Guest access request | ![](renspace-v1/modern-guest-access-request.png) | ![](renspace-v1/classic-guest-access-request.png) |
| Access review decisions | ![](renspace-v1/modern-access-review-decisions.png) | ![](renspace-v1/classic-access-review-decisions.png) |
| Guest request at 390 px | ![](renspace-v1/modern-guest-request-390.png) | ![](renspace-v1/classic-guest-request-390.png) |

## 11. What was not done

- No production change, no production deployment, no merge to the release branch, nothing pushed.
- Technical ownership enforcement was not enabled anywhere.
- No Microsoft 365 object was created or changed.
- No signed-in UAT check: sign-in and MFA were not bypassed.
- Nothing was published or pinned in Microsoft Teams.
- The old UAT deployment script was not run.
