# Renewal: personal tasks, groups with access, button states and navigation (28 Dec 2026)

UAT only. No Production change, no Graph permission, no tenant change, no migration.

## 1. Personal tasks

- A workspace renewal is a personal task only for a **valid Primary or Secondary Business Owner**.
  - The check is `governance_service.personal_owner`: the person's role is OWNER or SECONDARY_OWNER, and the
    stored owner check doesn't mark them invalid.
  - It applies to My Tasks → Access Reviews (`access_reviews`), the renewal task list
    (`workspace_renewal_service.tasks`) and the Home counters.
- Service Administrators no longer see every workspace as their own task. They keep estate oversight in
  Administration (Certifications, Workspace Renewal & Ownership).
- The Service Administrator renewal override is a **proposal only**; see `sa-renewal-override-proposal.md`.

## 2. Groups with access

- Each group with access to the workspace is listed with its name, its permission level and the source of its
  access, and gets **Keep / Remove**.
- Removing a group revokes only this workspace's assignment:
  - granted directly (`access|{id}`): `access_service.revoke`;
  - a member of a SharePoint group (`group|{spGroup}|{member}`): `group_service.remove`.
- The Entra group, its membership and its access to other workspaces are never changed.
- Where RENORYS can't remove a group, the row says why and the Service Desk route is shown. Examples: Microsoft
  365 doesn't allow it, the SharePoint group isn't editable, or the group couldn't be read.
- Each removal is audited ("removed a group's access to"). The renewal record lists `groupsRemoved`.
- Unique file, folder and library permissions are unchanged: they are still acknowledged, never removed.
- Bug fixed: `complete()` read `valid` on every row, and group rows have none, so a renewal with group rows
  failed. It now reads `r.get("valid")`.

## 3. Button states and reasons

- **Keep / Remove** and **Still appropriate / Needs remediation** now look different in each state:
  - selected: solid fill with a tick, using each theme's foreground pair;
  - unselected: plain card;
  - disabled: faded, with the reason on hover.
- The Signature Dark contrast problem came from dark text on a dark green tint.
  - "Needs remediation" uses an amber tint with a ring, because Signature Dark's warning text colour is light.
- Every disabled renewal control has a reason, shown on hover:
  - View only (not a Primary or Secondary Business Owner);
  - Saving…;
  - Complete renewal (lists the outstanding items);
  - Remind me later (not once overdue);
  - steps not yet reachable;
  - the owner-change submit (choose the new owner first).
  - Disabled buttons don't receive pointer events, so the reason sits on a wrapper.
- My Tasks never shows a disabled Review & Renew. A row the person can't renew shows **View only**, with the
  reason in its tooltip.
  - FIN-HisWays-EXT was disabled because the signed-in Service Administrator isn't its owner. Under §1 it is
    no longer in their My Tasks.

## 4. Navigation

- Renewal pages (workspace and guest) open with a **breadcrumb** and **Back to {origin}** (`DetailBackBar`).
  - The origin is set by the opener (`openDetail`): Access Reviews, Certifications, Policy Violations, Manage
    Workspaces or Guest Users.
  - A page opened from a notification or the landing page uses its default origin. Setting a target clears
    the old origin.
- Lists keep their tab, filters and search (`lib/list-state.ts`). A Home figure's filter still wins.
- Leaving with unsaved decisions asks first (`LeaveDialog`, the shell's unsaved guard). Reloading or closing
  the tab asks too.
- Home's Needs attention panel no longer has **View all**, because no consolidated page exists. Each line opens
  its own filtered list.
  - The personal Home's "Access reviews due" now opens the matching "Due or overdue" filter.
- Manage Workspace and Workspace Renewal & Ownership use the same Back button style. Workspace Renewal &
  Ownership shows it only when another page opened it on a workspace.

## 5. Owner change during the renewal

- A Business Owner can **Change owner** on a valid co-owner, or on themselves, while renewing.
  - It is the ordinary governed `OWNER_REPLACE` (`record_only=False`): the nominee's approval accepts the
    responsibility, and nothing changes until it is approved.
  - Ownership then moves, so the workspace leaves the old owner's My Tasks and joins the new owner's.
- Replacing an invalid owner works as before (recorded in RENORYS, approved like any ownership change).
- Someone who isn't a Business Owner is refused.

## 6. Tests

- API:
  - `tests/test_renewal_groups_and_owner_change.py`;
  - `PersonalTasksTests` in `tests/test_governance_findings.py`;
  - updated `test_admin_oversight.py` and `test_my_requests.py`.
- e2e: `e2e/tests/renewal-navigation.spec.ts` (four themes) and `renewal-findings.spec.ts` (Service
  Administrator has no personal rows).
- Screenshots: `docs/design/screenshots/renewal-navigation-2026-12-28/`.
- Signed-in UAT checks: register rows RNG1–RNG11.
