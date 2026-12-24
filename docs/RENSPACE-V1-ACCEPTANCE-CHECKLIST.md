# RenSpace V1: UAT acceptance checklist

For the owner's manual acceptance of RenSpace V1 in UAT. One row is one action: who does it, the exact step,
and what must be seen. Mark each Pass or Fail and note anything different.

**Status of RenSpace V1: Implemented — Pending UAT Acceptance.** It is not production-ready. Production is
unchanged and production deployment is not authorised.

| | |
|---|---|
| **UAT URL** | https://ca-renorys-uat-web.delightfulstone-1994ed23.uksouth.azurecontainerapps.io |
| **UAT API health** | https://ca-renorys-uat-api.delightfulstone-1994ed23.uksouth.azurecontainerapps.io/health |
| **Version** | `5f72fb9` (API and web images; deployed 9 December 2026). The module is now called **Workspaces**; "RenSpace" in sections 1 to 16 is its earlier name |
| **Themes** | Do sections 1 to 12 in both Modern and Classic (the theme switch is in the user menu) |
| **Sign-in** | Sign in normally with each account, with MFA. No step bypasses sign-in or MFA, and none was bypassed to prepare this |

## Test roles

All accounts are in the UAT tenant (`@CloudAventa.onmicrosoft.com`).

| Role in this checklist | Account | Must hold |
|---|---|---|
| **Platform admin** | `CloudAventa` | Platform administrator (as configured) |
| **Service admin** | `renorys.test.wsadmin` | RenSpace Administrator, tenant scope. No other service |
| **Owner A** | `renorys.test.workspace` | RenSpace User. Primary Business Owner of test workspace **UAT-A** |
| **Owner B** | `renorys.test.multi` | RenSpace User, Migration Requester, Archive Requester. Secondary Business Owner of **UAT-A** |
| **Ordinary user** | `renorys.test.all` (or any account with RenSpace User that owns nothing) | RenSpace User only for this test; owns no workspace |
| **Unentitled user** | `renorys.test.none` | No role at all |

**Set up once (Platform admin):**

1. Administration → Users & Access: confirm the roles above.
2. Administration → Service Management: RenSpace is **On**. Entitlement enforcement **On**.
3. A registered test workspace **UAT-A**: Owner A primary, Owner B secondary, external sharing allowing
   guests, and a completed permission scan.
4. A registered test workspace **UAT-S** with **one** Business Owner (Owner A) and no delegated approver.
5. One guest account that already exists in the UAT directory.

## 1. RenSpace branding

| # | Role | Step | Expected |
|---|---|---|---|
| 1.1 | Owner A | Sign in. Read the sidebar group name, the page titles and Home | "RenSpace" everywhere. No "Workspace Governance" as a service name |
| 1.2 | Owner A | Click the RenSpace group name | Landing page: "RenSpace", "Powered by RENORYS", the strapline and the six stages |
| 1.3 | Platform admin | Administration → Users & Access → role list | "RenSpace User", "RenSpace Administrator" |
| 1.4 | Any | Find any status (Awaiting Approval, Rejected, Overdue) | A word beside the colour, never colour alone; small text is readable in both themes |

## 2. Navigation

| # | Role | Step | Expected |
|---|---|---|---|
| 2.1 | Owner A | Open the RenSpace group | My Workspaces, Create Workspace, Find & Request Access, My Tasks, in that order. My Tasks has the tabs My Requests, Approvals and Access Reviews |
| 2.2 | Owner B | Open the RenSpace group | The same, then an "Operations" heading with Migrations and Archive & Restore |
| 2.3 | Owner A | Look for Migrations, Archive & Restore, Administration | None of them |
| 2.4 | Any | Open `/?view=approvals`, then `/?view=my-workspaces` | My Tasks on its Approvals tab; the My Workspaces page |

## 3. Service activation

| # | Role | Step | Expected |
|---|---|---|---|
| 3.1 | Platform admin | Administration → Service Management → switch RenSpace **Off** | Confirmed and audited |
| 3.2 | Owner A | Reload | No RenSpace group. `/?view=my-workspaces` shows the no-access page, not data |
| 3.3 | Platform admin | Switch RenSpace **On** | Confirmed and audited |
| 3.4 | Owner A | Reload | RenSpace is back, with the same workspaces |

## 4. Workspace creation

| # | Role | Step | Expected |
|---|---|---|---|
| 4.1 | Owner A | Create Workspace → choose a type → complete the form with Owner B as secondary → Submit | A request, "Awaiting Approval". No workspace exists yet |
| 4.2 | Owner A | My Requests | The request, with what it is waiting for |
| 4.3 | Approver (as your policy names) | Approvals → approve | Provisioning starts; the request shows its steps |
| 4.4 | Owner A | My Workspaces, after provisioning | The new workspace, Owner A as primary owner |

## 5. My Workspaces

| # | Role | Step | Expected |
|---|---|---|---|
| 5.1 | Owner A | My Workspaces | Only registered workspaces Owner A owns, is a member of or reviews. UAT-A is there |
| 5.2 | Owner A | Use the four tabs (All Workspaces, Owned by Me, Shared with Me, Favourites) and the search box | Counts match the rows; Owned by Me plus Shared with Me equals All Workspaces; search narrows the list |
| 5.3 | Ordinary user | My Workspaces | Empty, with an explanation. No other person's workspace |

## 6. Find and Request Access

| # | Role | Step | Expected |
|---|---|---|---|
| 6.1 | Ordinary user | Find & Request Access → search for UAT-A → Request access with a reason | "Awaiting Approval". No access yet |
| 6.2 | Ordinary user | Search for a workspace behind an ethical wall they are outside | Not listed; its name is not revealed |
| 6.3 | Owner A | Approvals → approve the request from 6.1 | The Ordinary user becomes a member of UAT-A |

## 7. My Requests

| # | Role | Step | Expected |
|---|---|---|---|
| 7.1 | Ordinary user | My Requests | The request from 6.1 with its status and history |
| 7.2 | Owner A | My Requests | Owner A's own requests only (workspace, access, ownership, guest) |
| 7.3 | Owner A | Cancel a request that is still Awaiting Approval | Cancelled; it leaves the approver's list |

## 8. Approvals

| # | Role | Step | Expected |
|---|---|---|---|
| 8.1 | Owner B | Approvals | Only requests Owner B may decide |
| 8.2 | Owner A | Look in Approvals for a request Owner A made | Not there: nobody approves their own request |
| 8.3 | Owner B | Reject a request with a reason | Rejected; the requester sees the reason; nothing changed |
| 8.4 | Ordinary user | Open RenSpace | Approvals is not offered |

## 9. Business Owner change requests

| # | Role | Step | Expected |
|---|---|---|---|
| 9.1 | Owner A | Manage Workspaces → UAT-A → Access → Ownership | Business Owners named (primary, secondary). Status says native ownership is **not separated in this deployment** |
| 9.2 | Owner A | Try to add a person as Owner from the access panel | Not offered; a note says ownership changes by request |
| 9.3 | Owner A | Request an ownership change → Add a Business Owner → pick a person → justification → Submit | "Awaiting Approval". UAT-A's owners unchanged |
| 9.4 | Owner A | Approvals | The request is **not** there |
| 9.5 | Owner B | Approvals → approve | Completed. The new owner appears on UAT-A |
| 9.6 | Owner A | Request removal of an owner so that fewer than the minimum would remain | Refused at submission |
| 9.7 | Owner A | On **UAT-S** (one owner): request Add a Business Owner | "Awaiting Approval", waiting for an **administrator exception** |
| 9.8 | Owner B, Ordinary user | Approvals | The UAT-S request is not offered to either |
| 9.9 | Service admin | Approvals → the UAT-S request → **Approve as an exception** → leave the justification empty | Approve is not possible without a justification of at least 20 characters |
| 9.10 | Service admin | Enter a business justification → approve | Completed, marked "Approved as an administrator exception". UAT-S has two owners |
| 9.11 | Platform admin | Administration → Audit, filter to UAT-S | Submitted, routed as an exception, approved as an exception with the justification, applied |

