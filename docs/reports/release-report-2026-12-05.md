# RENORYS unattended run: consolidated report (4–5 December 2026)

This covers branch `feature/licensing-entitlements` from `17ac131` to the commit that adds this report. Nothing was deployed to production or merged to `master`. The UAT database was not reset.

For detail, see:
- [requirements-traceability.md](requirements-traceability.md): the requirements traceability matrix (RTM), 290 rows.
- [production-readiness.md](production-readiness.md): migration, rollback, activation, performance and blockers.
- [`../development-log.md`](../development-log.md): every decision and action.

## 1. Work done

| Commit | What |
|---|---|
| `17ac131` | UAT defect: access request text no longer overflows its column |
| `214611c` | UAT finding: a new workspace is in Sites I Own at once, and every count comes from one source |
| `56efe6b` | Security (D1, D3, M1):<br>• module guards on shared routes<br>• the older licensing API follows the role rules<br>• engineers can't waive plan approval |
| `2c08e31` | Security (D2, D4, D5, D6):<br>• viewing a user takes no seat<br>• a role manager can't widen an assigned role<br>• own-scope delegation is limited to tenant-wide administrators<br>• division viewers can't read tenant-wide reports |
| `cb40d5d` | AI1 and AI2: no demo agents and no invented notebooks or retention in a live tenant |
| `4c2814c` | W3, W1 and W2:<br>• members can't read the full membership<br>• DMS waits for the configured approval<br>• a clean review renews certification |
| `232e3b6` | A1, A2, A3, A5 and A6:<br>• Home and the sidebar count access and enrolment requests<br>• approver comments are shown<br>• the inventory follows group changes<br>• questions and answers are audited<br>• a retry re-checks ownership |
| `9cf201d` | M2: a Requester's migration waits for a Migration Engineer while enforcement is on |
| `e9c0b62` | B5 and B3: storage accounts fail closed; a former archiver can't rehydrate |
| `f0574a4` | W4, AI4, AI8 and D7:<br>• the dashboard matches the sidebar<br>• agent approvals are for administrators only<br>• Home's Copilot links open<br>• startup warnings |

Twenty-three findings were fixed, and each has a regression test except AI8. The list is in the RTM under "Fixed in this run".

## 2. Status by kind of evidence

| | Status |
|---|---|
| **Development** | Complete for the agreed scope, except the items under "Not done" below |
| **Automated tests** | API: 1,146 passed and 26 skipped in memory. The 26 skipped ones need Postgres; they ran against local Postgres 16 earlier in this run and passed. tsc is clean. The design check shows only the 2 existing `restore-jobs.tsx` findings. e2e (Playwright) against an API on Postgres: 27 passed, 2 skipped (the opt-in live and production specs). |
| **Security and negative tests** | These run as part of the API suite: role rules, delegation bounds, module guards on every route (an operation-map test), seat behaviour, membership visibility and approval segregation. See `test_authorisation_findings.py`, `test_rbac.py`, `test_security_regression.py` and `test_api_authorisation.py`. |
| **Performance** | Reviewed from the code and the recorded benchmark: 9–57 ms a page at 30,000 sites. There was no load test. See production-readiness §6a. |
| **UI (both themes)** | 11 pages × 2 themes × 2 widths (1440 px; 640 px, about 225% zoom): no horizontal overflow and no page errors. Screenshots were captured locally. |
| **Live Microsoft 365** | **Not exercised by the automated tests.** UAT runs Graph-connected. Provisioning and access flows were exercised there in earlier UAT rounds; this run's fixes have not had a signed-in run. |
| **Manual UAT** | Yours: see the checklist in section 6 |
| **Production readiness** | Ready to deploy with defaults, which keep today's behaviour, after your review and approval. Commercial mode and enforcement are separate, later switches. |

## 3. UAT and database

- **UAT version:**
  - `f0574a4` (API and web), verified healthy: Postgres, Graph configured, sign-in required.
  - Enforcement is still on. jp.krish's role assignments are intact.
- **Database migrations:**
  - UAT is at `0024`.
  - Production is at `0022`. Upgrading to `0024` only adds tables; this was rehearsed on a restored copy with row counts unchanged.
- **Production:** untouched (`polaris-api-func:249c1d7…`; both domains return 200).

## 4. Decisions for you

1. **Approve the production deployment** after your review. The steps are in production-readiness §2, and the rollback in §5.
2. **Blob Move** now refuses until `BLOB_ARCHIVE_ACCOUNTS` lists the approved storage accounts. Neither UAT nor production sets it.
3. **M2:** migrations wait for an engineer only while enforcement is on. Production has enforcement off, so owners keep running their own migrations.
4. **D5:** own-scope roles now need a tenant-wide administrator. Division administrators assign at their division.
5. **Agent governance:** owners can no longer set their own agent's approved audience, tools, classification, review interval or expiry.
6. **UAT data:** the five hidden demo agent records (`agt-demo-*`) were removed under the second brief's rule (confirmed synthetic; audit history kept).
7. **Commercial:** the REN-IT signed licence and the seat policy. The production signing key was not generated.

## 5. Not done, Microsoft limitations and blockers

**Not implemented:**
- live data for the Foundry and Power Platform governance pages.

The other items first listed here were done in the second brief (5 December): access request expiry, failed-request recovery, name clashes refused before approval, a hold for administrators on held-permission rehydrates, blob job recovery, and a live Certifications page. See the RTM section "Second brief (5 December): what changed".

**Microsoft limitations:**
- Copilot Notebooks, Pages and retention have no API.
- Information Barriers have no Graph API.
- Agent 365 data needs a licence. The tenant shows an `AGENT_365` subscription; please confirm.
- Unlicensed test users can't open sites.

**Blocked on you:** approvals, sign-ins, commercial terms, and any licence or consent change.

## 6. What you need to test personally (in priority order)

1. **Sign in to UAT as jp.krish** (Workspace User and Migration Requester, enforcement on):
   - Home shows only Workspace Governance and Migration.
   - Home's Pending approvals and My requests match My Requests & Approvals.
2. **My Workspaces:** open Sites I Own, press Refresh, and check that IT-MyTestSite-CONF appears and that the counts match Home.
3. **Membership visibility:**
   - As a member who isn't an owner, open a workspace. You should see the note "owners and reviewers manage its membership", not the list.
   - As an owner, check that the list is still shown.
4. **Access request round trip:**
   - Request access, ask a question as the owner, answer it, then approve with a comment.
   - The requester should see the comment in Request history, and Home and the sidebar counts should move.
5. **DMS Workspace request:** check that it now goes to owner approval and then governance approval.
6. **Access review sign-off:** sign off with "No changes needed" and check that the next certification date moves forward.
7. **Identity, as a deployment administrator:**
   - Open a user and Explain Access. The Licensing seat holders must not change.
   - As a division-scoped RBAC administrator, check that the directory export and licence consumption are refused, and that users can still be looked up.
8. **Copilot pages:** check that Notebooks shows "Not available from Microsoft" (no invented notebooks) and that no CP-009 finding comes from a demo agent.
9. **Migrations as jp.krish:** UAT has no migration engine, so expect the 503 message. The hold-for-engineer flow needs an engine to try live.
10. **Production smoke test** after deployment, if you approve it: sign-in, Home, My Workspaces, Create Workspace (dry), and the Licensing page (development mode).
