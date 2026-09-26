# Polaris development log

A running record of **why** the code changed and **what was done** to the
tenant, the repository and the deployments, kept so anyone picking the project
up can see the reasoning, not just the diff.

- **Decisions** — one entry per meaningful change: what, why, alternatives
  rejected, and follow-ups. Newest first.
- **Audit log** — every working session, newest first: each action taken,
  including changes to Azure / Microsoft 365 resources, permissions granted,
  deployments and commits, and anything tried that failed.

Architectural decisions with lasting consequences also get a record in
[`docs/decisions/`](decisions/); this log links to them rather than repeating
them.

Conventions: dates are UTC (`YYYY-MM-DD`). Secrets are never written here —
name the setting or file that holds one, never its value. Resource names and
IDs that are not secrets are recorded so they can be found again.

Testing 3
---

## Decisions

### 2026-09-26 · SharePoint REST certificate on the deployed API; one retry on 401

**What.**
- The deployed API (`func-polapi-perrm346wmhua`) now has the app
  certificate as app settings `SHAREPOINT_CERT_PEM` and `SHAREPOINT_KEY_PEM`
  (base64 of the PEM files in `services/api/.secrets/exchange/`). Scans and
  SharePoint group editing work there.
- Locally, `SHAREPOINT_CERT_PATH` and `SHAREPOINT_KEY_PATH` in
  `services/api/.env` already pointed at the files. `infra/deploy.sh` sets
  the same two settings from them on every deploy, so they won't be lost.
- `SharePointRest.call` retries a 401 once with a fresh token.

**Why the retry.** Right after the permission was granted, identical calls
alternated between 200 and 401 for several minutes: SharePoint's front ends
pick up a grant at different times. A single retry stops that stray 401
from failing a whole scan. A persistent 401 still fails.

**Rejected:** a Key Vault reference for the key. That would be better at
rest, but the API has no Key Vault today. The existing secrets
(`AZURE_CLIENT_SECRET` and others) are app settings too, so this follows
them. Worth moving all of them together later.

### 2026-09-26 · Group members and unique-permission scans in Manage Workspace

**What.** Two additions to **Manage Workspace**:
- **Group members.** Every group in "People and groups", and every group in
  a scan, opens a dialog showing who is in it. Where allowed, you can add
  and remove members there.
- **Unique permissions.** A scan finds the libraries, folders and files
  that break inheritance. The workspace list gains a filter (All / Unique
  perms / Not scanned), a "Scan all" button and an "N unique" badge per
  workspace. The detail pane shows a compact tree with a side sheet per item:
  - what differs from the scope it would otherwise inherit from (added,
    removed, changed role);
  - everyone with access there.

The group dialog also appears in Recertify & Renew, through the shared access
panel.

**API routes:**
- `GET`, `POST` and `DELETE /workspaces/{id}/groups/{ref}[/members[/{memberId}]]`;
- `GET` and `POST /permission-scans`;
- `GET` and `POST /workspaces/{id}/permission-scan`.

**Code:**
- domain: `app/domain/{group_members,permission_scan}.py`;
- providers: `app/providers/{sharepoint_rest,sharepoint_permissions,demo_permissions}.py`;
- services: `app/services/{group_service,permission_scan_service}.py`;
- routes: `app/api/routes/permissions.py`;
- migration `0010_permission_scans`;
- UI: `components/workspace/{group-members-dialog,unique-permissions,principal-picker}.tsx`
  and `components/ui/dialog.tsx`.

**Why SharePoint REST, and a certificate.**
- Checked on the tenant: Graph's driveItem permissions return the full set
  on every item and never set `inheritedFrom`, so Graph can't tell which
  items break inheritance.
- Graph also has no API for SharePoint group membership.
- SharePoint REST has both: `HasUniqueRoleAssignments` comes back with each
  item in a paged `items` query (one call per 5,000 items), and there are
  `roleassignments` and `sitegroups`.
- SharePoint refuses app-only tokens from client secrets. The API signs a
  client assertion with the certificate already on its app registration
  (from the Exchange setup; its key is in `.secrets/exchange/`), and needs
  the **SharePoint** `Sites.FullControl.All` permission
  (`infra/setup-sharepoint-rest.sh`). Graph's permission of the same name
  doesn't cover REST.
- Without the certificate:
  - on seed data, demo stand-ins run;
  - against the real tenant, the features answer 503 and say what's missing.

**Rules for editing groups:**
- *SharePoint groups* belong to one site, so the workspace's owners edit
  them. The workspace's own Microsoft 365 group appears inside them as a
  claim. That claim is locked: removing it would cut off every owner or
  member at once, and people are managed in People and groups instead.
- *Entra groups* are tenant-wide. Adding someone would give them everything
  the group can reach, which would let a workspace owner widen their own
  access elsewhere. So they're editable only when:
  - the caller owns the group in Entra ID, or
  - it's this workspace's own `sg-<workspace>-…` group.

  Otherwise the dialog shows the members and says who manages the group.
  Dynamic, on-premises-synced and mail-enabled security groups are never
  editable here.
- An Entra group must appear in the workspace's access or its latest scan.
  Otherwise any workspace owner could address any group in the tenant.
- No guests where external sharing is disabled. Microsoft 365 groups take
  people only. Every change is audited.

**How scans work:**
- They run in the background, two workspaces at a time for "Scan all", and
  are stored as the latest per workspace.
- A scan still "running" after 30 minutes reads as interrupted.
- Up to 500 unique items are detailed, shallowest first, and the count stays
  exact.
- Each item is compared with its nearest unique ancestor, else the library,
  else the site.
- "Limited Access" bindings are ignored: SharePoint adds them to parents
  automatically, and they grant nothing on their own.

**Rejected:**
- *Graph-only scan:* can't tell unique from inherited, and needs one call
  per item.
- *Letting workspace owners edit any Entra group that grants access:* a
  privilege escalation, as above. None of the tenant's `sg-*` groups have
  Entra owners (checked), so only Polaris' own groups and groups the caller
  owns are editable. Can be relaxed if an administrator role is added.
- *Full folder tree:* too cluttered. Only the paths leading to unique items
  are shown, collapsed for large results.

**Follow-ups:**
- run `infra/setup-sharepoint-rest.sh` (Global Admin);
- confirm on the tenant that `POST web/sitegroups(id)/users` with a claim
  login works as written;
- deploy (`alembic upgrade head` creates `permission_scans`);
- a scheduled "scan all" if you want the filter kept fresh.

### 2026-09-26 · Live workspace access: add and revoke people and groups

**What.** Owners can now see who has access to a workspace, add people and
groups from a searchable dropdown, and revoke access, in **Manage Workspace**
and **Recertify & Renew**. Changes go straight to Microsoft 365.
- API:
  - `GET /workspaces/{id}/access` and `GET /directory/principals?q=`;
  - `POST /workspaces/{id}/access` `{principalId, kind, role}`;
  - `DELETE /workspaces/{id}/access/{principalId}`.
- Code:
  - rules in `app/domain/workspace_access.py`;
  - Graph and in-memory providers in `app/providers/workspace_access.py`;
  - `app/services/access_service.py` and `app/api/routes/access.py`;
  - UI: `components/workspace/workspace-access-panel.tsx`.

**How access is modelled.** A workspace is a group-connected site:
- **People** become owners or members of its Microsoft 365 group. That's
  what SharePoint honours for a group site, and it keeps Teams and Planner
  consistent.
- **Groups** get **Edit** or **Read** as a Graph permission on the document
  library root (`/drives/{id}/root/invite` with the group's `objectId`,
  `requireSignIn`, no email). Microsoft 365 groups can't contain other
  groups, so a group can't be an owner or member.

**Rules, enforced server-side before Graph is called:**
- only owners (primary or secondary) change access;
- POL-003: Confidential and above keep ≥2 owners, everything else ≥1;
- no guests on a workspace whose external sharing is disabled;
- no duplicate grants (revoke first to change a role);
- no changes when Microsoft 365 couldn't be read (the snapshot falls back
  to Polaris's record, marked not live).

A grant or revoke also updates `Workspace.owners`/`members` (which decides
who may manage) and writes an audit event.

**Not revocable here:**
- SharePoint's own site groups: shown, and managed in SharePoint;
- the workspace's **own Microsoft 365 group**, which appears on the library
  root as the "<name> Owners" claim. Found on the tenant: before it was
  excluded, the snapshot offered it as a revocable group, and revoking it
  would have locked every owner out of the library.

**Recertify & Renew.** A site is matched to a workspace by site URL. Matched
sites get the live panel; others keep the staged-removal preview.

**Rejected:**
- *Using the `sg-<name>-Owners/-Members` security groups:* they aren't
  wired to site permissions, so changing them wouldn't change access.
- *Staging revocations until "Submit review":* the review submission doesn't
  exist yet, and staged-but-never-applied removals would give a false sense
  of remediation.
- *Adding groups to site groups through SharePoint REST:* it needs a
  SharePoint-scoped token (certificate). The Graph permission works with
  the API's existing app-only secret.

**Permissions.** No new ones. The API app already has Graph
`Group.ReadWrite.All`, `User.Read.All` and `Sites.FullControl.All`. Reads
need Graph credentials; writes also need `GRAPH_ENABLED`.

**Follow-ups:**
- deploy the API so the Azure-hosted instance serves the new routes;
- extend to per-folder access if owners ask for it.

### 2026-09-26 · Multiplex migration P3: SharePoint Migration API writer (content only, security first)

**What.** A second SharePoint writer: bulk import through the Migration API,
for throughput and timestamp fidelity.
- `adapters/sharepoint/migration_api/`:
  - `package.py`: the manifest XML, files only;
  - `crypto.py`: AES-256-CBC;
  - `storage.py`: SAS blob upload with a snapshot, and the legacy queue;
  - `client.py`: REST provision, create job, progress, targets;
  - `writer.py`: import per batch.