## 10. Guest Access

| # | Role | Step | Expected |
|---|---|---|---|
| 10.1 | Owner A | Guest Access | Only workspaces Owner A owns. Per guest: name, access, how it is held, status, sponsor, end date |
| 10.2 | Owner A | A workspace never scanned | "Not checked yet", not "No guests" |
| 10.3 | Owner A | UAT-A → Request guest access → pick the existing guest → justification and days → Submit | Awaiting Approval. The guest has no access yet |
| 10.4 | Owner B | Approvals → approve | The guest is a member of UAT-A; sponsor and end date show |
| 10.5 | Owner A | Try an email address that is not in the directory | Refused: RenSpace does not invite new guests |
| 10.6 | Owner A | Remove the guest, with a reason | Removed at once; audited |
| 10.7 | Service admin | Guest Access | Every registered workspace in scope. Above 100: "Showing 1 to 100 of N", **Previous** and **Next**, and a search box. Next shows different workspaces; the three figures at the top don't change between pages |
| 10.8 | Service admin | Search for part of UAT-A's name | Only matching workspaces; the count is of the matches |
| 10.9 | Ordinary user | Type `/?view=guest-access` | Not offered in navigation; no workspace listed |

## 11. Access Reviews

| # | Role | Step | Expected |
|---|---|---|---|
| 11.1 | Owner A | Access Reviews → UAT-A → Complete review | A decision is asked for each kind of access present, including guests and Business Owners |
| 11.2 | Owner A | Read the kinds marked not reviewable here | Each says why (for example channel membership), rather than being left out |
| 11.3 | Owner A | Try to complete with one decision missing | Refused, naming what is missing |
| 11.4 | Owner A | Decide everything and complete | Completed; recorded in the review's history and the audit log |

## 12. Ownership reconciliation

Enforcement is off in UAT, so nothing here changes Microsoft 365.

| # | Role | Step | Expected |
|---|---|---|---|
| 12.1 | Service admin | Administration → Ownership Reconciliation | Banner: native ownership is not restricted in this deployment. A "Technical ownership identity" box saying none is configured (or, once one is set, whether it was found in the directory) |
| 12.2 | Service admin | Search for and open UAT-A | Preview: existing native owners, Business Owners, proposed owners, membership changes, impact, exceptions, how it would be undone. "Can't be reconciled now", with the reason |
| 12.3 | Service admin | Open a Teams workspace | A note that private and shared channels are not governed by this |
| 12.4 | Service admin | Open a standalone SharePoint site, if one is registered | "Standalone SharePoint site": Owners group, Members group, direct Full Control, site collection administrators (shown, never changed) |
| 12.5 | Service admin | Look at Reconcile and Roll back | Both disabled while the model is off |
| 12.6 | Owner A | Type `/?view=ownership-reconciliation` | Refused |
| 12.7 | Platform admin | Check UAT-A's group owners in Entra | Unchanged by anything above |

## 13. Service Administrator experience

| # | Role | Step | Expected |
|---|---|---|---|
| 13.1 | Service admin | Open Administration | Templates, Policies, Workspace Registration, Ownership Reconciliation, Access Governance. **No** Service Management, Licensing or Users & Access |
| 13.2 | Service admin | Type `/?view=licence-management` | Refused; no data |
| 13.3 | Service admin | Open the RenSpace landing page | Figures for the whole registered estate; the page opens promptly on a second visit |
| 13.4 | Service admin | Look for Migrations and Archive & Restore | Not offered (no role for those services) |

## 14. Ordinary user experience

| # | Role | Step | Expected |
|---|---|---|---|
| 14.1 | Ordinary user | Open RenSpace | My Workspaces, Create Workspace, Find & Request Access, My Tasks. My Tasks has only My Requests; no Guest Access, Manage Workspaces or Certifications; the landing page says nothing is waiting |
| 14.2 | Ordinary user | Type `/?view=ownership-reconciliation` | Refused; no data |
| 14.3 | Ordinary user | Look for Administration | Not offered |

## 15. Unentitled user: access denied, and recorded

| # | Role | Step | Expected |
|---|---|---|---|
| 15.1 | Unentitled user | Sign in | No RenSpace group in the sidebar |
| 15.2 | Unentitled user | Type `/?view=my-workspaces`, then `/?view=guest-access` | The no-access page each time. No workspace name or figure |
| 15.3 | Platform admin | Administration → Audit → search "was refused access to" | An entry for the Unentitled user: the service, the reason (`service-not-assigned`), the operation and the time. One entry per operation, not one per click |
| 15.4 | Platform admin | Read that entry's detail | No token, address parameters or request content |
| 15.5 | Nobody signed in | Open the UAT API address followed by `/api/v1/me/workspaces` in a private window | 401 |

## 16. Targeted refinement retest (Part 4, version `556f374`)

Sections 7, 8 and 11 are now tabs of **My Tasks**; their steps are otherwise unchanged. "Managed by RENORYS",
"Not managed by RENORYS" and "Enrolment pending" now read **Managed**, **Registered only** and **Enrolment pending**.

| # | Role | Step | Expected |
|---|---|---|---|
| 16.1 | Owner A | My Workspaces | Exactly four tabs: All Workspaces, Owned by Me, Shared with Me, Favourites. Each counter is its rows |
| 16.2 | Owner A | Owned by Me → Filter → Governance → Registered only | What "Manage My Other Sites" used to show. Each row says "Registered only"; hovering it says what that means |
| 16.3 | Owner A | Filter by workspace type, your role, division and sensitivity; then export | The list narrows; the export has the same rows and an "Access via" column |
| 16.4 | Any | Read "Access via" on a workspace reached through a group | The group's name (or "Security group" until that workspace is next verified), not "Direct" |
| 16.5 | Any | Open that workspace's details → "How you have access" | Each way in, once: the chain from you to the permission, nested or direct, the role and the permission levels |
| 16.6 | A Visitor of a Team's SharePoint site who is not in the Team | Open the Team's row and details | Shared with Me; "Open SharePoint" only; it says you are not in the Team. No "Open Teams" |
| 16.7 | A member of that Team | The same row | "Open Teams" opens the Team in Microsoft Teams |
| 16.8 | Any | Find & Request Access → search for a workspace you already reach | It says how you have access and offers Open, not a request |
| 16.9 | Any | My Workspaces → "Details" beside Refresh | Three times: last refreshed by you, last inventory synchronisation, last membership check |
| 16.10 | Any | Be removed from a group in Microsoft 365, then press Refresh | The workspace leaves your list (without Refresh: within 5 minutes) |
| 16.11 | Any | Star a workspace, lose access to it, Refresh | It is no longer in Favourites and its details don't open |
| 16.12 | Cloud Aventa | My Tasks → My Requests | The `NonRenSpaceTeams` enrolment request (8 December, 19:05): its stage, who can decide it and what happens next. **No Approve button** |
| 16.13 | An eligible approver who is not Cloud Aventa (platform administrator, RenSpace Administrator, or Workspace Approver for IT) | My Tasks → Approvals | The same request, with Approve, Reject and Request information |
| 16.14 | That approver | Approve → leave a mandatory detail empty | Approval is refused and names what is missing |
| 16.15 | That approver | Approve with division, sensitivity, personal data and external sharing confirmed | The workspace becomes Managed. Its members, owners and sharing in Microsoft 365 are exactly as before |
| 16.16 | Platform admin, if 16.13 finds nobody eligible | Read the request | "Nobody else is authorised…" with the remedy (give a second person the role in Users & Access). Nothing is bypassed |
| 16.17 | Owner A | My Tasks → Access Reviews | 50 a page with Previous / Next; search and the Due / Reviewed filter work across all pages; it opens quickly |
| 16.18 | Platform admin | Access Governance | It says it covers managed workspaces only |
| 16.19 | Owner A | A managed workspace → Guest access | The guest policy and requests for that workspace; "Request guest access" where the policy allows |
| 16.20 | Any | Repeat 16.1, 16.5 and 16.12 in the other theme | The same, readable in both |

