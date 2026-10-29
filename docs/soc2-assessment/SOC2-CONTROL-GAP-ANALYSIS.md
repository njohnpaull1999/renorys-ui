# RENORYS — SOC 2 Control Gap Analysis

Internal readiness assessment, 29 October 2026, read-only. **Not a SOC 2 report; RENORYS is not SOC 2 certified.**

**Status key:**
- **Implemented:** code-level evidence found.
- **Partial:** some evidence, with gaps.
- **Missing:** no evidence.
- **Unable to verify:** this can't be judged from the repository.

**Basis:** paths are relative to the repository root. `api/` means `services/api/`.

**Owner roles:**
- **CTO:** product and engineering.
- **Eng:** engineering team.
- **SecOps:** whoever runs security operations.
- **ISM:** information security manager.
- **Ops:** platform operations.

Each control has a short summary table, then its remediation and the evidence a Type II examination needs.

---

## 1. Control environment, communication and risk (CC1–CC3)

These are mainly organisational. See `SOC2-EVIDENCE-REQUIREMENTS.md`.

### CC1.1–CC1.5 · Integrity, oversight, structure, competence, accountability

| Field | Detail |
|---|---|
| **Existing / evidence** | None in the repository. |
| **Status · Risk · Owner** | Missing (organisational) · High · CEO / ISM |

- **Remediation:** an information security policy, an org chart with security roles, a code of conduct, background checks, and job descriptions.
- **Type II evidence:**
  - signed policies;
  - HR records;
  - board or leadership minutes on security.

### CC2.1 · Information to support internal control

| Field | Detail |
|---|---|
| **Existing / evidence** | `docs/development-log.md` records every change and tenant action. `docs/decisions/0001-sharepoint-site-access.md` is an ADR for a key security trade-off. |
| **Status · Risk · Owner** | Partial · Medium · CTO |

- **Remediation:** formalise the decision records (ADRs) for all security-relevant choices.
- **Type II evidence:**
  - ADR index;
  - change records linked to tickets.

### CC2.2–CC2.3 · Internal and external communication

| Field | Detail |
|---|---|
| **Existing / evidence** | No `SECURITY.md`, no customer security documentation, no responsibility matrix (prepared in this assessment). |
| **Status · Risk · Owner** | Missing · Medium · ISM |

- **Remediation:**
  - publish `SECURITY.md` (vulnerability disclosure);
  - write customer deployment security documentation;
  - adopt the customer responsibility matrix.
- **Type II evidence:**
  - published documents;
  - customer onboarding packs.

### CC3.1–CC3.4 · Risk assessment, fraud risk, change in risk

| Field | Detail |
|---|---|
| **Existing / evidence** | No risk register (prepared in this assessment, `SOC2-SECURITY-RISK-REGISTER.md`). |
| **Status · Risk · Owner** | Missing · High · ISM |

- **Remediation:** adopt the register and review it quarterly.
- **Type II evidence:**
  - dated risk register versions;
  - review minutes.

---

## 2. Monitoring activities (CC4)

### CC4.1 · Ongoing evaluation

| Field | Detail |
|---|---|
| **Existing** | App Insights and Log Analytics for the API; a daily production check workflow. |
| **Evidence** | `api/infra/main.bicep:75-93,108-115`; `.github/workflows/production-check.yml` |
| **Status · Risk · Owner** | Partial · Medium · Ops |

- **Remediation:**
  - alert rules (5xx rate, auth failures, failed provisioning);
  - longer retention (90 days or more online; archive for 1 year).
- **Type II evidence:**
  - alert definitions;
  - alert history;
  - monitoring review records.

### CC4.2 · Deficiency communication

| Field | Detail |
|---|---|
| **Existing / evidence** | None. |
| **Status · Risk · Owner** | Missing · Medium · ISM |

- **Remediation:** a defect and security-issue triage process with SLAs.
- **Type II evidence:**
  - ticket history showing triage and closure.