- Chosen per job: `options.sharepointWriter` is auto (the Migration API at
  500 files or 2 GiB), graph, or migrationApi. It becomes the plan's commit
  protocol and is part of the plan hash.
- The API accepts `sharepointWriter`; the UI shows a "Transfer method"
  select for workspace destinations. `cryptography` was added to the
  engine's requirements.

**Why this shape.** A research subagent checked Microsoft Learn's Migration
API and content-migration schema pages. They **don't document** that an
imported item gets its role assignments atomically. The package's
permission semantics are also mostly undocumented: `ObjectType` values,
built-in role IDs, and the Entra group login format. So:
- **Packages carry no role assignments.**
- **Files land only where permissions are already right.** Inheriting files
  go into their final folder; unique ones go into the no-grant staging
  folder, then get REST permissions and move, as in P2.

That keeps "no exposure window" without trusting undocumented behaviour.

**Documented requirements it follows:**
- SharePoint-provided containers with **mandatory** encryption, using their
  key;
- a unique IV per blob, including the manifests;
- **a snapshot on every blob**;
- the mandatory `SourceType`;
- polling `GetMigrationJobProgress`, since the queue is being deprecated.

**Idempotency:**
- File IDs are UUID5 of the idempotency key, so a re-import replaces the
  file (the documented resubmission behaviour).
- Pending markers before a job is created let a retry after a crash
  confirm what landed instead of re-importing.

**Still to confirm on the tenant** (design §9.5):
- the REST form and response of `ProvisionMigrationContainers`;
- `UserGroup.xml` versus `UserGroupMap.xml` (both are written);
- `FileValue` naming the blob;
- whether a File needs a companion ListItem;
- managed-identity app-only acceptance.

**Alternatives rejected.**
- Role assignments in the package: atomicity is undocumented.
- Our own storage containers: that needs a storage account and SAS
  generation. SharePoint-provided containers need neither.
- The legacy queue: its deprecation is announced.

### 2026-09-26 · A share root without permissions uses Azure Files' documented default

**Symptom.** `mx_enumerate_activity` failed with
`KeyError: 'x-ms-file-permission-key'` when a job migrated a whole share
(source path empty).

**Cause, reproduced against `polmigsrcqhcnxibi/hr-share`.** A share root that
nobody has set permissions on returns no `x-ms-file-permission-key` from Get
Directory Properties. Subdirectories and files do return one. The reader
assumed every directory has a key. A second bug: the service names the file
ID header `x-ms-file-id`, not `x-ms-file-file-id`.

**Fix.**
- `adapters/azure_files/reader.py`: when the job's root is the share root and
  reports no key, use `DEFAULT_ROOT_SDDL`: the root ACL Microsoft Learn
  documents for Azure Files ("Configure directory and file-level
  permissions", checked 2026-09-26). The owner and group are Administrators
  and SYSTEM, which the doc doesn't state; Azure Files' Administrators group
  is always empty.
- The item is marked, and the compiler reports it as
  `SEC_DEFAULT_ROOT_PERMISSIONS` (info). Any other directory without a key
  still fails, loudly.
- `rest.py`: reads `x-ms-file-id`, and tolerates a missing key on the root.
- The fake can model a share root without permissions.
- Tests: reader (default root; only the root may lack a key), compiler (the
  plan uses the documented descriptor; the verdict stays ready). 173 passed.
- Verified by walking the real source share from its root as the user.

**Alternatives rejected.**
- Blocking whole-share migrations: this is the common case for new shares.
- An empty or guessed root descriptor: it would silently change who can list
  the root.

### 2026-09-26 · Multiplex migration P2: Azure Files → SharePoint, allow-only rewrite and exception groups

**What.** Azure Files → SharePoint: from request to verified result. It runs in
memory; the tenant run waits on grants.

- **Compiler, L2** (`compiler/lower_spo.py`, `compiler/evaluators/spo.py`):
  1. Each principal an Allow entry names gets the largest SharePoint role
     that fits every person it covers, rounded down.
  2. Where a Deny held a group back, the members who'd gain get the larger
     role: per-user grants up to `perUserExpansionLimit` (5), otherwise an
     exception group.
  3. Everything is proved per person, real or hypothetical, with site
     collection administrators as overrides.
  4. An item whose grants equal its parent's inherits (fewer unique scopes).
  5. Unique-scope limits are checked.
  6. Users get their UPN from the directory.
  7. Unresolved on-prem SID Denies block; Denies on deleted Entra SIDs are
     moot.
  - New loss codes: `SEC_RIGHTS_NORMALISED`, `SEC_WELL_KNOWN_DROPPED`.
- **Plan:** `PlannedSecurity` gains SharePoint grants and `inherit`;
  `ExceptionGroupPlan` (members snapshot, excluded, denied); plan-level
  `exception_groups`.
- **Writer** (`adapters/sharepoint/writer.py`):
  - the root is created with its permissions first;
  - a `_polaris-staging` folder has no grants;
  - inheriting items are created in place;
  - unique items are staged, given permissions, then moved into place;
  - a commit log in the job store records what's committed (SharePoint has
    no marker without a schema change);
  - verification diffs effective assignments. An unknown role counts as
    everything, so it can only flag a widening.
- **Clients:**
  - `adapters/sharepoint/rest.py`: Graph for content; SharePoint REST for
    `breakroleinheritance(copyRoleAssignments=false)`, `ensureuser` and
    `addroleassignment`, and site administrators as scope. Unmappable
    administrators fail closed.
  - `adapters/entra/groups.py`: exception groups, idempotent by
    `mailNickname`.
  - `drift.py`, plus a daily `exception_group_drift` timer that publishes
    `Polaris.Migration.ExceptionGroupDrift`. It reports and never repairs
    (D6).
- **API:**
  - `POST /migrations/file-share` accepts a governed workspace plus a new
    folder as the destination.
  - Exception groups are recorded from status events once created; drift
    events are applied.
  - `GET /exception-groups`.
  - Alembic `0009`: the `exception_groups` table, and
    `migration_jobs.exception_groups`.
- **UI:**
  - the file-share form's destination is "File share | Workspace";
  - plan review lists the exception groups;
  - an Exception groups card shows drift ("N to remove", "N missing",
    "In sync").
- **Infra:** `infra/setup-sharepoint-destination.sh` grants Graph
  `Group.Create` and `GroupMember.ReadWrite.All`, and SharePoint
  `Sites.FullControl.All`.

**Decisions made while building:**
- **Hypothetical newcomers are proved only for groups the item's source
  references.** A newcomer to a destination-only group, such as a site's
  owners or a destination share role, is a destination governance decision.
  Proving it would block every migration into a normal group site, because
  a future owner always gets Full Control. It's reported as degraded
  `SEC_MEMBERSHIP_SNAPSHOT` for approval. This also relaxes P1's L0 proof in
  the same way, and the property tests now state exactly this guarantee
  (design §8.5).
- **SharePoint roles don't include NTFS execute.** Otherwise a plain NTFS
  Read (`FR`) maps to no role and people lose read access.
- **SharePoint destinations compare only overrides at scope level.**
  Nothing intersects a unique-permission item; losses show per item as
  rounding.
- **Carve-outs are made only where someone would gain.** No redundant
  groups when a person already has the role through their own grant.

**Found by tests:**
- **Site administrators widened access.** The §10.6 test data had a file
  that didn't grant FileAdmins, so the site's administrator would have
  gained. The compiler blocked it correctly, and the test data was fixed.
- **A property-test harness bug.** It scoped "source references" per job,
  not per item. Fixed in both property tests.
- **Mutation checks:**
  - including denied members in carve-outs is caught by the new
    completeness property (no `SEC_SCOPE_WIDER` without site admins);
  - skipping the per-person proof is caught by the invariant.
  - Both restored.

**Alternatives rejected.**
- Graph `invite` for permissions: it can't break inheritance without
  copying, or assign exact role definitions.
- A marker column for idempotency: it would change the destination
  library's schema.
- Proving destination-only newcomers: it blocks every group site.
- Automatic drift repair: D6.

**Open:**
- the tenant run of §10.6 (after grants and deploy);
- confirming on a real tenant that a moved item keeps unique permissions;
- exception-group deletion when nothing grants a group any more, which is
  specified but not built;
- surfacing drift in the recertification pages, which use mock data today.

### 2026-09-26 · Multiplex migration P1: Azure Files → Azure Files, end to end

**What.** The first working pair, from request to verified result. It runs
in memory; the tenant run is still to do.

- **Engine** (`migration-manager/`):
  - **Requests:** `models.py` gains a location union (`sharepoint` |
    `azureFiles`). A missing `kind` still means SharePoint, so old requests
    validate. It also gains security options, the `PlanDecided` event, four
    statuses and plan/loss/finding fields on status updates.
  - **REST client** (`adapters/azure_files/rest.py`): OAuth with
    `x-ms-file-request-intent: backup`, `x-ms-version` 2026-04-06,
    `x-ms-file-property-semantics: Restore`, and throttling retries.
  - **Writer** (`writer.py`): creates each file at a temp name with its
    final descriptor and the key marker, streams 4 MiB ranges with per-range
    MD5, verifies, renames, and sets attributes, timestamps and MD5 last.
    Directories are created parents first with their final descriptor, and
    their timestamps are set last.
  - **Verifier** (`verify.py`): re-reads each item. A descriptor difference is
    a finding, marked widening when the actual descriptor grants anyone more
    than the planned one.
  - **ARM scope reader** (`arm.py`).
  - **Graph `Directory`** (`compiler/graph_directory.py`).
  - **Job store** (`store/job_store.py`).
  - **Pipeline** (`multiplex.py`).
  - **Orchestrator:** `multiplex_orchestrator` / `run_multiplex` in
    `function_app.py`, with seven `mx_*` activities and the approval gate.
    It ignores decisions on another plan hash and decisions by the
    requester, and times out after 7 days.
  - **Infra:** `infra/main.bicep` (jobs container and role, settings, event
    filter), `infra/azure-files-test.bicep` (two keyless accounts with
    `hr-share` and least-privilege roles), `infra/setup-azure-files-test.sh`.
  - **Live check:** `scripts/e2e_azure_files.py`.
