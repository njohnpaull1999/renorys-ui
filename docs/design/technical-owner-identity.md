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
  Exchange licence. (CloudAventa has E5, which includes P1, for its users. The Technical Owner currently has no
  licence.)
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

## 6. Customer onboarding requirements (Controlled Ownership)

A customer may switch on Controlled Ownership only when all of these hold:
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