---

## 3. Control activities and policies (CC5)

### CC5.1–CC5.3 · Controls, technology controls, policies

| Field | Detail |
|---|---|
| **Existing** | Governance rules in code (workspace policies, agent rules AG/KS, Copilot rules CP). |
| **Evidence** | `api/app/domain/agent_registry.py:169-185`; `api/app/providers/copilot_live.py:10-15` |
| **Status · Risk · Owner** | Partial · Medium · CTO / ISM |

- **Remediation:** written security policies that the technical controls map onto.
- **Type II evidence:**
  - a policy set;
  - a control matrix referencing them.

---

## 4. Logical and physical access (CC6)

### CC6.1(a) · API authentication

| Field | Detail |
|---|---|
| **Existing** | Entra RS256 tokens validated against the tenant's JWKS, with issuer, audience, `tid` and `scp=access_as_user` checks; app-only tokens refused. Every business router requires sign-in. Live `AUTH_MODE=required` (verified read-only). |
| **Evidence** | `api/app/auth.py:80-142`; `api/app/main.py:265-273`; `api/app/api/deps.py:542-578` |
| **Status · Risk · Owner** | Partial · High · Eng |

- **Remediation:**
  - make `required` the default;
  - refuse to start when production runs in `header` mode;
  - declare `AUTH_MODE` in Bicep.
- **Type II evidence:**
  - configuration as code;
  - deployment logs;
  - a negative test showing 401 without a token.

### CC6.1(b) · Unsafe defaults

| Field | Detail |
|---|---|
| **Existing** | The default `header` mode trusts the `X-Polaris-User` header. Any value other than `required` behaves as `header`. |
| **Evidence** | `api/app/config.py:212`; `api/app/api/deps.py:575-578` |
| **Status · Risk · Owner** | Partial · High · Eng |

- **Remediation:** fail closed, i.e. treat anything other than an explicit `header` in local runs as `required`.
- **Type II evidence:**
  - code;
  - test;
  - configuration baseline.

### CC6.1(c) · Admin role definition

| Field | Detail |
|---|---|
| **Existing** | Governance admins come from `GOVERNANCE_ADMINS`. If that is empty, **everyone is an admin**. Set in production (verified by setting name only), but not in Bicep. |
| **Evidence** | `api/app/services/app_settings_service.py:30-32`; `api/app/config.py:199,268` |
| **Status · Risk · Owner** | Partial · High · Eng |

- **Remediation:**
  - fail closed (empty means nobody is an admin);
  - move admin membership to an Entra group or app role.
- **Type II evidence:**
  - code;
  - role assignment export;
  - quarterly admin access review.

### CC6.1(d) · Admin endpoints

| Field | Detail |
|---|---|
| **Existing** | `/admin` is mounted only when `ADMIN_TOKEN` is set, and the token is compared in constant time. There is no user identity on these routes. |
| **Evidence** | `api/app/main.py:258-263`; `api/app/api/routes/admin.py:63-76` |
| **Status · Risk · Owner** | Partial · Medium · Eng |

- **Remediation:**
  - replace the shared token with Entra sign-in plus an admin role;
  - audit admin calls.
- **Type II evidence:**
  - code;
  - audit entries for admin actions.

### CC6.1(e) · Secrets management

| Field | Detail |
|---|---|
| **Existing** | Settings come from environment variables and Function App settings marked `@secure()` in Bicep. No secrets are committed (pattern search clean; `.env` files git-ignored). No Key Vault. The Graph client secret is long-lived. |
| **Evidence** | `api/app/config.py:29-31,64-245`; `api/infra/main.bicep:11-12,24-48,163-181`; `.gitignore:10-11` |
| **Status · Risk · Owner** | Partial · High · Ops |

- **Remediation:**
  - Key Vault references;
  - managed identity for storage, Event Grid and Postgres where possible;
  - a certificate instead of a client secret;
  - a rotation schedule.