- **API** (`services/api/`):
  - `POST /migrations/file-share`, `GET /migrations/{id}/loss-report` and
    `POST /migrations/{id}/decision`, which is refused for the requester (403).
  - `MIGRATION_AZURE_FILES_ACCOUNTS` allowlist: unset means file-share
    migrations are refused.
  - Alembic `0008`: kinds and locations, nullable `destination_workspace_id`
    with a check that SharePoint jobs still name one, plan, loss and finding
    fields, the decision, and the new statuses. It's backward compatible
    with the running API.
- **UI:**
  - Migrations form: a "SharePoint library / Azure file share" tab switch
    and file-share fields.
  - `PlanReviewSheet`: severity counts, entries blocking first, verification
    findings, and Approve/Reject with a note.
  - New status labels, and a "Review plan" action.
- **Tests:** engine 143 (P0 had 114); API 30 in the migration suites.
  tsc and the design check are clean.

**Why, and what the platform research changed** (REST facts verified against
Microsoft Learn on 2026-09-25):
- **No server-side Copy File.** It authorises its source only with a key or
  SAS. Migrations are keyless (OAuth only), so content streams through the
  Function, and the capability now declares `oauthSource: false`.
  `Put Range From URL` accepts an OAuth source and is the server-side option
  to evaluate.
- **`Restore` semantics are essential.** The default `New` semantics may
  alter the descriptor. `Restore` needs 2026-02-06 or later, so the version
  is pinned.
- **Set File Properties clears `Content-MD5` unless it's resent.** The writer
  resends it.
- **Some share-level roles bypass file ACLs:** SMB Admin, SMB MI Admin,
  Privileged Reader and Contributor, and Take Ownership.
  - They're now scope `overrides`: rights are `(item ∩ entries) ∪ overrides`.
    Modelling them as intersecting would have understated the destination.
  - The membership-independent check covers overrides too.
  - Custom roles with file data actions, and conditioned assignments, fail
    closed.
- **The migration identity is excluded from the scope comparison**
  (`SEC_MIGRATION_IDENTITY`, info). It needs Privileged roles on both ends,
  which would otherwise block every item.
- **The destination root must be new.** Polaris never changes permissions on
  a directory it didn't create, and the engine rejects a share-root
  destination.
- **Alternate data streams are declared unsupported**, per the Azure Files
  FAQ. Conditional ACE enforcement stays `verify`, which means fail closed.

**Found by tests while building:**
- **A harness bug, caught by the property tests after overrides were
  added.** The test's identity table didn't include the root's SIDs. The
  compiler was right. Fixed the harness, and made `IdentityTable.key`
  recognise well-known SIDs missing from the table.
- **Mutation check:** removing the override comparison makes the invariant
  test fail (a user gains `0x1f01ff` over `0x0`). Restored.
- **Folder results were counted as copied files.** `summarise` now counts
  directories only when they fail.

**Alternatives rejected.**
- Redeploying `main.bicep` from the setup script: it replaces the app's
  whole settings list. The script uses targeted `az` commands instead.
- Typed locations on the existing `MigrationJobBody`: a separate endpoint
  keeps the SharePoint contract untouched.
- Trusting `Copy File` with `source` permission mode: it would apply the
  source's descriptor, SACL included, rather than the proved plan.

**Not done yet.**
- Tenant setup, deploy and the live e2e: waiting on the user (below).
- The reader doesn't carry `x-ms-meta` metadata; it's invisible over SMB.
- Shard sub-orchestrations, for jobs too big for one orchestration's
  history.

### 2026-09-25 · Multiplex migration P0: canonical model, capabilities, NTFS evaluator, compiler (L0/L3)

**What.** The compiler core from `docs/design/multiplex-migration.md` phase
P0, in `migration-manager/`. It isn't wired into `function_app.py`, so
deployed behaviour is unchanged.
- `canonical/`:
  - the `polaris.migration/v1` Pydantic models (`v1.py`);
  - the atomic rights vocabulary and NTFS masks (`rights.py`);
  - SIDs, with deterministic Entra `S-1-12-1` ↔ object ID conversion and
    well-known principals (`principals.py`);
  - generated JSON Schema in `canonical/schema/`, with a drift test.
- `capabilities/`: the declaration schema and loader, plus
  `azure-files-smb.yaml` and `sharepoint-online.yaml`. A `verify` value means
  unconfirmed, and `supported()` treats it as false.
- `dialects/ntfs.py`: SDDL parse and emit, and the canonical view.
- `adapters/azure_files/reader.py`:
  - a parents-first walk over a `ShareClient` protocol, fetching each
    descriptor once per permission key;
  - share-level RBAC turned into scope security.
- `compiler/`:
  - identity resolution (`identity.py`): well-known, then Entra SID, then
    `onPremisesSecurityIdentifier`, then mapping file; batched;
  - membership atoms (`atoms.py`);
  - the NTFS evaluator (`evaluators/ntfs.py`);
  - `compile_job` (`compile.py`), with the plan and loss report models.
- Tests:
  - fakes: `tests/fake_azure_files.py`, `tests/fake_directory.py`, and the
    §10.5 scenario in `tests/scenario.py`;
  - 84 new tests (114 in total), including Hypothesis property tests.
- `requirements.txt` gains `pyyaml`; `requirements-dev.txt` gains
  `hypothesis`.

**Exit criteria met.**
- The §10.5 example (J. Smith's Deny inside HR-Staff's Modify) compiles
  Azure Files → Azure Files to a ready plan. Its only loss entry is
  `FILE_ID_CHANGED`, and the descriptor passes through unchanged.
- The golden test confirms J. Smith keeps `DELETE | FILE_EXECUTE`
  (`0x10020`).
- The invariant property test (300 examples) checks every planned item
  person by person, with an evaluation independent of the compiler's atoms.
  A deliberate mutation (skipping the proof step) is caught at once.

**Why these choices.**
- **SDDL, not binary descriptors.** SDDL is Azure Files' default
  *Get Permission* format, and `x-ms-file-permission` accepts it. A binary
  codec would add risk and no capability for this slice.
- **The NTFS code lives in `dialects/`, not under an adapter.** The Azure
  Files adapter, a future SMB adapter and the compiler's evaluator all use it.
- **The evaluator follows AccessCheck's maximum-allowed rules.**
  - The owner's implicit rights are granted before the DACL, so a Deny can't
    remove them, and OWNER RIGHTS replaces them.
  - Entries are evaluated in stored order, never re-sorted.
  - Inherit-only entries and CREATOR OWNER are skipped on existing objects.
  - Generic rights are mapped.
  - A null DACL means full access.
- **Share-level permissions are compared in two steps** (new design §8.8).
  - First a membership-independent check: `dest ⊆ src` for every set of
    principals holds exactly when each destination grant is covered by the
    source's grant to that principal plus its grants to the implicit
    principals. When it holds, every L0 item is proved without any Graph
    membership calls.
  - Only when it fails is there a per-descriptor proof over atoms, including
    hypothetical ones: someone listed nowhere, or a newcomer to one group.
- **Fail closed on anything unsure:**
  - conditional ACEs, because Azure Files enforcement is `verify`;
  - object and other unsupported ACEs;
  - unparseable SDDL;
  - domain-relative SID aliases;
  - unknown share roles, which raise, since skipping one would understate a
    destination's scope.
- **Server-side copy uses `permission-copy-mode: override`** with the planned
  descriptor rather than `source`. What's applied is exactly what was proved,
  which matters because the SACL is dropped. This updates design §10.5.
- **Orphaned SIDs pass through unchanged** (`ID_UNRESOLVED_PASSTHROUGH`,
  info). In a single tenant (D7) they mean the same thing at both ends.
- **Last access time isn't read.** Azure Files can't set it, and after a copy
  it would describe the migration.

**Found by the property tests.** A protected null DACL
(`D:PNO_ACCESS_CONTROL`) lost its `P` flag on emit. Null DACLs are now only
`dacl=None`, with the flags emitted alongside.

**Alternatives rejected.**
- Evaluating canonical ACEs instead of the native descriptor: it loses order
  and flags.
- Per-item proof on every item: it costs Graph membership calls when the
  scope check already implies the result.
- Treating unknown roles as granting nothing: that makes a destination look
  narrower than it is.

**Follow-ups (P1).**
- A REST `ShareClient` (List/Get Permission/Create Permission/Create File/
  Put Range/Copy File/Rename, backup intent).
- The writer with the temp-then-rename commit, and verification.
- Job artefacts in blob.
- Wiring into the orchestrator.
- API plan and loss-report endpoints, and UI plan review.
- A Graph `Directory` implementation.
- Confirm conditional ACE enforcement and ADS support on Azure Files.

### 2026-09-25 · Multiplex migration: single tenant, manual drift remediation

**What.** Two more scope decisions, recorded as D6 and D7 in
`docs/design/multiplex-migration.md` §14.1:
- **D6: manual drift remediation.** Certifiers fix exception-group drift by
  hand during recertification. The drift check only reports, and Polaris
  never edits an exception group's membership after creating it (§8.7).
- **D7: single tenant only.** Source and destination are always in the same
  Entra tenant, so SIDs are never rewritten across tenants, and the mapping
  file can't point at another tenant (§6, §10.4).

These close the former Q10 and Q11.

**Why.**
- A one-click re-sync would change access after the plan was approved, so it
  would need its own approval flow.
- A single tenant keeps the Azure Files → Azure Files identity map the
  identity, so server-side copy with the source's permissions always applies.

