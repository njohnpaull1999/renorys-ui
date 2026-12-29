# RENORYS licensing test identities (CloudAventa)

These test users and groups were created on 2026-12-03 in the CloudAventa tenant (`d28b88dd-f092-4854-baad-278f36d1d68a`) to test group-based licensing and entitlements. They were created by `CloudAventa@CloudAventa.onmicrosoft.com`.

- **Users:**
  - created **disabled**, with no Microsoft 365 licences;
  - each has a random password that was never stored or shown, and must be changed at first sign-in;
  - job title "RENORYS test identity", department `RENORYS-TEST`.
  - To sign in as one, an administrator enables the account and resets its password. Disable it again afterwards.
- **Groups:**
  - cloud-only security groups, not mail-enabled, with no owners;
  - each group's description starts "RENORYS licensing test identity".
- No existing user, group, Conditional Access policy, role or tenant setting was changed.

## Users

| User | Object id | Purpose | Groups (direct) |
|---|---|---|---|
| renorys.test.workspace@CloudAventa.onmicrosoft.com | `0197d795-e68b-46e6-823d-7132f8216aab` | Workspace user | Workspace-Users |
| renorys.test.migration@CloudAventa.onmicrosoft.com | `1df009c2-8c0c-4110-b44d-e0da525c6c22` | Migration-only user | Migration-Users |
| renorys.test.archive@CloudAventa.onmicrosoft.com | `c988f64e-e47b-4f33-919b-c15278ff746b` | Archive user; also used for the entitlement-removal test | Archive-Users |
| renorys.test.ai@CloudAventa.onmicrosoft.com | `0b90df2b-941e-436c-ac8b-951205bab0b6` | Copilot and Agents user (two groups) | Copilot-Users, Agent-Users |
| renorys.test.environment@CloudAventa.onmicrosoft.com | `fcf71210-2cfb-460a-a67b-d27534b53bb7` | Environment user | Environment-Users |
| renorys.test.multi@CloudAventa.onmicrosoft.com | `474d2dc0-3cf0-4034-84c6-54ea6e752b93` | Multi-module user: nested and overlapping membership | MultiModule-Users, Workspace-Users |
| renorys.test.wsadmin@CloudAventa.onmicrosoft.com | `78329e31-8070-4212-af08-de37749480af` | Workspace module administrator | Workspace-Admins |
| renorys.test.all@CloudAventa.onmicrosoft.com | `860e830b-44ae-4351-bf5e-bb4c82c82bf3` | All-services user; Workspace from two groups | AllServices-Users, Workspace-Users |
| renorys.test.none@CloudAventa.onmicrosoft.com | `ce29227d-0630-48f9-9263-a28677369eef` | No services | none |

## Groups

| Group | Object id | Members | Intended RENORYS assignment |
|---|---|---|---|
| RENORYS-TEST-Workspace-Users | `f021d855-6244-4fb4-86e6-91a100ede14e` | test.workspace, test.multi, test.all, **group** MultiModule-Users | Workspace Governance · User |
| RENORYS-TEST-Migration-Users | `2c9f9329-0f4a-4253-9e35-4c898508456c` | test.migration, **group** MultiModule-Users | Migration · User |
| RENORYS-TEST-Archive-Users | `bb607e77-d6e2-404c-b657-75e24dbd6fa3` | test.archive | Archive & Restore · User |
| RENORYS-TEST-Copilot-Users | `d496bebd-2812-4484-bb65-5ff7b5947f06` | test.ai | Copilot Governance · User |
| RENORYS-TEST-Agent-Users | `a72728e4-cfd2-4a04-bef8-35920590188a` | test.ai | Agent Governance · User |
| RENORYS-TEST-Environment-Users | `1e1becef-8e0f-4d19-866a-4eb6e22306dd` | test.environment | Environment Governance · User |
| RENORYS-TEST-MultiModule-Users | `98a109d2-c202-4d8e-b18e-760c5f32cfa2` | test.multi | None of its own. It gets Workspace and Migration through nesting. |
| RENORYS-TEST-Workspace-Admins | `2b8623f3-2334-4c93-987e-c85a35fe7cda` | test.wsadmin | Workspace Governance · Module administrator |
| RENORYS-TEST-AllServices-Users | `44544021-64af-4b0f-acda-7733d089888e` | test.all | All six modules · User |

## What each case tests

- **Direct membership:** test.workspace, test.migration, test.archive, test.environment and test.all.
- **Nested membership:** test.multi gets Migration only through MultiModule-Users → Migration-Users. This was checked with Graph `checkMemberGroups` on 2026-12-03: Workspace and Migration resolve, and Archive does not.
- **Overlapping assignments:**
  - test.all gets Workspace from two assignments (Workspace-Users and AllServices-Users); it is granted once, with both sources listed;
  - test.multi is in Workspace-Users both directly and through the nested group;
  - test.ai gets two modules from two groups.

## Results (2026-12-03, real Graph)

The check used the API's `GraphWorkspaceAccess.member_groups` (`checkMemberGroups`) and `account_enabled`, with the eight intended assignments above and `enforced=True`. It ran on the signed-in administrator's delegated token, held in memory only.

All 12 checks passed:

