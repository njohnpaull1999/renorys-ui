# RenSpace V1: UAT acceptance checklist

For the owner's acceptance of RenSpace V1 in UAT. Each row is one action, who does it, and what must be seen.
Mark each Pass or Fail and note anything different. Nothing here touches production.

**Status of RenSpace V1: Implemented — Pending UAT Acceptance.** It is not production-ready and production
deployment is not authorised.

- **UAT web:** https://ca-renorys-uat-web.delightfulstone-1994ed23.uksouth.azurecontainerapps.io
- **UAT API health:** https://ca-renorys-uat-api.delightfulstone-1994ed23.uksouth.azurecontainerapps.io/health
- **Version:** the image tag recorded in the development log for this release.
- **Do sections 1 to 8 in both themes** (Modern and Classic).
- Sign in normally, with MFA. No step asks you to bypass sign-in, and none was bypassed to prepare this.

## Roles used

| Role | UAT account | Needs |
|---|---|---|
| **Platform admin** | `CloudAventa@CloudAventa.onmicrosoft.com` | As configured |
| **RenSpace admin** | `renorys.test.wsadmin` | RenSpace Administrator, tenant scope |
| **Owner A**, **Owner B** | Two accounts that are Business Owners of the same test workspace (for example `renorys.test.workspace` and `renorys.test.multi`) | RenSpace User |
| **RenSpace-only user** | `renorys.test.workspace` | RenSpace User only |
| **Multi-service user** | `renorys.test.multi` | RenSpace User, Migration Requester, Archive Requester |
| **No-service user** | `renorys.test.none` | No role |

**Before you start (Platform admin):**

1. Identity, Roles & Licensing → confirm the roles above. Turn **entitlement enforcement on** for sections 3 and 9.
2. Have one registered test workspace, "UAT-A", with Owner A (primary) and Owner B, and a completed permission scan.
3. For section 7, a guest account that already exists in the directory, and UAT-A's external sharing set to allow guests.

## 1. Branding and colours

| # | Role | Step | Expected |
|---|---|---|---|
| 1.1 | Any | Look at the service name in the sidebar, page titles and Home | "RenSpace" everywhere, including Administration's service and role labels ("RenSpace User", "RenSpace Administrator") |
| 1.2 | Owner A | Click the RenSpace group name | Landing page: "RenSpace", "Powered by RENORYS", the strapline, and the six stages |
| 1.3 | Any | Read small grey text and red and amber status text on any RenSpace page | Comfortably readable in both themes. Text uses the darker accessible shades; fills use the brand palette |
| 1.4 | Any | Find any status (Awaiting Approval, Rejected, Overdue) | A word beside the colour, never colour alone |
| 1.5 | Platform admin | Open Home, then Administration | Layout and behaviour as in SaaS Administration V1; only the service's display name changed |

## 2. Navigation

| # | Role | Step | Expected |
|---|---|---|---|
| 2.1 | Owner A | Open the RenSpace group | My Workspaces, Create Workspace, Find & Request Access, My Requests, Approvals, Access Reviews, Guest Access, in that order |
| 2.2 | Multi-service user | Same | Below those, an "Operations" heading with Migrations and Archive & Restore, where they were before RenSpace; then "Governance" |
| 2.3 | RenSpace-only user | Same | No Migrations, no Archive & Restore, no Administration |
| 2.4 | RenSpace admin | Open Administration | Templates, Policies, Workspace Registration, Ownership Reconciliation, Access Governance. No Service Management or Licensing |
| 2.5 | Platform admin | Open Administration | Everything, including Service Management, Users & Access, Licensing, Audit |
| 2.6 | Any | Open `/?view=approvals` and `/?view=my-workspaces` | The same pages as before |

Reference pictures of all four sidebars are in the delivery report.

## 3. Who sees what (enforcement on)