## 17. Final targeted refinements retest (Part 5, version `5f72fb9`)

The Access Reviews entry is back under SharePoint & Teams Governance (it is still a tab of My Tasks too).
My Requests no longer has tabs or sections of its own: steps in sections 7 and 16 that open one of those now
open the request from its row instead.

| # | Role | Step | Expected |
|---|---|---|---|
| 17.1 | Any | Look at the sidebar, the landing page and Administration → Services and Users & Access | The module is called **Workspaces** everywhere. No "RenSpace". Roles read Workspaces User, Workspaces Reviewer, Workspaces Administrator, Workspace Approver |
| 17.2 | Platform admin | Read the sidebar from the top | Home; Workspaces (My Workspaces, Create Workspace, Manage Workspaces, Find & Request Access, My Tasks); SharePoint & Teams Governance (Access Reviews, Certifications, Policy Violations, Guest Access, Taxonomy); Operations (Migrations, Archive & Restore); Environments; Agents; Administration; Training Materials |
| 17.3 | Platform admin | Compare the icons with the previous release | The same icons, including the original Migration and Archive & Restore icons |
| 17.4 | A person entitled to neither Migration nor Archive & Restore | Read the sidebar | No "Operations" heading and no entries under it |
| 17.5 | A person without a governance responsibility | Read the sidebar | Only the governance entries they may use; the "SharePoint & Teams Governance" heading appears only if at least one is shown |
| 17.6 | Owner A | My Tasks | Exactly three tabs: My Requests, Approvals, Access Reviews (the last two only with that responsibility) |
| 17.7 | Owner A | My Tasks → My Requests | One list. No tabs inside it, and no second section repeating a request. Each request once |
| 17.8 | Owner A | Open a request | Request type, workspace, requester, submitted, status, who can decide or the role required, the approval stage, the next action and the history. "Open …" goes to the page that acts on it |
| 17.9 | Cloud Aventa | My Tasks → My Requests, then Approvals | `NonRenSpaceTeams` is in My Requests, with who can decide it; it is **not** in Approvals |
| 17.10 | The approver of a request | My Tasks → Approvals | The request once, with its actions |
| 17.11 | Any, on a computer or browser profile not used before (or a private window) | Open Create Workspace | Modern theme; a compact start panel; the same steps as on your usual computer |
| 17.12 | Any who chose Classic | Open Create Workspace | Classic kept; the start box no taller than its content |
| 17.13 | Owner A, after the app has been used for a few minutes | Time My Workspaces, a tab switch, a search and a workspace's details | Record the times. The first visit after UAT has been idle can take about 20–25 s while the containers start (delivery report P5.3) |
| 17.14 | Any | Repeat 17.2, 17.7 and 17.8 in the other theme | The same, readable in both |

## 18. Stabilisation retest (Part 6, Phase 1, version `cf9de04`)

Nothing in the design changed; this section checks that Part 5 still holds and records your own timings.
**The performance figures in the delivery report (P6.2) are local measurements, not UAT measurements.** These
steps are how UAT is measured.

**How to time a call in UAT.** Each API response now carries a `Server-Timing: app;dur=N` header: the time the
API spent on the request, in milliseconds. It excludes the network and the browser. In Edge or Chrome:

1. Press F12, open **Network**, tick **Preserve log**, and filter on `/api/v1/`.
2. Do the step. Click the request (for example `workspaces?view=all`), then open **Timing**. "Server Timing"
   shows `app`; "Waiting for server response" adds the network.
3. Repeat each step **five times** after the app has been in use for a few minutes (warm). Record the middle
   value, and the slowest.
4. For a cold figure, leave UAT unused for at least 20 minutes and time the first load once. It includes the
   container start while min replicas is 0 (N6).

| # | Role | Step | Expected |
|---|---|---|---|
| 18.1 | Any | Repeat 17.1, 17.2, 17.6, 17.7 and 17.11 | Unchanged: the Workspaces name, the staging navigation and icons, My Tasks with three tabs, My Requests as one list, the Modern default |
| 18.2 | Owner A, warm | Open My Workspaces; time `workspaces?view=all` and the page until the list shows | Page under 2 s; the API call well under 1 s |
| 18.3 | Owner A, warm | Switch to Owned by Me, Shared with Me and Favourites | Each tab under 0.5 s once warm |
| 18.4 | Owner A, warm | Search by part of a workspace name; apply Teams + Managed + Owner | Each under 1 s |
| 18.5 | Owner A, warm | Open a workspace's access details | Under 1 s |
| 18.6 | Owner A, then an administrator, warm | Open Home; note the sidebar counters (`/me/counters`) | Home under 2 s for both; counters under 1 s |
| 18.7 | Product owner | Administration → Users & Access → Nithish: Assigned Roles, Assignment History, and Explain access for "Decide site enrolments" (delivery report P6.5) | Record the role, its scope and who assigned it. Change nothing |
| 18.8 | A Service Administrator with no Workspaces role | My Tasks → Approvals; then try to assign yourself Workspace Approver | No enrolment approvals; the self-assignment is refused ("Ask another Service Administrator") |
| 18.9 | Product owner, optional, with a test person you choose | Remove a Workspaces role from the test person, then have them reload Home and My Tasks | What the role gave (approvals, counters) is gone on the next load. Cached figures are keyed by the person's whole entitlement and never decide access. Restore the role afterwards |
| 18.10 | Any | Repeat 18.2 to 18.6 in Classic | The same |
| 18.11 | Owner A | Manage Workspaces → FA-TrudoProject-INT → People and groups | RENORYS Business Owners (Primary, Secondary) shown apart from Microsoft 365 group owners; SharePoint Owners at Full control, Members at Edit, Visitors at Read |
| 18.12 | Owner A | Select the Owners group, then its "Owners" claim; then Members and Visitors | Each opens in place, no dialog or tabs; the claim lists the Microsoft 365 owners; System Account and the claims show a lock and offer no Remove |
| 18.13 | Owner A | Open a group with a nested security group (if one exists), and select Everyone | Nested group opens in place; Direct and "Through this group" are marked; a partial result says so |
| 18.14 | Reviewer | Access Reviews → open a review → Who has access here | The same view, read only, inside the review |

Record 18.2 to 18.6 against the targets: My Workspaces under 2 s, tab switch under 0.5 s, search and filter
under 1 s, details under 1 s, initial counters under 1 s, Home (user, owner and administrator) under 2 s.

## 19. AD groups and scalable Unique Permissions (Part 6, addendum C)

Run on the CloudAventa UAT workspaces once this version is deployed.
- Nothing here changes Microsoft 365.
- The export starts no scan.
- **Migration `0027` is not in UAT** (N9), so the scan keeps its present cap of 500 detailed items. The figures
  are still exact.

| # | Role | Step | Expected |
|---|---|---|---|
| 19.1 | Owner A | Manage Workspaces → a workspace with unique permissions → Access → Unique permissions | Figures shown (unique items, libraries, folders, files, added, removed, changed, groups, guests, Everyone); "Complete" or "Partial", with the last successful scan's date and age |
| 19.2 | Owner A | Look at the tree before opening anything | Only the libraries are listed (the only library opens by itself); opening a folder reads that level only (F12 → Network: one `permission-scan/tree` call) |
| 19.3 | Owner A | Select a unique item | The same side sheet as before: what's different, and everyone with access |
| 19.4 | Owner A | In the sheet, open a security group | Opens in place. "Group owners" opens separately, says "own the group; not members", and offers Contact. Nested groups expand; Direct is marked |
| 19.5 | Owner A | Open a group with more than 15 members (or Everyone, through nested groups); search by part of a name; page if over 100 | Search and paging answer from the server; a partial or unresolved result says so |
| 19.6 | Owner A | Search Unique permissions by a person's or group's name; set "Who has access" to Guests; switch to List | A paged list (50 a page) of matching items; each opens the same side sheet |
| 19.7 | Owner A | Export to Excel | An `.xlsx` downloads with Summary, Unique permissions, Removed from parent, Site permissions, Groups and Group members; no scan starts ("Scan again" stays available); the audit log records the export |
| 19.8 | Owner A | Scan again; while it runs, reload | Last complete results and their date stay visible; status shows Scanning |
| 19.9 | Owner B (not owner of a shared security group) | Manage members of a shared security group the workspace uses | Changes refused, with the group's owners to contact (unchanged rule) |
| 19.10 | Any | Repeat 19.1 to 19.7 in Classic | The same |
| 19.11 | Reviewer | Access Reviews → open a review → Who has access here → a security group | The same in-place group view, read only |

