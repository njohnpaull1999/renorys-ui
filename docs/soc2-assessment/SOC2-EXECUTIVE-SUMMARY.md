# RENORYS — SOC 2 Type II Readiness: Executive Summary

**Product:** RENORYS (REN-IT Ltd) · **Assessment date:** 29 October 2026 · **Type:** internal readiness assessment, read-only
**Scope:** the RENORYS repository (Next.js frontend, FastAPI API in `services/api`, migration manager, infrastructure templates, GitHub workflows), plus read-only checks of the live API's non-secret settings.

> This is an internal readiness assessment. **It is not a SOC 2 report, and RENORYS is not SOC 2 compliant or certified.** A SOC 2 Type II opinion can only be given by an independent CPA firm after a period of observation, usually 3–12 months.

## Overall position

RENORYS has a solid base for a SOC 2 Security (Common Criteria) examination:

- **Sign-in:** Entra ID sign-in is enforced on every business API route (RS256 token validation against the tenant's keys, audience and scope checks).
- **Audit:** the audit trail is broad, with 97 audited actions across 23 services.
- **Deployment:** deploys are test-gated through GitHub OIDC (no stored Azure credentials).
- **Safety switches:** a hard switch, `GRAPH_ENABLED`, controls writes to Microsoft 365.
- **Code hygiene:** no secrets were found committed to the repository, and SQL is parameterised throughout.
- **AI governance:** Copilot and agent governance rules are written down and tested.

The gaps fall into four groups:

1. **Authorisation weaknesses in the code.** One is critical: a workspace request can be approved under another person's name.
2. **Unsafe defaults.** These are made safe in production only by configuration, and that configuration isn't captured in the infrastructure templates.
3. **Very broad Microsoft 365 permissions.** Combined with weak secrets management.
4. **Missing organisational controls.** There is no documented backup, disaster recovery, incident response, vulnerability management, vendor management or shared-responsibility model. These need people and process, not code.

**Readiness estimate:** about **45–55% of the Security criteria** have code-level evidence today. Each risk below is fixable. The engineering work is roughly **45–57 person-days** (see the roadmap), plus policy and process work and a 3–6 month evidence-collection period before a Type II examination window.

## Top 10 security risks

| # | Risk | Level | TSC | Effort |
|---|---|---|---|---|
| 1 | **Approval can be forged and isn't role-checked:** `POST /requests/{id}/approve` and `/reject` take the approver from the request body (`decidedBy`), so a requester can approve their own workspace request in someone else's name. No approver role is enforced, so any signed-in user can approve through the normal UI, and that releases real Microsoft 365 provisioning (`services/api/app/api/routes/requests.py:45,65`). Reassessed in `SOC2-FINDING-01-REASSESSMENT.md` | **High** (was Critical) | CC6.1, CC6.3, CC8.1, CC7.2 | 4–5 d |
| 2 | **Unsafe security defaults:** `AUTH_MODE` defaults to `header`, which trusts a caller-supplied user header (`app/config.py:212`, `app/api/deps.py:575-578`). Governance-admin checks also grant everyone admin when `GOVERNANCE_ADMINS` is empty (`app/services/app_settings_service.py:30-32`). Production sets both safely, but neither setting is in the infrastructure templates (`services/api/infra/main.bicep`) | **High** | CC6.1, CC8.1 | 1–2 d |
| 3 | **Tenant-wide Microsoft 365 privileges:** Sites.FullControl.All, Group.ReadWrite.All, Mail.Send (mailbox scoping not verified), Dataverse System Administrator in every environment it creates, and an unexplained second app registration that also holds Sites.FullControl.All (`docs/decisions/0001-sharepoint-site-access.md:89-118`; `docs/development-log.md`) | **High** | CC6.1, CC6.3 | 5–10 d |
| 4 | **Privileged operations need only sign-in:** creating or cancelling migrations, browsing any SharePoint library through the app identity, tenant-wide permission scans, Power Platform environment creation and agent discovery (`app/api/routes/migrations.py:38-195`, `permissions.py:121-152`, `power_platform.py:215-227`) | **High** | CC6.1, CC6.3 | 3–5 d |
| 5 | **Secrets management:** client secret, database URL, OpenAI key and queue SAS are plain Function App settings; there's no Key Vault or managed-identity data access; the Graph client secret is long-lived (`services/api/infra/main.bicep:11-12,163-181`; `app/config.py`) | **High** | CC6.1, CC6.7 | 3–5 d |
| 6 | **Audit-trail integrity and access:** append-only is attempted but not guaranteed (the privilege error is ignored, TRUNCATE isn't blocked, there's no hash chain); any signed-in user can read the full audit log; there's no retention policy, and Log Analytics keeps 30 days (`alembic/versions/0001_initial_schema.py:446-456`; `app/api/routes/dashboard.py:149`, `governance.py:269`; `infra/main.bicep:80`) | **High** | CC7.2, CC4.1 | 3–4 d |
| 7 | **No backup, disaster recovery or incident response:** no runbooks or RPO/RTO; database backups are external and unverified; the API runs as a single replica (`infra/main.bicep:146-147`) | **High** | A1.2, A1.3, CC7.3–CC7.5 | 5–8 d (with process) |
| 8 | **Secure-development controls missing:** no SAST/CodeQL, dependency scanning, Dependabot, CODEOWNERS or SECURITY.md; GitHub Actions pinned by tag not SHA; Python dependencies not locked; branch protection unverified | **Medium–High** | CC8.1, CC7.1 | 2–3 d |
| 9 | **Web security hardening:** no CSP, HSTS or X-Frame-Options headers (`next.config.mjs:17-32`); MSAL tokens stored in `localStorage` (`lib/auth/msal-config.ts:43`); a broad CORS default regex (`app/cors.py:34-38`); `/health` reveals configuration without sign-in; no rate limiting | **Medium** | CC6.6, CC6.8 | 2–3 d |
| 10 | **Change control around customer tenants:** SharePoint tenant-admin writes skip the `GRAPH_ENABLED` switch (`app/providers/sharepoint_rest.py:196-202`); demo mode is switched on in the production configuration; operator and AI-assistant changes to tenant permissions have no formal approval record | **Medium** | CC8.1, CC6.2 | 2–3 d (+ process) |

Further Medium and Low findings are in the risk register. They include: no database row-level security, no data retention or purge, personal data in logs, Postgres TLS certificate not explicitly verified, `API_KEY` compared without constant-time comparison, and a hard-coded `ENVIRONMENT=staging`.

## Trust Services Criteria in scope

| Category | Relevance | Recommendation |
|---|---|---|
| **Security (Common Criteria)** | Mandatory | In scope |
| **Confidentiality** | High: RENORYS handles classified content metadata, labels, permission data and AI source text | In scope |
| **Availability** | Medium: customers rely on provisioning, archive and restore, but RENORYS runs in their own subscription | Include once DR and backups are proven; otherwise defer |
| **Processing Integrity** | Medium: migrations and archive move customer files | Defer; consider after migration integrity checks (hash verification) exist |
| **Privacy** | Low–Medium: personal data is limited to UPNs, names and activity metadata, with no prompt text | Defer; cover through Confidentiality and a GDPR programme |

## Recommended implementation sequence

1. **Weeks 1–2 (quick wins, code):**
   - Fix the forgeable approver (risk 1).
   - Make secure defaults fail closed and put `AUTH_MODE`/`GOVERNANCE_ADMINS` in the infrastructure templates (risk 2).
   - Add role checks to privileged endpoints and to reading the audit log (risks 4 and 6).
   - Put tenant-admin writes behind `GRAPH_ENABLED` (risk 10).
   - Turn off demo mode in production.
2. **Weeks 2–4 (platform):**
   - Key Vault references and managed identity; certificate instead of client secret (risk 5).
   - Security headers, CSP and token storage (risk 9).
   - Enable CodeQL, Dependabot, secret scanning, CODEOWNERS and branch protection; pin actions (risk 8).
3. **Weeks 3–6 (privilege reduction):**
   - Remove the orphan app registration.
   - Scope Mail.Send with an Exchange access policy.
   - Plan the move from Sites.FullControl.All to Sites.Selected.
   - Narrow Dataverse roles (risk 3).
4. **Weeks 4–8 (resilience and process):**
   - Backup, point-in-time restore and DR runbooks with tested restores; a second replica (risk 7).
   - Audit-log immutability (risk 6).
   - Incident response plan.
5. **In parallel (organisational):** the policies and evidence in `SOC2-EVIDENCE-REQUIREMENTS.md`. These include the information security policy, risk register, access reviews, change management, vendor management, BCP and training.
6. **Then:** a 3–6 month evidence period, a readiness review by the chosen CPA firm, and the Type II examination window.

## Report set

| File | Contents |
|---|---|
| `SOC2-CONTROL-GAP-ANALYSIS.md` | Control-by-control mapping, status, evidence and remediation |
| `SOC2-SECURITY-RISK-REGISTER.md` | All risks with likelihood, impact, owner and treatment |
| `SOC2-REMEDIATION-ROADMAP.md` | Phased plan with effort and dependencies |
| `SOC2-EVIDENCE-REQUIREMENTS.md` | Evidence an auditor will request: from code, from systems, from people |
| `SOC2-CUSTOMER-RESPONSIBILITY-MATRIX.md` | REN-IT vs customer responsibilities for a customer-deployed product |

## Method and limits

- **Method:** a read-only review of the repository, with file and line references, plus a read-only check of the live API's security setting **names** and non-secret values (`AUTH_MODE`, `ENVIRONMENT`, `GRAPH_ENABLED`, `AI_GOVERNANCE_DEMO`, HTTPS-only). No secret values were read or copied.
- **No testing:** no penetration or intrusive tests were run.
- **Not verifiable from the repository** (marked "Unable to verify"):
  - GitHub branch protection and environment reviewers;
  - database provider encryption and backups;
  - Entra Conditional Access;
  - organisational processes.