| # | Role | Step | Expected |
|---|---|---|---|
| 3.1 | No-service user | Sign in | No RenSpace group. `/?view=my-workspaces` typed by hand shows the no-access page, not data |
| 3.2 | RenSpace-only user who owns nothing | Open RenSpace | No Approvals, Access Reviews or Guest Access; landing says nothing is waiting |
| 3.3 | RenSpace-only user | Type `/?view=ownership-reconciliation` and `/?view=licence-management` | Refused; no data shown |
| 3.4 | Owner A | Open RenSpace | Approvals, Access Reviews and Guest Access are offered |
| 3.5 | Owner A | Find & Request Access: search for a workspace behind an ethical wall they are outside | It is not listed and its name is not revealed |

## 4. Ownership change requests

| # | Role | Step | Expected |
|---|---|---|---|
| 4.1 | Owner A | Manage Workspaces → UAT-A → Access → Ownership | Business Owners named (primary, secondary). Status says native ownership is **not separated in this deployment**. No claim that it is restricted |
| 4.2 | Owner A | Try to add a person as Owner from the access panel | Not offered; a note says ownership changes by request |
| 4.3 | Owner A | "Request an ownership change" → Add a Business Owner → pick a person → justification → Submit | "Awaiting Approval". UAT-A's owners are unchanged |
| 4.4 | Owner A | My Requests | The request, with what it is waiting for |
| 4.5 | Owner A | Approvals | The request is **not** there to approve (no self-approval) |
| 4.6 | Owner B | Approvals → the request → Reject with a reason | Rejected; the reason shows to Owner A; owners unchanged |
| 4.7 | Owner A, then Owner B | Repeat 4.3, then approve | Completed. The new owner appears on UAT-A. In Microsoft 365 they were added as the current model dictates (native model: an owner) |
| 4.8 | Owner A | Request removal of an owner so that only one would remain | Refused at submission: the minimum number of Business Owners is protected |
| 4.9 | Owner A | Request "Transfer primary ownership" to Owner B; a third owner approves | After approval Owner B is primary |
| 4.10 | Platform admin | Administration → Audit, filter to UAT-A | Submitted, each decision, applied, and the refused attempts from 4.2 and 4.8 |
| 4.11 | RenSpace admin | By API: `POST /api/v1/workspaces/<UAT-A>/changes/administrative` with a justification | Refused: the exception is off unless `RENORYS_ADMIN_OWNERSHIP_CHANGES` is set. There is no button for it |

## 5. Access reviews

| # | Role | Step | Expected |
|---|---|---|---|
| 5.1 | Owner A | Access Reviews → UAT-A → Complete review | A decision is asked for each kind of access present: direct membership, Microsoft 365 group, security groups, nested groups, unique SharePoint permissions, guests, Business Owners, technical ownership exceptions |
| 5.2 | Owner A | Read the kinds marked as not reviewable here | Each says why (for example "not scanned", or channel membership), rather than being left out |
| 5.3 | Owner A | Try to complete with one decision missing | Refused, naming what is missing |
| 5.4 | Owner A | Mark one "Changes needed", say what, and complete | Completed, with the exception recorded in the review's history and the audit log |
| 5.5 | Platform admin | Settings → certification intervals | Internal 12, Confidential 8, Strictly Confidential 4 months, editable |
| 5.6 | Owner A | A review past its date | "Overdue by N days" |

## 6. Guest Access: viewing

| # | Role | Step | Expected |
|---|---|---|---|
| 6.1 | Owner A | Guest Access | Only workspaces Owner A owns. Per guest: name, access held, how it is held, status, sponsor, expiry |
| 6.2 | Owner A | A workspace that has never been scanned | Says it has not been checked; does not say "no guests" |
| 6.3 | RenSpace-only user who owns nothing | Type `/?view=guest-access` | Not offered in navigation; no tenant guest list |
| 6.4 | RenSpace admin | Guest Access | All registered workspaces in scope. Above 100 the list is bounded, with a search box and "Showing N of M" |

## 7. Guest Access: requests