**Alternatives rejected.** One-click re-sync and automatic sync (for D6);
cross-tenant mapping (for D7).

### 2026-09-25 · Multiplex migration scope decided

**What.** The user answered the open questions in
`docs/design/multiplex-migration.md`, which now records them as D1–D5 in §14.1:
- **D1/D3:** no on-prem connectivity for now. The SMB reader, VNet
  integration and on-prem agent are deferred.
- **D2:** build order is Azure Files → Azure Files, then Azure Files →
  SharePoint Online.
- **D4:** any blocking loss fails the whole job. There's no `excludeItems`
  mode, and `onBlocking` is no longer a job option.
- **D5:** migrations create Entra security groups for Deny carve-outs. This is
  always available, not an opt-in.

**Design consequences.**
- New §8.7 specifies exception groups:
  - security-only groups, owned by the migration identity;
  - reused only on an exact key, `sha256(G, D, membership snapshot)`, so an
    existing group's membership is never edited;
  - recorded in an `exception_groups` table;
  - created before any content moves, waiting for replication to SharePoint;
  - a per-job budget of 50 (`SEC_EXCEPTION_BUDGET`, blocking);
  - a daily drift check surfaced in recertification, with no automatic sync;
  - deleted once nothing grants them.
- Per-user grants remain the first choice for small remainders
  (`perUserExpansionLimit`, 5).
- Example A was rewritten for cloud-only (`S-1-12-1`) identities and
  same-tenant server-side copy. Example B now picks the exception group.
- Phasing: P1 is Azure Files → Azure Files; P2 is Azure Files → SharePoint
  with L2 and exception groups; P3 is the Migration API writer. On-prem is
  deferred.
- New open questions: Q10 (manual drift fix vs one-click re-sync) and Q11
  (cross-tenant Azure Files).

**Alternatives rejected.**
- Reusing exception groups on *(G, D)* alone: it would require editing the
  group's membership, which changes access to items migrated earlier.
- Automatic membership sync: it would make access follow Entra rather than
  the approved plan.

**Follow-ups.**
- Implementation starts at P0 when the user asks.
- Granting `Group.Create` and `GroupMember.ReadWrite.All` to the migration
  identity is a P2 tenant change needing admin consent.

### 2026-09-25 · Multiplex migration design (proposed, not yet built)

**What.** `docs/design/multiplex-migration.md`: how `migration-manager` extends
from SharePoint → SharePoint to any-to-any, through a typed canonical model,
per-adapter capability declarations, a pre-transfer policy compiler with a
proved "access never widens" invariant, and a staged orchestration. The first
slice is file share → file share: Azure Files → Azure Files, then on-prem SMB
→ Azure Files.

**Evaluation of the proposal the user supplied.** The architecture is sound.
Ten changes were identified; the ones that matter for correctness:
- Keep native security descriptors alongside the canonical ACL; normalising
  alone would make NTFS → NTFS lossy.
- Evaluate ACEs in order: an explicit Allow beats an inherited Deny, and share
  permissions intersect. Evaluate per membership atom, not per raw principal.
- Report that allow-only rewrites freeze group membership (point-in-time).
- Apply security before content is visible: create with the final ACL, or
  stage then publish. `Write` → `ApplySecurity` would expose files.
- Use batched fan-out, not a sub-orchestration per file. Keep the plan and
  manifest in blob, not in orchestration history.
- Resolve identities once per job, not per item.

**Why file share → file share first.** It's the only pair where Deny survives
natively: Azure Files accepts a full Windows security descriptor at creation,
with exact `Restore` semantics, and supports server-side copy with an ACL
override. So it can prove the model, the evaluator, identity remapping and the
commit protocol with an expected-empty loss report, before tackling
allow-only destinations.

**Not decided (blocks implementation).** Identity source (on-prem AD sync?
destination Azure Files auth mode), network path to on-prem shares without
VMs, blocking policy default, whether migrations may create exception groups,
and cutover model. These are listed as Q1–Q9 in the doc.

### 2026-09-25 · Design system on shadcn, with enforced icon and status rules

**Problem.** The UI read as a generic AI-generated dashboard. The audit found:
icons in tinted squares ("icon tiles") in 15 files; all-caps letter-spaced micro
labels as page titles; pastel rounded pills for every status; the sparkle glyph
in 9 places plus "Polaris Command" copy and a gradient hero; icon sizes at
10/12/14/16/20/24 px; and hand-rolled switch, checkbox, radio and tab controls.

**Decision.** `docs/design-system.md` is the source of truth, enforced by
`scripts/check-design.mjs` (`pnpm check:design`, run in `web.yml`).
- **Components:** shadcn (`base-nova` / Base UI) for every control. Added
  tabs, switch, checkbox, radio-group, progress, alert, empty, toggle-group.
  The CLI wrote `from "cn"` imports; corrected to `@/lib/utils`.
- **Icons**, following Fluent 2 / Carbon guidance:
  - One family (lucide) at one stroke weight (1.75, set globally).
  - Three sizes only: 16, 14 and 20 px.
  - One icon per concept, via `lib/icons.ts`. This fixes Audit (a user-with-cog,
    now a history icon) and Access Governance (a folder tree, now a key).
  - Icon + label for actions; icon-only only for universal actions.
  - No decoration, no icon tiles, colour only when the icon is a status.
  - The sparkle glyph is replaced by `PolarisMark`, the tab-icon star.
- **Status:** `ToneBadge`, an outline badge with a coloured dot and a word, in
  five tones. Every status badge in the app now uses it; `SensitivityBadge`
  is a neutral label with a lock for Confidential and above.
- **Typography:** `PageHeader` gives every page a real `h1` in sentence case.
  `SectionHeader` is kept as an alias so existing imports keep working.
- **Metrics:** `Stat` (label, number, hint). The number is coloured only when it
  is itself a status and non-zero.
- **Home:** the greeting becomes the page title; the task box sits in a plain
  card; quick actions are outline buttons.
- **Unchanged:** spacing and layout, as requested, and the navy sidebar, which
  is part of the product's identity. Its group labels are now sentence case.

**Alternatives considered.** A light sidebar (the shadcn default): rejected,
because it would make the app look *more* like a stock template. Only a style
guide with no check: rejected, because rules without a check drift.

**Follow-ups.** The teal and brand-muted tokens are now unused and can be
removed from `globals.css`. `choice-picker.tsx` is still a hand-built combobox;
shadcn's Combobox could replace it.

### 2026-09-24 · Access review and site settings in Recertify & Renew (POC)

**What.** The review for a selected site now has three steps: **1 · Review
access**, 2 · Recertify, 3 · Renew (`components/governance/site-access.tsx`).
- Access dashboard: people with access, owners against the required minimum,
  guests, and the groups granting access; each group with its source
  (Microsoft 365 group or Polaris `sg-` access group) and what it grants; each
  person with their role and every group they get access through.
- **Remove** stages a removal (from every group listed for that person), shown
  struck through with Undo, summarised in a "changes staged" panel, and
  reflected in the "Members and guests reviewed" attestation. Staged changes
  would be applied on submit; Submit stays disabled, so nothing reaches
  Microsoft 365.
- Removing an owner is refused when it would leave fewer than the required
  owners — 2 for Confidential and above (POL-003), otherwise 1 — with the reason
  shown, as the real service would enforce.
- **Site settings** (button in the site header, opens a side sheet): general,
  sharing and access, ownership and lifecycle settings, read-only; "Edit
  settings" disabled. Named "Site settings" (rather than "Edit site
  policies") because it is where owners expect site configuration, and the
  governing *policies* are already a separate admin page.

**Data.** Access is **real**: for the six queued sites, Microsoft 365 group
owners and members and (for Polaris sites) `sg-<site>-Owners/Members`
membership, read from the tenant. Sharing links and direct SharePoint
permissions are not shown (they need SharePoint permissions the preview does
not use) and the page says so. Sharing and lifecycle values in Site settings
are illustrative.

**Why staged, not immediate.** Access changes belong to the review: the owner
removes people, then attests that everyone left needs access, and both are
recorded together. Staging also keeps the POC honest: removal is explorable
but changes nothing.

### 2026-09-24 · Certification and recertify/renew pages (POC, no functionality)

**What.** Two preview pages under Governance:
- **Certifications** (`components/governance/certifications-page.tsx`): KPIs
  (certified / due in 30 days / overdue / never certified / not enrolled), the
  certification policy (POL-005 cadence by sensitivity, reviewers, reminders,
  escalation), review campaigns with progress, and a table of every site with
  last certified, certified-until, a time-remaining bar and status. Filter tabs
  and search work client-side; every action button is disabled.
- **Recertify & Renew** (`components/governance/recertify-renew-page.tsx`,
  new nav item): the owner's queue of sites needing attention (most urgent
  first) and, for the selected site, the recertification attestations and the
  renewal decision (renew 6 / 12 months, archive, delete). Checkboxes and the
  decision can be clicked to explore the form; Submit and Delegate are disabled.

**Data.** `lib/mock/site-lifecycle.ts`. Sites are **real**: 16 Microsoft 365
group sites read from the tenant (names, URLs, owners, creation dates); system
groups (All Company, Viva Engage, Deprecated) excluded. For Polaris-provisioned
sites, sensitivity and division come from the governed name. Everything else is
**illustrative**, because the tenant holds no certification records and no group
expiration policy: certification, activity and lease dates are invented, and the
pre-Polaris sites are shown as onboarded with an assumed sensitivity so that the
due / overdue / expired states have real sites to attach to. The two migration
POC sites are left not enrolled. States are computed against a fixed
"as of" date (24 Sep 2026) so the preview renders the same every day.

