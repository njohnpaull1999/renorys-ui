# RENORYS — Security Risk Register

Internal readiness assessment, 29 October 2026. This is a starting register for REN-IT to adopt, review quarterly and keep under version control.

## How risks are scored

- **Likelihood (L)** and **Impact (I)** are each scored 1–5.
- **Score** = L × I.
- **Rating:**

  | Score | Rating |
  |---|---|
  | 20–25 | Critical |
  | 12–19 | High |
  | 6–11 | Medium |
  | 1–5 | Low |

- **Treatment** is one of: Reduce, Accept, Transfer, Avoid.
- **Status:** every risk below is **Open** as of 29 October 2026.

## Register

Each risk is set out as: description, then score and ownership, then treatment.

### R-01 · Approver identity can be forged; no approver authorisation

**Description:** the approve and reject endpoints take the approver from the request body (`decidedBy`), so the segregation-of-duties check and the audit record can be forged. In addition, **no approver role or per-request approver is enforced**, so any signed-in user can approve, even through the normal UI. Rejection has no segregation-of-duties check at all. Reproduced locally, cases A–E.
**Evidence:** `services/api/app/api/routes/requests.py:45,65`; `app/api/schemas.py:104-108`; `app/services/workspace_service.py:158,184-212`.

| L | I | Score | Rating | Owner | Category |
|---|---|---|---|---|---|
| 4 | 4 | 16 | **High** (reassessed from Critical, see `SOC2-FINDING-01-REASSESSMENT.md`) | Eng | Access / SoD |

**Treatment:** Reduce. Use the signed-in identity only, remove `decidedBy`, add approver app roles and the secondary-owner rule, apply segregation of duties to reject, record `actor_id`, and add regression tests.

**Status (2026-10-29):** code fix complete on branch `feature/workspace-approval` (892 tests pass). It is not merged or deployed, so the risk stays open until it is deployed and operating evidence exists. See `SOC2-FINDING-01-REASSESSMENT.md` → Remediation.

### R-02 · Insecure authentication default

**Description:** `AUTH_MODE` defaults to `header`, which trusts a caller-supplied user name. Any value other than `required` behaves as `header`.
**Evidence:** `app/config.py:212`; `app/api/deps.py:575-578`.

| L | I | Score | Rating | Owner | Category |
|---|---|---|---|---|---|
| 2 | 5 | 10 | Medium (High if misdeployed) | Eng / Ops | Access |

**Treatment:** Reduce. Default to `required`, refuse to start in header mode outside local runs, and declare the setting in IaC.

### R-03 · Governance admin checks fail open

**Description:** an empty `GOVERNANCE_ADMINS` makes every signed-in user an admin.
**Evidence:** `app/services/app_settings_service.py:30-32`.

| L | I | Score | Rating | Owner | Category |
|---|---|---|---|---|---|
| 2 | 5 | 10 | Medium (High if misdeployed) | Eng | Access |

**Treatment:** Reduce. Fail closed, and use an Entra group or app role for admins.

### R-04 · Tenant-wide high-privilege Microsoft 365 app permissions

**Description:** Sites.FullControl.All, Group.ReadWrite.All, User.Read.All and Mail.Send on an internet-facing API.
**Evidence:** `docs/decisions/0001-sharepoint-site-access.md:89-118`.

| L | I | Score | Rating | Owner | Category |
|---|---|---|---|---|---|
| 3 | 5 | 15 | High | CTO | Least privilege |

**Treatment:** Reduce. Move to Sites.Selected with a separate granter, scope Mail.Send with an Exchange access policy, and run quarterly permission reviews.

### R-05 · Unexplained second app registration ("polaris") with FullControl and a secret

**Evidence:** `docs/development-log.md` (entry recording the unexplained registration).

| L | I | Score | Rating | Owner | Category |
|---|---|---|---|---|---|
| 3 | 5 | 15 | High | CTO | Least privilege |

**Treatment:** Avoid. Confirm the owner, then remove it or document its purpose and rotate its secret.

### R-06 · Privileged API operations need only sign-in

**Description:** migrations (create, cancel, browse any site), permission scans, Power Platform environment creation and agent discovery sync have no role check.
**Evidence:** `app/api/routes/migrations.py:38-235`; `permissions.py:121-152`; `power_platform.py:215-284`; `ai_governance.py:101-105`.

| L | I | Score | Rating | Owner | Category |
|---|---|---|---|---|---|
| 4 | 4 | 16 | High | Eng | Access |

**Treatment:** Reduce. Add a role matrix with operator and approver roles, plus ownership checks.

### R-07 · Secrets stored as plain app settings; long-lived client secret; no Key Vault

**Evidence:** `services/api/infra/main.bicep:11-12,163-181`.

| L | I | Score | Rating | Owner | Category |
|---|---|---|---|---|---|
| 3 | 5 | 15 | High | Ops | Secrets |