- **Type II evidence:**
  - Key Vault access policies or RBAC;
  - rotation records;
  - secret scanning results.

### CC6.2 · User registration and removal

| Field | Detail |
|---|---|
| **Existing** | Users come from the customer's Entra ID. RENORYS has no local accounts. |
| **Evidence** | `lib/auth/msal-config.ts:32-39` |
| **Status · Risk · Owner** | Implemented (product) / Unable to verify (REN-IT staff) · Medium · ISM |

- **Remediation:** a REN-IT joiner/mover/leaver process for GitHub, Azure, Vercel and customer support access.
- **Type II evidence:**
  - JML tickets;
  - access removal timestamps.

### CC6.3(a) · Role-based authorisation

| Field | Detail |
|---|---|
| **Existing** | Workspace roles (owner, secondary owner, member) govern archive, access, groups and taxonomy. Agent edit and delete need the owner or an admin. Recertification needs the owner, sponsor or an admin. |
| **Evidence** | `api/app/domain/workspace_access.py:114`; `api/app/services/archive_service.py:97`; `api/app/services/agents_service.py:70,367`; `api/app/services/agent_registry_service.py:588-612` |
| **Status · Risk · Owner** | Partial · High · Eng |

- **Remediation:** see the next three controls.
- **Type II evidence:**
  - authorisation test suite;
  - code review records.

### CC6.3(b) · Segregation of duties (workspace requests)

| Field | Detail |
|---|---|
| **Existing** | The approver comes from the request body (`decidedBy`), so it can be forged. Rejection has no segregation-of-duties check at all. |
| **Evidence** | `api/app/api/routes/requests.py:45,65`; `api/app/api/schemas.py:104-108`; `api/app/services/workspace_service.py:158,184-212` |
| **Status · Risk · Owner** | **Missing (defect)** · **High** (reassessed; see `SOC2-FINDING-01-REASSESSMENT.md`) · Eng |

- **Remediation:**
  - always use the signed-in identity;
  - remove `decidedBy`;
  - require an approver role.
- **Type II evidence:**
  - fix commit;
  - regression test;
  - a sample of approvals with distinct requester and approver.

### CC6.3(c) · Privileged endpoints with sign-in only

| Field | Detail |
|---|---|
| **Existing** | No role check beyond sign-in on: create and cancel migrations, browse libraries and items in any site, permission scans, site presence, Power Platform environment creation, production environment approval (any non-requester), and agent discovery sync. |
| **Evidence** | `api/app/api/routes/migrations.py:38-94,160-195,217-235`; `permissions.py:121-152`; `governance.py:46`; `power_platform.py:215-284`; `ai_governance.py:101-105` |
| **Status · Risk · Owner** | Missing · High · Eng |

- **Remediation:**
  - role checks: migration operator, environment approver, governance admin;
  - ownership checks on source and destination.
- **Type II evidence:**
  - code;
  - tests;
  - a role matrix.

### CC6.3(d) · Access to the audit log

| Field | Detail |
|---|---|
| **Existing** | Any signed-in user can read the full log. |
| **Evidence** | `api/app/api/routes/dashboard.py:149`; `governance.py:269` |
| **Status · Risk · Owner** | Missing · Medium · Eng |

- **Remediation:**
  - restrict the audit log to admins and auditors;
  - scope the home feed to the caller's own items.
- **Type II evidence:**
  - code;
  - test.

### CC6.3(e) · Least privilege for the Microsoft 365 app

| Field | Detail |
|---|---|
| **Existing** | Tenant-wide Sites.FullControl.All (accepted in ADR 0001, with Sites.Selected as the target), Group.ReadWrite.All, User.Read.All, and Mail.Send (scoping not verified). There is an unexplained second registration, "polaris", that also holds FullControl. Dataverse System Administrator is granted in every environment created. The permission inventory in code is incomplete. |
| **Evidence** | `docs/decisions/0001-sharepoint-site-access.md:45-118`; `api/app/domain/graph_permissions.py:39-105`; `api/README.md:328-340` |
| **Status · Risk · Owner** | Partial · High · CTO |

