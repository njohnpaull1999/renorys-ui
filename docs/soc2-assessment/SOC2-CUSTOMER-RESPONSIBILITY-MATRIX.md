# RENORYS — Customer Responsibility Matrix

**Status: draft for review, 29 October 2026.**

## Deployment model

RENORYS is deployed into each customer's own Azure subscription and Microsoft Entra tenant.

**REN-IT owns:**
- the source code and GitHub repository;
- product releases and licensing;
- the support services it defines.

**The customer owns:**
- the Azure resources and the Entra tenant;
- the Microsoft 365 data;
- user access.

**In a SOC 2 report:**
- REN-IT's controls cover how the product is built, released and supported.
- Customer-side controls appear as **Complementary User Entity Controls (CUECs)**.
- Microsoft, GitHub, Vercel and the database provider are **subservice organisations**.

**Key:**
- **R** = Responsible (does the work)
- **A** = Accountable (owns the outcome)
- **C** = Consulted
- **I** = Informed

Where REN-IT acts as hosting operator for a deployment (as on REN-IT's own demo and staging tenant), REN-IT takes the customer's operational responsibilities for that deployment.

## Responsibilities

Each table splits one area into its parts. The **REN-IT** and **Customer** columns show the R, A, C or I role for each part.

### 1. Product security (code, design, secure defaults, vulnerability fixes)

| Part | REN-IT | Customer |
|---|---|---|
| Code, design, secure defaults, vulnerability fixes | **R/A** | I |

**Notes and CUEC:**
- Secure defaults need fixing (R-02, R-03).

### 2. Releases (signed releases, release notes, security advisories)

| Part | REN-IT | Customer |
|---|---|---|
| Signed releases, release notes, security advisories | **R/A** | I |

**Notes and CUEC:**
- The customer applies updates promptly (CUEC).

### 3. Deployment of Azure resources (Function App, storage, Postgres, Log Analytics)

| Part | REN-IT | Customer |
|---|---|---|
| Templates (IaC) and guide | **R** | — |
| Deployment and ownership | C | **R/A** |

**Notes and CUEC:**
- The customer deploys using REN-IT's IaC and keeps the resources in its subscription.

### 4. Production configuration

| Part | REN-IT | Customer |
|---|---|---|
| Documentation of required settings | **R** | — |
| Setting and maintaining | C | **R/A** |

**Notes and CUEC:**
- `AUTH_MODE=required`, `GOVERNANCE_ADMINS` (or the admin group) and exact CORS origins (CUEC).
- `GRAPH_ENABLED` only once permissions have been reviewed (CUEC).

### 5. Entra app registration and consent

| Part | REN-IT | Customer |
|---|---|---|
| Required-permission list and justification | **R** | — |
| Consent | C | **R/A** |

**Notes and CUEC:**
- The customer's Global or Privileged Role Admin grants consent (CUEC).
- Prefer Sites.Selected once available.
- Remove unused registrations.

### 6. Exchange application access policy for Mail.Send

| Part | REN-IT | Customer |
|---|---|---|
| Document the policy | **R** | — |
| Apply the policy | C | **R/A** |

**Notes and CUEC:**
- Limits sending to the notification mailbox (CUEC).

### 7. Secrets and credentials (client certificate/secret, DB password, keys)

| Part | REN-IT | Customer |
|---|---|---|
| Key Vault and managed-identity guidance and support | C | — |
| Creation, storage, rotation | — | **R/A** |

**Notes and CUEC:**
- Store in Key Vault and rotate at least annually (CUEC).

### 8. User access to RENORYS

| Part | REN-IT | Customer |
|---|---|---|
| User access | I | **R/A** |

**Notes and CUEC:**
- Through the customer's Entra ID: MFA, Conditional Access and joiner/mover/leaver (CUEC).

### 9. RENORYS role assignments (governance admins, approvers, operators)

| Part | REN-IT | Customer |
|---|---|---|
| Role assignments | C | **R/A** |

**Notes and CUEC:**
- Quarterly review of admins and approvers (CUEC).

### 10. Governance decisions (approvals, classifications, recertification, exceptions)

| Part | REN-IT | Customer |
|---|---|---|
| Governance decisions | — | **R/A** |

**Notes and CUEC:**
- RENORYS enforces and records them; people in the customer organisation make them.

### 11. Network security (private endpoints, WAF/rate limiting, firewall)

| Part | REN-IT | Customer |
|---|---|---|
| Reference architecture | C | — |
| Network controls | — | **R/A** |

**Notes and CUEC:**
- Recommended: Front Door/APIM with WAF and rate limiting; private endpoints.

### 12. Monitoring and alerting

| Part | REN-IT | Customer |
|---|---|---|
| Alert rule templates | C | — |
| Monitoring and response | — | **R/A** |

**Notes and CUEC:**
- Log Analytics retention of at least 90 days, plus alerts (CUEC).

### 13. Audit log retention and access

| Part | REN-IT | Customer |
|---|---|---|
| Product audit trail (code) | **R** | — |
| Retention and access | — | **R/A** |

**Notes and CUEC:**
- Export to immutable storage and restrict readers (CUEC).

### 14. Backup and restore of the RENORYS database

| Part | REN-IT | Customer |
|---|---|---|
| Runbook | C | — |
| Backup and restore | — | **R/A** |

**Notes and CUEC:**
- PITR enabled, restore tested (CUEC).

### 15. Disaster recovery of the deployment

| Part | REN-IT | Customer |
|---|---|---|
| Redeploy-from-IaC runbook | C | — |
| Disaster recovery | — | **R/A** |

**Notes and CUEC:**
- Define RPO/RTO.

### 16. Microsoft 365 data (sites, files, Copilot, labels, DLP)

| Part | REN-IT | Customer |
|---|---|---|
| Microsoft 365 data | — | **R/A** |

**Notes and CUEC:**
- RENORYS reads and acts on it with the permissions granted; the customer remains the data controller.

### 17. Data retention and deletion inside RENORYS

| Part | REN-IT | Customer |
|---|---|---|
| Purge features | **R** | — |
| Retention periods | C | **R/A** |

**Notes and CUEC:**
- Purge features are not available yet (R-23).

### 18. Archive storage accounts (Blob Archive, M365 Archive)

| Part | REN-IT | Customer |
|---|---|---|
| Archive storage accounts | C | **R/A** |

**Notes and CUEC:**
- The customer sets the allow-list, RBAC on the storage, retention and immutability (CUEC).

### 19. AI services (Azure OpenAI)

| Part | REN-IT | Customer |
|---|---|---|
| Data-flow documentation | C | — |
| Resource, model and content filters | — | **R/A** |

**Notes and CUEC:**
- RENORYS sends document source text to the customer's own Azure OpenAI resource.

### 20. Power Platform environments and data policies

| Part | REN-IT | Customer |
|---|---|---|
| Policy logic | **R** | — |
| Approvals and capacity | C | **R/A** |

**Notes and CUEC:**
- The customer pays for and approves environments.

### 21. Incident response: product vulnerabilities

| Part | REN-IT | Customer |
|---|---|---|
| Product vulnerabilities | **R/A** | I |

**Notes and CUEC:**
- REN-IT notifies customers and ships fixes.

### 22. Incident response: customer environment incidents

| Part | REN-IT | Customer |
|---|---|---|
| Customer environment incidents | C | **R/A** |

**Notes and CUEC:**
- REN-IT supports under the support agreement.

### 23. Support access by REN-IT staff

| Part | REN-IT | Customer |
|---|---|---|
| Support access | **R** | **A** |

**Notes and CUEC:**
- No standing access.
- Access only on a customer-approved, time-bound basis (e.g. a guest account with PIM, or a screen share).
- Logged; revoked afterwards.
- A written procedure is needed (R-28).

### 24. Licensing

| Part | REN-IT | Customer |
|---|---|---|
| Licensing | **R/A** | I |

### 25. Subservice organisations (Microsoft, GitHub, Vercel, database provider)

| Part | REN-IT | Customer |
|---|---|---|
| Vendor management for REN-IT's own vendors | **R** | — |
| Vendors in the customer's own tenancy | — | **R** |

## Complementary User Entity Controls (CUECs)

Draft list for the SOC 2 report.

1. **Production configuration:** the customer runs RENORYS with `AUTH_MODE=required` and a defined governance-admin group.
2. **App consent:** the customer grants only the documented application permissions and reviews them at least annually.
3. **Mail.Send scoping:** the customer limits Mail.Send with an Exchange application access policy.
4. **User access:** the customer enforces MFA and Conditional Access for all RENORYS users and removes leavers promptly.
5. **Role reviews:** the customer reviews RENORYS admins, approvers and operators at least quarterly.
6. **Secrets:** the customer stores secrets in Key Vault and rotates them at least annually.
7. **Backups:** the customer enables database backups and tests restores.
8. **Logs:** the customer retains logs and the audit trail for the required period and restricts who can read them.
9. **Updates:** the customer applies RENORYS security updates within the agreed timeframe.
10. **Support access:** the customer approves and supervises any REN-IT support access.

## Open points for REN-IT

1. **Hosting operator:** decide whether REN-IT ever operates deployments for customers, as a managed service. If it does, those deployments need REN-IT's own operational controls and are in scope for the examination.
2. **Support access procedure:** confirm and document it.
3. **Customer deployment guide:** publish it with the required settings, so the CUECs are actionable.