| # | Role | Step | Expected |
|---|---|---|---|
| 7.1 | Owner A | UAT-A → Request guest access → pick the existing guest → justification and number of days → Submit | Awaiting Approval. The guest has no access yet. You are recorded as the sponsor |
| 7.2 | Owner B | Approvals → approve | The guest becomes a member of UAT-A; sponsor and expiry show in Guest Access |
| 7.3 | Owner A | A workspace whose sharing is off, or Strictly Confidential | "Request guest access" is not offered, with the reason. Sharing settings are not changed by RenSpace |
| 7.4 | Owner A | Try a guest whose domain is not approved for the workspace | Refused, with the reason |
| 7.5 | Owner A | Try an email address that is not in the directory | Refused ("No person … in the directory"): RenSpace does not invite new guests |
| 7.6 | Owner A | Remove the guest from 7.2, with a reason | Removed at once; audited |
| 7.7 | Owner A | A guest held only through SharePoint permissions | No Remove button; a note says where to remove it |
| 7.8 | Platform admin | After the expiry date in 7.1 has passed (use a one-day expiry) | The guest's access has lapsed and it is audited |

## 8. Ownership Reconciliation (administrators)

Enforcement is off in UAT, so nothing here changes Microsoft 365.

| # | Role | Step | Expected |
|---|---|---|---|
| 8.1 | RenSpace admin | Administration → Ownership Reconciliation | Banner: the ownership model is not enforced. A searchable list of registered workspaces from RENORYS's records |
| 8.2 | RenSpace admin | Open UAT-A | Preview: existing native owners, Business Owners, proposed owners, membership changes, access impact, exceptions, rollback actions. "Can't be run", with the reason |
| 8.3 | RenSpace admin | Look for Run and Roll back | Not available while the model is off |
| 8.4 | Owner A | Type `/?view=ownership-reconciliation` | Refused |
| 8.5 | Platform admin | Check UAT-A's group owners in Entra | Unchanged by anything above |

The enforced model is validated separately: the plan is in
[design/renspace-ownership.md](design/renspace-ownership.md) ("Controlled Microsoft 365 validation plan").
It needs the UAT technical ownership identity and the test workspaces from you.

## 9. Security checks

| # | Role | Step | Expected |
|---|---|---|---|
| 9.1 | No-service user | With a token for this user, `GET /api/v1/me/workspaces` | 403 |
| 9.2 | RenSpace-only user | `GET /api/v1/migrations` | 403 |
| 9.3 | Owner A | `GET /api/v1/workspaces/<a workspace they have nothing to do with>/changes` | 404, the same as a workspace that doesn't exist |
| 9.4 | Owner A | `POST /api/v1/workspace-changes/<own request>/approve` | Refused; audited |
| 9.5 | Owner A | `GET /api/v1/workspaces/UAT-A/ownership/preview` | 403 |
| 9.6 | Nobody signed in | Any `/api/v1/...` path | 401 |
| 9.7 | Platform admin | Give Owner B a role with an end date of today; check tomorrow | The role no longer applies |
| 9.8 | Owner B | After 4.3, check the bell | A notification for the approval (in-app; UAT sends no email). The RenSpace-only user has none |
| 9.9 | Platform admin | Audit | The successful and refused operations above. **Known gap:** a refusal by the module entitlement guard (9.1, 9.2) returns 403 but is not written to the audit log |

## 10. Narrow screens (Teams readiness)

| # | Role | Step | Expected |
|---|---|---|---|
| 10.1 | Owner A | Narrow the window to about 390 px; open Guest Access, the request dialog, Approvals and a review | Nothing overlaps or is cut off; every action is reachable |
| 10.2 | Owner A | About 820 px | Same |

Nothing was published or pinned in Microsoft Teams.

## What acceptance does not cover

- **Technical ownership enforcement** against Microsoft 365: built, switched off, unverified until the validation plan is run.
- **Standalone SharePoint sites:** assessment only.
- **Private and shared Teams channels:** not read and not changed.
- **Production.** Still blocked by the credential exposure of 7 December and its follow-up
  ([security/credential-rotation-procedure.md](security/credential-rotation-procedure.md), sections 4 and 7).

## Decisions needed from you

| # | Decision |
|---|---|
| D1 | The UAT technical ownership identity and the test workspaces, to run the validation plan |
| D2 | A workspace with one Business Owner and no delegated Workspace Approver can't change its owner. Delegate approvers, or enable the audited administrator exception |
| D3 | Approve the retirement steps for the original UAT deployment script (security document, section 7.4) |
| D4 | Whether standalone sites and channel owners should be brought into the ownership model, and when |