**Treatment:** Reduce. Use Key Vault references and managed identity, a certificate credential, and rotation.

### R-08 · Audit trail can be altered or truncated, and is readable by any user

**Evidence:**
- Integrity: `alembic/versions/0001_initial_schema.py:446-456`.
- Read access: `app/api/routes/dashboard.py:149`; `governance.py:269`.

| L | I | Score | Rating | Owner | Category |
|---|---|---|---|---|---|
| 3 | 4 | 12 | High | Eng | Logging |

**Treatment:** Reduce. Use a dedicated DB role, immutable export, retention and role-restricted reads.

### R-09 · Short log retention (30 days) and no alerting

**Evidence:** `services/api/infra/main.bicep:80`.

| L | I | Score | Rating | Owner | Category |
|---|---|---|---|---|---|
| 4 | 3 | 12 | High | SecOps | Monitoring |

**Treatment:** Reduce. Keep at least 90 days online and archive for 1 year or more; add alert rules.

### R-10 · No backup, DR or incident response arrangements documented or tested

**Evidence:** absence in `docs/` and the READMEs.

| L | I | Score | Rating | Owner | Category |
|---|---|---|---|---|---|
| 3 | 5 | 15 | High | Ops / ISM | Resilience |

**Treatment:** Reduce. Document PITR, RPO/RTO, the DR runbook and the IR plan; test them.

### R-11 · Single-replica API

**Evidence:** `services/api/infra/main.bicep:146-147`.

| L | I | Score | Rating | Owner | Category |
|---|---|---|---|---|---|
| 3 | 3 | 9 | Medium | Ops | Availability |

**Treatment:** Reduce. Run 2 or more replicas, with health probes.

### R-12 · No automated security scanning in CI; supply chain not pinned

**Description:** no SAST or dependency scanning; actions pinned by tag; Python dependencies unlocked.

| L | I | Score | Rating | Owner | Category |
|---|---|---|---|---|---|
| 4 | 3 | 12 | High | Eng | SDLC |

**Treatment:** Reduce. Add CodeQL, Dependabot, secret scanning, SHA pins and hash-locked dependencies.

### R-13 · No enforced code review or branch protection evidence; direct pushes to master

**Evidence:** development log; workflows.

| L | I | Score | Rating | Owner | Category |
|---|---|---|---|---|---|
| 4 | 4 | 16 | High | CTO | Change mgmt |

**Treatment:** Reduce. Branch protection, required PR review, CODEOWNERS and production environment reviewers.

### R-14 · Missing browser security headers; tokens in localStorage

**Evidence:** `next.config.mjs:17-32`; `lib/auth/msal-config.ts:43`.

| L | I | Score | Rating | Owner | Category |
|---|---|---|---|---|---|
| 3 | 4 | 12 | High | Eng | AppSec |

**Treatment:** Reduce. Add CSP, HSTS, frame-ancestors and nosniff; use sessionStorage.

### R-15 · Broad default CORS regex (third-party-registrable Vercel names)

**Evidence:** `app/cors.py:34-38`; `app/config.py:43-53`.

| L | I | Score | Rating | Owner | Category |
|---|---|---|---|---|---|
| 2 | 3 | 6 | Medium | Eng | AppSec |

**Treatment:** Reduce. Use exact origins in production.

### R-16 · No rate limiting

**Evidence:** absence (no limiter in the codebase).

| L | I | Score | Rating | Owner | Category |
|---|---|---|---|---|---|
| 3 | 3 | 9 | Medium | Eng | AppSec / Availability |

**Treatment:** Reduce. Rate-limit at the edge (Front Door or APIM) or in the app.

### R-17 · `/health` discloses configuration without sign-in

**Evidence:** `app/api/routes/health.py:15-38`.

| L | I | Score | Rating | Owner | Category |
|---|---|---|---|---|---|
| 3 | 2 | 6 | Medium | Eng | Info disclosure |

**Treatment:** Reduce. Return only a minimal status.

### R-18 · SharePoint tenant-admin writes skip the `GRAPH_ENABLED` safety switch

**Evidence:** `app/providers/sharepoint_rest.py:196-202`; `app/api/deps.py:228-246`.

| L | I | Score | Rating | Owner | Category |
|---|---|---|---|---|---|
| 2 | 4 | 8 | Medium | Eng | Change mgmt |

**Treatment:** Reduce. Put the writes behind the switch.

### R-19 · Tenant permission changes by operators and AI assistants without formal approval

**Evidence:** `docs/development-log.md` (grant entries).

| L | I | Score | Rating | Owner | Category |
|---|---|---|---|---|---|
| 3 | 4 | 12 | High | CTO | Change mgmt |

**Treatment:** Reduce. Require change tickets with approval and least-privilege operator accounts with PIM.

### R-20 · Demo mode enabled in the production configuration; sample data includes tenant UPNs