- **Remediation:**
  - remove or justify the second app;
  - an Exchange application access policy for Mail.Send;
  - a plan for Sites.Selected;
  - extend `graph_permissions.py` to every granted permission;
  - narrow Dataverse roles.
- **Type II evidence:**
  - permission inventory with justifications;
  - quarterly app permission review;
  - Entra audit logs of grants.

### CC6.4 · Physical access

| Field | Detail |
|---|---|
| **Existing / evidence** | Hosted in Azure, Vercel and a managed Postgres provider. |
| **Status · Risk · Owner** | Inherited (carve-out) · Low · ISM |

- **Remediation:** obtain the subservice organisations' SOC 2 reports and complementary user entity controls (CUECs).
- **Type II evidence:**
  - Microsoft, Vercel and database provider SOC 2 reports;
  - annual review record.

### CC6.5 · Asset disposal

| Field | Detail |
|---|---|
| **Existing / evidence** | Soft delete for workspaces. No purge of RENORYS's own records. |
| **Status · Risk · Owner** | Partial · Medium · Eng |

- **Remediation:** a data retention and deletion policy plus purge jobs.
- **Type II evidence:**
  - retention policy;
  - purge job logs.

### CC6.6(a) · Boundary protection

| Field | Detail |
|---|---|
| **Existing** | HTTPS only (verified live). Storage: TLS 1.2, no public blobs. No VNet or private endpoints. No rate limiting. |
| **Evidence** | `api/infra/main.bicep:99-103`; `migration-manager/infra/main.bicep:67-68,156` |
| **Status · Risk · Owner** | Partial · Medium · Ops |

- **Remediation:**
  - rate limiting;
  - private endpoints for storage and DB (customer option);
  - set the minimum TLS version on the Function App.
- **Type II evidence:**
  - configuration exports;
  - network diagrams.

### CC6.6(b) · CORS

| Field | Detail |
|---|---|
| **Existing** | Exact origins plus a regex. The default regex accepts any `polaris*.vercel.app`, which a third party could register (the code acknowledges this). Credentials are not sent. |
| **Evidence** | `api/app/cors.py:34-38`; `api/app/config.py:43-53`; `api/app/main.py:212-233` |
| **Status · Risk · Owner** | Partial · Medium · Eng |

- **Remediation:** exact origins only in production.
- **Type II evidence:**
  - configuration as code.

### CC6.7 · Data in transit

| Field | Detail |
|---|---|
| **Existing** | TLS everywhere. Postgres TLS is forced for remote hosts, but certificate verification (verify-full) is not explicit, and `.internal` hosts are exempt. |
| **Evidence** | `api/app/db/url.py:45,82-93` |
| **Status · Risk · Owner** | Partial · Medium · Eng |

- **Remediation:** verify-full with the CA bundle.
- **Type II evidence:**
  - code;
  - connection configuration.

### CC6.8(a) · Malicious code and client-side security

| Field | Detail |
|---|---|
| **Existing** | No CSP, HSTS, X-Frame-Options or nosniff headers. MSAL tokens are in `localStorage`. |
| **Evidence** | `next.config.mjs:17-32`; `lib/auth/msal-config.ts:43` |
| **Status · Risk · Owner** | Missing · Medium · Eng |

- **Remediation:**
  - security headers and a strict CSP;
  - `sessionStorage` or in-memory tokens.
- **Type II evidence:**
  - header scan results.

### CC6.8(b) · Endpoint protection (REN-IT devices)

| Field | Detail |
|---|---|
| **Existing / evidence** | None. |
| **Status · Risk · Owner** | Unable to verify · Medium · ISM |

- **Remediation:** an MDM and EDR policy for staff devices.
- **Type II evidence:**
  - MDM compliance reports.

---

## 5. System operations (CC7)

