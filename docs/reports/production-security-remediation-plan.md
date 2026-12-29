# Production security remediation plan: unrestricted module access

Prepared 7 December 2026. **Nothing in this plan has been carried out in production.** Each step needs the owner's explicit approval. Production was only read, through existing authorised access.

## 1. The problem

Production runs release `addaf62` (`polaris-api-func:addaf626…`, Vercel production deployment of `addaf62`). It has the RBAC and licensing engine but runs with its upgrade defaults:

| Setting | Production today | Effect |
|---|---|---|
| `RENORYS_LICENCE_MODE` | not set → `development` | every module is licensed |
| Entitlement enforcement | off (no `entitlement-config` record) | `baseline_grants` gives each signed-in user every licensed module's user permissions |
| Role assignments | 0 | nobody is restricted, nobody is delegated |
| `AUTH_MODE` | `required` (Entra ID tokens, tenant-checked) | only people in the Cloud Aventa tenant can sign in |
| `GOVERNANCE_ADMINS` | set | the deployment administrator list |

**Consequence:** any member of the tenant who signs in can use Workspace Governance, Archive & Restore, Migration, Environments, Agents and Copilot as a normal user. This is how John Smith had full access on 6 December (his `principals` row was created at 22:08 UTC). Administrator-only operations still need `GOVERNANCE_ADMINS`. Microsoft 365 content is still limited by each person's own Microsoft 365 permissions: RENORYS never grants content access.

The SaaS Administration V1 controls (Service Administrator, service activation, Users & Access, navigation that fails closed) are on branch `feature/licensing-entitlements` and in UAT only.

## 2. Recommended sequence

### Step 0: investigate (read-only, minutes)
- List the production `principals` (who has signed in) and compare them with the intended user list.
- For each unintended person, list their `audit_events` since 6 December: workspace requests, access requests, migrations, archives, environment or agent requests.
- **Approval needed:** reading audit records goes beyond the configuration check permitted so far.

### Step 1: contain at the sign-in (no code, reversible in seconds), recommended first
- In Entra ID, set **Assignment required = Yes** on the RENORYS enterprise application. Assign only the approved users or groups.
- Unassigned people can no longer get a token, so they can't reach the API at all.
- **Rollback:** set Assignment required back to No.
- **Risk:** anyone left off the assignment list is locked out, including people with in-flight requests. Check the list from Step 0 first.
- **Approval needed:** this is a Microsoft 365 / Entra change.

### Step 2: enforce RENORYS entitlements on the current release (no code)
1. As a deployment administrator, run **Refresh directory** on the Identity page.
2. Assign the intended roles (Workspace Governance User and the other module roles), preferably to Entra groups.
3. Check the licence consumption preview.
4. On the Licensing page, switch **enforcement on**. It refuses until at least one role assignment grants a licensed module.
- **Effect:** people with no role lose module access; administrators in `GOVERNANCE_ADMINS` keep theirs.
- **Rollback:** switch enforcement off on the same page (audited).
- **Watch-out:** with enforcement on, a Requester's migration waits for a Migration Engineer (production-readiness §3).
- **Approval needed:** a production data change and a behaviour change for users.

### Step 3: release SaaS Administration V1 (code), after UAT acceptance
1. Accept UAT manually (see the UAT checklist in the delivery report).
2. Push the branch through the normal release path. No database migration is needed (JSON records only).
3. Set `RENORYS_INITIAL_SERVICE_ADMIN=<tenant id>:<object id>` for the named customer administrator.
4. Decide on `GOVERNANCE_ADMINS` (Section 3).
5. Keep `RENORYS_COMMERCIAL_NOTIFICATIONS=false` until REN-IT supplies `RENORYS_COMMERCIAL_RECIPIENTS` and a sender mailbox.
- **Rollback:** API image `polaris-api-func:addaf626…`; web, promote the Vercel deployment of `addaf62`; database, take a fresh dump before the release.

### Step 4: commercial licensing (REN-IT)
- REN-IT generates the production signing key, outside this repository and tenant, and issues the signed licence.
- Set `RENORYS_LICENCE_MODE=commercial`, then set the seat policy to `enforce` once the consumption figures are agreed.

## 3. Decisions for the owner

1. **Approve Step 0**, the read-only audit review.
2. **Approve Step 1**, Entra assignment required, and supply the approved user and group list.
3. **Approve Step 2**, enforcement, with the initial role assignments.
4. **Who is in `GOVERNANCE_ADMINS`?** A provider-level (REN-IT) person there is also treated as the customer's Service Administrator. Separating them means removing provider staff from that list in customer deployments.
5. Release timing for Step 3.

## 4. What stays true throughout

- No step grants Microsoft 365 content permissions.
- No step bypasses commercial licensing. Break-glass stays off.
- Nothing is deleted. Role assignments, enforcement and the Entra setting are each reversible and audited.