**Evidence:** live setting `AI_GOVERNANCE_DEMO=true`; `app/providers/copilot_governance.py`.

| L | I | Score | Rating | Owner | Category |
|---|---|---|---|---|---|
| 4 | 2 | 8 | Medium | CTO | Integrity |

**Treatment:** Reduce. Turn demo mode off in production and use fictitious identities in sample data.

### R-21 · No database row-level security; some child queries lack a tenant filter

**Evidence:** `app/db/repositories.py:209,686,724,1384,1399`.

| L | I | Score | Rating | Owner | Category |
|---|---|---|---|---|---|
| 2 | 4 | 8 | Medium | Eng | Confidentiality |

**Treatment:** Reduce. Either add RLS or document one database per customer.

### R-22 · Postgres TLS certificate not explicitly verified; `.internal` hosts exempt

**Evidence:** `app/db/url.py:45,82-93`.

| L | I | Score | Rating | Owner | Category |
|---|---|---|---|---|---|
| 2 | 4 | 8 | Medium | Eng | Transit |

**Treatment:** Reduce. Use verify-full.

### R-23 · No data retention or purge (AI source text, Copilot events, records)

**Evidence:** `app/domain/ai_documents.py:202`; absence of purge jobs.

| L | I | Score | Rating | Owner | Category |
|---|---|---|---|---|---|
| 3 | 3 | 9 | Medium | Eng / ISM | Confidentiality / Privacy |

**Treatment:** Reduce. Define a retention schedule and purge jobs.

### R-24 · Personal data (UPNs, recipients) in application logs

**Evidence:** `app/services/notification_service.py:49,54`; `app/providers/graph.py:607`.

| L | I | Score | Rating | Owner | Category |
|---|---|---|---|---|---|
| 3 | 2 | 6 | Medium | Eng | Privacy |

**Treatment:** Reduce. Mask or minimise these values.

### R-25 · Blob archive allows any storage account when the allow-list is empty; no hash check; SharePoint permissions not carried over

**Evidence:** `app/config.py:205-208`; `app/services/blob_archive_service.py:215-246`.

| L | I | Score | Rating | Owner | Category |
|---|---|---|---|---|---|
| 2 | 4 | 8 | Medium | Eng | Integrity / Confidentiality |

**Treatment:** Reduce. Require an allow-list, add a hash check, and document the access model.

### R-26 · `API_KEY` compared without constant-time comparison

**Evidence:** `app/api/deps.py:516`.

| L | I | Score | Rating | Owner | Category |
|---|---|---|---|---|---|
| 1 | 3 | 3 | Low | Eng | AppSec |

**Treatment:** Reduce. Use `secrets.compare_digest`.

### R-27 · Admin routes use a shared token, with no user identity in the audit

**Evidence:** `app/api/routes/admin.py:63-76`.

| L | I | Score | Rating | Owner | Category |
|---|---|---|---|---|---|
| 2 | 3 | 6 | Medium | Eng | Access |

**Treatment:** Reduce. Require Entra sign-in plus a role, and audit the calls.

### R-28 · No shared-responsibility model, vendor register or REN-IT support-access policy

**Evidence:** absence.

| L | I | Score | Rating | Owner | Category |
|---|---|---|---|---|---|
| 4 | 3 | 12 | High | ISM | Governance |

**Treatment:** Reduce. Adopt `SOC2-CUSTOMER-RESPONSIBILITY-MATRIX.md`, a vendor register and a support-access procedure.

### R-29 · Organisational security programme absent

**Description:** no policies, risk process, access reviews, training or background checks.

| L | I | Score | Rating | Owner | Category |
|---|---|---|---|---|---|
| 4 | 4 | 16 | High | CEO / ISM | Governance |

**Treatment:** Reduce. Build the policy set and evidence programme.

### R-30 · `ENVIRONMENT=staging` hard-coded in IaC while serving production; legacy deploy configs in the repo

**Evidence:** `services/api/infra/main.bicep:157`; `fly.toml`; `render.yaml`.

| L | I | Score | Rating | Owner | Category |
|---|---|---|---|---|---|
| 3 | 2 | 6 | Medium | Ops | Configuration |

**Treatment:** Reduce. Correct the environment name and remove the legacy configs.

## Summary

| Rating | Count | Risks |
|---|---|---|
| Critical | 0 | — (R-01 reassessed to High) |
| High | 14 | R-01, R-04, R-05, R-06, R-07, R-08, R-09, R-10, R-12, R-13, R-14, R-19, R-28, R-29 |
| Medium | 15 | R-02, R-03, R-11, R-15, R-16, R-17, R-18, R-20, R-21, R-22, R-23, R-24, R-25, R-27, R-30 |
| Low | 1 | R-26 |
| **Total** | **30** | |

R-02 and R-03 are Medium as currently deployed: production sets `AUTH_MODE=required` and a `GOVERNANCE_ADMINS` list. They become High if a deployment omits either setting.