## 20. Ownership and governance corrections (Part 6, addendum E)

Run on UAT once this version is deployed. 20.1 and 20.3 create or register **disposable** workspaces and change
Microsoft 365: they are tests T1 and T3 in [design/uat-live-ownership-tests.md](design/uat-live-ownership-tests.md)
and need the product owner's approval first. The rest only read.

| # | Role | Step | Expected |
|---|---|---|---|
| 20.1 | Requester | Create a workspace (approved disposable, `UAT-R-TEST-` prefix) | Asked for the primary, then the secondary Business Owner; nothing pre-filled; the same person can't be both; you are not made an owner unless you choose yourself |
| 20.2 | Administrator | Access tab of the workspace from 20.1 | Under "Site administrators": no one named by RENORYS (Cloud Aventa is not added); System Account not listed |
| 20.3 | Administrator | Approve an enrolment (approved disposable site) | Both owner fields empty; Approve disabled until two different people are chosen; Microsoft 365 owners appear as suggestions only |
| 20.4 | Owner | Access tab of a site whose site collection administrators include someone | Listed under "Site administrators" as "Site collection administrator", without Revoke |
| 20.5 | Owner | Access tab → a security group or the Microsoft 365 group | No separate "Owners"/"Members" heading to expand; people listed directly with a "Via Microsoft 365 group owners/members" badge; AD group owners, members and nested groups as before |
| 20.6 | Administrator (Cloud Aventa) | Access Reviews and Certifications | Every workspace listed; "Sign off"/"Review" only where Cloud Aventa is a Business Owner or reviewer; elsewhere "Oversight" |
| 20.7 | Administrator | Sidebar badges, Home and My Work | Review and certification counts include only Cloud Aventa's own workspaces |
| 20.8 | Any | Policy Violations badge versus the page | The same number |
| 20.9 | Owner, then Administrator | Sign off a disposable workspace's review as "Escalated"; then as the administrator | The owner can't sign it off clean; the administrator can |
| 20.10 | Any | Repeat 20.4 to 20.8 in Classic | The same |

20.2, 20.4 and 20.5 are superseded by section 21 (site administrators are no longer shown on the Access tab).

## 21. Simplified Members view (13 December)

Read only on UAT, except 21.6, which needs a group you own in Entra ID on a disposable workspace.

| # | Role | Step | Expected |
|---|---|---|---|
| 21.1 | Owner | Manage Workspaces → FA-TrudoProject-INT → Access | Primary and Secondary Business Owners once, at the top; no "Microsoft 365 group owners", "Members", "Technical owners" or "Site administrators" sections |
| 21.2 | Owner | The same | SharePoint Owners, Members and Visitors (and any custom group), collapsed, at Full control / Edit / Read; Add people or groups and Unique permissions unchanged |
| 21.3 | Owner | Expand Owners, then Members | The people behind the Microsoft 365 group shown "Via Microsoft 365 group owners/members"; System Account not listed; direct users and AD groups listed |
| 21.4 | Owner | Select IT-UniquePermission-DemoGroup inside Visitors | The group dialog opens with Owners and Members tabs; a nested group opens with the same tabs |
| 21.5 | Owner who is not an Entra owner of the group | The same, Members tab | Read-only: no Add or Remove, and who manages it is named; a dynamic group always read-only |
| 21.6 | Entra owner of a group on a disposable workspace | The same | Add and Remove offered, as before |
| 21.7 | Administrator | Administration → Ownership reconciliation → a workspace | "Site collection administrators (shown, never changed)" lists them; they are not on the Access tab |
| 21.8 | Any | Repeat 21.1 to 21.5 in Classic | The same |

## 22. Outstanding UAT fixes, Phase 1 (19 December)

Read only on UAT, except 22.2 and 22.3, which add John Smith to the Visitors group of HR-GramaProject-CONF
(the change originally attempted on 13 December). Use a disposable workspace instead if preferred.

| # | Role | Step | Expected |
|---|---|---|---|
| 22.1 | Owner | Any workspace → Access → Add people or groups; type "Smith", then "John", then "Patel", "Aventa" | John Smith is offered for "Smith" (his Entra surname field holds "John", so prefix matching alone missed him) as well as for "John"; the other searches still work |
| 22.2 | Owner | HR-GramaProject-CONF → Access → Visitors → add John Smith; wait more than a minute before adding | The group dialog keeps showing its members (no lasting "Loading members…"); after adding, John Smith appears in Visitors in the dialog and on the Access tab |
| 22.3 | Owner | Refresh the browser and open Visitors again | John Smith is still listed (if not, check the same group in SharePoint and report both) |
| 22.4 | Owner | Expand Owners or Members where a person is both direct and in the Microsoft 365 group | One row for the person, marked "Direct" as well as "Via Microsoft 365 group …"; no second row |
| 22.5 | Owner | Expand a SharePoint group that contains an AD group | The AD group row shows the group's permission level (Full control / Edit / Read) and opens the Owners and Members tabs |
| 22.6 | Owner | A workspace with a "Specific people" sharing link → Unique permissions, after a rescan | The row reads "Sharing link: Specific people · no recipients added" (or "· N recipients"), "Sharing link, not an assignment to a person or group"; it is not removed and offers no Remove; filter "Sharing links" lists only links |
| 22.7 | Requester | My Work → My requests | "Open" and "Completed" headings; done, rejected, cancelled and expired requests under Completed |
| 22.8 | Owner | Approve or decline anything, then look at the navigation badges without refreshing | Counters update within a second or two |
| 22.9 | Owner | Workspace → Ownership card | Business Owners line reads "Primary and Secondary, listed below." (names not repeated) |
| 22.10 | Approver | My Tasks → Approvals → Ask for more information, at a narrow and a wide window | No overlapping text or buttons |
| 22.11 | Any | Repeat 22.4 to 22.10 in Classic | The same |

Existing scans keep the old "Group" label for sharing links until the workspace is rescanned.

## 23. Guest users and renewals (19 December)

Guest invitations stay **off** in UAT (no User.Invite.All consent), so an approved request for someone who is not yet
a guest ends "Approved: invitation not sent". Use addresses on a domain you control, or an existing guest. Locking
and access removal are not built: an overdue renewal is recorded and escalated only.

