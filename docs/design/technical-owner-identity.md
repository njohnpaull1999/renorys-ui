# The RENORYS Technical Owner identity: mandatory security requirement

27 December 2026. This applies to every RENORYS deployment that uses Controlled Ownership
(`RENORYS_OWNERSHIP_MODEL=business`), CloudAventa UAT included. It is part of customer onboarding.

## 1. The requirement (mandatory)

The Technical Owner is **strictly a non-interactive ownership identity**. It holds native Microsoft 365 ownership of
controlled workspaces so that Business Owners don't have to. Nothing and nobody uses it to do anything else.

| # | Requirement | How it's met |
|---|---|---|
| TO1 | Nobody can ever sign in as it | A dedicated Conditional Access policy, targeting only this account, blocks **all resources**. It is active before the account is enabled |
| TO2 | RENORYS never authenticates as it | RENORYS acts only through its own app registration (app-only tokens). `RENORYS_TECHNICAL_OWNERS` holds identities (UPN or object ID), never a credential. The code has no user-password or delegated sign-in path for it |
| TO3 | No retained interactive credentials | Its password is random, generated once, and never displayed, stored or shared. No MFA methods, FIDO2 keys, certificates or app passwords are registered. No Temporary Access Pass |
| TO4 | No administrative roles | No Entra directory roles (including none eligible through PIM), no Azure roles, no role-assignable group memberships, no SharePoint or Teams admin roles |
| TO5 | Independent of emergency access | It is never a break-glass account, never excluded from the policy for break-glass reasons, and no break-glass account depends on it |
| TO6 | Every sign-in attempt alerts | Entra sign-in logs (interactive and non-interactive) for this account raise a security alert (section 5) |
| TO7 | Emergency changes are made by others | Any recovery on a controlled workspace is done by an authorised administrator under their own account, through the admin centres, and audited. Signing in as the Technical Owner is not a recovery route |
| TO8 | Enabled only behind the block | `accountEnabled` is true only because Microsoft Teams requires an enabled owner (section 2). It stays disabled until TO1's policy is **On** and its scope is verified |

## 2. Why the account must be enabled

- Microsoft Graph creates a team only on a group that has an owner. In CloudAventa UAT on 27 December 2026,
  IT-ProjectPhoenix-CONF failed with **"Group … must have one or more owners with an enabled account in order to
  create a Team"**. Its only owner was the Technical Owner, with `accountEnabled` false.
- Group-connected SharePoint sites with no team (IT-ProjectOrion-INT) don't have this requirement.
- Microsoft also recommends that teams have two or more owners, and that owners be real user accounts. RENORYS
  deliberately departs from that for controlled workspaces. That is why TO1–TO7 are mandatory.
- In Entra, "Block sign-in" *is* `accountEnabled = false`. So the only way to keep an enabled account unusable is
  Conditional Access.

