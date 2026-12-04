# RENORYS licensing: issuing licences, administrators and recovery

This runbook is for REN-IT and for customer platform operators. It covers:

- how the tenant licence is issued and verified;
- who may administer licensing (including `GOVERNANCE_ADMINS`);
- how enforcement and seat limits are switched on;
- how to recover if switching it on locks people out;
- what a module licence lets someone do (section 6).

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

**Production signing key: a separate REN-IT release requirement.** The REN-IT production key pair is generated and held by REN-IT outside every customer system. Its private key is never generated in, stored in, or passed through the customer application, the customer tenant (including its Key Vault) or this Git repository. Only its *public* key is added to `TRUSTED_KEYS`, in a REN-IT release. Until that release, `TRUSTED_KEYS` is empty (tests inject their own throwaway keys), so a commercial deployment can't verify any licence and licenses nothing: that is a release blocker, not something to work around in a deployment.

## 3. Administrator roles

| Role | Granted by | Scope |
|---|---|---|
| Platform administrator | `GOVERNANCE_ADMINS` (deployment) | All of Administration and every licensed module. |
| Licensing administrator (deployment) | `RENORYS_LICENSING_ADMINS` (deployment); if this is empty, the platform administrators | Licensing & Entitlements, always, including during enforcement. Can grant the licensing-administrator role to a group. |
| Licensing administrator (group) | An assignment with the role "Licensing administrator", made by a deployment licensing administrator | Licensing & Entitlements. Can't grant, change or remove licensing-administrator assignments. |
| Module administrator | An assignment with the role "Module administrator" | The administration pages of the assigned modules only. Not licensing, and not the rest of Administration. |
| Module user | An assignment with the role "User" | The module's self-service pages, limited by resource permissions. |

Resource roles (workspace owner, member and visitor, and delegated resource manager) come from Microsoft 365 permissions and from RENORYS ownership records, not from licensing.

### `GOVERNANCE_ADMINS`

- A comma-separated list of UPNs, set in the API's deployment settings (for example an Azure Container Apps environment variable). It can't be changed from inside RENORYS.
- These people are platform administrators: every *licensed* module and all of Administration. They never get an unlicensed module: the signed licence bounds them like everyone else.
- They don't take seats (section 4), so a full module never locks out the people who recover it.
- Keep the list short: two or three named people, using cloud-only accounts with phishing-resistant MFA. Don't use shared accounts or service accounts.
- A disabled account in the list gets nothing. RENORYS checks `accountEnabled` before granting anything.
- Changing the list takes effect when the revision restarts. Record each change, as for break-glass.
- With no list configured (local runs only), Settings-style administration is open to any signed-in user. Production must set it.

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

### Seat limits (allocation policy)

Seats are set per module by the signed licence. A licensing administrator chooses how they are applied (Tenant Licensing → **Enforce seat limits**, stored as `seatPolicy`):

| Policy | Behaviour |
|---|---|
| `report` (the default) | Seats are counted on Licensed Users (each person once per module, however many groups grant it). Going over is flagged as "Over licence"; no one loses access. |
| `enforce` | A person holds a seat of a module from the first time they use it. When every seat is held, anyone else entitled through a group is refused that module with a "no seat available" message, until a seat is released. |

