# Unique permissions reporting: reliability investigation

Status: **findings, for review. No code, permissions or settings have been changed.** Investigated 27 December 2026
on UAT, workspace **PermCheck** (`/sites/itpermcheckint`), from the user's screenshot.

## 1. What the UAT records show

- The **Scan again** at 20:52 was a genuine fresh read of Microsoft 365, not cached data. The scan record started at
  20:52:30 and finished in under a second: **47 items, 6 lists and libraries, 1 unique scope** (folder
  `Documents/10_Closed_Deal_Records`). The same minute, a **Scan all** read every other workspace: 27 complete and
  7 failed. The failures are seeded demonstration workspaces with no real site.
- The central Unique Permissions view and the workspace view read **the same stored scan**: the
  `permission_scans` row and the `permission_scan_scopes` detail. They can't disagree about a workspace.
- **Live comparison, done at about 21:10 with the user's approval:** a read-only read of PermCheck through the API's
  own app identity (section 4). **SharePoint and RENORYS agree exactly.**

## 2. How the scan works, and what it doesn't cover

`services/api/app/providers/sharepoint_permissions.py`, app-only SharePoint REST:
1. Site role assignments (the baseline).
2. `web/lists` with `Hidden eq false`.
3. For each list, every item with its `HasUniqueRoleAssignments` flag, 5,000 per page, following the next-page
   link. Nested folders, files and list items are all returned.
4. Role assignments for each unique scope, up to 500 in detail. The count is always exact.

| Question | Finding |
|---|---|
| Fresh scan or previous data? | **Fresh.** Every Scan again reads SharePoint. If it fails, the previous result is kept and the status shows **Failed** |
| Libraries, lists, nested folders, documents, list items | **Covered** for every visible list on the **top-level site** |
| **Subsites** | **Not scanned.** Only the root web is read. Unique permissions in a subsite are invisible |
| **Teams private and shared channel sites** | **Not scanned.** They are separate site collections |
| **Hidden lists** | **Skipped by design** (`Hidden eq false`) |
| **Direct permissions on the site itself** (a person or group added in Site permissions → Advanced) | **Not counted as unique.** They are part of the site's baseline, not a unique scope, so they never appear in the unique-items view |
| Broken inheritance on a library, folder, file or item | Detected by the flag |
| Security groups and Microsoft 365 groups in a unique scope | Detected and named |
| Sharing links | Detected **when SharePoint breaks inheritance for them**. A link to "People with existing access" doesn't create unique permissions, so it is never listed |
| Pagination | Handled (next-page links, 5,000 per page) |
| Throttling | 429 and 5xx retried with Retry-After |
| Permission errors | One unreadable list **fails the whole scan** (status Failed, previous result kept). Sharing-link recipient counts are the only read that is tolerated silently (the label just omits the count) |
| Scan limits | Detail is capped at 500 scopes, but **the count stays exact** and the result is marked truncated |
| Can it say Complete without inspecting everything? | **Yes, for what it never tries to read**: subsites, channel sites and hidden lists. Everything it attempts is either read fully or makes the scan Failed. "Complete" currently means "every visible list on the top-level site was read", which is **narrower than people will assume** |

**Most likely causes,** in order, for "set in SharePoint but not shown" on a Complete scan:
1. a **direct permission on the site** (site-level grant, not a unique scope);
2. a permission inside a **subsite** or a **channel site**;
3. a **sharing link that didn't break inheritance** (for example People with existing access);
4. a **hidden list**.

The live comparison (section 4) settles which one it is.

## 3. Scanning thousands of workspaces with millions of documents

**Cost per site:** about 2 requests, plus 1 per list, plus 1 per 5,000 items, plus 1 per unique scope detailed.

**Estate example:** 5,000 sites with 2 million documents.
- About 50,000 to 60,000 requests for flags, plus up to 500 detail reads per site that has unique items.
- That is feasible in hours **only** with:
  - a durable, resumable background queue with checkpoints per site and per list;
  - throttling-aware pacing within SharePoint's app-only limits;
  - incremental rescans.
- Today **Scan all** runs inside the web API process as an in-memory task. A restart or new revision stops it, there
  is no resume, and the results are of mixed ages.

**The central tab's problem isn't speed, it's truth.** It combines scans of different ages and of incomplete scope
(no subsites, channel sites or site-level grants) into figures that read as an estate-wide fact. Making it reliable
needs:
- the durable queue;
- coverage of subsites and channel sites;
- freshness shown per workspace;
- a Partial status.

That is new scanning functionality, which isn't approved.

**Native alternative for estate-wide oversight:** SharePoint Advanced Management's data access governance reports
(sharing links and oversharing). These depend on licensing. They are not assessed further here.

## 4. Live comparison: PermCheck, SharePoint against RENORYS (read-only)

| Checked in SharePoint | Found |
|---|---|
| Direct grants on the site | Only the three default groups: Members (Edit), Owners (Full Control), Visitors (Read). **No person or group added directly** |
| Subsites | **None** |
| Visible lists | 7 (Documents 45 items, Site Assets 1, Site Pages 1, Form Templates, Policies and Procedures, Style Library: all inheriting) |
| Unique items in any visible list | **One:** `Shared Documents/10_Closed_Deal_Records` |
| Hidden lists with their own permissions | Converted Forms, TaxonomyHiddenList and User Information List. These are SharePoint system lists that are always unique; there is no content to govern |
| Sharing-link groups | **None**: there are no sharing links on the site |
| RENORYS scanner, same moment | Complete, 47 items, 1 unique: the same folder |

**The folder's permissions** as RENORYS stored them: the site's three groups, plus the security group
**IT-UniquePermission-DemoGroup** with Contribute (the "1 added").

**Conclusion:** for PermCheck, the scan **did not miss anything SharePoint holds as a unique permission**. The
additional permissions set in SharePoint aren't stored as unique permissions on this site. The likely explanations
are:
- **people added to the security group IT-UniquePermission-DemoGroup**, or to the site's Members or Visitors group.
  That is a membership change: SharePoint records no new permission, so no unique item appears. The people show
  when the group is opened;
- a **sharing invitation that wasn't completed**, or one that granted nothing new;
- a change made on **another site**.

Knowing exactly what was done in SharePoint would settle which.

**The coverage gaps in section 2 are still real** (subsites, channel sites, hidden lists, direct site grants), even
though none of them applied to PermCheck.

## 5. Proposed solution (for approval; nothing built)

1. **Keep on-demand scanning** per workspace and in renewal and recertification. That is the user's preference,
   and it is reliable within its scope.
2. **Make "Complete" honest.** Every scan states what it covered and what it didn't. Coverage that can be added
   cheaply under the held `Sites.FullControl.All`, with no new permission:
   - **direct site-level grants:** listed as their own section, "Granted directly on the site";
   - **subsites:** detected and scanned;
   - **hidden lists:** counted;
   - **channel sites:** detected via the Team. Reading them needs channel permissions, so they are reported as "not
     covered" until approved.

   If anything wasn't covered, the status reads **Complete for the site; not covered: …**. A partial read shows
   **Partial**, never Complete.
3. **Remove the central Unique Permissions tab** (and the estate-wide **Scan all**). The reasons are in section 3:
   at scale it can't be kept truthful without a durable queue and wider coverage, which aren't approved. This
   follows the user's stated preference. Per-workspace results stay in Manage Workspace and in renewals.
4. **Tests:**
   - a subsite with unique items;
   - a direct site-level grant;
   - a hidden list;
   - a Specific people link and a People with existing access link;
   - a failure part-way through (the status must be Partial or Failed, never Complete).

**No permission is removed, modified or reset by any of this.**