### CC7.1(a) · Vulnerability management (code)

| Field | Detail |
|---|---|
| **Existing / evidence** | No CodeQL, Dependabot, SAST, `pip-audit` / `pnpm audit` or secret scanning in `.github/`. |
| **Status · Risk · Owner** | Missing · High · Eng |

- **Remediation:**
  - enable CodeQL, Dependabot and GitHub secret scanning with push protection;
  - add dependency audit steps.
- **Type II evidence:**
  - scan results;
  - remediation SLAs met.

### CC7.1(b) · Configuration baseline

| Field | Detail |
|---|---|
| **Existing** | Bicep for the API and migration manager. Several production settings exist only on the live app (`AUTH_MODE`, `GOVERNANCE_ADMINS`, AI settings). Bicep hard-codes `ENVIRONMENT=staging`. |
| **Evidence** | `api/infra/main.bicep:146-181`; `api/infra/deploy.sh` |
| **Status · Risk · Owner** | Partial · Medium · Ops |

- **Remediation:**
  - all settings in IaC;
  - drift detection.
- **Type II evidence:**
  - IaC;
  - drift reports.

### CC7.2(a) · Security event monitoring

| Field | Detail |
|---|---|
| **Existing** | Request telemetry is in Log Analytics. No alerting rules. Personal data (UPNs, email recipients) is logged. |
| **Evidence** | `api/infra/main.bicep:75-93`; `api/app/services/notification_service.py:49,54`; `api/app/providers/graph.py:607` |
| **Status · Risk · Owner** | Partial · High · SecOps |

- **Remediation:**
  - alerts for authentication failures, 5xx and admin actions;
  - minimise personal data in logs.
- **Type II evidence:**
  - alert configuration;
  - incident tickets raised from alerts.

### CC7.2(b) · Application audit trail

| Field | Detail |
|---|---|
| **Existing** | 97 audited actions across 23 services: workspaces, archive and restore, migrations, access, agents, recertification, Power Platform, Copilot actions and settings. Gaps: `PUT /admin/labels`, `POST /admin/sync-status`, and reads of the audit log are not audited. `actor_id` is never filled. |
| **Evidence** | `api/app/services/*` (`audit.record`); `api/app/api/routes/admin_labels.py:71`; `admin_migrations.py:26` |
| **Status · Risk · Owner** | Partial · Medium · Eng |

- **Remediation:**
  - audit the gaps;
  - record the Entra object id.
- **Type II evidence:**
  - audit samples tied to changes.

### CC7.2(c) · Audit trail integrity

| Field | Detail |
|---|---|
| **Existing** | No update or delete in the repository. The migration revokes UPDATE/DELETE but ignores privilege errors. No TRUNCATE guard, hash chain or retention. |
| **Evidence** | `api/alembic/versions/0001_initial_schema.py:446-456`; `api/app/db/repositories.py:899-947` |
| **Status · Risk · Owner** | Partial · High · Eng |

- **Remediation:**
  - a dedicated DB role without UPDATE, DELETE or TRUNCATE;
  - stream audit events to immutable storage (Log Analytics or WORM blob);
  - retention of 1 year or more.
- **Type II evidence:**
  - DB grants export;
  - immutability policy.

### CC7.3–CC7.5 · Incident response and recovery

| Field | Detail |
|---|---|
| **Existing / evidence** | No incident response plan, runbooks or post-incident reviews. |
| **Status · Risk · Owner** | Missing · High · ISM |

- **Remediation:**
  - an IR plan with severity levels;
  - roles;
  - customer notification timelines;
  - an annual tabletop exercise.
- **Type II evidence:**
  - IR plan;
  - tabletop record;
  - incident tickets.

---

## 6. Change management (CC8)

### CC8.1(a) · Change control

