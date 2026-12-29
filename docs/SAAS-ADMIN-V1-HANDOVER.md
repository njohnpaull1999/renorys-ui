# SaaS Administration V1: development handover

**Status:** development baseline with a security release blocker. Every feature is technically complete and frozen; see [FEATURE-COMPLETION-REGISTER.md](FEATURE-COMPLETION-REGISTER.md). Production deployment is **not** approved.

## Baseline

| | |
|---|---|
| Branch | `feature/licensing-entitlements` (pushed to `origin`; Vercel deployments disabled for this branch in `vercel.json`; no GitHub workflow runs for it) |
| Git tag | `saas-admin-v1-dev-baseline-2026-12-07`: "development baseline, security release blocker: credential rotation" |
| Production | Unchanged: API image `polaris-api-func:addaf626…`, web = the Vercel production deployment of `addaf62` |
| UAT web | https://ca-renorys-uat-web.delightfulstone-1994ed23.uksouth.azurecontainerapps.io |
| UAT API | https://ca-renorys-uat-api.delightfulstone-1994ed23.uksouth.azurecontainerapps.io |

The deployed UAT version and its validation are in the development log entry "SaaS Administration V1 finalisation".

## What V1 contains

- **Service Administrator:**
  - An explicit role (`builtin:service-administrator`). The first one comes only from `RENORYS_INITIAL_SERVICE_ADMIN` and fails closed without a tenant.
  - Deployment administrators (`GOVERNANCE_ADMINS`) are not Service Administrators unless appointed.
  - A Service Administrator can't give themselves service access.
  - The last Service Administrator can't be removed. This is enforced across instances with a Postgres advisory lock.
- **Service Management:** each service can be switched on or off per organisation, with confirmation. A switched-off service is refused server-side.
- **Users & Access:** service switches map to the existing roles, capacity is checked, and inherited group access is shown.
- **Licensing:** subscription, capacity monitoring and consumption export. Customer notifications at 75/85/95/100 %. REN-IT commercial notifications at 85/95/100 %, through an outbox with retry; recipients are a deployment secret, and the configuration stays *pending* until supplied.
- **Audit:** every change and refusal, with previous and new values. Audit → Administration tab.
- **Platform fixes in this phase:**
  - Home's workspace card reads the registered inventory.
  - Scheduled directory sync.
  - "Completed" is published only once the workspace is registered.
  - Lists load the complete authorised set, so they agree with their counters.

## Configuration (deployment settings; none are secrets unless marked)

| Setting | Purpose |
|---|---|
| `RENORYS_INITIAL_SERVICE_ADMIN` | `<tenant id>:<object id>` of the customer's first Service Administrator (onboarding, once) |
| `RENORYS_DIRECTORY_SYNC_HOURS` | Scheduled directory sync interval. Default 6; 0 is off. |
| `RENORYS_COMMERCIAL_NOTIFICATIONS` | Whether commercial notifications may leave the deployment. Default false. |
| `RENORYS_COMMERCIAL_RECIPIENTS` | **Secret reference.** REN-IT commercial recipients. Supply it at deploy time as `COMMERCIAL_RECIPIENTS=…`; the script stores it as the Container App secret `commercial-recipients`. |
| `RENORYS_COMMERCIAL_RECIPIENT_DOMAINS` | REN-IT's approved recipient domains. Recipients outside them are ignored. |
| `RENORYS_CUSTOMER_NAME`, `RENORYS_SUBSCRIPTION_PLAN`, `RENORYS_COMMERCIAL_CUSTOMER_REF` | Display and commercial reference |

## Database

- No migration. The new state is stored as `app_records` kinds: `service-activation`, `service-admin-bootstrap`, `licence-notification-settings`, `licence-monitor`, `commercial-notification` and `directory-sync`.
- The advisory lock key is `renorys:<tenant>:service-administrator-removal`.
- **UAT backups:** `C:\Users\renjp\RENORYS-UAT-backups\uat-20261207\`, outside Git:
  - `…-pre-saas-admin.dump`;
  - `…-pre-security-fixes.dump`;
  - `…-pre-finalisation.dump`;
  - `…-baseline.dump`.

## Rollback (UAT)

- Redeploy an earlier commit with `bash deploy/uat/deploy-uat.sh <commit>`: `53baebb` (before finalisation) or `e27d0b1` (before SaaS Administration).
- Data is only needed for a full rollback: restore the matching dump with `pg_restore --clean`.

## Manual acceptance still pending (owner)

1. Sign in to UAT as Cloud Aventa and check the Administration pages in Modern and Classic.
2. Give John Smith Workspace Governance User in Users & Access, then sign in as John Smith: he should see only Workspace Governance.
3. Sign in as Arjun Patel: "No RENORYS services assigned", and no Administration.
4. Remove John Smith's access: it should ask first, then he has none.
5. Switch a service off and on: users are refused while it is off.
6. Check Home's workspace card matches My Workspaces.

## Release blockers and decisions

1. **Credential exposure** (release blocker): containment, UAT isolation, then production rotation. See [security/credential-rotation-procedure.md](security/credential-rotation-procedure.md).
2. **Production security remediation** (separate approval): [reports/production-security-remediation-plan.md](reports/production-security-remediation-plan.md).
3. REN-IT commercial recipient address and approved domain (configuration pending).
4. Who stays in production's `GOVERNANCE_ADMINS`.

## Next phase

RenSpace V1 starts on a separate branch from this baseline, with its own specification. Reopen SaaS Administration only for a genuine defect, security issue or dependency.

**RenSpace V1 (branch `feature/renspace-v1`)** is recorded in the register under "RenSpace V1", with its acceptance checklist in [RENSPACE-V1-ACCEPTANCE-CHECKLIST.md](RENSPACE-V1-ACCEPTANCE-CHECKLIST.md). In the navigation and on Home the service is now called RenSpace, so in acceptance step 2 above John Smith sees only RenSpace. Administration and the role names are unchanged.