| # | Role | Step | Expected |
|---|---|---|---|
| 23.1 | Any user | Workspaces home → "Ask for a guest" | The guest request form opens, with shared Primary and Secondary sponsors and one row per guest |
| 23.2 | Requester | Add three guests (paste addresses and one typed row); give one a different sponsor; enter a justification; Submit | Each row is checked as you type (blocked domain, existing guest, duplicate, own address as sponsor); Submit is available only when every row passes; the request is listed under My Tasks → My Requests |
| 23.3 | Primary sponsor | My Tasks → Approvals → Guest requests; leave one guest out and approve | The request moves to the next stage; the left-out guest reads "Left out by the approver" |
| 23.4 | Administrator | Approve the last stage (administrator exception needs a justification of 20 characters or more) | Each guest reads "Approved: invitation not sent" (or "Already a guest: added to the inventory"); requester and sponsors are notified |
| 23.5 | Requester | Raise a second request and cancel it; as a sponsor, reject a third | Cancelled and Rejected, under Completed in My Requests |
| 23.6 | Sponsor | Guest Users (Guest Access → "Guest Users" link) | Only the guests you sponsor; status filter and search; details show sponsors, invitation state, renewal due date and workspaces |
| 23.7 | Administrator | Guest Users → Bring in existing guests | Directory guests not yet in RENORYS are listed; adding them needs a Primary sponsor and sets their first renewal date |
| 23.8 | Sponsor | A guest due for renewal → My Tasks → Access Reviews → renewals table → Open | Four steps: overview, sponsors, access, confirm; "Remind me later", "I am not responsible" and "Ask for removal" need a reason; progress is kept if you leave and come back |
| 23.9 | Sponsor | Complete the renewal keeping the guest | The next due date moves by the Guests period; the task leaves the list |
| 23.10 | Business Owner | A workspace due for renewal → renewals table → Open | Six steps: overview, Business Owners, membership and permissions, external users, classification, confirm; anything RENORYS cannot read (for example last sign-in) reads "Unavailable", not a guess |
| 23.11 | Business Owner | Complete a renewal with no changes | Signed off as a certification; the next due date follows the classification's period; nothing is removed or locked |
| 23.12 | Administrator | Governance Settings → Lifecycle policies | INT, CONF, SCONF, EXT and Guests each have period, first-notice lead time, notice count and interval, overdue interval and grace; an impossible combination (lead time longer than the period) is refused with a reason; the timeline preview matches the values; saving needs a reason and is listed in the history |
| 23.13 | Any | Repeat 23.1, 23.6, 23.8 and 23.10 in Classic | The same |

## 24. Corrections: sponsors, simple renewal, owner validity, oversight (19 December)

Carrying out locks in SharePoint and disabling guests in Entra ID are both **switched off** in the lifecycle
policy (Enforcement). While off, a lock or a disablement is recorded in RENORYS and reads "pending"; nothing
changes in Microsoft 365. Owner replacements made from the renewal page or the oversight page are recorded in
RENORYS only: they do not make the person a SharePoint or Microsoft 365 group owner. Section 23 still applies
except where this section replaces it (23.3, 23.4, 23.8 progress, 23.10 and 23.11).

