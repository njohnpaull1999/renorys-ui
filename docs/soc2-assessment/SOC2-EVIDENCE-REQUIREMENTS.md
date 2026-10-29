# RENORYS — SOC 2 Type II Evidence Requirements

Internal readiness assessment, 29 October 2026.

A Type II examination tests that controls **operated effectively over a period**. Auditors sample evidence from across the observation window, not only the current state. This document lists what REN-IT must be able to produce, split by where the evidence comes from:

- **A. Verifiable from code and configuration:** the repository and infrastructure as code.
- **B. From systems:** exports and logs from GitHub, Azure, Entra and the hosting providers, kept over the period.
- **C. Organisational:** policies, records and sign-offs produced by people.

The tables use these status values:
- **Exists:** in place today.
- **Partial:** some of it exists.
- **Missing:** not in place yet.

---

## A. Evidence verifiable from code and configuration

| Control | Evidence | Where today | Status |
|---|---|---|---|
| Authentication | Token validation code; required-auth configuration as code; negative tests (401 without a token) | `services/api/app/auth.py`, `app/api/deps.py`, `app/main.py`; tests in `services/api/tests` | Partial: `AUTH_MODE` isn't in IaC |
| Authorisation / RBAC | Role matrix; authorisation checks per endpoint; authorisation tests | Spread across services | Partial: role matrix document missing; R-01 and R-06 defects |
| Segregation of duties | Approval code plus tests showing requester ≠ approver, using the signed-in identity | `app/services/workspace_service.py`, `app/domain/power_platform.py`, `app/services/migration_service.py` | Partial: R-01 |
| Audit logging | List of audited events; immutability (DB grants, export) | `audit.record` across `app/services/*`; `alembic/versions/0001_initial_schema.py` | Partial |
| Encryption in transit | TLS settings for app, storage and DB | `infra/main.bicep`, `app/db/url.py` | Partial |
| Secrets | Key Vault references; no secrets in the repo (scan results) | `infra/main.bicep` | Partial: no Key Vault |
| Infrastructure baseline | IaC for every production resource and setting | `services/api/infra`, `migration-manager/infra` | Partial |
| Change pipeline | Workflows with test gates, OIDC and environment protection | `.github/workflows/*` | Partial: no scanning, tag pins |
| Dependency management | Lockfiles, Dependabot configuration | `pnpm-lock.yaml`; Python unlocked | Partial |
| Product governance controls | Rule definitions and tests (AG, KS, CP rules; DLP policy body) | `app/domain/agent_registry.py`, `app/providers/copilot_live.py`, `app/providers/power_platform_admin.py`; tests | Exists |
| Write safety switch | `GRAPH_ENABLED` gating, plus tests | `app/config.py`, `app/api/deps.py` | Partial: R-18 |
| Data retention | Purge jobs and schedules | — | Missing |

## B. Evidence from systems, kept for the observation period

| Control | Evidence to retain | Source | Status |
|---|---|---|---|
| Code review | Every PR reviewed and approved before merge; no direct pushes | GitHub PR history, branch protection export | Missing: direct pushes to `master` today |
| Deployment approval | Production environment deployments with approver | GitHub environment history | Unable to verify |
| Vulnerability scanning | CodeQL, Dependabot and secret-scanning results, and fix times against SLA | GitHub Security tab | Missing |
| Access to REN-IT systems | User lists and role exports (quarterly) for GitHub, Azure subscriptions, Vercel, the Postgres provider, Entra admin roles | Each platform | Missing (process) |
| Privileged access | PIM activations, approved changes to Entra app permissions | Entra audit logs, PIM history | Missing |
| App permission inventory | Granted Graph/SharePoint/Power Platform permissions with justification, reviewed quarterly | Entra app registration export + `graph_permissions.py` | Partial |
| Monitoring and alerting | Alert rules, alert firing history, responses | Azure Monitor | Missing |
| Log retention | Retention settings showing logs kept for the period (1 year or more recommended) | Log Analytics, audit export | Partial (30 days) |
| Backups | Backup/PITR configuration; quarterly restore test records | Database provider console | Unable to verify |
| DR test | Annual DR test report | Ops | Missing |
| Incidents | Incident tickets, timelines, post-incident reviews, customer notifications | Ticketing system | Missing |
| Secret rotation | Rotation dates for client secret/certificate, Key Vault secrets, SAS keys | Key Vault / Entra | Missing |
| Configuration drift | Drift reports or IaC deployment history | Azure / GitHub | Missing |
| Subservice organisations | SOC 2 reports for Microsoft Azure/M365, Vercel, GitHub, the Postgres provider, reviewed annually, with complementary user entity controls (CUECs) mapped | Vendors | Missing |

