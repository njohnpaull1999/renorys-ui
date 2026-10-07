# Workspace creation: how it works today, and how to extend it

Status: **as built**, documented from the code on 2026-10-05 (branch
`dev/rjp`, after the merge of `origin/master`). This describes what the code
does, not what it should do. Gaps and inconsistencies are listed in
[§14](#14-known-gaps-and-inconsistencies), and the extension guide is in
[§15](#15-extending-the-creation-workflow).

Related documents:
- [site-templates.md](site-templates.md): how templates are authored, published and applied.
- [0001-sharepoint-site-access.md](../decisions/0001-sharepoint-site-access.md): why the app grants itself site access.

Paths are relative to the repository root. Backend paths are under
`services/api/app/`. Functions are named rather than given line numbers, so the
references survive edits.

---

## 1. The pipeline at a glance

A workspace is never created directly. A user submits a **request**. The
request is planned, checked against policy, held for approval when the
workspace type needs it, and then **provisioned** step by step into Microsoft
365. A **workspace record** is created only when the run completes.

```mermaid
flowchart LR
    A[Create flow<br/>UI conversation] -->|preview / policy-check<br/>on every answer| B[POST /workspaces]
    B --> C[plan_request<br/>defaults · policy · identity]
    C -->|any Blocking finding| D[Policy Blocked<br/>nothing created]
    C -->|spec.requires_approval| E[Awaiting Approval]
    C -->|otherwise| F[Provisioning]
    E -->|approve| F
    E -->|reject| G[Rejected]
    F --> H[runner.run<br/>ordered steps]
    H -->|all steps done,<br/>gaps allowed| I[Completed<br/>workspace record]
    H -->|ProvisioningError| J[Failed]
    J -->|retry| F
    J -->|discard| K[Discarded<br/>M365 objects deleted]
```

Three ideas run through the whole design:

1. **One table decides per-type behaviour.** `domain/specs.py` (`SPECS`) holds
   the `WorkspaceTypeSpec` for each type: allowed values, defaults, which gates
   apply and which steps run. The policy engine, the planner, the runner and the
   UI all read from it.
2. **Policy is evaluated before anything is created.** `domain/policy.py` is a
   pure function of the request. A Blocking failure stops the request with no
   side effects.
3. **A missing control is a recorded gap, not a failure.** When a governance
   control can't be applied (no label mapped, template not published, an API
   that doesn't exist), the step is `Skipped`. A `ControlGap` is recorded and
   the run continues. The resulting workspace has the status `Policy Violation`
   until the gap is resolved. Only infrastructure failures fail the request.

---

## 2. Decision architecture

The table below lists every decision in the workflow, in the order it is made.

| # | Decision | Made in | Inputs | Outcomes |
|---|---|---|---|---|
| D1 | Which questions to ask | `buildSteps` in `components/workspace/live-create-flow.tsx` | the chosen `WorkspaceTypeSpec` | Division is skipped if locked. The PII/GDPR question is asked for every type. Deal code, secondary owner and justification are asked only if the spec requires them. Guest domains are asked only for Approved Domains. |
| D2 | Defaults | `apply_spec_defaults` in `domain/provisioning.py` | spec | Fills `template_id`, `external_sharing` and `sensitivity` when they are unset, and `division_code` when the type locks it. |
| D3 | Is the request allowed? | `evaluate` in `domain/policy.py` | request after defaults | `PolicyEvaluation`. `passed` means there are no failed **Blocking** findings. |
| D4 | Governed identity | `build_identity` in `domain/provisioning.py` → `derive_identity` in `domain/naming.py` | division, name, sensitivity | Display name, mail nickname, URL slug, site URL and access group names. It is `None` until all three inputs are present. |
| D5 | Initial status | `plan_request` in `domain/provisioning.py` | D3 + `spec.requires_approval` | `Policy Blocked`, `Awaiting Approval` or `Provisioning`. |
| D6 | Who may approve | `approve` in `services/workspace_service.py` | approver vs requester | Approves unless the approver is the requester (409). |
| D7 | Which steps run | `spec.steps`, copied onto the request at plan time | spec | The base sequence plus type variants (§7). |
| D8 | Gap or failure | `runner.run` in `services/runner.py` | the exception type a step raises | `ControlUnavailable` → step `Skipped` + gap, and the run continues. `ProvisioningError` or any other exception → step `Failed`, and the request is `Failed`. |
| D9 | Workspace status | `_materialise` in `services/workspace_service.py` | the gaps recorded | `Policy Violation` if there are any gaps, otherwise `Active`. |
| D10 | Who may retry or discard | `ProvisioningRequest.may_act_on` in `domain/models.py` | actor | Allowed for the requester, the approver, or either named owner. |

The front end re-runs D2–D4 live. On every answer the UI calls
`POST /workspaces/preview` (naming) and `POST /workspaces/policy-check`
(policy), and "Provision workspace" stays disabled until the evaluation passes.
The server repeats the same checks on submit, so the UI check is only a
convenience.

---

## 3. Workspace types

The five types are defined by `WorkspaceType` (`domain/enums.py`) and specified
in `SPECS` (`domain/specs.py`). The specs are served to the UI by
`GET /api/v1/catalog/workspace-types`.

| | SharePoint Site | Microsoft Team | External Collaboration | GADD Deal Site | Five Arrows Deal Site |
|---|---|---|---|---|---|
| Container | M365 group + site | M365 group + site + Team | M365 group + site | M365 group + site | M365 group + site |
| Default template | `tpl-document-hub` | `tpl-collaboration-team` | `tpl-external-collab` | `tpl-gadd-deal` | `tpl-five-arrows-deal` |
| Allowed sensitivity (default) | Internal, Confidential, Strictly Confidential (Internal) | Internal, Confidential (Internal) | **External Limited only** | Confidential, Strictly Confidential (Confidential) | Confidential, Strictly Confidential (Confidential) |
| Allowed external sharing (default) | Disabled, Approved Domains (Disabled) | Disabled, Approved Domains (Disabled) | Approved Domains only | Disabled, Approved Domains (Disabled) | Disabled, Approved Domains (Disabled) |
| Secondary owner required | Yes | Yes | Yes | Yes | Yes |
| **Approval required** | **No** | **No** | **Yes** | **Yes** | **Yes** |
| Deal code required | No | No | No | Yes | Yes |
| Justification required | No | No | Yes (Warning) | Yes (Warning) | Yes (Warning) |
| Locked division | — | — | — | `GA` | `FA` |
| Retention (years) | 7 | 7 | 7 | 10 | 10 |
| Certification interval (days) | 180 | 180 | 90 | 90 | 90 |
| Step set | base | team | external | deal | deal |

Notes:
- **"Any Guest" sharing** exists in the enum, but no type allows it.
- **External Limited** is reserved for External Collaboration: it is the only sensitivity that type allows, and no other type allows it. The `sensitivity-allowed` rule enforces both directions.
- **Communication sites:** `ContainerKind.COMMUNICATION_SITE` exists, but no type uses it, and the Graph provisioner refuses it.
- **Divisions** are hard-coded in `domain/divisions.py`: IT, GA, WM, FA, FIN, HR, COMP. A division contributes only the name prefix and, for deal types, the lock.
- **Where specs and divisions live:** both are in code today. The docstrings say both are meant to move to a SharePoint list.

### The questions the create flow asks

These are the questions, in order, built by `buildSteps` from the type's spec.

| # | Question | Asked for | Answers |
|---|---|---|---|
| 1 | What type of workspace are you setting up? | all | the five types |
| 2 | What should the workspace be called? | all | free text |
| 3 | Which division owns this workspace? | types without a locked division | divisions |
| 4 | What is the sensitivity classification? | all | the type's allowed sensitivities |
| 5 | **Will the workspace contain PII/GDPR information?** | all | **Yes · No · Do not know** |
| 6 | Which deal code? | deal types | free text |
| 7 | Who should be the secondary owner? | all (every type requires two owners) | directory users |
| 8 | Will external guests need access? | all | the type's allowed sharing |
| 9 | Which partner domains? | when sharing is Approved Domains | comma-separated domains |
| 10 | What is the business justification? | External Collaboration, deal types | free text |

**The PII/GDPR answer** (`PersonalData` in `domain/enums.py`, added 2026-10-05):
- **Where it goes.** It is sent as `personalData`, checked by the `personal-data-declared` rule, stored with the request, and copied onto the workspace (`workspaces.personal_data`, migration `0017`). The workspace API returns it as `personalData`.
- **What it changes today.** Nothing in provisioning, approval or labelling: it is recorded, not acted on.
- **Changing it later.** Manage Workspace shows the answer ("Not recorded" for older workspaces) and lets owners set or change it: `PUT /workspaces/{id}/personal-data`, audited as "recorded PII/GDPR answer" with the old and new value.
- **"Do not know"** is a valid answer that is kept for a privacy review to follow up. It is distinct from null, which means "created before the question existed".
- **Extending it.** To make a "Yes" answer drive behaviour, for example requiring approval or a stricter sensitivity, add a policy rule (§15.2) or condition an approval stage on it (§15.4).

### DMS Workspace (DMS Template, added 2026-10-07)

A sixth type, `DMS Workspace`, provisions like a SharePoint Site (group-backed, base steps, no approval) with template `tpl-dms`:

- **Libraries.** Project Documents and Published Documents. Both have the columns Assigned To and Approver (Person), Document Status, Effective Date, Review Date and Classification. The site script defines views for All Documents, Checked Out, Assigned to Me (`<UserID/>`), Pending Approval and Approved. Recently Viewed comes from activity.
- **Content types.** Project Proposal uses the document template `Project Proposal Template.docx`. Deal Document Set has three default documents (Deal Summary.docx, Due Diligence Checklist.xlsx and Investment Committee Deal Review.pptx) and shares its deal metadata with them. These are listed in the template's `manifest.json` (`contentTypes`), because site scripts can't create them. The `apply_template` step adds them straight after the site script (`app/providers/content_types.py`, Graph plus SharePoint REST): it activates Document Sets, creates the deal site columns, creates both content types with their Word template or default documents from the template's `files/`, enables content types on Project Documents and adds both, so they appear in its New menu. For sites created earlier: `python -m scripts.apply_content_types <site URL>`. The approval workflow and records still run in Polaris's Documents tab (`dms_items`), not on the SharePoint files.
- **In-Polaris demo library.** Manage Workspace has a Documents tab. The demo stores items in `dms_items` (migration 0019), and `app/services/dms_service.py` runs everything in code, not Power Automate:
  - **Approval:** Draft → submit → the approver approves or rejects. On approval, the document is published to Published Documents and its owner is notified in the app and by email.
  - **Records:** available in the records divisions (`RECORDS_DIVISIONS`, default HR). A record is locked. Workspace owners and `GOVERNANCE_ADMINS` can remove record status.
- **Templates in the tenant.** `tpl-dms` must be published to the tenant (`python -m scripts.publish_site_templates`) before real provisioning applies it. Until then, the `apply_template` step records a gap.

---

## 4. Policy checks

`RULES` in `domain/policy.py` is evaluated in full on every check, with no
short-circuit. Each rule returns `(passed, detail)`. The request is
**Policy Blocked** if any Blocking rule fails. Warnings and Info findings are
shown but never block.

| Rule id | Severity | Fails when |
|---|---|---|
| `name-present` | Blocking | The name is empty or shorter than 3 characters. |
| `division-valid` | Blocking | The division is missing, unknown, or differs from the type's locked division. |
| `sensitivity-allowed` | Blocking | The sensitivity is missing or not allowed for the type. |
| `personal-data-declared` | Blocking | "Will the workspace contain PII/GDPR information?" is unanswered. Yes, No and Do not know all pass. |
| `two-owners` | Blocking | The type requires two owners and either is missing. |
| `owners-distinct` | Blocking | The primary and secondary owner are the same person (case-insensitive). |
| `approver-separate` | Info | Never fails. It is advisory text only. |
| `external-boundary` | Blocking | The sharing value is not allowed for the type. |
| `sconf-internal-only` | Blocking | The request is Strictly Confidential with any sharing other than Disabled. |
| `guest-domains` | Blocking | Sharing is Approved Domains with no domains, or a domain has no `.` or starts with `.` or `@`. |
| `deal-code` | Blocking | The type requires a deal code and it is empty. It is **not** checked against any register. |
| `justification` | Warning | The type requires a justification and it is empty. |
| `retention` | Info | Never fails. |
| `certification` | Info | Never fails. |
| `audit` | Info | Never fails. |

**Which rules can actually fail for each type**

| Rule | SP Site | Team | External | GADD | Five Arrows |
|---|---|---|---|---|---|
| name, division, sensitivity, PII/GDPR declared, two owners, owners distinct, external boundary | ● | ● | ● | ● | ● |
| division locked to a value | | | | GA | FA |
| `sconf-internal-only` | ● | — (SCONF not allowed) | — | ● | ● |
| `guest-domains` | if Approved Domains | if Approved Domains | always | if Approved Domains | if Approved Domains |
| `deal-code` | | | | ● | ● |
| `justification` (warning) | | | ● | ● | ● |

**Not checked by policy today:**
- name uniqueness, which is only checked during the `reserve_name` step;
- whether the owners exist in the directory, which is only checked during `create_container`;
- whether `template_id` matches the type;
- banned words or other naming rules beyond the division and sensitivity segments.

The verdict is frozen when the request is saved: `policy_evaluations` is
inserted once per request. The ruleset version is derived from the rule count
(`RULESET_VERSION` in `db/repositories.py`).

The Administration → **Policies** page (`components/administration/policies-page.tsx`)
is a static mock. Its six rules (POL-001 … POL-006) are not the engine's
rules, and its switches do nothing.

---

## 5. Approvals

**When approval is needed.** This is decided per type, by
`spec.requires_approval` only:

| Type | Approval |
|---|---|
| SharePoint Site | Auto-approved, provisions immediately |
| Microsoft Team | Auto-approved, provisions immediately |
| External Collaboration | One approval |
| GADD Deal Site | One approval |
| Five Arrows Deal Site | One approval |

Sensitivity and sharing don't affect approval. A Strictly Confidential
SharePoint Site with approved guest domains is still auto-approved.

**How it works today**

- **Approve:** `POST /api/v1/requests/{id}/approve`, body `{ decidedBy, comment? }`.
  - The request must be `Awaiting Approval`, and the approver must not be the requester; otherwise the call returns 409.
  - On success, `approver` is set, the request moves to `Provisioning`, the decision is audited, and the run starts.
- **Reject:** `POST /api/v1/requests/{id}/reject`.
  - Sets `Rejected` and stores the comment as the error.
  - Has **no** segregation-of-duties check.
- **Who can approve:** there is no routing and no role check.
  - Any caller other than the requester can approve.
  - `decidedBy` in the body overrides the caller's identity.
- **Notifications:** none. Pending approvals appear only in the dashboard's "Secondary ownership approvals" count and its pending actions list, and that list isn't filtered by user.
- **Expiry:** approvals never expire.
- **In the UI:** after submit, the create flow offers "Approve as {secondary owner} (demo)", which calls the real endpoint. The flow doesn't poll while it is awaiting approval.

**Already in the schema, but not used.** The `approvals` table
(`0001_initial_schema.py`) is defined, but no code writes to it. Its columns are
`required_role`, `decided_by`, `decision`, `comment`, `requested_at`,
`decided_at` and `step_number`. It is the natural home for multi-stage approval
(see §15.4).

---

## 6. Request lifecycle (state machine)

```mermaid
stateDiagram-v2
    [*] --> PolicyBlocked: Blocking finding
    [*] --> AwaitingApproval: requires_approval
    [*] --> Provisioning: otherwise
    AwaitingApproval --> Provisioning: approve (approver ≠ requester)
    AwaitingApproval --> Rejected: reject
    Provisioning --> Completed: all steps done (gaps allowed)
    Provisioning --> Failed: ProvisioningError / unexpected error
    Provisioning --> Failed: no update for 20 min (reconcile_interrupted)
    Failed --> Provisioning: retry (may_act_on)
    Failed --> Discarded: discard (may_act_on)
    PolicyBlocked --> [*]
    Rejected --> [*]
    Completed --> [*]
    Discarded --> [*]
```

The states are `RequestStatus` in `domain/enums.py`.

- `Draft` exists but is never assigned.
- `Policy Blocked` has no exit; the user submits a new request.
- **Retry** resets every step that didn't succeed, including skipped steps, so gaps are attempted again. It resumes from the Microsoft 365 ids recorded in `request.provisioned`.
- **Discard** deletes the M365 group (its site and Team go with it) and both access security groups. The deletion is a 30-day soft delete. Labels, template changes and the site permission grant are not undone separately.
- **Interrupted runs:** `reconcile_interrupted` runs every 5 minutes, either from the uvicorn lifespan or as an Azure Functions timer. It marks a `Provisioning` request as `Failed` when it has not been updated for 20 minutes.

---

## 7. Provisioning steps

The steps are defined in `domain/specs.py` (`_BASE_STEPS` plus variants via
`_insert_before`). `runner._dispatch` maps each step to a method of the
`WorkspaceProvisioner` protocol (`providers/base.py`). There are two
implementations:

- **`GraphProvisioner`** (`providers/graph.py`) talks to the real tenant. It is used when `GRAPH_ENABLED` is on and the credentials are present.
- **`MockProvisioner`** (`providers/mock.py`) is deterministic, and every control "succeeds".

| # | Key | Types | What the Graph provisioner does | Becomes a gap when |
|---|---|---|---|---|
| 1 | `reserve_name` | all | Looks up the `mailNickname` and fails if a group already exists. | — (a clash fails the request) |
| 2 | `create_container` | all | `POST /groups` (Unified, Private). Owners bound from the primary and secondary owner. The request id is recorded in the description so a retry can adopt the group. | — |
| 2a | `enable_team` | Team | `PUT /groups/{id}/team` | — |
| 3 | `grant_site_access` | all | Waits for the group site, then grants the app `Sites.Selected` (`write`) on it. | — (401/403 fails, with a PnP remedy) |
| 4 | `apply_label` | all | Applies the sensitivity label (§9). | No GUID is mapped, both label routes are unavailable, or retries are exhausted. |
| 5 | `provision_access_group` | all | Creates the `sg-{name}-Owners` and `sg-{name}-Members` security groups. | — |
| 6 | `assign_owners` | all | Adds the owners to `sg-…-Owners`. | — |
| 7 | `apply_template` | all | Runs the site design and creates the manifest folders (§8). | The template is missing or not published, REST isn't configured, or an action fails. |
| 7a | `configure_guest_access` | External | **Always a gap**: per-site domain restriction isn't implemented. | always |
| 7b | `register_deal` | GADD, FA | Returns a message only; there is **no deal register**. | — |
| 7c | `apply_ethical_wall` | GADD, FA | **Always a gap**: information barriers aren't implemented. | always |
| 8 | `bind_policies` | all | Binds the retention label to the Documents library (§10). | No label is mapped, the label isn't published, the duration doesn't match, or the read-back differs. |
| 9 | `schedule_certification` | all | Records state in Polaris only; the due date is `certification_interval_days` from now. | — |

**How each step set extends the base.** Each variant keeps the base order and
inserts its own steps:
- **team** inserts `enable_team` before `grant_site_access`;
- **external** inserts `configure_guest_access` before `bind_policies`;
- **deal** inserts `register_deal` and `apply_ethical_wall` before `bind_policies`.

**How steps run** (`services/runner.py`):
- Steps run sequentially, and only `Pending` steps run, so a retry resumes where the last run stopped.
- `request.provisioned` (group, site, team and access-group ids) is saved after every step.
- There is no automatic rollback.
- Run-level retries never happen. The `retryable` flag on `ProvisioningError` is only logged.
- Call-level retries do happen:
  - Graph retries 429 and 5xx, 4 attempts.
  - SharePoint REST retries 5 attempts.
  - Several steps have their own wait loops (§14 lists the durations).

**Durability:** a run is an `asyncio` task in the web process. If the process
restarts mid-run, the request is later marked `Failed` by the reconcile timer,
and the user can retry it.

---

## 8. Templates

There are five site templates in `services/api/app/site_templates/<id>/`. Each
is a `manifest.json` plus a `site-script.json`, version 2, mapped one-to-one to
a type.

| Template | Type | Lists / libraries | Folders |
|---|---|---|---|
| `tpl-document-hub` | SharePoint Site | Documents, Policies and Procedures | Working / Published / Archive |
| `tpl-collaboration-team` | Microsoft Team | Actions, Decisions | Meetings / Projects / Shared |
| `tpl-external-collab` | External Collaboration | Shared with Partners, Received from Partners | Outbound / Inbound |
| `tpl-gadd-deal` | GADD Deal Site | Data Room, Deal Team, Key Dates | 01 Pitch … 05 Closing |
| `tpl-five-arrows-deal` | Five Arrows Deal Site | IC Approvals, Portfolio Reporting | 01 Origination … 05 Portfolio Monitoring |

- **Choosing a template.** The user never picks one: `template_id` defaults to the spec's `default_template_id`. `resolve` (`domain/site_templates.py`) looks for an exact id first, then the id with any legacy `-vN` suffix stripped, then the first template for the type.
- **Applying a template.** SharePoint applies it as a site design, called through `SiteScriptUtility` REST, app-only with a certificate. It is not PnP. Polaris waits for the task to finish, checks the run status, then creates the folders.
  - The applied version must match the published version; otherwise the step records a gap.
- **Publishing.** Templates are published offline with `python -m scripts.publish_site_templates`, which restricts visibility to `SITE_TEMPLATE_VIEWERS`.
- **Admin page.** Administration → Templates is read-only (`GET /catalog/templates`).
- **What templates don't set:** pages, permissions, theme or branding, or hub association.

The full design, options and verification are in [site-templates.md](site-templates.md).

---

## 9. Sensitivity labels

- **Which label.** The label follows the request's `sensitivity`: Internal, Confidential or Strictly Confidential.
- **The label's GUID.** It comes from `PURVIEW_LABEL_GUIDS`, or from the `sensitivity_labels` table edited via `PUT /admin/labels/{name}` (mounted only with `ADMIN_TOKEN`). The environment variable wins. Changes apply live.
- **No mapping is a gap**, and the gap's remedy names the `Get-Label` command.
- **Name suffix.** The sensitivity also sets the governed name suffix: `INT`, `CONF`, `SCONF` or `EXT` (External Limited).
- **External Limited** is a tenant container label already stored in the `sensitivity_labels` table by migration `0004`, so External Collaboration sites are labelled with no extra configuration.

Order of attempts (`apply_label` in `providers/graph.py`):

1. **Site first.** `providers/site_labels.py` patches `SensitivityLabel2` on the site through `SPO.Tenant/sites`, then reads it back. This endpoint is undocumented. The group inherits the label in about 30 seconds.
2. **Exchange fallback.** `providers/exchange_labels.py` runs `Set-UnifiedGroup -SensitivityLabelId` through app-only Exchange Online PowerShell (`pwsh`), then reads the label back. Graph `assignedLabels` can't be used because it rejects app-only tokens.
3. **Retries, then a gap.** There are 3 attempts, 30 s × attempt apart. If all fail, the step records a gap; the request does not fail.

**Error classes.** These are classified in `exchange_labels.py`:
- An auth problem, a label the tenant rejects as invalid, or a missing `pwsh` is a gap straight away.
- A group that Exchange can't see yet, a timeout, or a mismatched read-back is retryable.

---

## 10. Retention labels

- **Which label.** It is chosen by workspace type from `RETENTION_LABELS` (`"Workspace Type=label name"` pairs). Types never borrow another type's label, and an unmapped type is a gap.
- **Applying it.** `bind_policies` (`providers/retention.py`) uses SharePoint REST (`SPPolicyStoreProxy`) with the certificate:
  1. **Published?** Checks that the label is published to the site. If not, it is a gap: propagation can take up to 7 days.
  2. **Duration.** Checks that the label's duration matches `spec.retention_years` (7 or 10). A mismatch is a gap.
  3. **Bind.** Sets it as the default label of the **Documents** library (`syncToItems`, no block-delete or block-edit).
  4. **Read back.** Reads the label back; a mismatch is a gap.
- **Failure that isn't a gap.** Other SharePoint REST errors fail the request.
- **Mislabelled in two places:**
  - The policy rule says retention is "inherited from the division". It is actually keyed by type.
  - The step label says "retention **and audit** policies", but no audit policy is bound.

---

## 11. Naming and identity

`domain/naming.py`:

| Output | Rule | Example |
|---|---|---|
| Display name | `{DIV}-{SanitizedName}-{SENS}`, non-alphanumerics stripped, ≤ 120 chars | `GA-MytestSPsite-CONF`; External Collaboration: `GA-PartnerPortal-EXT` |
| Mail nickname | lowercase, hyphens removed, ≤ 60 chars | `gamytestspsiteconf` |
| Site URL | `{SHAREPOINT_HOST}/sites/{lowercase display name}` (Graph's `webUrl` wins after creation) | `…/sites/ga-mytestspsite-conf` |
| Access groups | `sg-{display}-Owners`, `sg-{display}-Members` | `sg-GA-MytestSPsite-CONF-Owners` |

---

## 12. Other processes in the creation workflow

- **Workspace record.** `_materialise` creates `ws-…` with:
  - owners = (primary, secondary);
  - the PII/GDPR answer (`personal_data`);
  - the M365 ids;
  - the template and deal code;
  - `certification_due`;
  - the control gaps;
  - status `Policy Violation` if there are gaps, otherwise `Active`.

  It also starts an `ArchiveRecord` (state Active) and leaves last activity unset.
- **Audit.** Every lifecycle event is written with `correlation_id = request.id`:
  - submitted, approved, rejected;
  - retried, discarded, failed to discard;
  - created workspace;
  - one entry per control not applied;
  - failed;
  - interrupted.

  Individual steps are not audited. Read the trail with `GET /audit?correlationId=`.
- **Closing a gap.** `POST /workspaces/{id}/control-gaps/{stepKey}/resolve` (owners only) records that the control was applied by hand. Once no gaps remain, the workspace returns to `Active`. The tenant is not re-checked.
- **Certification.** The first due date is set at creation. Recertification is handled by the governance pages.
- **Last activity.** Filled later by `activity_service.refresh_activity`, not at creation.
- **Notifications.** None are sent for creation: not on submit, approval, completion or failure. The mail and notification services currently serve restores only.

---

## 13. Interfaces

**API** (`/api/v1`, all behind the optional `X-API-Key`; the caller is `X-Polaris-User`)

| Method | Path | Purpose |
|---|---|---|
| GET | `/catalog/workspace-types` | Specs for the UI |
| GET | `/divisions`, `/users` | Choices for the create flow |
| POST | `/workspaces/preview` | Governed name, URL and group names (no side effects) |
| POST | `/workspaces/policy-check` | Policy evaluation (no side effects) |
| POST | `/workspaces` | Submit; returns 202 and `Location: /requests/{id}` |
| GET | `/requests`, `/requests/{id}` | List and poll |
| POST | `/requests/{id}/approve`, `/reject` | Decision |
| POST | `/requests/{id}/retry`, `/discard` | Recovery of a failed request |
| POST | `/workspaces/{id}/control-gaps/{stepKey}/resolve` | Close a gap |

**Front end**
- Modern: `components/workspace/live-create-flow.tsx` with `live-summary-panel.tsx`.
- Classic: `components/classic/workspace/live-create-flow.tsx`. It has **no Retry or Discard** after a failure.
- Without an API configured, creation is refused rather than simulated (`create-flow.tsx`).
- The request body is `WorkspaceRequestBody` (`lib/api/types.ts`): every field is optional except `workspaceType`, so a partial request can be previewed.

**Configuration** (names only; see `config.py`)
- Provisioning on/off: `GRAPH_ENABLED`, `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`.
- SharePoint certificate: `SHAREPOINT_HOST`, `SHAREPOINT_CERT_*`, `SHAREPOINT_KEY_*`.
- Labels and retention: `PURVIEW_LABEL_GUIDS`, `RETENTION_LABELS`, `EXCHANGE_ORGANIZATION`.
- Templates and site access: `SITE_TEMPLATE_VIEWERS`, `SITE_PERMISSION_ROLE`.
- Durable storage: `DATABASE_URL`. Without it, requests live in memory.
- Admin routes: `ADMIN_TOKEN`.

---

## 14. Known gaps and inconsistencies

These came up while documenting. Each one is a fact about the current code, and
they are candidates for the backlog.

**Security and control**
1. **No validated identity.** The caller is whatever `X-Polaris-User` says, and it falls back to a seed user when the header is absent.
2. **`decidedBy` overrides the caller** on approve and reject, so the requester ≠ approver check can be bypassed by naming someone else.
3. **Reject has no segregation-of-duties check.**
4. **No approver routing, role, notification or expiry.** The `approvals` table is never written.
5. **Approval depends only on type**, not on sensitivity or sharing. A Strictly Confidential SharePoint Site is auto-approved.

**Controls that don't apply in a real tenant**

6. `configure_guest_access` and `apply_ethical_wall` **always** produce gaps in Graph, so every External Collaboration and deal workspace starts as `Policy Violation`. The mock reports them as succeeded.
7. `register_deal` is a stub; deal codes are never validated.
8. The `sg-…-Members` group is created but never populated, and neither access group is linked to the site, group or team.
9. Group visibility is hard-coded to `Private`.

**Data and consistency**

10. The Postgres workspace insert hard-codes `retention_years = 7` and `guest_domains = []`, even for 10-year deal types.
11. `_TERMINAL_REQUEST_STATUSES` includes `Failed`, which can be retried, and omits `Discarded`.
12. `Draft` is never used, and `idempotency_key` is never written.
13. Retention REST errors other than "label not found" fail the request instead of recording a gap.

**Operations**

14. Runs are in-process `asyncio` tasks. A restart leaves the request `Failed` after 20 minutes.
15. Nothing notifies the requester or owners of the outcome.
16. Name uniqueness is checked only at `reserve_name`, after approval.

**User interface**

17. The Policies admin page is a mock that doesn't reflect the engine.
18. The Classic theme (the default) has no Retry or Discard.
19. Unused in the create flow:
    - `rejectRequest`, which no screen calls;
    - the spec's `requiresApproval` and default fields.

---

## 15. Extending the creation workflow

The workflow was built to be extended through a small number of seams. Each
recipe below lists every file to touch.

### 15.1 Add a workspace type

1. Add the value to `WorkspaceType` (`domain/enums.py`) and the TypeScript union in `lib/api/types.ts`.
2. Add a `WorkspaceTypeSpec` to `SPECS` (`domain/specs.py`). Choose:
   - the container kind;
   - allowed and default sensitivity and sharing;
   - the `requires_*` gates;
   - a locked division;
   - retention years and the certification interval;
   - the step set.
3. Add a template folder under `site_templates/` with `workspaceTypes` naming the type, then publish it.
4. Map its retention label in `RETENTION_LABELS`.
5. Optionally add an icon or mark in `WorkspaceTypeMark` on the front end.
6. Tests:
   - `test_site_templates.py::test_every_workspace_type_has_a_template` must pass;
   - add a planning case in `test_provisioning.py`.

The create flow needs no change, because it builds its questions from the spec.

### 15.2 Add a policy rule

1. Write `_rule_x(req, spec) -> tuple[bool, str]` in `domain/policy.py`. It must stay pure: no I/O.
2. Append a `PolicyRule(id, title, severity, fn)` to `RULES`. Blocking rules stop submission; Warning and Info rules are shown only.
3. If the rule needs a new per-type setting, add the field to `WorkspaceTypeSpec`, read it in the rule, and expose it through `WorkspaceTypeOut` if the UI needs it.
4. If the rule needs a new answer from the user, add the field to `WorkspaceRequestInput`, `WorkspaceRequestBody` (both API and TS), and a step in `buildSteps`.
5. Add tests in `test_policy.py`.

The UI shows the new finding automatically. Note that `RULESET_VERSION`
changes with the rule count.

A rule that needs live data (a directory lookup, a deal register, a name
uniqueness check) doesn't fit the pure engine. Do one of the following:
- evaluate it in a service before `plan_request`, passing the result in;
- or make it a provisioning step that fails early (as `reserve_name` does).

### 15.3 Add a provisioning step

1. Add a method to the `WorkspaceProvisioner` protocol (`providers/base.py`) and implement it in both `GraphProvisioner` and `MockProvisioner`.
2. Add a `case` to `runner._dispatch`.
3. Add a `StepTemplate(key, label)`:
   - to `_BASE_STEPS` (every type), or
   - to a variant via `_insert_before` (some types).

   Order matters. Anything that needs the site must come after `grant_site_access`.
4. Decide its failure semantics:
   - Raise `ControlUnavailable(message, remedy)` for "governance control couldn't be applied". This is recorded as a gap, and the workspace becomes `Policy Violation`.
   - Raise `ProvisioningError` for "the workspace can't be created correctly". This fails the request, and the user can retry it.
5. Make it **idempotent**. It will be re-run on retry, and skipped steps are retried too. Persist any new M365 id in `PROVISIONED_FIELDS` and `ProvisioningContext` so retry and discard can find it.
6. If it creates something deletable, extend `GraphProvisioner.discard`.
7. Add tests:
   - `test_site_access.py::test_the_runner_can_dispatch_every_declared_step` covers dispatch;
   - a gap or failure test in `test_control_gaps.py`.

### 15.4 Add or change approval stages

Today there is one gate, a boolean on the spec. The pieces already present for
multi-stage approval are:
- the `approvals` table, with `step_number` and `required_role`;
- `DecisionBody`;
- the `Awaiting Approval` status.

A suggested shape:

1. Replace `requires_approval: bool` with an `approval_stages` tuple on the spec. Each stage needs a required role, for example `secondary_owner`, `division_governance` or `compliance`. Optionally add conditions, for example "only when sensitivity is Strictly Confidential" or "only when sharing ≠ Disabled".
2. Have `plan_request` write one `approvals` row per stage that applies.
3. Change `approve` so that:
   - it records the decision on the current stage;
   - it checks the approver holds the stage's role;
   - it moves to `Provisioning` only when every stage is approved.
4. Resolve the approver from the validated identity, not from `decidedBy`. This depends on gap 1 in §14.
5. Add notification kinds for "approval needed" and "request decided", reusing `notification_service` and the mail provider.

### 15.5 Change templates, labels or retention

- **A template:** edit `site_templates/<id>/`, bump `version`, and run the publish script. Until it is published, new sites record a gap.
- **A sensitivity label:** map the GUID with `PURVIEW_LABEL_GUIDS` or `PUT /admin/labels/{name}`. No deploy is needed.
- **A retention label:** set `RETENTION_LABELS`. The label's duration must equal `retention_years` for the type, or the step records a gap.

### 15.6 Where the workflow is expected to go

These are stated as intentions in the code's own docstrings. They are listed
here so extensions don't fight them.

- **Configuration as data.** `SPECS` and divisions move to SharePoint lists (or the database). Keep new per-type settings on `WorkspaceTypeSpec` so they can move with it.
- **Durable orchestration.** The runner is meant to be lifted into Durable Functions or Temporal. Keep steps idempotent and their state in `request.provisioned`, so the move doesn't change step code.
- **Real identity.** Entra token validation replaces `X-Polaris-User`. Do not add new trust in that header.

---

## 16. Code map

| Concern | File |
|---|---|
| Type specs, step sets | `services/api/app/domain/specs.py` |
| Policy engine | `services/api/app/domain/policy.py` |
| Planning, defaults, identity | `services/api/app/domain/provisioning.py`, `domain/naming.py`, `domain/divisions.py` |
| Request, step, gap models | `services/api/app/domain/models.py`, `domain/enums.py` |
| Submit / approve / reject / retry / discard / reconcile | `services/api/app/services/workspace_service.py` |
| Step execution | `services/api/app/services/runner.py` |
| Provisioner protocol | `services/api/app/providers/base.py` |
| Microsoft 365 implementation | `services/api/app/providers/graph.py`, `site_labels.py`, `exchange_labels.py`, `retention.py`, `site_templates.py` |
| Simulated implementation | `services/api/app/providers/mock.py` |
| Templates | `services/api/app/site_templates/`, `domain/site_templates.py`, `scripts/publish_site_templates.py` |
| Routes | `services/api/app/api/routes/workspaces.py`, `requests.py`, `catalog.py`, `admin_labels.py` |
| Persistence | `services/api/app/store/memory.py`, `db/repositories.py`, `alembic/versions/0001_initial_schema.py`, `0012_request_provisioned_ids.py` |
| Create flow (UI) | `components/workspace/live-create-flow.tsx`, `live-summary-panel.tsx`, `create-flow.tsx` |
| Tests | `services/api/tests/test_provisioning.py`, `test_policy.py`, `test_control_gaps.py`, `test_retry_discard.py`, `test_site_access.py`, `test_site_templates.py`, `test_retention.py`, `test_site_labels.py`, `test_exchange_labels.py` |