- each user resolved to exactly the expected modules and administrator modules, including test.multi (Workspace and Migration through nesting) and test.none (nothing);
- disabling the Archive assignment removed Archive;
- `accountEnabled` returned false for a disabled test user, and nothing for an unknown user.
- **Entitlement removal:** remove test.archive from Archive-Users, or disable the Archive-Users assignment. After the membership cache expires, or after **Refresh entitlements**, Archive should disappear.
- **No services:** test.none.

## Removing them

Delete the groups first, then the users (Entra keeps deleted objects for 30 days):

```
az ad group delete --group <group-object-id>     # for each group above
az ad user delete --id <user-object-id>          # for each user above
```

Also remove any RENORYS group assignments that point at these groups, under Administration → Licensing & Entitlements → Group Assignments.

## Information barrier test identities (added 2026-12-26)

These were created on 2026-12-26 in CloudAventa to test Information Barrier Phase 1: information barriers, workspace creation restrictions and initial governance approval. The product owner approved creating them.
- They were created by `CloudAventa@CloudAventa.onmicrosoft.com` with the Azure CLI.
- **Users:**
  - cloud-only, enabled, with no Microsoft 365 licence;
  - usage location GB; job title "Information barrier test user";
  - the department is set to the user's division, so their role is clear.
- **Passwords:** random, never printed or stored; each user must change it at first sign-in. To sign in as one, an administrator resets the password in the Entra admin centre (Users → user → Reset password).
- **Groups:** cloud-only security groups, not mail-enabled, with no owners; each description starts "RENORYS information barrier test identity".
- No existing user, group, policy, role or tenant setting was changed.

| User | Object id | Department | Groups (direct) | Expected behaviour |
|---|---|---|---|---|
| ib.ga.banker@CloudAventa.onmicrosoft.com | `61f6d53a-760a-4e4f-a6f2-2499d902352e` | GA Bankers | GA-Bankers | Barred from FA (and RBN-segment) workspaces; can't create EXT |
| ib.ga.banker.nested@CloudAventa.onmicrosoft.com | `27163d4e-8c3b-4af4-95c0-cb68baf3b87f` | GA Bankers | GA-Bankers-Desk (nested in GA-Bankers) | Same as above, through nesting only |
| ib.rbn@CloudAventa.onmicrosoft.com | `6c1903ad-21c1-468e-9ed3-787288549012` | RBN | RBN | Barred from GA workspaces; FA allowed |
| ib.fa@CloudAventa.onmicrosoft.com | `ecdadcec-32e8-4719-9d50-c696bd7d3b9d` | FA | FA | Barred from GA workspaces; RBN compatible |
| ib.fa.rbn@CloudAventa.onmicrosoft.com | `951b0d83-3daf-4fbf-aebf-5b25f5fe0ab3` | FA / RBN | FA, RBN | Barred from GA; FA workspaces allowed |
| ib.wm@CloudAventa.onmicrosoft.com | `720d17bb-81e1-4baa-b2b4-4a62441d57d0` | WM | none | Normal user (no barrier); requester for WM initial approval |
| ib.wm.approver@CloudAventa.onmicrosoft.com | `c2dc63e8-727d-4716-8fda-99df4eb7d3f7` | WM Governance | WM-Approvers | Decides the WM initial governance approval |

| Group | Object id | Members |
|---|---|---|
| RENORYS-TEST-IB-GA-Bankers | `4d78fd4d-0ec8-4a52-8519-c7aa76c07739` | ib.ga.banker, **group** GA-Bankers-Desk |
| RENORYS-TEST-IB-GA-Bankers-Desk | `d84de934-19d7-4b3e-aa76-0e6279209c35` | ib.ga.banker.nested |
| RENORYS-TEST-IB-RBN | `1caac311-4646-4123-aceb-59da98c32f34` | ib.rbn, ib.fa.rbn |
| RENORYS-TEST-IB-FA | `9c1461ff-c013-4c04-bd64-4f74d405ba29` | ib.fa, ib.fa.rbn |
| RENORYS-TEST-IA-WM-Approvers | `56cfc42a-50cd-465a-b576-6b9c550aaa8c` | ib.wm.approver |

- **Check on 2026-12-26.** Graph `checkMemberGroups` (transitive) returned the expected groups for every user. ib.ga.banker.nested resolves to GA-Bankers through the Desk group only. ib.fa.rbn's RBN membership took about 30 s to replicate.
### Mixed-membership groups (added 2026-12-26, later the same day)

These demonstrate direct and nested breaches. Membership was checked with Graph `transitiveMembers`.

| Group | Object id | Members | Expected |
|---|---|---|---|
| RENORYS-TEST-IB-Mixed-Direct | `5f2eded7-9869-47d5-a0ea-3557e213478f` | ib.ga.banker, ib.fa, ib.wm (direct) | Refused on GA (FA member) and on FA and RBN (GA Banker) |
| RENORYS-TEST-IB-Mixed-Nested | `e10b1396-be2d-47b3-9602-4e9145c64e8d` | **group** GA-Bankers-Desk (→ ib.ga.banker.nested), ib.wm | Refused on FA and RBN through nesting; allowed on GA |
| RENORYS-TEST-IB-FA-RBN-Compatible | `f389117e-8213-41a5-86e3-e7d25b45f52a` | ib.fa, ib.rbn, ib.wm | Allowed on FA and RBN; refused on GA |

- **Removal.** Delete the seven users, then the eight groups (`az ad user delete --id <id>`, `az ad group delete --group <id>`). First clear the three Settings configurations in UAT.

