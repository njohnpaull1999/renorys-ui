# RENORYS — SOC 2 Remediation Roadmap

Internal readiness assessment, 29 October 2026.

**About this plan:**
- Efforts are in engineering person-days (d) and are estimates.
- Every change goes through normal change control: a pull request, review, tests and the development log.
- **Nothing in this roadmap has been carried out.** It is for approval.

## Phase 0 — Immediate (week 1)

Small changes that close the highest risks.

| # | Action | Risks | Effort | Owner |
|---|---|---|---|---|
| 0.1 | Take approve/reject identity from the signed-in user only. Drop `decidedBy` from `DecisionBody`. Apply segregation-of-duties to rejection. Add regression tests. | R-01 | 0.5 d | Eng |
| 0.2 | Fail closed: the `AUTH_MODE` default becomes `required`, and the app refuses to start in `header` mode unless `ENVIRONMENT=local`. An empty `GOVERNANCE_ADMINS` grants nobody admin. | R-02, R-03 | 1 d | Eng |
| 0.3 | Turn off `AI_GOVERNANCE_DEMO` in production after the demo period. | R-20 | 0.1 d | Ops |
| 0.4 | Identify the "polaris" app registration. Remove it, or document it and rotate its secret. | R-05 | 0.5 d | CTO |
| 0.5 | Enable GitHub secret scanning with push protection, Dependabot alerts, and branch protection on `master` (PR plus 1 review, status checks). | R-12, R-13 | 0.5 d | CTO |

## Phase 1 — Access control and audit (weeks 1–3)

| # | Action | Risks | Effort | Owner |
|---|---|---|---|---|
| 1.1 | Role matrix and checks: migration operator (create, cancel, browse), environment approver (Power Platform production), governance admin (scans, sync, site presence). Add ownership checks on migration source and destination. | R-06 | 3–5 d | Eng |
| 1.2 | Restrict `/audit` and `/governance/audit` to admins and auditors. Scope the home feed to the caller. Audit admin-label and sync-status calls. Record `actor_id` (Entra object id). | R-08 | 1.5 d | Eng |
| 1.3 | Audit immutability: a dedicated DB application role without UPDATE, DELETE or TRUNCATE on `audit_events`. Stream audit events to Log Analytics or a WORM blob with retention of 1 year or more. | R-08, R-09 | 2–3 d | Eng / Ops |
| 1.4 | Move governance admins and approvers to Entra app roles or groups, with admin access reviewed quarterly. | R-03 | 2 d | Eng |
| 1.5 | Replace the `/admin` shared token with Entra sign-in plus an admin role; audit the calls. | R-27 | 1 d | Eng |
| 1.6 | Put SharePoint REST tenant-admin writes behind `GRAPH_ENABLED`. | R-18 | 0.5 d | Eng |
| 1.7 | Use constant-time comparison for `API_KEY`. | R-26 | 0.1 d | Eng |

## Phase 2 — Platform hardening (weeks 2–5)

| # | Action | Risks | Effort | Owner |
|---|---|---|---|---|
| 2.1 | Key Vault. Move secrets to Key Vault references, use managed identity for Storage, Event Grid and (where supported) Postgres, and change Graph from a client secret to a certificate. Set rotation schedules. | R-07 | 3–5 d | Ops |
| 2.2 | Infrastructure as code completeness: `AUTH_MODE`, `GOVERNANCE_ADMINS`, AI and Power Platform settings, the correct `ENVIRONMENT`, `httpsOnly` and the minimum TLS version in Bicep. Add drift detection. Remove `fly.toml`, `render.yaml` and the dead Docker Hub workflow. | R-02, R-30 | 2 d | Ops |
| 2.3 | Web security: CSP, HSTS, `frame-ancestors`, `nosniff` and `Referrer-Policy` headers; MSAL token cache in `sessionStorage`; exact CORS origins in production; a minimal `/health`. | R-14, R-15, R-17 | 2–3 d | Eng |
| 2.4 | Rate limiting, at the edge (Azure Front Door or APIM) or in the app. | R-16 | 1–2 d | Ops |
| 2.5 | Postgres TLS verify-full; tenant filters on child-table queries; a documented one-database-per-customer model, or row-level security. | R-21, R-22 | 2 d | Eng |
| 2.6 | Supply chain: CodeQL, `pip-audit`/`pnpm audit` in CI, actions pinned by SHA, base image pinned by digest, Python dependencies hash-locked, CODEOWNERS, `SECURITY.md`. | R-12 | 2–3 d | Eng |
| 2.7 | Monitoring: alert rules (auth failures, 5xx, admin actions, failed provisioning), at least 90 days of retention, and less personal data in logs. | R-09, R-24 | 2 d | SecOps |