- **Allocation:** first come, first served. One record per module (`app_records`, kind `licence-seats`) lists the holders. Every change is a compare-and-set on its version, so two replicas can't hand out the last seat twice.
- **Release:** a seat is released when the holder is found no longer entitled at their next check (the release is audited); when their account is disabled; when an administrator runs **Reclaim seats** (which checks every assigned group, and does nothing if any group couldn't be read in full); or when an administrator frees one person's seat (`POST /entitlements/seats/release`).
- **Not counted:** platform administrators, and disabled accounts.
- **Failures:** if seats can't be read, the module is refused for that request and checked again within 15 seconds. A seat is never assumed, and never released because a check failed.
- Seat limits apply only while enforcement is on (or suspended by break-glass, below).

> **Commercial decision outstanding:** whether customer deployments ship with `report` or `enforce`, whether module administrators should hold a seat (they currently do), and whether platform administrators should (they currently don't), are REN-IT commercial decisions. The default stays `report` until REN-IT decides.

## 5. Recovery (break-glass)

Use this procedure if enforcement locks out the people who need access, for example when a group is deleted, or an assignment is mis-set and no licensing administrator can sign in.

1. An Azure operator with rights over the RENORYS API container app sets `RENORYS_ENTITLEMENTS_BREAK_GLASS=true` and restarts the revision. This needs Azure access, not RENORYS access, so it can't be done from inside RENORYS.
2. RENORYS then stops applying **group assignments**, and everyone gets the modules the licence covers. Emergency recovery never bypasses commercial licensing:
   - only modules in the verified licence are available. With an invalid or missing commercial licence, nothing is available, to platform administrators too;
   - expired modules (past their grace period) stay unavailable;
   - seat limits still apply when the seat policy is `enforce`. Platform administrators don't need a seat to recover;
   - the stored setting is kept;
   - a warning is logged;
   - a `break-glass` event, with actor `system`, is written to the entitlement audit;
   - the Licensing page shows a "Break-glass recovery is on" banner.
3. A licensing administrator fixes the assignments, or a deployment operator corrects `RENORYS_LICENSING_ADMINS`.
4. The operator removes `RENORYS_ENTITLEMENTS_BREAK_GLASS` and restarts. The stored enforcement setting applies again.
5. Record the incident: who set break-glass, when, why, and when it was removed. The Azure activity log holds the setting change, and the entitlement audit holds the RENORYS side.

Other recovery cases:

| Situation | Recovery |
|---|---|
| A licensing administrator can't sign in or has left | A deployment operator edits `RENORYS_LICENSING_ADMINS` (or `GOVERNANCE_ADMINS`) and restarts. No break-glass is needed. |
| Group memberships changed in Entra ID but RENORYS still shows the old ones | **Refresh entitlements** on the Licensing page clears the cache at once; otherwise the change applies within the membership cache time (default 300 s). Any change to assignments or settings also clears it. |
| A module is full and someone essential is refused | **Reclaim seats**, or free a named person's seat, or ask REN-IT for more seats (a new signed licence). |
| The licence expired | Modules stay usable during the grace period, with a warning. After that they are refused. Only a new licence from REN-IT restores them; break-glass doesn't. |
| Microsoft Graph unavailable | Membership can't be verified, so modules are refused (enforcement on) and checked again within 15 s. Platform administrators keep the licensed modules. |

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

## 7. Live verification still to do (CloudAventa test tenant)

Everything above is covered by automated tests against the in-memory directory and demo SharePoint (`services/api/tests/test_entitlements.py`, `test_licence_seats.py`, `test_security_regression.py`, `test_access_requests.py`, `test_shared_api_scope.py`), and by the Playwright suite. The following need the live tenant, with Microsoft Graph on (`GRAPH_ENABLED=true`) and the CloudAventa test identities. They have **not** been run as part of this change:

| Test | Why it needs the live tenant | Expected result |
|---|---|---|
| Nested group entitlement (Amara via IT-Paris-Team → Archive-Users) | Graph transitive `checkMemberGroups` | Archive granted; removed within the cache time after nesting is removed. |
| Disabled account (disable a test user, not a business user) | `accountEnabled` from Graph, on `/users` and on `transitiveMembers` | No modules; seat released; not counted on Licensed Users. |
| Seat enforcement with `workspace=1` in a development licence | Two real sign-ins racing on two API replicas | One holds the seat; the other sees "no seat available". |
| Access request provisioning to a real SharePoint group and Teams membership | SharePoint REST and Graph writes, then verification | Completed only after the grant is read back. |
| Break-glass on the Container App revision | Azure configuration change and restart | Group checks suspended; only licensed modules; audit event written. |
| Signed commercial licence | Needs a REN-IT-issued token for the CloudAventa tenant id and a release with its public key in `TRUSTED_KEYS` | Fingerprint shown; modules and seats as issued. |

Run them only with test users and test groups. Don't change business users, business groups, Conditional Access, MFA or tenant-wide settings. Reading `accountEnabled` uses Graph `User.Read.All`, which the API app registration already holds (see `docs/design/site-discovery-inventory.md`). No new permission or admin consent is needed.