| Field | Detail |
|---|---|
| **Existing** | GitHub with OIDC deploys (federated credential scoped to `environment:production`, Contributor on two resource groups). Tests gate deploys (`needs: test`), with a post-deploy `/health` check. Every change is recorded in the development log. |
| **Evidence** | `.github/workflows/deploy-service-container-api.yaml:74`; `.github/azure/setup-oidc.sh:28-62`; `docs/development-log.md` |
| **Status · Risk · Owner** | Partial · High · CTO |

- **Remediation:**
  - branch protection with required reviews;
  - CODEOWNERS;
  - required reviewers on the production environment;
  - no direct pushes to `master`. Today changes are pushed straight to `master`.
- **Type II evidence:**
  - PR review records;
  - branch protection settings export;
  - deployment approvals.

### CC8.1(b) · Supply chain

| Field | Detail |
|---|---|
| **Existing** | `pnpm-lock.yaml` with `--frozen-lockfile`. Python uses ranges with no lock or hashes. Actions pinned by tag. Base image pinned by tag. |
| **Evidence** | `services/api/requirements*.txt`; `.github/workflows/*` |
| **Status · Risk · Owner** | Partial · Medium · Eng |

- **Remediation:**
  - lock Python dependencies with hashes;
  - pin actions and images by SHA or digest.
- **Type II evidence:**
  - lockfiles;
  - Dependabot PRs.

### CC8.1(c) · Changes to customer tenants

| Field | Detail |
|---|---|
| **Existing** | `GRAPH_ENABLED` is a hard switch on Graph writes. However, SharePoint REST tenant-admin writes skip it. Demo mode is on in production. Tenant permission grants have been made through operator `az login` sessions, logged but without formal approval. |
| **Evidence** | `api/app/config.py:137-140,365-371`; `api/app/providers/sharepoint_rest.py:196-202`; `docs/development-log.md` |
| **Status · Risk · Owner** | Partial · Medium · CTO |

- **Remediation:**
  - put SharePoint admin writes behind the switch;
  - require approved change tickets for tenant permission changes;
  - turn off demo mode in production.
- **Type II evidence:**
  - change tickets for each grant;
  - configuration.

---

## 7. Risk mitigation (CC9)

### CC9.1 · Business disruption

| Field | Detail |
|---|---|
| **Existing / evidence** | No BCP. |
| **Status · Risk · Owner** | Missing · Medium · CEO |

- **Remediation:** a business continuity plan.
- **Type II evidence:**
  - BCP;
  - test record.

### CC9.2 · Vendor management

| Field | Detail |
|---|---|
| **Existing / evidence** | Subprocessors include Microsoft (Azure, Entra, Microsoft 365, Azure OpenAI), Vercel, GitHub, the Postgres provider (Neon indicated) and Docker Hub. No vendor register. |
| **Status · Risk · Owner** | Missing · Medium · ISM |

- **Remediation:**
  - a vendor register;
  - annual review of vendors' SOC reports and DPAs.
- **Type II evidence:**
  - vendor register;
  - review records.

---

## 8. Availability (A1), if in scope

### A1.1 · Capacity

| Field | Detail |
|---|---|
| **Existing** | Single replica. Requests are bounded by the 240 s ingress limit. Long jobs moved to the background. |
| **Evidence** | `api/infra/main.bicep:146-147` |
| **Status · Risk · Owner** | Partial · Medium · Ops |

- **Remediation:**
  - at least 2 replicas;
  - capacity monitoring.
- **Type II evidence:**
  - scaling configuration;
  - load test.

### A1.2 · Backup

| Field | Detail |
|---|---|
| **Existing** | The database is external. No backup or point-in-time-restore configuration in the repository. |
| **Status · Risk · Owner** | Unable to verify · High · Ops |

- **Remediation:**
  - documented PITR and retention;
  - quarterly restore tests.
- **Type II evidence:**
  - backup configuration;
  - restore test records.

### A1.3 · Recovery testing

| Field | Detail |
|---|---|
| **Existing / evidence** | None. |
| **Status · Risk · Owner** | Missing · High · Ops |