| # | Role | Step | Expected |
|---|---|---|---|
| 24.1 | Any user | Ask for a guest | You are proposed as Primary sponsor and can choose someone else; the Secondary sponsor is required; you may be one of the two sponsors but not both |
| 24.2 | The other sponsor | My Tasks → Approvals → approve | One "Sponsor approval" stage, decided by the sponsors other than the requester; no delegate stage. If you are both the requester and the only other sponsor is missing, an administrator decides with a reason |
| 24.3 | Business Owner | A workspace due for renewal → Open | One page: Business Owners with their validity, then Owners, Members and Visitors as in the Members view, then the classification. Invalid, disabled or departed people are highlighted and read "Removed at renewal"; valid people can be kept or removed. No steps and no save-and-resume |
| 24.4 | Business Owner | A renewal where a Business Owner is invalid | "Complete renewal" is unavailable until the owner is replaced; "Nominate a replacement" records the new owner (RENORYS only) |
| 24.5 | Business Owner | Complete a renewal with invalid members | The invalid direct members and visitors are removed; the next due date follows the classification's period |
| 24.6 | Remaining valid owner | One Business Owner becomes invalid (disabled or deleted in Entra ID) | Within a day the valid owner is notified and has an "Owner replacement" task in My Tasks → Access Reviews; the workspace reads "An owner is invalid" in the oversight page |
| 24.7 | Service Administrator | Both Business Owners become invalid | Administrators are notified; the workspace reads "No valid Business Owners" and "Lock pending" (enforcement off) |
| 24.8 | Service Administrator | Administration → Workspace Renewal & Ownership | Counters and filters: upcoming, overdue, invalid owners, no valid owners, locked; columns as specified; search; paging |
| 24.9 | Service Administrator | Open a workspace → Check owners now; Escalate; Replace an invalid owner; Lock; Unlock | Each needs a reason (lock, unlock and replacement: 20 characters or more) and is audited; unlock is refused while there are no valid owners or the renewal is overdue |
| 24.10 | Service Administrator | Guest Users → a guest → Disable account, then Re-enable | Recorded as "disable pending" (enforcement off); re-enable is refused while the guest's renewal is overdue |
| 24.11 | Workspaces Administrator | Administration → Workspaces → Policies → Lifecycle policies (also in Settings) | Each schedule has an action at the deadline (record, or lock with a lock mode; for guests record or disable); Enforcement shows both switches off |
| 24.12 | Any | Repeat 24.1, 24.3 and 24.8 in Classic | The same |
| 24.13 | Any Workspaces user | SharePoint & Teams Governance → **Guest Users** (directly above Guest Access), or https://ca-renorys-uat-web.delightfulstone-1994ed23.uksouth.azurecontainerapps.io/?view=guest-users | The Guest Users page opens with a prominent **Create Guest Users** button; the table shows each guest's sponsors, invitation, account status (Enabled, Disabled, Disable pending, No account yet) and renewal |
| 24.14 | Any Workspaces user | Create Guest Users → one guest; then again with several (add rows or paste lines) | Both are one request each; the form is titled "Create Guest Users" |
| 24.15 | Workspaces administrator | Guest Access | Unchanged: workspace access of existing guests. Guest Access is offered to administrators only; Guest Users to every Workspaces user |
| 24.16 | A user without the Workspaces service | The sidebar; then open the Guest Users URL directly | No Guest Users entry; the page reads "Not part of your RENORYS services" and the API refuses the guest routes |
| 24.17 | Workspaces administrator, enforcement ON and OFF | The sidebar | Guest Users directly above Guest Access; Administration → Workspace Renewal & Ownership present |
| 24.18 | Workspaces user who is not an administrator, enforcement **OFF** | The sidebar; then open `?view=workspace-oversight` directly | Guest Users shown; Guest Access and every Administration page hidden; the direct link reads "For administrators only"; Guest Users has no "Bring in existing guests" and "All guests" |
| 24.19 | Workspaces user who is not an administrator, enforcement **ON** | As 24.18 | The same |
| 24.20 | Service Administrator | Administration → Users & Access → a user (or Add user or group) → Workspaces on, Role **Administrator** → Save | The person becomes a Workspaces Administrator: Guest Users shows "All guests" and "Bring in existing guests"; Administration → Workspace Renewal & Ownership and Workspaces → Policies (with Lifecycle policies, editable) appear. Role User: none of these |
| 24.21 | Service Administrator | Users & Access → a user → Service Administrator switch | Service administration only (services, users, licensing, audit); no service of its own and no Workspaces administration unless Workspaces is switched on with Role Administrator |
| 24.22 | Service Administrator | Users & Access list and panel for an account named in the deployment's administrator setting | It reads "Platform Administrator (deployment)": every permission in every licensed service, without an assignment; not changeable on this page |
| 24.23 | Workspace owner; Workspaces administrator | Guest Access | Only workspaces that currently have guests or external users are listed (owners: their own; administrators: all). The figures read Workspaces with guests, Guests, Not checked yet. With none: a note pointing to "Request guest access" on the workspace |
| 24.24 | Workspaces user who is not an administrator (enforcement ON and OFF) | The sidebar | Workspaces shows My Workspaces, Create Workspace, Manage Workspaces (owners), Find & Request Access, My Tasks, Guest Users. No Access Reviews, Certifications, Policy Violations, Taxonomy or Administration |
| 24.25 | Same person, owning a workspace due for renewal, an access review, a guest renewal or an invalid owner | My Tasks | Each appears there (Approvals, Access Reviews, Renewals) and opens the page where it is done |
| 24.26 | Service Administrator; Workspaces administrator; Workspaces Reviewer | The sidebar | Access Reviews, Certifications and Policy Violations are shown (a Service Administrator also needs the Workspaces service when enforcement is ON) |
| 24.27 | Workspaces administrator | Administration → Workspaces | Taxonomy is listed after Policies and opens; a non-administrator opening `?view=taxonomy` reads "For administrators only" and the API refuses taxonomy changes (403) |
| 24.28 | Any, with the Archive service | Archive & Restore | Where Microsoft 365 Archive isn't enabled for the deployment (UAT): the card reads "Not enabled", the buttons "View details", and the forms say what turns it on; nothing is sent. Azure Blob Archive: "Open" |
| 24.29 | Any Workspaces user | Create Guest Users → submit; then My Tasks → My Requests, and Guest Users | The request is in My Requests at once (Open, Awaiting Approval), and on Guest Users under "Your guest requests" with who it waits on |
| 24.30 | Same, after the sponsor approves with invitations not possible | My Requests; Guest Users → Your guest requests → Open | It stays Open as "Completed with exceptions": "Invitation not sent" and the reason (policy switch off, or the User.Invite.All permission missing) |
| 24.31 | Service Administrator | Administration → **All Requests** | Every request in the active services: reference, type, requester, target, submitted, status, stage, pending approver, updated. Search, type, status and service filters, Open/Closed; Export downloads a CSV |
| 24.32 | Service Administrator | All Requests → Open a request | Approval stages and decisions, execution (e.g. each guest's result), history and audit trail; read only, with "Open where it is handled" |
| 24.33 | Workspaces user who isn't an administrator | The sidebar; open `?view=all-requests` | No All Requests entry; the page reads "For administrators only" and the API refuses (403) |

## 25. Microsoft 365 Archive & Restore Demonstration Mode (22 December)

Demonstration Mode simulates Microsoft 365 Archive. Nothing is archived in Microsoft 365, no archive charge
applies and no one is emailed. The simulated archive state is kept apart from the workspace's real state
(decision 1A): it shows only on Archive & Restore, labelled "Simulated", and the workspace stays fully usable.
Stages run in accelerated time: Archiving about 20 seconds, Recently archived 3 minutes, Reactivating about
60 seconds. UAT's default stays **Disabled** until a Service Administrator chooses Demonstration Mode.
Blob Archive and Migration are unchanged (row 24.28 still applies to them).

| # | Role | Step | Expected |
|---|---|---|---|
| 25.1 | Service Administrator | Settings → Microsoft 365 → **Microsoft 365 Archive mode** | Reads Disabled. Offers Disabled and Demonstration Mode only: Live Mode is not offered because live archiving isn't enabled for UAT (decision 3A) |
| 25.2 | Service Administrator | Choose Demonstration Mode, give a reason (10 characters or more), Save | Saved; the audit log records "changed setting" for "Microsoft 365 Archive mode" with old and new mode and the reason |
| 25.3 | Anyone who isn't a Service Administrator | Settings | The mode is shown, not changeable; no reset. The API refuses a change or a reset (403) |
| 25.4 | Workspace owner | Archive & Restore | No page banner (removed 23 December at your request); Microsoft 365 Archive's buttons read "Open"; Archived items and Restore jobs are enabled. Simulated items and dialogs still say "Simulated" |
| 25.5 | Workspace owner | Microsoft 365 Archive → Archive site → choose a workspace → Archive site… | The dialog shows "Simulated: Demonstration Mode…" above the usual consequences and checks; Archive workspace starts it |
| 25.6 | Workspace owner | Archived items | The workspace is listed with "Simulated" and a simulated size; its state moves from Archiving to Recently archived and then Archived without reloading |
| 25.7 | Workspace owner | My Workspaces and Manage Workspace for the same workspace | Unchanged: Active and usable, no archive banner (decision 1A) |
| 25.8 | Workspace owner | Archived items → Reactivate → Reactivate | Reactivating, then Active; Restore jobs lists the restore with its stages. No email or notification is sent |
| 25.9 | Workspace owner | Microsoft 365 Archive → Archive files → a library → files not modified for N days, or a selection → Archive | A job with progress; the files show as archived in the browser and under Archived items → Files with their sizes; the job is in the workspace's file archive history; Reactivate brings a file back |
| 25.10 | Service Administrator | Audit log | Each simulated action reads "simulated: …" with "[Demonstration Mode: simulated; nothing changed in Microsoft 365.]" |
| 25.11 | Service Administrator | Settings → **Reset the archive demonstration** → reason → Remove simulated records | "Demonstration reset: N simulated records removed"; Archived items, Restore jobs and the totals are empty again; workspaces, the audit log and Microsoft 365 unchanged; the reset is audited |
| 25.12 | Any | Repeat 25.4–25.8 in Classic | The same |
| 25.13 | Service Administrator | Choose Disabled again | Archive & Restore is as in 24.28 |

## 26. Approval counters across sessions; email buttons (22 December)

| # | Role | Step | Expected |
|---|---|---|---|
| 26.1 | Approver signed in in two browsers (A and B) | In A, submit a request naming yourself Primary; in B, open My Tasks → Approvals (no reload) | The list, "You can decide", the Approvals tab and My Tasks agree in B |
| 26.2 | Approver | Another person submits a request naming you Primary while you have Approvals open; press Refresh | The list and every badge (Approvals tab, My Tasks, sidebar) go up together |
| 26.3 | Approver | Approve as Primary; then the Secondary approves in their own session; then repeat with a rejection and with a Service Administrator override | After each step, Refresh (or opening Approvals) shows the list and every badge in agreement; a decided request leaves all of them |
| 26.4 | Any | Repeat 26.1 and 26.2 in Classic | The same |
| 26.5 | Approver | Open the approval email in Outlook for Windows, Outlook on the web and Gmail | "Review & Approve" is a solid button in the brand colour with white text and padding, not an underlined link; it opens the request in RENORYS |
| 26.6 | Any | Emails for View Request, View Workspace, Review & Renew and Review & Certify | The same button; custom template text unchanged |

## 27. Email button refinement (22 December)

| # | Role | Step | Expected |
|---|---|---|---|
| 27.1 | Service Administrator | Administration → Customer Branding → email template preview; then Send test email to an Outlook for Windows mailbox, a new Outlook or Outlook on the web mailbox, and a Gmail address | The same compact button in each: about 42 px high, rounded corners, brand colour, white text, not underlined, no oversized block |
| 27.2 | Service Administrator | Change the brand colour and preview again | The button follows the new colour |
| 27.3 | Approver | A real approval email | The button opens the request in RENORYS; the email text is unchanged |

## 28. Migration Demonstration Mode (23 December)

Demonstration Mode runs the real migration forms, approvals and history on a simulated engine. Nothing is read
from or written to a file share or SharePoint, no Azure processing runs and the production migration engine is
not involved. Simulated migrations are labelled "Simulated" and kept apart from real migration history. A
migration takes about a minute from start to finish. UAT's default stays **Disabled** until a Service
Administrator chooses Demonstration Mode.

| # | Role | Step | Expected |
|---|---|---|---|
| 28.1 | Service Administrator | Settings → Microsoft 365 → **Migration mode** | Reads Disabled. Offers Disabled and Demonstration Mode only (Live Mode needs a connected engine, which UAT doesn't have) |
| 28.2 | Service Administrator | Choose Demonstration Mode, give a reason (10 characters or more), Save | Saved; the audit log records the change with old and new mode and the reason |
| 28.3 | Anyone who isn't a Service Administrator | Settings | The mode is shown, not changeable; no reset. The API refuses a change or a reset (403) |
| 28.4 | Migration user | Migrations → New Migration | A Demonstration Mode banner; the usual type choice |
| 28.5 | Migration user | SharePoint → fill in source site, library and folder, destination workspace site, options; Simulated outcome "Completes successfully"; Start migration | Migration History opens with "Migration started"; the row reads "Simulated" and moves through Queued, Enumerating, Compiling, Copying (with file progress), Verifying, Succeeded |
| 28.6 | Migration user | Azure file share → source `renorysdemofiles` / a share; destination another share or a governed workspace; require approval on; outcome "Plan needs approval by a second person" | The row reaches Awaiting approval with a loss report; a second person approves on Migration History and it continues to Succeeded |
| 28.7 | Migration user | Repeat with "Partly succeeds", "Fails part-way" and (file shares) "Blocked by policy" | Partly succeeded with two failed files listed; Failed with a message; Policy blocked before anything moves |
| 28.8 | Migration user | Cancel a simulated migration while it copies | Cancelled |
| 28.9 | Service Administrator | Audit log | Each simulated action reads "simulated: …" |
| 28.10 | Service Administrator | Settings → **Reset the migration demonstration** → reason → Remove simulated records | "Demonstration reset: N simulated records removed"; Migration History is empty of simulated jobs; nothing else changes; the reset is audited |
| 28.11 | Any | Repeat 28.4–28.8 in Classic | The same |
| 28.12 | Service Administrator | Choose Disabled again | Migrations can't be started, as before |

## 29. Blob Archive & Restore Demonstration Mode (23 December)

Demonstration Mode runs the real Blob Archive form, permission checks, progress, archived files, rehydrate
and permissions hold on simulated storage. The site's files are **read** from SharePoint to list them, but
nothing is written to or removed from SharePoint and nothing is stored in Azure: no stub is created and the
originals stay. Jobs and files are labelled "Simulated" and kept apart from real Blob Archive history. The
only storage offered is the demonstration account `renorysdemoarchive` / `renorys-demo-archive`; no real
storage account is named. Each file takes about 1.5 seconds. There is no page banner (as for Microsoft 365
Archive). UAT's mode stays as it is today until a Service Administrator chooses Demonstration Mode.

| # | Role | Step | Expected |
|---|---|---|---|
| 29.1 | Service Administrator | Settings → Microsoft 365 → **Blob Archive mode** | Shows the current mode; offers Disabled, Demonstration Mode and (where Blob Archive exists) Live Mode |
| 29.2 | Service Administrator | Choose Demonstration Mode, give a reason, Save | Saved; audited with old and new mode and the reason |
| 29.3 | Anyone who isn't a Service Administrator | Settings | Shown, not changeable; no reset; the API refuses a change (403) |
| 29.4 | Workspace owner or Service Administrator | Archive & Restore → Blob Archive → Archive files | "Simulated: Demonstration Mode…" note above the form; Connect lists the site's real libraries; the path picker shows the real folders and files |
| 29.5 | Same | Choose a governed workspace's site, a library and a folder (for example a small folder of 2–10 files), Archive | The job shows "Simulated" and counts up ("Archiving n of N…") to "N of N file(s) archived"; the destination reads the demonstration account |
| 29.6 | Same | See archived files | Each file: "Simulated", "Archived (simulated)", size, who and when |
| 29.7 | Same | Archive the same folder again | Refused: everything there is already archived |
| 29.8 | Workspace member | Rehydrate a file | "Rehydrated" with the time. A file on a site RENORYS doesn't govern, or with its own permissions, is held for an Archive & Restore administrator, as live |
| 29.9 | Workspace owner | Open the site in SharePoint | Unchanged: no `.url` stubs, the originals are there |
| 29.10 | Service Administrator | Audit log | Each step reads "simulated: …" |
| 29.11 | Service Administrator | Settings → **Reset the Blob Archive demonstration** → reason | "Demonstration reset: N simulated records removed"; the archived files list is empty; nothing else changes |
| 29.12 | Any | Repeat 29.4–29.8 in Classic | The same |
| 29.13 | Service Administrator | Choose the previous mode again | Blob Archive is as before |

## 30. Live Microsoft 365 Archive & Restore: product owner validation (23 December)

| # | Who | Where | Result |
|---|---|---|---|
| 30.1 | Product owner, signed in | `renorys.renit.co.uk` (the existing live service) | **Passed, 23 December 2026, as reported by the product owner:** the existing live Microsoft 365 Archive & Restore was tested successfully. To be kept, unchanged, for the customer demonstrations: no change to the live implementation, the Syntex billing link or its supporting infrastructure |

## 31. Role-based access correction (24 December, version `3b0fbb2`)

Reference accounts: **Aisha Rahman** (Workspaces User, Archive Requester, Migration Requester; Service
Administrator, Environments and Agents off), a **Workspaces Administrator** (`nithish.rajkrish`, tenant scope)
and a **Service Administrator**. Test the UAT web address, not `www.renorys.com`, which serves Production.
Repeat each row in the Modern and Classic themes.

| # | Who | Do | Expect |
|---|---|---|---|
| 31.1 | Aisha | Look at the menu | Home, Workspaces (My Workspaces, Create, Manage, Find & Request Access, My Tasks, Guest Users), Migrations, Archive & Restore, Training Materials. **No Administration, Environments or Agents** |
| 31.2 | Aisha | Open `?view=templates`, `policies`, `taxonomy`, `settings`, `customer-branding`, `email-templates`, `terms-of-use`, `licence-management`, `users-access`, `governance-reports`, `ai-platform-admin`, `access-governance`, `workspace-registration` by address | "For administrators only" on each; no data is loaded |
| 31.3 | Aisha | Open `?view=pp-overview` and `?view=ai-overview` | "Not part of your RENORYS services"; the Home page has no Environments or Agents card |
| 31.4 | Aisha | Create a workspace, request access, view a guest, request an archive and a migration | All work as before |
| 31.5 | Workspaces Administrator | Look at Administration | Audit, All Requests, Workspace Registration, Ownership Reconciliation, Workspace Renewal & Ownership, Access Governance only. No central configuration page |
| 31.6 | Workspaces Administrator | Open Access Governance | Every workspace in the role's scope (all, for tenant scope) |
| 31.7 | Workspaces Administrator | Open `?view=templates` and `?view=ai-platform-admin` | "For administrators only" |
| 31.8 | Service Administrator | Look at Administration | Overview, Service Management, Users & Access, Licensing, Customer Branding, Email Templates, Terms of Use, Templates, Policies, Taxonomy, Settings, Audit, All Requests, Reports, Identity & Roles, AI & Platform |
| 31.9 | Service Administrator | Open AI & Platform | The rules, discovery sources and cost defaults load (read only) |
| 31.10 | Service Administrator with no service roles | Look at the menu | No Workspaces, Migration, Archive, Environments or Agents pages: Service Administrator status grants no service access |

On UAT the `CloudAventa` account is also the provider's break-glass account (`GOVERNANCE_ADMINS`), so it
keeps every service as well. Test 31.10 with a Service Administrator who isn't on that list.

## 32. Unexpected return to My Tasks › Approvals; linked-request highlight (24 December)

Defect: during signed-in UAT the page jumped to `/?view=approvals&item=…` (an approval link opened days before), and a completed approval kept a double blue outline. Signed-in UAT validation is still required. Local browser tests are listed separately.

| # | Check | Local result | Signed-in UAT |
|---|---|---|---|
| 32.1 | Open an approval from its email link: that request is shown, focused and marked by a brief tint and a thin brand accent that fades within about 6 seconds. No ring or outline stays. | ✅ both themes (`deep-link-background.spec.ts`) | ⏳ |
| 32.2 | Move to another page from the menu: the address bar drops `view=approvals&item=…`. | ✅ both themes | ⏳ |
| 32.3 | Stay on another page (for example Reports › Guest User Governance with a filter, or My Workspaces with a search) while someone else approves or submits: the bell and My Tasks counter update; the page, tab, filter, search and sorting stay as they were. | ✅ both themes, two browser sessions (My Workspaces search) | ⏳ |
| 32.4 | Reload the page after moving on: it does not return to the approval. | ✅ both themes | ⏳ |
| 32.5 | Click a notification in the bell: its request opens and is marked as in 32.1. | ✅ both themes | ⏳ |
| 32.6 | When the sign-in needs renewing (normally once a day), a small *Your sign-in needs renewing* prompt appears at the bottom, and the page doesn't move. *Renew sign-in* opens a Microsoft sign-in window and the page stays as it was. A full-page sign-in is used only if the browser blocks the window. | Not testable locally (no Entra sign-in in the local build) | ⏳ Leave a UAT tab open overnight, or remove the `refreshtoken` and `accesstoken` entries for the UAT app from the browser's Local Storage, then wait a minute. The prompt may not appear if the browser can renew silently; either way the page must not move. |
| 32.7 | Keyboard: after opening a link, Tab continues from the marked request; a keyboard arrival shows a brand-coloured focus outline. | ✅ focus checked | ⏳ |
| 32.8 | Existing links (guest renewal, workspace, Find & Request Access, sponsor approvals, *no longer waiting* message) behave as before. | ✅ 31 tests in 5 related specs | ⏳ |

## 33. Report refresh status; owner and sponsor validity (24 December, Phase 1)

Approved changes A–D. Signed-in UAT validation is still required. Local results (automated tests on the local build) are listed separately.

| # | Check | Local result | Signed-in UAT |
|---|---|---|---|
| 33.1 | Reports › Refresh now: *Refreshing. This page updates when the refresh finishes.* with the current stage. When the refresh ends, the report reloads by itself and the message becomes *Refresh finished at … N rows updated* (or *finished with warnings* / *failed*). Nothing says "started" afterwards. | ✅ both themes (simulated run, `governance-reports.spec.ts`); API records the run before replying (unit test) | ⏳ |
| 33.2 | Create a workspace with two valid owners. Once provisioned and after a report refresh, Owner validity is **Both valid**. The panel's *Each owner* shows each owner as Valid with the submission time and *Nomination check at submission*. No wait for the daily check. | ✅ end to end in unit tests (submission → provisioning → report row) | ⏳ |
| 33.3 | Register an existing workspace through Workspace Registration: same as 33.2, with source *Nomination check at enrolment approval*. | ✅ unit tests | ⏳ |
| 33.4 | A workspace whose owners have never been checked shows **Not checked**. It is not counted in *Invalid or missing owners*, and the tile's sub-text counts it as *not checked*. | ✅ both themes | ⏳ (existing UAT workspaces before the next daily owner check) |
| 33.5 | Mixed results show each person's own result: for example *One invalid · one not checked*, or *Partly checked* when one owner is valid and the other unchecked. A single named owner shows *Missing owner*. | ✅ unit tests (all combinations) | ⏳ |
| 33.6 | After a Business Owner change, the previous owner's result is not shown for the new owner (the new one is *Not checked* until checked). | ✅ unit tests | ⏳ |
| 33.7 | Guest report: each guest's panel shows *Each sponsor* with state, time and source. A sponsor not found in the directory index is *Not checked*, not invalid. A single sponsor shows *Missing sponsor*. The sponsors tile reads *N invalid · N missing · N not checked*. | ✅ both themes; unit tests | ⏳ |
| 33.8 | Enforcement unchanged: approvals, renewals, locks, guest sponsor notices and disabling behave as before. | ✅ full back-end suite (1,739 passed) | ⏳ |

## 34. Instant report updates (24 December, Phase 2)

Approved change E. Signed-in UAT validation is still required.

| # | Check | Local result | Signed-in UAT |
|---|---|---|---|
| 34.1 | Lock or release a workspace (Workspace Renewal & Ownership). Within about 30 seconds the open Reports page shows the new lock state without a refresh. *Report updated* moves; *Microsoft 365 and Entra data as at* does not. | ✅ unit tests; page reload on `rowsUpdatedAt` | ⏳ |
| 34.2 | Change a Business Owner: the row shows the new owner. The new owner is *Not checked* until checked; the previous owner's result is not carried over. | ✅ unit tests | ⏳ |
| 34.3 | A newly provisioned or registered workspace appears in the report without a refresh. | ✅ hooks covered by unit tests | ⏳ |
| 34.4 | Complete a renewal (clean access review): the row's renewal status and last renewed date update. | ✅ unit tests | ⏳ |
| 34.5 | Guest: change sponsors, renew, or disable a RENORYS-managed guest. The guest row updates (sponsors and each sponsor's state, renewal, account). Invitation and sign-in data keep the last full refresh's values. | ✅ unit tests | ⏳ |
| 34.6 | Storage, files and activity don't change on an instant update; they change only after Refresh now or the schedule. | ✅ unit tests | ⏳ |
| 34.7 | If the report write fails, the change itself (lock, owner change, guest action) still succeeds. | ✅ unit test (report store failing) | ⏳ |
| 34.8 | Refresh now and the schedule behave as before and reconcile everything. | ✅ e2e both themes | ⏳ |
| 34.9 | Start Refresh now and, while it runs, lock a workspace or change a sponsor. After the refresh finishes, the report still shows the lock or the new sponsor. | ✅ unit tests (refresh racing an instant update; a workspace added during a refresh; the guest sweep). Each fails without the fix. PostgreSQL parity passes. | ⏳ |
| 34.10 | While Reports is open with a division filter, a chart drill-down, a sort and the page scrolled down, a background update reloads the rows. The address, filter, drill-down, sort and scroll position don't change. | ✅ both themes (`governance-reports.spec.ts`) | ⏳ |

## What this acceptance does not cover

- **Guest invitation email delivery (external dependency, 23 December).** RENORYS invites the guest and
  Microsoft Graph creates the Entra account, but Microsoft's invitation email does not arrive. This also
  fails when inviting directly from Microsoft's admin centre, so it is a suspected Microsoft issue pending a
  support case. Sponsor approvals, notifications, Resend invitation and Copy invitation link are kept and
  are tested as usual; the email arriving is not a pass condition until Microsoft resolves it.

- **Technical ownership enforcement against Microsoft 365.** Built, switched off, unverified. It is validated
  separately, with the identity and test workspaces you approve: the plan is in
  [design/renspace-ownership.md](design/renspace-ownership.md).
- **Standalone SharePoint sites:** the SharePoint provider has not been run against a tenant.
- **Private and shared Teams channels:** deferred to RenSpace V2. Not read and not changed.
- **Production.** Blocked by the credential exposure of 7 December and its follow-up
  ([security/credential-rotation-procedure.md](security/credential-rotation-procedure.md)).

## Needed from you

| # | Item |
|---|---|
| N1 | Provision the UAT technical ownership identity and confirm its name or object ID and that it holds no administrator role |
| N2 | Name and approve the UAT test workspaces for the live ownership validation (a new standalone site, a new group-connected site, a new Team, and one existing disposable workspace) |
| N3 | Separate approval for the retirement steps that touch production (security document, section 7.4: P-4 and P-7), and a decision on the shared registry (P-2) |
| N4 | Sign off this checklist |
| N5 | Decide whether to build the administrative enrolment route recommended in the delivery report, P5.4 (nothing has been built) |
| N6 | Decide whether UAT should keep one replica of each app running (`minReplicas 1`) to avoid the 20–25 s cold start; it has a running cost, estimated at about $24–32 a month (delivery report, P5.3 and P6.6) |
| N7 | Decide whether to apply migration `0026` (one index) to UAT; plan and rollback in delivery report P6.7 |
| N8 | Approve Phase 2 of lifecycle governance and the scheduling of addendum B (automated recertification) within Phase 3 (delivery report P6.8) |
| N9 | Decide whether to apply migration `0027` (the indexed unique-permission table) to UAT, and then to raise `PERMISSION_SCAN_MAX_DETAILED` above 500 (delivery report P6.15) |
| N10 | Decide on addendum D (Cloud Aventa's Full Control and break-glass): D1–D5 in [design/full-control-investigation-and-break-glass.md](design/full-control-investigation-and-break-glass.md), section 8 |
