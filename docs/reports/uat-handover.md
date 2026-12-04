# RENORYS UAT handover: Phases 1–7

> **Update, 4 December 2026 (UAT findings):**
> - **Entitlement enforcement is now ON in UAT.** People see and can call only what their roles grant. Platform administrators are unaffected.
> - The Assign Role dialog now assigns several roles at once, each at its own scope.
> - Access request defect fixed: the approver's question, rejection reasons and history now sit in a full-width section under the request row and wrap. The row stays compact.
> - UAT runs commit `17ac131`.

**Date:** 4 December 2026.

**Built from:** `feature/licensing-entitlements` at `3e0bb7b`. That is Phase 7 (`2447f90`) plus the UAT deployment files and a FastAPI version cap.

The branch is not pushed or merged, and production is unchanged.

## 1. Where to test

**Application:** https://ca-renorys-uat-web.delightfulstone-1994ed23.uksouth.azurecontainerapps.io

- Sign in with your existing administrator account, `CloudAventa@CloudAventa.onmicrosoft.com`. That account is the UAT platform, licensing and RBAC root administrator.
- The UAT apps scale to zero when idle. The first page load after a quiet spell can take up to about 30 seconds.
- Your first sign-in may ask you to consent to "Polaris Workspace API". This is the same app and scope as production.

Identity administration is under **Administration → Identity, Roles & Licensing**. All eight sections are there: Overview, Users, Groups, Roles, Role Assignments, Licences & Consumption, Effective Permissions and Audit History.

The UAT directory was already synchronised from Entra on 4 December: 36 users and 170 security groups. Use **Refresh directory** on Overview after you change anything in Entra.

## 2. Test accounts

The nine dedicated accounts are **enabled** now. Each still has its original random password, which nobody knows, so none of them can sign in until you set a password yourself:

1. Open the Entra admin centre → Users → *the account* → **Reset password**. Entra shows a temporary password once, to you only. It is never stored by RENORYS, Git or this report.
2. Sign in to UAT as that user in a private browser window. Entra makes the user change the password, and your tenant's existing MFA and Conditional Access rules apply unchanged.
3. When UAT ends, disable the accounts again (section 7).

No roles have been assigned to anyone, as you asked. The table below is a suggested plan that covers direct and group assignment, nesting, and a user with no roles. Assign these yourself under **Users** or **Groups → Assign role**.

| Profile | Account (`@CloudAventa.onmicrosoft.com`) | Suggested assignment | How |
|---|---|---|---|
| Workspace Governance User | `renorys.test.workspace` | Workspace Governance User → group **RENORYS-TEST-Workspace-Users** | Group |
| Workspace Governance Administrator | `renorys.test.wsadmin` | Workspace Governance Administrator → group **RENORYS-TEST-Workspace-Admins** | Group (tenant-wide module role) |
| Migration Requester | `renorys.test.migration` | Migration Requester → group **RENORYS-TEST-Migration-Users** | Group |
| Migration Engineer | `renorys.test.all` | Migration Engineer, scope *Division* (for example FIN) | Direct, scoped |
| Blob Move Operator | `renorys.test.environment` | Blob Move Operator | Direct |
| Archive Operator | `renorys.test.archive` | Archive Operator → group **RENORYS-TEST-Archive-Users** | Group |
| Copilot Governance User | `renorys.test.ai` | Copilot Governance User → group **RENORYS-TEST-Copilot-Users** | Group |
| Multi-Module User | `renorys.test.multi` | Nothing of its own. It inherits Workspace and Migration through **RENORYS-TEST-MultiModule-Users**, which is nested in both groups above. Optionally add a direct Archive Requester to see several roles at once. | Nested group, plus optional direct |
| No roles | `renorys.test.none` | None. Expect "Not part of your RENORYS services". | — |

Points to check while assigning:

- **Licence impact** in the dialog: who becomes eligible, and the seats held and free.
- **Effective Permissions** and **Explain Access** for each user. For example, the Finance Migration Engineer is refused at IT on the "Resource scope" layer.
- **Inherited roles** on test.multi's user sheet.
- Removing a direct assignment while an inherited one remains.

Assigning a RENORYS role never changes Entra group membership or Microsoft 365 permissions.