- **Remediation:**
  - a DR runbook;
  - RPO/RTO targets;
  - an annual DR test.
- **Type II evidence:**
  - DR test report.

---

## 9. Confidentiality (C1), recommended in scope

### C1.1(a) · Classification of confidential information

| Field | Detail |
|---|---|
| **Existing** | The product enforces customer classifications: sensitivity labels, Strictly Confidential rules, agent KS rules, Copilot CP rules and DLP policies. |
| **Evidence** | `api/app/domain/agent_registry.py`; `api/app/providers/power_platform_admin.py:261-315` |
| **Status · Risk · Owner** | Implemented (product feature) · Low · CTO |

- **Type II evidence:**
  - feature documentation;
  - tests.

### C1.1(b) · Tenant isolation

| Field | Detail |
|---|---|
| **Existing** | `tenant_id` is scoped in repository queries. No database row-level security. Some child-table queries filter by parent id only. Deployments are single-tenant (`tenant_id="default"`). |
| **Evidence** | `api/app/store/records.py:66-110`; `api/app/db/repositories.py:209,686,724,1384,1399` |
| **Status · Risk · Owner** | Partial · Medium · Eng |

- **Remediation:**
  - RLS, or a documented single-tenant-per-deployment model (one database per customer);
  - tenant filters on child queries.
- **Type II evidence:**
  - architecture document;
  - tests.

### C1.1(c) · AI data handling

| Field | Detail |
|---|---|
| **Existing** | Azure OpenAI with keyless Entra authentication (an API-key path remains). Source text up to 120k characters is sent and stored with no retention. Copilot prompt text is never stored. |
| **Evidence** | `api/app/providers/ai_engine.py:54-78,906-967`; `api/app/domain/ai_documents.py:202`; `api/app/services/copilot_sync.py:17,404-415` |
| **Status · Risk · Owner** | Partial · Medium · Eng |

- **Remediation:**
  - a retention limit on stored AI source text;
  - remove the key path;
  - document the data flow for customers.
- **Type II evidence:**
  - data flow diagram;
  - retention configuration.

### C1.2 · Disposal of confidential information

| Field | Detail |
|---|---|
| **Existing / evidence** | No retention or purge. |
| **Status · Risk · Owner** | Missing · Medium · Eng |

- **Remediation:** retention schedules for each record type.
- **Type II evidence:**
  - retention policy;
  - purge logs.

---

## 10. Product area summary (the 12 areas reviewed)

| Area | Status | Key gap |
|---|---|---|
| 1. Architecture and stack | Implemented | Single replica; legacy deploy files (`fly.toml`, `render.yaml`) |
| 2. Authentication, authorisation, RBAC | Partial | Forgeable approver; fail-open defaults; sign-in-only privileged endpoints |
| 3. Entra registrations and Graph permissions | Partial | FullControl.All tenant-wide; orphan app; Mail.Send scoping; inventory incomplete |
| 4. Azure deployment and secrets | Partial | No Key Vault; client secret; settings outside IaC |
| 5. Database security | Partial | No RLS; TLS verification; audit grants not guaranteed; encryption at rest unverified |
| 6. API endpoints and privileged operations | Partial | Role checks missing on migrations, scans and Power Platform; no rate limiting |
| 7. GitHub workflows and code security | Partial | OIDC good; no scanning, CODEOWNERS or branch protection evidence; tag-pinned actions |
| 8. Audit logging and monitoring | Partial | Broad coverage; integrity, retention, read access and alerting gaps |
| 9. Migration and archive security | Partial | Path validation and size check good; no hash check; any storage account when the allow-list is empty; SAS/key for migration events |
| 10. Copilot and AI agent governance | Implemented (detective) | Rules advisory; tenant-admin writes skip the safety switch; demo mode in production |
| 11. Customer data isolation and handling | Partial | Single-tenant model undocumented; no retention; personal data in logs |
| 12. Backup, DR, incident response | Missing | No documentation, testing or verified backups |
