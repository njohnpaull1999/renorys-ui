# RENORYS licensing: issuing licences, administrators and recovery

This runbook is for REN-IT and for customer platform operators. It covers four things:

- how the tenant licence is issued and verified;
- who may administer licensing;
- how enforcement is switched on;
- how to recover if switching it on locks people out.

## 1. Licence modes

| `RENORYS_LICENCE_MODE` | Licence used | When the licence is missing or invalid |
|---|---|---|
| `development` | The signed licence if it verifies; otherwise the unsigned `RENORYS_LICENSED_MODULES`, `RENORYS_LICENCE_SEATS` and `RENORYS_LICENCE_EXPIRES` settings. The default `*` grants every module. | Falls back to the settings, and the Licensing page shows the error and a "Development licence" warning. |
| `commercial` (any value other than `development`) | Only a licence that is signed by REN-IT and bound to this Entra tenant. | **No module is licensed.** Nothing falls back to "all modules". |

- The all-modules default exists only so that development deployments made before licensing keep working.
- Every customer deployment must set `RENORYS_LICENCE_MODE=commercial` and `RENORYS_LICENCE=<token>`.

## 2. Signed licences (REN-IT)

A licence is an Ed25519-signed token. RENORYS verifies it offline, against the public keys compiled into `services/api/app/domain/licence_signing.py` (`TRUSTED_KEYS`).

- Nothing is sent to REN-IT, and no customer data leaves the tenant.
- The token is bound to the customer's Entra tenant id. A token copied to another tenant is rejected.
- Customer administrators can allocate only the modules and seats that the token grants. They can't add modules, raise seat counts or extend end dates: changing any of these breaks the signature.

Issuing a licence, using `services/api/scripts/renorys_licence.py`:

1. **Create a signing key, once per key generation.**
   - Run `python scripts/renorys_licence.py keygen --kid renit-2027 --out <private-key-path>`.
   - Store the private key in REN-IT's key vault. It must never go into the repository or a customer deployment.
   - The command prints the line to add to `TRUSTED_KEYS`. Add it, then release RENORYS.
2. **Write the licence JSON.** It holds `licence_id`, `customer`, `tenant_id`, `issued_at`, `not_after`, `grace_days`, and `modules`, where each module has `seats` and `not_after`.
3. **Sign it.** Run `python scripts/renorys_licence.py sign --key <private-key-path> --kid renit-2027 licence.json`.
4. **Check it.** Run `python scripts/renorys_licence.py show <token>`. The command prints the payload and the fingerprint.
5. **Deliver it.** Send the token to the customer. The customer puts it in the `RENORYS_LICENCE` setting, for example as an Azure Container Apps secret. The fingerprint shown on Administration → Licensing & Entitlements must match the one from step 4.

To rotate the signing key, add the new key id to `TRUSTED_KEYS` while keeping the old one, re-issue licences, and remove the old key in a later release.

## 3. Administrator roles

| Role | Granted by | Scope |
|---|---|---|
| Platform administrator | `GOVERNANCE_ADMINS` (deployment) | All of Administration and every licensed module. |
| Licensing administrator (deployment) | `RENORYS_LICENSING_ADMINS` (deployment); if this is empty, the platform administrators | Licensing & Entitlements, always, including during enforcement. Can grant the licensing-administrator role to a group. |
| Licensing administrator (group) | An assignment with the role "Licensing administrator", made by a deployment licensing administrator | Licensing & Entitlements. Can't grant, change or remove licensing-administrator assignments. |
| Module administrator | An assignment with the role "Module administrator" | The administration pages of the assigned modules only. Not licensing, and not the rest of Administration. |
| Module user | An assignment with the role "User" | The module's self-service pages, limited by resource permissions. |

Resource roles (workspace owner, member and visitor, and delegated resource manager) come from Microsoft 365 permissions and from RENORYS ownership records, not from licensing.

## 4. Switching enforcement on

Enforcement stays off in existing environments until security and regression testing are complete. Before it can be switched on, RENORYS checks all of the following (`GET /api/v1/entitlements/activation-check`):

- the licence is valid (in commercial mode, the signed licence verifies);
- at least one module is licensed and usable;
- at least one enabled, unexpired group assignment grants a licensed module;
- break-glass is off;
- at least one licensing administrator is configured;
- the person switching enforcement on keeps licensing access afterwards;
- at least one deployment licensing administrator is an **active** account in Entra ID (`accountEnabled`).