## Phase 3 — Least privilege in customer tenants (weeks 3–8)

| # | Action | Risks | Effort | Owner |
|---|---|---|---|---|
| 3.1 | Extend `graph_permissions.py` so it lists every granted permission with a justification, and surface it in Administration. | R-04 | 1 d | Eng |
| 3.2 | An Exchange application access policy that limits Mail.Send to the sender mailbox. | R-04 | 0.5 d + customer | Ops / Customer |
| 3.3 | Sites.FullControl.All → Sites.Selected, with a separate site-granter app (ADR 0001, option B). | R-04 | 5–8 d | Eng |
| 3.4 | A narrower Dataverse role for the app user in each environment it creates (read for discovery; maker only where needed). | R-04 | 1–2 d | Eng |
| 3.5 | Change control for tenant permission changes: a ticket, an approval, and the operator using PIM just-in-time roles. | R-19 | process | CTO |

## Phase 4 — Resilience and data lifecycle (weeks 4–10)

| # | Action | Risks | Effort | Owner |
|---|---|---|---|---|
| 4.1 | Backups: document the database provider's point-in-time restore and retention. Run quarterly restore tests and record them. | R-10 | 1 d + ongoing | Ops |
| 4.2 | DR runbook with RPO/RTO targets, redeploy from IaC and an annual DR test. Run 2 or more API replicas. | R-10, R-11 | 3 d | Ops |
| 4.3 | Incident response plan covering severities, roles, customer notification (including GDPR 72 hours) and post-incident review. Run an annual tabletop exercise. | R-10 | 2 d | ISM |
| 4.4 | Data retention schedule and purge jobs for AI source text, Copilot audit events, scans and records. | R-23 | 2–3 d | Eng / ISM |
| 4.5 | Blob archive: require an account allow-list, add a hash verification check, and document the access model. | R-25 | 1.5 d | Eng |

## Phase 5 — Organisational programme (in parallel, weeks 1–12)

Details are in `SOC2-EVIDENCE-REQUIREMENTS.md`, section C. It covers:
- **Policies and risk:** information security policy set, risk register adoption, quarterly reviews.
- **Access and change:** access review process, secure SDLC and change management procedure.
- **Operations:** vulnerability management SLAs, vendor register.
- **Continuity and people:** BCP, security awareness training, HR controls.
- **Customers:** customer responsibility matrix and support-access procedure (R-28, R-29).

## Phase 6 — Audit preparation

1. Choose a CPA firm, and agree the scope: Security plus Confidentiality, with Availability optional.
2. Readiness review (gap check by the auditor).
3. Fix any findings from that review.
4. Type II observation window of 3–6 months, during which controls run and evidence is kept.
5. Examination and report.

## Effort summary

| Phase | Engineering effort | Duration |
|---|---|---|
| 0 Immediate | ~2.5 d | Week 1 |
| 1 Access and audit | ~10–13 d | Weeks 1–3 |
| 2 Platform | ~14–19 d | Weeks 2–5 |
| 3 Least privilege | ~8–12 d | Weeks 3–8 |
| 4 Resilience and data | ~9–11 d | Weeks 4–10 |
| **Total engineering** | **~44–57 d** | ~10 weeks with 1–2 engineers |
| 5 Organisational | ~15–25 d (ISM / leadership) | Weeks 1–12 |
| 6 Audit | Observation period of 3–6 months, then examination | After week 12 |

## Dependencies

- **0.2 before 1.4:** fail closed first, then move admins to app roles.
- **2.1 before 3.3:** the certificate credential is needed for Sites.Selected app-only access.
- **1.3 and 2.7 before Phase 6:** retained, immutable logs are needed as Type II evidence.
- **Organisational policies (Phase 5) before the observation window starts.**