Sources:
- [Create team from group (Graph)](https://learn.microsoft.com/graph/api/team-put-teams)
- [Create a group with a team](https://learn.microsoft.com/graph/teams-create-group-and-team)

## 3. Licensing

- Conditional Access needs **Microsoft Entra ID P1** in the tenant. Microsoft licenses it **per user** who is
  protected by, or benefits from, a policy. A policy that targets the Technical Owner therefore means the account
  should be counted. A standalone Microsoft Entra ID P1 licence is enough; it needs no Microsoft 365, Teams or
  Exchange licence.
- **CloudAventa UAT, checked 2026-12-27:** the tenant's only P1-bearing subscription is Microsoft 365 Business
  Premium, with **1 seat, and it is in use**. It has no E5. The Technical Owner has no licence, and there is no spare
  P1 seat to count against it. Enforcement is not affected (next point). Licence compliance needs a P1 seat to be
  bought and assigned or counted. That is a tenant purchase and change, and it isn't approved.
- Technically, policies are enforced whether or not the targeted account holds a licence. The licence is a
  licensing-terms obligation, not a switch. Confirm the counting rule with the customer's Microsoft licensing
  contact.
- No licence is needed for it to be a group or team owner. To be confirmed in UAT with Phoenix: a team with only an
  unlicensed, enabled, blocked owner works normally.

Sources:
- [Conditional Access overview and licensing](https://learn.microsoft.com/entra/identity/conditional-access/overview)
- [Licensing Q&A (community)](https://learn.microsoft.com/answers/questions/1657792/is-a-p1-p2-entra-id-license-per-user-or-per-tenant)

## 4. Scale: one identity is not enough for thousands of workspaces

| Microsoft limit | Value | Effect on one Technical Owner |
|---|---|---|
| Teams a user can be a member of (owners are members) | **1,000** | At most **1,000 controlled Teams** per identity, archived teams included |
| Groups a user can own | **7,000** | At most 7,000 controlled group-connected workspaces (Teams and sites together) per identity |
| Owners per group or team | 100 | Not a constraint |
| Teams a user can create | 250 | Not applicable: RENORYS creates workspaces app-only, so the Technical Owner is not the creator (to keep under review) |

Sources:
- [Teams limits](https://learn.microsoft.com/microsoftteams/limits-specifications-teams)
- [Microsoft 365 Groups limits](https://learn.microsoft.com/microsoft-365/admin/create-groups/office-365-groups)
- [Entra service limits](https://learn.microsoft.com/entra/identity/users/directory-service-limits-restrictions)

**Conclusion.** One identity reliably supports a pilot and small estates, but not thousands of controlled Teams.
For scale, RENORYS needs a **pool** of Technical Owner identities. Each identity follows TO1–TO8 and is covered by
the same dedicated policy, which targets a dedicated group used only for this purpose, or the listed accounts.
Each workspace is assigned one (or two, for resilience) from the pool, with headroom kept below 900 Teams per
identity.

> **Code change needed before the estate passes about 900 controlled Teams.** Today RENORYS makes *every* identity
> in `RENORYS_TECHNICAL_OWNERS` an owner of *every* controlled group, so adding identities doesn't add capacity.
> Assignment from a pool, with per-identity counts and alerts, is a planned change. It needs approval and isn't
> built.

## 5. Administrator runbook (CloudAventa UAT; the same steps for customers)

RENORYS can't do these steps. It has no Conditional Access or user-management permission, and none is to be
requested. They are done by an authorised Entra administrator in the Entra admin centre.

1. **Check the account.** "RenSpace Technical Owner (UAT)" must show:
   - no roles, no eligible roles and no group memberships;
   - no authentication methods;
   - no licences other than an optional Entra ID P1 (section 3);
   - account still disabled.
2. **Create the policy.** Conditional Access → New policy:
   - Name: `RENORYS – Block Technical Owner (UAT)`.
   - Users: Include → Select users → *RenSpace Technical Owner (UAT)* only. No exclusions.
   - Target resources: **All resources** (formerly "All cloud apps").
   - Conditions: none.
   - Grant: **Block access**.
   - Enable policy: **Report-only**.
   - Do not edit any existing policy.
3. **What If.** Run Conditional Access → What If:
   - User *RenSpace Technical Owner (UAT)*, all resources, any client app and platform: the new policy **applies**
     and the result is **Block**.
   - Then repeat for one ordinary user and one break-glass account: the new policy must **not** apply. This
     proves the scope.
4. **Turn the policy On.** Re-run What If for the Technical Owner and confirm Block.
5. **Enable the account.**
   - Set Account enabled = Yes.
   - Don't set or reveal a password. If a reset is forced, generate a long random one and discard it.
   - Register no methods.
6. **Verify the block.** Make one controlled test sign-in attempt as the account, for example in a private browser
   window. The administrator sets a throwaway random password, uses it once, then discards it.
   - Expect "blocked by Conditional Access" (AADSTS53003).
   - Sign-in logs show failure, with Conditional Access result "Failure" naming the new policy.
7. **Alert (TO6).** Choose one:
   - Entra diagnostic settings → send SignInLogs and NonInteractiveUserSignInLogs to a Log Analytics workspace,
     plus an Azure Monitor log alert on any row where `UserId` is the account's object ID;
   - a Microsoft Sentinel analytics rule with the same query;
   - a Defender for Cloud Apps activity policy for the account.

   RENORYS doesn't read sign-in logs: `AuditLog.Read.All` is deliberately not requested.
8. **Verify RENORYS still provisions.**
   - In RENORYS, retry IT-ProjectPhoenix-CONF from the failed step: Teams is enabled, the controls are confirmed,
     and the Business Owners are added as members.
   - Then create IT-ProjectMercury-EXT.
   - Sign-in logs show no sign-in by the Technical Owner during provisioning, because RENORYS uses app-only tokens.
9. **Record it.** Keep the policy ID, What If screenshots, the blocked sign-in event and the alert test as audit
   evidence.

## 6. Customer onboarding prerequisites (Controlled Ownership)

These are **mandatory RENORYS onboarding prerequisites**. A customer may switch on Controlled Ownership only when
all of these hold, and each needs evidence on file:
1. A dedicated cloud-only Technical Owner identity, or a pool for large estates (section 4), named for RENORYS and
   meeting TO3–TO5.
2. Microsoft Entra ID P1 or higher available, and counted for the identities (section 3).
3. The dedicated blocking Conditional Access policy, validated (Report-only, then What If), **On** before the
   identities are enabled (TO1, TO8).
4. Sign-in alerting in place and tested (TO6).
5. The RENORYS app registration granted only its documented Graph permissions. No permission is added for
   Conditional Access or user management.
6. The pilot list (`RENORYS_OWNERSHIP_PILOT_WORKSPACES`) set to the agreed workspaces. The capacity plan is
   reviewed against section 4.
7. The emergency procedure (TO7) written into the customer's runbook. Break-glass accounts stay separate,
   unchanged and monitored.

| # | Prerequisite | Evidence to keep | Who |
|---|---|---|---|
| P1 | Dedicated cloud-only identity (or pool) | Object ID; no roles, no eligible roles, no groups, no methods | Customer Entra admin |
| P2 | Entra ID P1 seat counted per identity | Licence report | Customer licensing |
| P3 | Dedicated blocking policy, On, scope proven | Policy ID; JSON export; What If for the identity (Block) and for an admin and a break-glass account (not applied) | Customer Entra admin |
| P4 | Account enabled only after P3 | Audit log: policy On time is before the account-enabled time | Customer Entra admin |
| P5 | Sign-in logs exported, and an alert rule on the identity | Diagnostic setting name; alert rule; one test alert received | Customer security operations |
| P6 | Blocked sign-in proven | AADSTS53003 sign-in event naming the policy (an optional live test by the admin) | Customer Entra admin |
| P7 | RENORYS provisions a controlled Team | Request completed; no sign-in by the identity during provisioning | RENORYS + customer |
| P8 | Capacity plan and pilot list | `RENORYS_OWNERSHIP_PILOT_WORKSPACES`; projected Teams per identity is below 900 | RENORYS |

## 7. CloudAventa UAT status (verified read-only, 2026-12-27 23:15 UTC)

The administrator completed steps 1–5 of section 5 manually. RENORYS's operators verified them with read-only Graph
calls (Azure CLI, CloudAventa tenant). No tenant change was made by RENORYS.

| Check | Result |
|---|---|
| Policy "RENORYS – Block Technical Owner (UAT)" (`f24a8da2-2452-4b7c-b1df-d5f5eb8390c1`) | **On** (enabled). Include: the Technical Owner only; no exclusions. Resources: All, no exclusions. Client apps: all. No conditions. Grant: **Block**. Created 22:47:23Z, last modified 23:06:25Z |
| Other policies | None. It is the only Conditional Access policy in the tenant, so no existing policy was changed |
| What If (Graph `conditionalAccess/evaluate`) | For the Technical Owner, the policy **applies, Block**, for Microsoft Graph, SharePoint Online and app `cc15fd57-2c6c-4117-a88c-83b1d56b4bbe` (Microsoft Teams Services). Matches the administrator's portal What If, which also showed the administrator is not affected |
| Account "RenSpace Technical Owner (UAT)" (`bc8f6a21-…`) | Enabled. No group memberships, no active roles. Password last changed at creation (14:28:18Z), so no one has reset it since. No licence. Owns 2 objects (the Phoenix and pilot groups) |
| Eligible roles, authentication methods | **Not verifiable** with the CLI token (it lacks the RoleManagement and UserAuthenticationMethod read scopes). The administrator reports none were added; confirm in the portal (Roles, Authentication methods) |
| Sign-ins by the Technical Owner | 0 in the Entra sign-in log |
| Live blocked sign-in (step 6) | **Not done.** It needs a temporary password to be set, which is a tenant change and isn't authorised. Enforcement rests on the policy definition plus What If |
| Sign-in monitoring (TO6) | **In place since 2026-12-27 about 23:30Z (approved).** See "Monitoring configuration" below. The end-to-end alert test is still to come, with the live sign-in test |
| Licence (section 3) | **Approved; waiting for a purchase.** No P1 seat is free (Business Premium has 1 seat, used by the administrator). The administrator must buy one Microsoft Entra ID P1 licence in the Microsoft 365 admin centre. Then set usage location GB (currently empty; Microsoft requires it before assignment) and assign the licence |
| RENORYS directory index | Last scheduled sync 22:37:23Z (before the account was enabled) still shows the account disabled. The next scheduled sync is about 04:37Z, or an administrator can use **Refresh directory** (Administration → Identity). Provisioning doesn't use this index: the Teams checks read Graph live |

**Monitoring configuration (CloudAventa UAT, subscription `4c7e4347-…`):**

| Resource | Setting |
|---|---|
| Resource group `rg-renorys-security-uat` (UK South) | Dedicated to this alert. Tagged `purpose = RENORYS Technical Owner sign-in alert (TO6)` |
| Log Analytics workspace `log-renorys-signin-uat` | PerGB2018 pricing tier; 90-day retention. Kept apart from the application workspaces |
| Entra diagnostic setting `renorys-signin-to-law-uat` | Exports SignInLogs and NonInteractiveUserSignInLogs to the workspace. It is the tenant's only diagnostic setting |
| Action group `ag-renorys-technical-owner-uat` (short name RENORYS-TO) | Emails the CloudAventa administrator, using the common alert schema |
| Alert rule `sqr-renorys-technical-owner-signin-uat` | "RENORYS – Technical Owner sign-in attempt (UAT)": severity 1, checked every 5 minutes over a 15-minute window, fires on any row where `UserId` is the account's object ID, in either table, whether the sign-in succeeded or not. No auto-resolve |

Expect about 5–20 minutes from an attempt to the email, because of Entra's export delay. For customers, use the
same design, or the equivalent Microsoft Sentinel rule (section 5, step 7).

**Phoenix retry:** ready now. Request `req-2aac6d0ea6a1` stopped at `enable_team` (step 3), with the group kept.
Use **Retry from the failed step**. The fail-fast check will find an enabled owner and continue. Mercury can then
be created.