Enforcement is switched on only if every check passes. Every change is recorded in the entitlement audit, under Administration → Licensing & Entitlements → Audit.

## 5. Recovery (break-glass)

Use this procedure if enforcement locks out the people who need access, for example when a group is deleted, or an assignment is mis-set and no licensing administrator can sign in.

1. An Azure operator with rights over the RENORYS API container app sets `RENORYS_ENTITLEMENTS_BREAK_GLASS=true` and restarts the revision. This needs Azure access, not RENORYS access, so it can't be done from inside RENORYS.
2. RENORYS then treats enforcement as **off** for everyone:
   - the stored setting is kept;
   - a warning is logged;
   - a `break-glass` event, with actor `system`, is written to the entitlement audit;
   - the Licensing page shows a "Break-glass recovery is on" banner.
3. A licensing administrator fixes the assignments, or a deployment operator corrects `RENORYS_LICENSING_ADMINS`.
4. The operator removes `RENORYS_ENTITLEMENTS_BREAK_GLASS` and restarts. The stored enforcement setting applies again.
5. Record the incident: who set break-glass, when, why, and when it was removed. The Azure activity log holds the setting change, and the entitlement audit holds the RENORYS side.

Break-glass never adds modules: it only lifts module entitlements within the licence. In commercial mode, a missing or invalid licence still licenses nothing.

## 6. What a module licence lets someone do (resource authorisation)

A module licence lets a person **use** the module on the resources they are
already accountable for. It never makes them a tenant-wide administrator of it.
Tenant-wide reach comes only from the platform administrator list
(`GOVERNANCE_ADMINS`) or a module administrator assignment (section 3).

| Module | Licensed user | Module administrator |
|---|---|---|
| Migration | Migrate from sites of workspaces they own or co-own; see migrations they requested or that land in a workspace they own (the source location is hidden from destination owners). Can't approve migration plans. | Any source site; every migration; approves plans. |
| Archive & Restore (Blob Archive) | Archive files on sites of workspaces they own or co-own, to the configured default destination; bring files back on workspaces they own or are a member of, or that they archived. Never sees storage account, container or blob names. | Chooses account and container; sees every job and file. |
| Archive & Restore (file archive) | Browse and reactivate only libraries of a workspace they manage (the drive must belong to that site). | Every site. |
| Environments | Request and run their own environments. | Tenant-wide access reviews, certifications and recertification; decides requests. |
| All modules | Notifications, My Requests & Approvals, Home figures and menus show only modules the person is entitled to. | Same, for the modules they hold. |

Responses never include credentials, connection strings, storage keys or
infrastructure names for people who don't administer the module. The tenant
sync status (`GET /governance/tenant-sync`) gives its last-run detail to
administrators only.

### Known limitations and accepted residual risks

- **`/health` is unauthenticated** and reports the authentication mode,
  environment name and version, which load balancers and uptime monitors need.
  It never reports secrets or tenant data. Production runs with
  `AUTH_MODE=required`, so the mode it reports isn't itself a weakness.
- **403 versus 404.** Workspace endpoints answer 404 whether a workspace is
  missing or hidden. A few module endpoints (archive jobs, migrations) answer
  403 for a resource that exists but isn't yours, which tells a caller that the
  id exists. Ids are random GUIDs, so this isn't usable for enumeration; it is
  recorded, not changed.
- **Agent owners and sponsors** may set their own agent's governance and
  recertify it. That is the intended separation for Copilot agents (the owner is
  accountable), but a customer that wants a second person to recertify should
  say so; it is a policy choice, not a defect.
- **Loss reports** on migrations show destination owners the relative paths of
  items that couldn't be copied, never the source site's address.
- **Microsoft limitations** (not simulated): SharePoint has no per-library
  "may use the app identity" permission, so RENORYS enforces it itself before
  every app-identity read; Microsoft Graph can't tell RENORYS that someone lost
  access to a site between syncs, so entitlement and inventory caches expire
  (section 4) and every grant is revalidated live before provisioning; without
  an Agent 365 licence, Agent-365-only data is shown as unavailable rather than
  estimated.