**Why this shape.** Requested as a POC with real sites and no functionality.
It follows the existing Templates / Policies preview pattern (static data, a
visible notice of what is and isn't real, disabled actions) so it is not
mistaken for a working feature. The cadence reuses POL-005 from the Policies
page rather than inventing a second rule.

**Rejected.** Fetching sites live from Graph: the browser has no Graph token
for this, and a POC with live reads but no writes would be half-functional.
Inventing certification dates for Polaris sites *before* they were created
(the first draft did this for one site; caught and corrected).

### 2026-09-24 · Browser tab icon

**What.** `app/icon.svg` (Polaris mark: the header's Sparkles star, filled
white, on the brand blue `#2b6ab1` = `--brand`), plus `app/favicon.ico`
(16/32/48 px, PNG-encoded) and `app/apple-icon.png` (180 px, full bleed — iOS
rounds it). Next.js's `app/` icon file conventions add the `<link>` tags; no
layout change.

**Why these choices.** The Sparkles star is already the product's mark in the
header, so the tab matches the app. At 16 px its small accents blur, so only the
main star is kept. The SVG serves current browsers; the `.ico` covers older
ones and Safari's tab strip; the apple icon covers home-screen bookmarks.
Rendered from the SVG with the e2e project's Playwright Chromium, so every size
comes from one source.

**Not changed.** `public/icon.svg`, `public/icon-*-32x32.png`,
`public/apple-icon.png` and the `placeholder*` files are leftovers from the v0
scaffold, and nothing references them. They were left in place; they can be deleted.

### 2026-09-24 · Sensitivity labels via Exchange Online app-only (in progress)

**Problem.** Provisioning cannot apply Purview container labels. Graph's
`PATCH /groups/{id}` with `assignedLabels` returns
`401 App-only token is not supported` for client-credentials tokens; no Graph
application permission changes that. Every workspace is created unlabelled and
recorded with a control gap.

**Decision.** Apply the label with Exchange Online PowerShell,
`Set-UnifiedGroup -Identity <groupId> -SensitivityLabelId <labelGuid>`, signed
in app-only with a certificate. The group's label then flows to its SharePoint
site and Team.

**Requires.**
1. Sensitivity labels enabled for Microsoft 365 groups in Entra ID
   (`Group.Unified` directory setting `EnableMIPLabels = True`) and the labels
   synced from Purview (`Execute-AzureAdLabelSync`). *Found on 2026-09-24: the
   tenant has no `Group.Unified` setting at all, so this was off — a
   prerequisite for any labelling route, including the Graph one.*
2. `Exchange.ManageAsApp` (Office 365 Exchange Online, application permission)
   on the Polaris Workspace API app, with admin consent.
3. The **Exchange Administrator** directory role on the app's service
   principal — `Exchange.ManageAsApp` lets an app sign in to Exchange; the role
   is what lets it run `Set-UnifiedGroup`. Can be narrowed to a custom Exchange
   RBAC role later.
4. A certificate credential on the app: Exchange app-only sign-in accepts
   certificates, not client secrets.

**Alternatives considered.**
- *On-behalf-of the requester* (delegated `assignedLabels`): Purview's intended
  model, but labelling only works while the requester's token is valid, which
  breaks for requests that wait on approval.
- *Dedicated service user account* (what AvePoint appears to do, inferred from
  its public docs — not confirmed): works unattended, but needs a password-based
  account excluded from MFA / Conditional Access. Rejected as the weaker
  security posture.
- *Labelling the SharePoint site directly*: group-connected sites take their
  label from the group, so this does not apply to what Polaris provisions.

**Open questions, to settle after the tenant test.**
- Runtime: PowerShell 7 + `ExchangeOnlineManagement` inside the API container
  (simplest; larger image, ~10–20 s sign-in per call) versus a small separate
  PowerShell Function App fed by a queue (keeps the Python image lean).
- Where the certificate's private key lives for the deployed API: an app
  setting for the POC, Key Vault as the target.

### 2026-09-24 · Searchable dropdown replaces choice pills in the create flow

**Why.** Pills do not scale — a list of people or divisions outgrows the
composer — and cannot be filtered. Requested for UX.

**What.** `components/workspace/choice-picker.tsx`: a hand-built ARIA 1.2
combobox (no new dependency). Opens upwards from the composer and on focus, so
options are visible without a click as the pills were; searches the label and
the hint (a person's UPN, a type's description); full keyboard support. Option
accessible names are the label only, so "Confidential" and "Strictly
Confidential" stay distinguishable. `ChoiceChips` removed (no other users).
E2E spec updated to drive the dropdown, including search-by-email + Enter.

### 2026-09-24 · Explicit development acting user (`NEXT_PUBLIC_POLARIS_DEV_USER`)

**Why.** Commit `1c7382f` rightly stopped defaulting the acting user to a demo
person, but builds without MSAL (local mock development, E2E) then had no user,
so the create flow's primary owner never resolved; E2E had failed since.

**What.** `ACTING_USER` takes `NEXT_PUBLIC_POLARIS_DEV_USER` **only when sign-in
is not configured**, so it can never stand in for a real session. The E2E build
sets it to the seed user.

### 2026-09-24 · Migration 0004 creates the `default` tenant if missing

**Why.** 0004 seeds sensitivity labels for tenant `default`, a row only the
app's startup bootstrap created — after migrations. Fresh databases (CI) failed
the foreign key. Inserting with `on conflict do nothing` leaves existing
databases untouched; bootstrap corrects the host on first start.

### 2026-09-24 · GitHub Actions deploy both Function Apps via OIDC

**Why.** Requested: deploy from GitHub rather than by hand.

**What.** `build-deploy-migration-manager.yaml` (test → Flex deploy with remote
build → assert functions indexed) and `deploy-service-container-api.yaml` (test
→ `az acr build` → `alembic upgrade head` → switch image → wait for health).
Sign-in is OIDC to managed identity `id-polaris-github` (Contributor on the two
resource groups only; no secret in GitHub).

**Notable details.**
- Only the image / code changes on deploy; app settings stay owned by the
  infra scripts, so a push cannot wipe a setting that lives only in Azure.
- `az functionapp config set --linux-fx-version` is rejected for Functions on
  Container Apps; `config container set` is used and keeps the managed-identity
  registry pull.
- Client ID variable is `AZURE_DEPLOY_CLIENT_ID`, because `AZURE_CLIENT_ID`
  already held the Graph app used by `graph-check.yml`.
- The repo sends GitHub's ID-based OIDC subject
  (`repo:owner@id/name@id:…`); both subject formats are registered.

### 2026-09-24 · CORS allows `polaris*.renit.co.uk`

One anchored regex covers `polaris*.vercel.app` and `polaris*.renit.co.uk`
(Starlette accepts a single regex). Tests cover look-alike and suffix attacks.

### 2026-09-23 · OneNote notebooks copied whole, server-side

**Why.** Notebooks are *package* items; uploading their `.one` parts produces a
plain folder, so the engine skipped them — silently, reporting Succeeded.

**What.** Notebooks are enumerated as one item and copied with Graph
`driveItem/copy`, polling the (pre-authenticated) monitor URL. Conflicts are
resolved before the copy (skip / overwrite → recycle bin / rename). Verified the
destination has the `oneNote` package facet. Dry runs count notebooks
separately.

### 2026-09-22 · Native migration engine replaces SPMT on VMs

See the migration-manager `README.md`. Durable Functions orchestrator on Flex
Consumption, triggered by Event Grid; the API publishes requests and applies
status events from a queue, guarded by per-event sequence numbers (Event Grid
does not guarantee order). Schema migration `0007`.

---

## Audit log

### 2026-09-26 — Configured SharePoint REST for the deployed API

- **Checked:**
  - The SharePoint `Sites.FullControl.All` grant on the API app exists
    (added 12:51 UTC).
  - The certificate token carries the role.
  - REST calls to `fatest17conf` (`web`, `sitegroups`, `roleassignments`,
    `lists`) return 200. During propagation some calls were 401, including 1
    of 3 runs of `scripts/check_sharepoint_rest.py`.
- **Azure change:** set app settings `SHAREPOINT_CERT_PEM` and
  `SHAREPOINT_KEY_PEM` on `func-polapi-perrm346wmhua` (`rg-polaris-api`).
  - Values went through a private temporary file with output suppressed,
    and the file was deleted. Values were never printed.
  - `az` reported "This is currently not supported" after writing (a
    follow-up step unsupported on Container Apps hosting). Both settings
    were present, and a check of lengths and PEM headers only confirmed
    their contents.
- **Verified on the deployed API:**
  - Started a scan of FA-test17-CONF (`ws-11adb87a7fd7`) as
    nithish.rajkrish. It completed: 6 items in 4 libraries, 1 unique
    scope. The Documents library grants `sg-IT-AzureMigrationTarget2246-INT-Owners`
    Read on top of the site's groups.
  - This is the side effect of granting a group through the access panel:
    the invite on the library root breaks the library's inheritance.
- **SharePoint group round trip on the tenant:** added `migrationtest1` to
  FA-test17-CONF Visitors (group 4) through `SharePointSiteGroups`, read it
  back, and removed it. Visitors is back to empty. This confirms that
  `POST web/sitegroups(id)/users` with a claim login works.
- **Code:** `app/providers/sharepoint_rest.py` (retry a 401 once with a
  fresh token) and a test in `tests/test_permissions.py` (30 pass). Not
  deployed; the running image works without it.

### 2026-09-26 — Group-member editing and unique-permission scans

- **Tenant, read-only:**
  - The API app (`5247dfcc-…`) holds Graph `Group.ReadWrite.All`,
    `User.Read.All`, `Sites.FullControl.All` and Exchange `ManageAsApp`. It
    has **no SharePoint application permission**. It has one certificate,
    valid until 2027-09-24.
  - None of the `sg-*` security groups have Entra owners; all are static,
    cloud-only and not mail-enabled.
  - Graph permissions on `itazuremigrationtarget2246int` items never set
    `inheritedFrom`. The probe was capped at about 25 items after an
    unbounded first attempt ran over 2 minutes and was stopped.
  - The Azure CLI token is refused by SharePoint REST (`invalid_request`).
  - The API's certificate-signed token was issued by Entra ID. SharePoint
    answered 401 because the grant is missing, as expected.
- **Tenant changes: none.** The SharePoint permission grant is left for the
  user: `services/api/infra/setup-sharepoint-rest.sh`. Earlier grants were
  blocked for the agent.
- **Local config:** appended `SHAREPOINT_CERT_PATH` and `SHAREPOINT_KEY_PATH`
  (paths only) to `services/api/.env`.
- **API:**
  - added `app/providers/{sharepoint_rest,sharepoint_permissions,demo_permissions}.py`,
    `app/domain/{group_members,permission_scan}.py`,
    `app/services/{group_service,permission_scan_service}.py`,
    `app/api/routes/permissions.py`,
    `alembic/versions/0010_permission_scans.py`,
    `scripts/check_sharepoint_rest.py` and `infra/setup-sharepoint-rest.sh`;
  - changed `config.py`, `deps.py`, `schemas.py`, `main.py`,
    `db/repositories.py`, `store/memory.py`, `providers/workspace_access.py`
    (Entra group membership), `requirements.txt` (`cryptography`), and
    `infra/{main.bicep,deploy.sh}` (the certificate as secret settings
    `SHAREPOINT_CERT_PEM` and `SHAREPOINT_KEY_PEM`).
  - Tests: `tests/test_permissions.py` (29 tests). Full suite: 220 pass; the
    2 `test_api` failures depend on `.env` and predate this.
- **Frontend:**
  - added `components/ui/dialog.tsx` and
    `components/workspace/{principal-picker,group-members-dialog,unique-permissions}.tsx`;
  - changed `workspace-access-panel.tsx` (shared picker, Members button),
    `manage-workspace-page.tsx` (filter, Scan all, badges, section),
    `lib/api/{types,client}.ts` and `lib/icons.ts` (new concept icons).
  - `tsc` and `check:design` pass.
- **Browser check:**
  - Stopped the agent's :3000 dev server, then ran an in-memory API on
    :8010 (Graph, database, certificate and migration-queue settings
    blanked, so it couldn't touch the tenant or the shared queue) and a
    dev UI on :3001.
  - Drove it with Playwright: scan all, filter, tree, item sheet,
    SharePoint group add, read-only directory group, and Members from
    People and groups.
  - Fixed a mid-word wrap in the sheet's path.
  - Stopped both and restarted :3000 against the Azure API.
- **Commits and deployment:** the user committed part of this mid-task
  (`a74326e`, `c65e9e0`). Still uncommitted: `unique-permissions.tsx`,
  `manage-workspace-page.tsx` and the `infra/` changes. No deployment.

### 2026-09-26 — Workspace access management; Graph 403 on compile

- **Graph 403 in `mx_compile_activity`:**
  - App Insights traced it to `/directoryObjects/getByIds`.
  - `Directory.Read.All` had been granted to the migration MI before the
    failure, so this was a stale cached MI token.
  - Restarted Function App `func-polmig-hx6pkce7wovkc`. If it recurs, the
    token cache can last up to 24h.
- **Workspace access (see Decisions):**
  - API: added `app/domain/workspace_access.py`,
    `app/providers/workspace_access.py`, `app/services/access_service.py`
    and `app/api/routes/access.py`; changed `app/api/schemas.py`,
    `app/api/deps.py` (`build_access`, closed on shutdown) and `app/main.py`
    (router registered with the API key dependency).
  - Tests: added `tests/test_workspace_access.py` (26 tests). Full suite:
    191 pass. The 2 `test_api` failures depend on `.env` and predate this.
    With `.env`'s `MIGRATION_EVENTS_TOPIC_ENDPOINT` set, 2 `test_migrations`
    "no engine" tests also fail; they pass with it blank.
  - Frontend: added `components/workspace/workspace-access-panel.tsx` (Base
    UI Combobox with server-side search). Changed
    `lib/api/{types,client}.ts`, `components/workspace/manage-workspace-page.tsx`
    and `components/governance/recertify-renew-page.tsx`. `tsc` and
    `check:design` pass.
- **Tenant verification (cloudaventa), workspace HR-test10-INT, group
  `46f90636-1497-4117-9799-404cb736c747`:**
  - Ran a local API on port 8765 and read access and principal search
    through it. It also started the migration status consumer against the
    shared queue, so it was stopped after the reads.
  - Called the provider directly:
    - granted Read on the library to `sg-FIN-test05-INT-Members`, read it
      back, and revoked it;
    - added `migrationtest1` as a group member, read it back, and removed
      them.
  - Both round trips succeeded, so the tenant is unchanged.
  - Found and fixed: the workspace's own Microsoft 365 group was being
    offered for revocation.
- No deployment. The user committed the work so far as `ed16ca9`, before
  the fix for the workspace's own group; that fix, its test and this entry
  are uncommitted.

### 2026-09-26 — Re-verified Migration API deprecation status

- User asked why P3 uses the SharePoint Migration API given deprecation
  concerns. Re-fetched `migration-api-overview` (Microsoft Learn,
  live check, not the subagent's cached copy) to get the current wording.
- Confirmed: only the **legacy status queue** ("Provisioning Azure Queues
  for migration job status tracking") is deprecating, second half of 2026;
  the page tells callers to use `GetMigrationJobProgress` instead, which is
  what `adapters/sharepoint/migration_api/client.py` already uses — P3
  never provisions or reads that queue. No deprecation notice exists on
  `CreateMigrationJob(Encrypted)`, `GetMigrationJobProgress`, or the
  Migration API itself; the page's "What's new" log runs to December 2024
  and it's the API SPMT (Microsoft's own tool) is built on.
- No code changes; this confirms the P3 design decision. Answered the user
  directly.

### 2026-09-26 — Multiplex migration P3

- A research subagent downloaded and checked Microsoft Learn's Migration API
  and schema pages. Its notes and local copies are in the session
  scratchpad (`spmig/`), not the repo.
- Engine:
  - added `adapters/sharepoint/migration_api/{package,crypto,storage,client,writer}.py`;
  - `models.py` (`sharepointWriter`), `compile.py` (`commit_protocol`, in
    the plan hash), `multiplex.py` (writer choice and batch dispatch),
    `context.py`;
  - `adapters/sharepoint/{client,rest,writer}.py`: `library_url`, and the
    shared helpers renamed to public names;
  - `requirements.txt` gains `cryptography`.
- Engine tests: `fake_migration_api.py`, `test_migration_api_storage.py`,
  `test_migration_api_client.py`, `test_multiplex_spo_api.py` (§10.6 via
  the API, no exposure window, encryption, rerun, crash resume, auto
  choice, manifest shape). `pytest` 189 passed; `ruff` clean.
- API: `sharepointWriter` on `FileShareMigrationBody`, passed into the event
  options. Tests: 165 passed in memory; the same 2 `.env`-dependent
  failures as before.
- UI: a "Transfer method" select. tsc and the design check are clean.
- Docs: design §9.3 Migration API row, new §9.5 (confirmed versus not),
  §11, §15 P3; README.
- No tenant, Azure or deployment changes. Nothing committed. The P2 grant
  script already covers the permission the Migration API needs
  (SharePoint `Sites.FullControl.All`).

### 2026-09-26 — Enumeration failure on a share root

- Reproduced as the user against `polmigsrcqhcnxibi/hr-share`, read-only:
  HEAD and GET on the root return no permission key and `x-ms-file-id: 0`;
  a subdirectory and a file return keys.
- Checked Microsoft Learn for the documented default root ACL.
- Changed `reader.py`, `rest.py`, `compile.py`, `report.py`, the fake and
  the tests; regenerated the schemas. `pytest`: 173 passed.
- Walked the real share root with the fixed reader: 6 items, the default
  root marked, the salaries Deny present.
- Not deployed and not committed: pushing to master deploys the fix.

### 2026-09-26 — Connection strings for the test file shares

- Read-only: listed the `polmig*` storage accounts. `polmigsrcqhcnxibi` and
  `polmigdstqhcnxibi` in `rg-polaris-migration` exist; shared key access is
  disabled on both, as `infra/azure-files-test.bicep` intends.
- Gave keyless, endpoint-only connection strings (no secret) and Entra
  sign-in options. No account keys were read or printed, and none were
  enabled.

### 2026-09-26 — Multiplex migration P2

- Noticed the user committed P1 as `bcc44e6` (not pushed).
- Engine changes:
  - `compiler/{lower_spo.py, evaluators/spo.py}`;
  - changes to `compile.py`, `plan.py`, `atoms.py` (newcomer groups),
    `identity.py` (UPN, `owners:` keys), `graph_directory.py` and
    `report.py`;
  - `capabilities/sharepoint-online.yaml` (no execute in Read or
    Contribute);
  - `adapters/sharepoint/{client,writer,rest}.py`,
    `adapters/entra/groups.py`, `drift.py`;
  - changes to `multiplex.py`, `function_app.py` (drift timer, prepare
    shape, root in copy payload), `context.py`, `status.py`, `models.py`,
    `store/job_store.py` (list, commit log, not-found).
- Engine tests:
  - fakes: `fake_spo_library.py`, `fake_groups.py`, and fake directory
    owners and UPNs;
  - new: `test_lower_spo.py`, `test_multiplex_spo.py`,
    `test_invariant_spo.py`, `test_sharepoint_rest.py`, `test_drift.py`;
  - updated: the P1 tests for the new shapes.
  - `ruff` is clean; `pytest` 170 passed, three times with a fresh
    Hypothesis database.
- Mutation checks:
  - carve-out including denied members: caught once the completeness
    property was added;
  - per-person proof removed: caught.
  - Both restored from scratch backups.
- API: provider (event type, drift events), service (record groups, apply
  drift, SharePoint destination for file shares), deps, `function_app.py`
  queue trigger, domain `ExceptionGroup`, memory and Postgres repositories,
  schemas, `GET /exception-groups`, `alembic/versions/0009_exception_groups.py`.
- API tests: migration suites 32 passed plus the new exception-group test.
  Against the in-memory store the full suite is 164 passed; the same 2
  `.env`-dependent `test_api` failures as before.
- UI: `lib/api/{types,client}.ts`, `migrations-panel.tsx` (destination
  File share | Workspace), `plan-review-sheet.tsx` (exception groups),
  new `exception-groups-card.tsx`. tsc and the design check are clean;
  screenshot of the form taken.
- Infra: `infra/setup-sharepoint-destination.sh`, checked with `bash -n`.
- Docs: design doc §8.5 (who's covered), §8.7 drift as built, §9.3
  SharePoint row, §10.6 bundles, §11 layout, §15 P2; README.
- A permission-classifier timeout on one edit; retried after checking
  nothing had applied.
- No tenant, Azure, database or deployment changes. Nothing committed.

### 2026-09-26 — Test identities for the Azure Files e2e

- Read-only Graph lookups as `CloudAventa@CloudAventa.onmicrosoft.com`: the
  user `nithish.rajkrish@cloudaventa.onmicrosoft.com` (object ID
  `48c1ba13-ebab-4658-bd59-0dd233bbcf32`) and the security groups they
  belong to, transitively, with each group's members.
- Recommended `sg-HR-test10-INT-Owners` (`789038cd-3913-4a22-bebe-eb8888ab8562`;
  members: nithish.rajkrish and revathi.johnpaul) as the staff group, with
  nithish.rajkrish as the denied user.
- No changes to the tenant or code.

### 2026-09-26 — Multiplex migration P1

- A research subagent checked the Azure Files REST details against Microsoft
  Learn: OAuth and backup intent, List/Get/Create Permission, Create
  File/Directory, `Restore` semantics, Put Range, Copy File source auth,
  Rename, Set File Properties, share roles and GUIDs, ARM `atScope()`, and
  the versions.
- Engine work:
  - `models.py`;
  - `adapters/azure_files/{client,rest,writer,verify,arm}.py`;
  - `compiler/graph_directory.py`, with `compiler/compile.py` changes
    (migration identity, transfer choice, plan items with attributes,
    timestamps and hashes);
  - canonical scope `overrides`, the evaluator and capability changes, and
    the regenerated schemas;
  - `store/`, `multiplex.py`, `function_app.py` and `context.py`;
  - infra and scripts as listed in Decisions;
  - `.gitignore` gains `.hypothesis/`.
- Engine tests: rewrote `tests/fake_azure_files.py` as async and added
  `tests/fake_job_store.py`, `test_azure_files_rest.py`, `test_multiplex.py`
  and `test_multiplex_orchestrator.py`. `ruff` is clean; `pytest` 143 passed.
- API work: enums, models, config, service, schemas, routes, repositories,
  `alembic/versions/0008_file_share_migrations.py`, and
  `tests/test_file_share_migrations.py`. Updated `test_migrations.py` for the
  new terminal status.
- API test results:
  - Against the in-memory store (`DATABASE_URL=` and engine settings unset):
    153 passed, 3 failed. The 3 were `test_is_terminal_set`, since fixed,
    and two `test_api` checks that depend on `.env` values (operator token,
    provisioner). After the fix, the migration suites pass: 30.
  - With `.env` the route tests hit the shared Neon database, which doesn't
    have `0008` yet. That was expected; nothing was applied to Neon.
- A mistake: I ran `git stash` / `git stash pop` on the whole working tree
  to get a lint baseline. It restored cleanly; I won't do it again.
- UI work: `lib/api/{types,client}.ts`,
  `components/operations/migrations-panel.tsx`, and the new
  `components/operations/plan-review-sheet.tsx`. tsc and the design check
  are clean. Screenshot of the file-share form taken against the local dev
  server.
- Validated both bicep files with `az bicep build`, and the setup script
  with `bash -n`.
- No tenant, Azure, database or deployment changes. The setup script (roles,
  Graph `Directory.Read.All`, API setting) is for the user to run. Nothing
  committed.

### 2026-09-25 — Multiplex migration P0

- Installed `hypothesis` and `pyyaml` into `migration-manager/.venv`, and
  added them to `requirements-dev.txt` and `requirements.txt`.
- Added:
  - `migration-manager/canonical/` (with the generated `schema/`);
  - `capabilities/`;
  - `dialects/`;
  - `adapters/azure_files/`;
  - `compiler/`;
  - `scripts/gen_schema.py`;
  - the test fakes, the scenario, and nine test modules.
- The first compiler test run failed on one test: the violating atom was
  hypothetical, so the report named nobody. Fixed by reporting it as
  Authenticated Users.
- The first property-test run found the protected null DACL bug. Fixed in
  `dialects/ntfs.py`; tests updated.
- Mutation check: temporarily disabled the compiler's proof step. The
  invariant test failed as expected (a user gained `0x1301ff` over `0x0`),
  and the file was restored from a scratch backup.
- Results: `ruff check .` clean; `pytest` 114 passed (30 existing, 84 new).
- Updated:
  - `docs/design/multiplex-migration.md`: §5 native security, the §8.6 loss
    codes, new §8.8 scope security, §10.5 copy mode, the §11 layout, and P0
    marked met;
  - `migration-manager/README.md`: a multiplex section.
- No tenant, Azure or deployment changes. `function_app.py` is untouched.
- The user committed the P0 code as `2477cb6` (not pushed); this log entry
  isn't in that commit. Pushing to master redeploys the Function App, with
  no change in behaviour.

### 2026-09-25 — Single tenant and manual drift decisions

- Updated `docs/design/multiplex-migration.md`:
  - §14.1: added D6 and D7;
  - §14.2: removed Q10 and Q11;
  - §8.7 drift paragraph, §6 step 3, §10.4 identity.
- Updated the `multiplex-migration-scope` memory.
- No code, tenant or deployment changes. Not committed.

### 2026-09-25 — Multiplex migration scope decisions

- Updated `docs/design/multiplex-migration.md` with the user's answers:
  - header and §1 scope;
  - §8.1 and §8.2 (fail the whole job);
  - §8.4 and new §8.7 (exception groups);
  - new loss codes `SEC_EXCEPTION_BUDGET` and `SEC_EXCEPTION_GROUP_CREATED`;
  - §8.6 example now Azure Files → SharePoint;
  - §10.1, §10.3 (on-prem deferred), §10.4 and §10.5 (cloud identities);
  - §10.6 rows;
  - §11 (`exception_groups` table, Graph permissions, no VNet);
  - §12 tests;
  - §14 split into decided (D1–D5) and open (Q6–Q11);
  - §15 phasing.
- No code, tenant or deployment changes. Not committed.

### 2026-09-25 — Multiplex migration design doc

- Read the current `migration-manager` (orchestrator, engine, models). Noted
  that `clients/file_share.py` and `clients/blob_client.py` are empty
  placeholders.
- Verified platform facts against Microsoft docs: Azure Files Create File and
  Copy File (security descriptor headers, 8 KiB inline limit, `Restore`
  semantics, backup intent, permission copy mode), ADLS ACLs (32 entries, no
  deny, evaluation order, RBAC before ACL), SharePoint limits (50,000 / 5,000
  unique permissions, 100,000-item container rule, 400-character paths).
  SPMT's Deny behaviour is sourced from third parties only. Items not
  verified are marked "verify" in the doc.
- Wrote `docs/design/multiplex-migration.md`. No code, tenant or deployment
  changes. Not committed.

### 2026-09-25 — Design system

- Audited 7 pages by screenshot and grepped for the generic patterns (counts in
  the decision above).
- Added shadcn components via `pnpm dlx shadcn@latest add …` and fixed their
  `cn` import path. Added `docs/design-system.md`, `lib/icons.ts`,
  `components/shared/{status,stat,page-header,polaris-mark}.tsx` and
  `scripts/check-design.mjs`; added the `check:design` script and a CI step in
  `.github/workflows/web.yml`.
- Refactored the shell, sidebar, top bar, home dashboard sections, templates,
  policies, certifications, recertify & renew, site access, migrations, chat,
  create flow, create workspace, live summary, connectivity panel and version
  footer. Removed the unused imports this left behind (`tsc --noUnusedLocals`
  clean outside `components/ui`).
- The first run of the check had a false positive (`size-3` matching
  `size-3.5`); fixed the regex. The polaris mark has an explicit
  `design-ok` opt-out because it is a brand mark.
- Verified: `tsc --noEmit` passes, `pnpm check:design` passes, and screenshots
  of all six pages were reviewed after the change. Ran E2E locally against
  an in-memory API: 5 passed, 1 skipped. Updated the Home heading assertion in
  `create-workspace.spec.ts` and `production.spec.ts`. The one failure,
  diagnostics "durable storage", comes from running the local API without
  Postgres; CI provides it. One run collided with a workspace left by an
  earlier run in the same in-memory API; a clean restart fixed it.
- The :3000 dev server was stopped for testing and restarted. Not committed.

### 2026-09-24 — Access review and site settings

- Read the tenant (read-only): owners and members of the six queued sites'
  Microsoft 365 groups, the list of `sg-*` access groups, and the members of
  the `sg-` groups for WM-test13-INT and GA-gadddealsitetest01-CONF.
- Added `components/governance/site-access.tsx`; extended
  `lib/mock/site-lifecycle.ts` with people, access grants and `minimumOwners`;
  updated `recertify-renew-page.tsx` (three steps, Site settings button,
  staged-changes panel, updated notice).
- `tsc --noEmit` passes. Screenshots reviewed: staging two removals on ren-it,
  the Site settings sheet, and POL-003 blocking both owners on the Confidential
  deal site. Added a disabled "Add people" button after the review. The :3000
  dev server was stopped for the screenshots (temporary :3001 server) and
  restarted. Not committed.

### 2026-09-24 — Certification and recertify/renew POC pages

- Read the tenant (read-only): listing SharePoint sites via
  `/sites?search=*` was **403** for the CLI token; used Microsoft 365 groups
  instead (30 found), then fetched owners and mail nicknames for 16 of them.
- Added `lib/mock/site-lifecycle.ts`,
  `components/governance/{lifecycle-badges,certifications-page,recertify-renew-page}.tsx`;
  wired `certifications` and the new `recertify-renew` item into
  `app-shell.tsx` / `nav-config.ts`.
- Verified the derived states with a Node script, `tsc --noEmit` passes, and
  reviewed full-page screenshots of both pages (fixed a single-owner wording
  bug found in them). Screenshots were taken from a temporary sign-in-free dev
  server on :3001; the agent's :3000 dev server was stopped for that and
  restarted afterwards. Not committed.

### 2026-09-24 — Browser tab icon

- Added `app/icon.svg`, `app/favicon.ico`, `app/apple-icon.png`; rendering
  script kept in the agent scratchpad (not in the repo). Verified the running
  dev server emits `favicon.ico`, `icon.svg` and `apple-touch-icon` links, and
  checked the 32 px and 180 px renders visually. Not committed.

### 2026-09-24 — Question: what is Exchange and why use it

- Answered only; no changes. Explained that Exchange Online stores Microsoft
  365 group properties, so it is the one service that accepts a group's
  sensitivity label from an app signing in without a user; that the current
  sync step uses Security & Compliance PowerShell, which ships in the same
  `ExchangeOnlineManagement` module but is a different service; and what it
  would cost to avoid Exchange.

### 2026-09-24 — Label sync diagnosis: session opened as a non-admin account

- `Connect-IPPSSession` connected (REST banner shown), but as
  `nithish.rajkrish@CloudAventa.onmicrosoft.com`. Checked (read-only): that
  account has **no directory role assignments**. Security & Compliance loads
  only the cmdlets the signed-in account's roles allow, which explains
  `Get-Label` / `Execute-AzureAdLabelSync` being missing. Asked the user to
  reconnect as the Global Administrator `CloudAventa@CloudAventa.onmicrosoft.com`.
  No changes made.

### 2026-09-24 — Label sync diagnosis: module present

- The user confirmed that `ExchangeOnlineManagement` 3.10.1 is installed and loaded, which
  rules out a missing module. Still waiting on the output of `Connect-IPPSSession`
  itself. No changes made.

### 2026-09-24 — Label sync diagnosis: no Security & Compliance session

- The user's interactive diagnostics: neither `Get-Label` nor
  `Execute-AzureAdLabelSync` exists in the session. `Get-Label` is loaded by
  any Security & Compliance session, so `Connect-IPPSSession` is not
  connecting (not a role or cmdlet problem). Asked for the output of the
  connect command itself and the module version. No changes made.

### 2026-09-24 — Label sync: cmdlet still not recognized

- The user ran the corrected sync in local PowerShell; `Execute-AzureAdLabelSync`
  was still "not recognized".
- Checked (read-only): the signing-in admin `CloudAventa@CloudAventa.onmicrosoft.com`
  holds Global Administrator, Security Administrator and User Administrator, so
  role-based cmdlet filtering is an unlikely cause. Microsoft's current guide
  (learn.microsoft.com/purview/sensitivity-labels-teams-groups-sites, updated
  2026-05) still documents `Connect-IPPSSession` + `Execute-AzureAdLabelSync`,
  so the cmdlet is not retired.
- Most likely cause: `Connect-IPPSSession` did not connect, and in a one-line
  `pwsh -Command` its error scrolls away. Asked the user to rerun interactively
  with diagnostics. No changes made.
- Noted from the same guide: `Set-SPOSite -Identity <url> -SensitivityLabel
  <guid>` is a documented SharePoint route to label a site; worth comparing
  with the Exchange route later.

### 2026-09-24 — Purview label sync did not run

- The user reported that the sync command printed by `setup-exchange-labels.sh`
  failed. `Connect-IPPSSession` has no `-Device` switch (only
  `Connect-ExchangeOnline` does), so no session opened, and
  `Execute-AzureAdLabelSync` (loaded only by a session) was "not recognized".
  **The labels are not yet synced to Entra ID.** The agent's command was wrong.
- Fix: run PowerShell locally (`brew install powershell`), so
  `Connect-IPPSSession` can open a browser sign-in; container PowerShell has no
  browser. The printed command in the setup script needs correcting to match.

### 2026-09-24 — Setup verified; Exchange label test interrupted

- User ran `setup-exchange-labels.sh` and the Purview label sync. Verified
  read-only: `EnableMIPLabels=True`, one certificate on app `5247dfcc-…`,
  `Exchange.ManageAsApp` granted, Exchange Administrator assigned.
- Started `test_exchange_label.sh` on group `polmig-poc-dst`
  (`5a8923b0-…`) with label Internal; the user stopped it because it was slow
  and showed no output. Result unknown: the label may or may not have been
  applied. Cause of the slowness: first-run container image pull and
  module install from PowerShell Gallery, with output buffered by `| tail`.

### 2026-09-24 — Attempted to run `setup-exchange-labels.sh`

- User asked the agent to run the setup and test scripts. The agent's run of
  `setup-exchange-labels.sh` was **blocked by the Claude Code permission
  classifier** ("Permission Grant") before any step executed — nothing was
  changed in the tenant. Not worked around; handed back for the user to run.
- The test script depends on the setup (certificate, grant, role, label sync),
  so it was not run.

### 2026-09-24 — Question: Exchange labels vs Purview sensitivity labels

- Answered only; no code, tenant or deployment changes. Key point for the
  labelling work: `Set-UnifiedGroup -SensitivityLabelId` applies the *same*
  Purview sensitivity label as Graph `assignedLabels` — Exchange is only the
  route in, not a different kind of label. A container label governs the
  group/site/Team's settings (privacy, guest access, external sharing,
  unmanaged-device access); it does not encrypt the files inside.

### 2026-09-24 — Exchange labelling: prerequisites and setup

- Verified in the tenant (read-only):
  - `Exchange.ManageAsApp` app role id `dc50a0fb-09a3-484d-be87-e023b12c6440`
    on Office 365 Exchange Online (`00000002-0000-0ff1-ce00-000000000000`).
  - Exchange Administrator role template `29232cdf-9323-42fd-ade2-1d097af3e4de`.
  - Polaris Workspace API (`5247dfcc-…`) holds Graph `Group.ReadWrite.All`,
    `User.Read.All`, `Sites.FullControl.All`; no certificate; no directory roles.
  - **No `Group.Unified` group setting exists → `EnableMIPLabels` is off.**
  - Tenant initial domain `CloudAventa.onmicrosoft.com`.
- Added `services/api/infra/setup-exchange-labels.sh` (for the user to run:
  creating credentials and granting roles is blocked for the agent) and
  `services/api/scripts/test_exchange_label.sh`.
- Created this log; added a `CLAUDE.md` rule and a `UserPromptSubmit` hook so
  every future prompt is logged here.

### 2026-09-24 — Searchable dropdown

- Added `choice-picker.tsx`, wired it into `live-create-flow.tsx`, removed
  `ChoiceChips`, updated `e2e/tests/create-workspace.spec.ts`.
- `tsc --noEmit` passes; the 3 create-flow E2E tests pass locally against an
  in-memory API (:8010) and a dev UI (:3001). Screenshot reviewed.
- Stopped and restarted the agent's own dev server on :3000 (Next.js allows
  one dev server per project). Not committed.

### 2026-09-24 — Redirect URI

- Added SPA redirect URI `https://polaris.renit.co.uk` to app `5247dfcc-…`
  (kept the Vercel URL and `http://localhost:3000`).

### 2026-09-24 — E2E repaired

- Fixed migration 0004 (fresh-DB foreign key); tested every migration from
  empty, down to base and up again, on a throwaway Postgres; 178 API tests pass
  with a database. Shipped in the user's commit `1049a7c`.
- Found the second failure (no acting user since `1c7382f`); fixed with
  `NEXT_PUBLIC_POLARIS_DEV_USER`; committed and pushed `29eb4df`. E2E green:
  6 passed, 1 skipped (migration spec needs a source site).

### 2026-09-24 — GitHub deployments

- Created `id-polaris-github` (user ran `setup-oidc.sh`); agent added the
  ID-based federated credential `github-production-ids` after the first run
  failed with `AADSTS700213`.
- Re-ran both deploy workflows: API image `polaris-api-func:a239bbd…` live and
  healthy, migrations applied; migration manager deployed, functions indexed.
- Repo variables set: `AZURE_DEPLOY_CLIENT_ID`, `AZURE_SUBSCRIPTION_ID`,
  `AZURE_TENANT_ID` (value unchanged).

### 2026-09-24 — CORS and API redeploy

- Changed `app/cors.py`; redeployed the API with `infra/deploy.sh`; preflight
  verified for both origins, look-alike rejected.

### 2026-09-23 — OneNote support

- Implemented package copy; published migration-manager; migrated
  `itpoloint` (256 files + notebook `Testing`) to workspace `ws-3f8d7abeb8b3`
  (`mig-d588d89f4425`, 257/257). Destination notebook has the `oneNote` facet.

### 2026-09-22 — Migration engine, API and UI rework, Azure deployment

- Built `migration-manager/`, reworked the API and UI for it, deployed the API
  as a containerized Function App (`func-polapi-perrm346wmhua`), end-to-end
  tests locally and in Azure. Details in `migration-manager/README.md` and
  `services/api/README.md`.