## C. Organisational evidence REN-IT must provide separately

These can't be verified from code. Each needs a written document with an owner and approval, and **operating evidence** across the observation window.

| Area | Document required | Operating evidence (Type II) | Suggested owner |
|---|---|---|---|
| **Information security policy** | Information Security Policy, plus topic policies: acceptable use, access control, cryptography, data classification and handling, logging and monitoring, secure development, change management, vulnerability management, incident response, BCP/DR, vendor management, data retention, HR security | Annual review and approval by leadership; employees' acknowledgements | CEO / ISM |
| **Risk assessment** | Risk management methodology; risk register (start from `SOC2-SECURITY-RISK-REGISTER.md`) | Annual risk assessment; quarterly register reviews with dated versions; treatment decisions | ISM |
| **Employee access reviews** | Access control policy; joiner/mover/leaver procedure | Quarterly user access reviews for GitHub, Azure, Vercel, database and Entra admin roles; JML tickets with timely removal; MFA enforced for all staff | ISM / Ops |
| **Secure development and change management** | Secure SDLC standard (threat modelling for major features, code review, testing, security requirements); change management procedure, including emergency changes | PR approvals; change tickets for tenant-affecting changes (permission grants, settings); release notes; the development log as a supporting record | CTO |
| **Vulnerability management** | Vulnerability management standard with SLAs (e.g. Critical 7 days, High 30 days, Medium 90 days); annual penetration test | Scan results; remediation tracking against SLA; penetration test report and retest | CTO / SecOps |
| **Incident response** | Incident response plan with severities, roles, communications, customer and regulator notification (GDPR 72 hours), evidence handling | Incident log; post-incident reviews; annual tabletop exercise record | ISM |
| **Vendor and supplier management** | Vendor management policy; subprocessor register (Microsoft, Vercel, GitHub, Postgres provider, Docker Hub, any AI providers) | Due-diligence records; annual review of vendor SOC reports and DPAs | ISM |
| **Business continuity** | BCP and DR plan with RPO/RTO | Annual BCP/DR test; restore test records | CEO / Ops |
| **Security awareness training** | Training programme (onboarding plus annual), including secure coding for engineers and phishing awareness | Completion records for all staff; phishing simulation results | ISM |
| **HR security** | Background check policy; confidentiality agreements; disciplinary process | Checks on new hires; signed NDAs; offboarding checklists | HR |
| **Customer deployment and support responsibilities** | Shared responsibility matrix (`SOC2-CUSTOMER-RESPONSIBILITY-MATRIX.md`); customer deployment guide (required settings: `AUTH_MODE=required`, `GOVERNANCE_ADMINS`, permissions, Exchange access policy); support access procedure (how REN-IT accesses a customer environment: customer approval, time-bound, logged, no standing access) | Signed customer agreements and onboarding checklists; logs of support access sessions with customer approvals | CTO / ISM |
| **Asset management** | Asset inventory (repositories, cloud subscriptions, domains, devices) | Quarterly inventory review | Ops |
| **Endpoint security** | Device policy (encryption, MDM, EDR, patching) | MDM compliance reports | Ops |
| **Data protection and privacy** | Data classification; retention schedule; DPA template; records of processing | Purge job evidence; DPA register | ISM |

## D. Practical tips for the observation window

- **Name an owner:** decide who collects each evidence item and how often (monthly or quarterly). A compliance automation tool (e.g. Vanta or Drata) reduces the manual work.
- **Retain logs:** keep logs and exports for the whole window plus a margin, 12 months or more.
- **Stay consistent:** don't change control design mid-window without documenting the change; the auditor tests the controls as described.
- **Sampling:** expect auditors to sample PRs, deployments, access changes and incidents. A control that runs inconsistently is reported as an exception.