### Switching enforcement on

1. Make at least one assignment. Activation is refused until an active assignment grants a licensed module, which is a guard against locking everyone out.
2. Then go to **Licences & Consumption → Enforce module entitlements → On**.
3. **Optional seat-exhaustion scenario:** under the seat policy choose **Enforce seat limits**. To make exhaustion easy to reach, ask me (or any Azure operator) to set `RENORYS_LICENCE_SEATS` to, for example, `migration=1`. Then sign in as two Migration users: the second sees "no seat available".

### Break-glass recovery

The recovery switch was checked on 4 December before enforcement:

1. `RENORYS_ENTITLEMENTS_BREAK_GLASS=true` was set on `ca-renorys-uat-api`. The new revision came up healthy.
2. The setting was removed. The revision after it is healthy and doesn't have the setting.

To drill it with enforcement on:

```
az containerapp update -g rg-polaris-api -n ca-renorys-uat-api --set-env-vars RENORYS_ENTITLEMENTS_BREAK_GLASS=true
# Licensing page: "Break-glass recovery is on" banner; a break-glass event in the entitlement audit
az containerapp update -g rg-polaris-api -n ca-renorys-uat-api --remove-env-vars RENORYS_ENTITLEMENTS_BREAK_GLASS
```

## 3. Dedicated test workspaces (Find & Request Access)

Two new Microsoft 365 groups were created for UAT. You are the owner and member of both. They are private, and they contain nothing.

| Workspace | Group id | Site |
|---|---|---|
| **RENORYS UAT Team** (Microsoft Teams) | `ab8807c1-d8d9-426a-a767-612938bf2439` | https://cloudaventa.sharepoint.com/sites/renorys-uat-team |
| **RENORYS UAT SharePoint** (group site, no Team) | `8e2202a4-8072-4a8b-947d-ac22edebc1b8` | https://cloudaventa.sharepoint.com/sites/renorys-uat-sharepoint |

They are *discovered*, not enrolled into governance; nothing was enrolled automatically. Request access only to these two workspaces. Notification email is off in UAT, so a stray request can't email a business owner, but it would still reach that owner's in-app list.

The workflow:

1. Assign **Workspace Governance User** (step 2's plan) and sign in as `renorys.test.workspace`.
2. Go to **Find & Request Access** and search "RENORYS UAT".
3. Open **RENORYS UAT SharePoint**. Its options are read live: Visitors (Read, the Viewer case) and Members (Edit, the Contributor case).
4. Pick one, give a reason, and submit. The request appears under **My Requests**.
5. Sign in as yourself, the owner. The request is in **My Approvals** and in-app notifications. Approve it, or pick the other option.
6. RENORYS provisions the access and reads it back. The request is Completed only when the read-back shows the access in place.
7. As the requester, the site appears in **Sites I Have Access To**.
8. Repeat on **RENORYS UAT Team** for Teams membership.
9. Every step is in the audit log. Remove the access afterwards from the site or Team, or let a time-limited grant expire.

**Licence needed to open the site itself:**

- The test users have no Microsoft 365 licence.
- The tenant has no spare SharePoint or Teams seats. Business Premium shows 1 of 1 in use; Business Standard, SharePoint Standard and Business Essentials have none.
- RENORYS provisioning and its read-back work without a licence, but the requester can't open the site or Team in Microsoft 365 until they have one.
- To check that last step in the browser, one Microsoft 365 Business Basic (or similar) licence for `renorys.test.workspace` is enough. I haven't bought or assigned anything; it needs your approval.

## 4. Other modules

All six modules are licensed in UAT, so Migration, Archive & Restore (including Blob Move), Copilot, Agent and Environment Governance can all be tested in the UI. To protect business data:

- **Migration:** no file share accounts and no migration engine queue are connected. Creating a migration returns 503 ("No migration engine is configured"), so in UAT you can check the pages, the role rules and the permission messages, but you can't create, review or run a plan.
- **Archive & Restore:** Microsoft 365 Archive is off. Blob Move refuses until `BLOB_ARCHIVE_ACCOUNTS` lists approved storage accounts (since 5 December it fails closed). UAT doesn't set it, so Blob Move can't start there. If you want to test it, approve one test account and a container created for the purpose.
- **Copilot and Agent Governance:** read-only discovery. Agent creation in Foundry is not configured.
- **Environment Governance:** environment creation is real Power Platform provisioning, with the same configuration as production. Approving a request creates a real environment. Only approve requests with throw-away names, and delete the environments afterwards.

Live execution tests need isolated resources first:

- Migration: a test file share plus the engine queue, which would need a UAT queue of its own.
- Archive: a test site with Microsoft 365 Archive switched on (pay-as-you-go).

Each of these is a separate approval.

## 5. What was validated

| Check | Result |
|---|---|
| UAT API start-up | Healthy. Environment `development`, Graph provisioner, Postgres storage, `authMode: required`. Queue, archive and email are off. |
| PostgreSQL | Separate `renorys_uat` database at Alembic `0024` (head). Production's `neondb` remains at `0022`. |
| Authentication | No token, or an `X-Polaris-User` header alone: 401. A forged token: 401. The web bundle carries the API scope and has no development acting-user. |
| CORS | Only the UAT web origin is allowed. A foreign origin is refused. |
| Microsoft Graph and directory sync | Live sync: 36 users and 170 security groups into the Postgres directory index. Test users, nested groups and account state resolve. |
| Licence and RBAC | Development licence valid with all six modules, 25 seats each, to 2027-03-31. 27 built-in roles. 0 assignments. Activation is blocked only by "no assignment yet". |
| Break-glass | On, then off, on the Container App. Both revisions healthy. |
| Server-side RBAC (automated suite) | 1,109 API tests passed, 26 skipped (Phase 7 report). |
| Signed-in user journeys | **Not yet run.** They need real interactive sign-ins with MFA, which only you can do. Sections 2 and 3 are the scripts for them. |
| Production unaffected | Function App still on image `249c1d7`. `/health` ok with Postgres. `polaris.renit.co.uk` and `renorys.renit.co.uk` return 200. |

## 6. Issue found and fixed during the deployment

The API's `requirements.txt` allowed any FastAPI below 1.0. A fresh build therefore installed 0.165.1, which fails every request ("`get_logger() takes 1 positional argument`"). FastAPI is now capped below 0.142, the tested line.

Production's current image predates the problem. **The next production build from `master` would pick up the broken version unless this fix is merged first.**

## 7. Deployment, rollback and teardown

See [`deploy/uat/README.md`](../../deploy/uat/README.md). In short:

- **Deploy:** `deploy/uat/deploy-uat.sh [<commit>]`.
- **Roll back:** redeploy a previous commit, or point the app at a previous image tag.
- **Production:** untouched. Its configuration (secrets redacted), image reference and a full database dump were saved before deploying in `C:\Users\renjp\RENORYS-UAT-backups\`.

Changes made in Azure and the tenant, each reversible:

| Change | Undo |
|---|---|
| Container Apps `ca-renorys-uat-api` and `ca-renorys-uat-web`, plus ACR images `renorys-uat-*` | `az containerapp delete`, `az acr repository delete` |
| Database `renorys_uat` on the Neon server | `DROP DATABASE renorys_uat` |
| One SPA redirect URI (the UAT web address) on "Polaris Workspace API". No permission or consent changed. | Remove it under Authentication. The previous list is saved. |
| Nine `renorys.test.*` accounts enabled | Disable them |
| Groups "RENORYS UAT Team" and "RENORYS UAT SharePoint" | Delete them |

**Cost:** both apps run on the existing Consumption environment and scale to zero. Idle cost is negligible and largely inside the monthly free grant. The database is a few MB on the existing Neon project.

## 8. Known limitations

- Microsoft 365 licences for test users, as described in section 3.
- Graph-driven background sweeps run only while a replica is awake, because the apps scale to zero.
- The directory refresh is a full sync on demand; delta sync is not implemented.
- These still need two real sign-ins: delegated approval by a second administrator, and the two-replica seat race.
- The tenant shows an `AGENT_365` subscription (25 units, 1 in use). Earlier work assumed no Agent 365 licence. Agent Governance still uses the E5 and Copilot APIs, but this may be worth confirming.
