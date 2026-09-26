# Multiplex migration: design

**Status:** Draft, scope decided · **Date:** 2026-09-25 · **Extends:** `migration-manager/`
**First slice:** Azure Files → Azure Files, then Azure Files → SharePoint Online.
On-prem sources are deferred.

This document evaluates the proposed multiplex migration architecture (canonical
model, capability declarations, policy compiler, durable orchestration) against
the platforms involved and the code we already run. It then specifies the
design and what changes in `migration-manager`. The scope decisions are
recorded in §14.1; the questions still open are in §14.2.

---

## 1. Summary

We move content between heterogeneous stores — Windows/SMB file shares, Azure
Files, SharePoint Online, Blob and ADLS Gen2 — through **one typed canonical
model**. Each store has a reader and a writer, plus a **machine-readable
capability declaration**. A **policy compiler** runs over the whole job before
any byte moves. It turns canonical items plus the destination's capabilities
into an execution plan and a loss report, under one hard rule: **access must
never widen**.

**Verdict on the proposal:** the architecture is right. Adding a store means
one adapter, not N² converters, and compiling before transfer is what makes a
"no widening" guarantee provable rather than aspirational. Ten changes are
needed before it is safe to build (§4). The six that affect correctness:

1. **Keep native security alongside the canonical ACL.** Normalising an NTFS
   descriptor to `{scope, principal, rights, effect, inherited}` loses
   propagation flags, ordering and owner. File share → file share must be
   lossless, so same-dialect moves pass the native descriptor through, with
   identities remapped.
2. **Compute effective permissions the way Windows does.** Deny does not always
   win: an explicit Allow beats an inherited Deny. Share-level permissions
   intersect with NTFS. And "per principal" has to mean per *membership class*
   (§8.3), or group overlaps are missed.
3. **"Never widen" is a point-in-time guarantee.** Any allow-only rewrite of a
   Deny freezes group membership at migration time. That has to be reported,
   not hidden.
4. **Security must land before content is visible.** The proposed order,
   `WriteToDestination` then `ApplySecurity`, exposes every file with its
   parent's permissions until the second call. Writers must create objects with
   their final ACL, or stage and then publish.
5. **Batch the fan-out; don't create a sub-orchestration per file.** Per-file
   instances don't scale in Durable Functions. Keep today's batching, with
   per-item idempotency inside each batch.
6. **"All or nothing per item" is a property of each adapter.** It is declared
   in the adapter's commit protocol, not assumed.

---

## 2. Where we are today

`migration-manager` moves SharePoint → SharePoint through the Graph drive API:

- **Orchestration:** a Durable orchestrator enumerates the source, prepares
  destination folders, copies files in batches of up to 100 files / 256 MB in
  parallel waves, then summarises. Status goes out on Event Grid with sequence
  numbers.
- **OneNote notebooks** are copied server-side.
- **Idempotency:** skip-on-exists, keyed by destination path.
- **Permissions and metadata:** not migrated. Only created/modified timestamps
  are carried.
- **Models:** `models.py` defines only `SharePointLocation`.
- **Placeholders:** `clients/file_share.py` and `clients/blob_client.py` are
  empty.

**Kept:** the orchestrator skeleton and scheduling timer, batching, status
events and sequence guard, retry wrapper, the fake-service test style, and the
Event Grid / queue contract with the Polaris API.

**Replaced:** the SharePoint-specific `engine.py` pipeline becomes the
SharePoint adapter pair behind generic interfaces.

---

## 3. Concepts: inheritance and deny

### 3.1 What "inheritance" means on each platform

| Platform | Model | "Breaking" inheritance |
|---|---|---|
| **NTFS / Azure Files** | Every ACE carries inheritance flags: object inherit (OI), container inherit (CI), inherit only (IO), no propagate (NP). An object's DACL holds *explicit* ACEs and *inherited* ACEs (marked `ID`) together. | Setting the DACL *protected* (`P` in SDDL) stops parent ACEs flowing in. Explicit ACEs can be added without breaking anything. |
| **SharePoint Online** | Permissions attach to securable objects (site, library, folder, item). An object either inherits its parent's role assignments wholesale or has its own **unique scope**. There's no per-entry inheritance. | "Stop inheriting" copies the parent's role assignments onto the object (by default), after which it diverges. Each break is one unique scope. |
| **ADLS Gen2** | POSIX ACLs. A directory's *default* ACL is copied onto children **at creation only**. | There's no live inheritance to break: changing a parent never changes existing children. |
| **Blob (flat)** | No per-object permissions. Access comes from Azure RBAC at account/container scope (optionally with ABAC conditions on path or tags) and SAS. | Not applicable. |

**SharePoint limits that matter.** A library supports **50,000** unique
permissions and Microsoft recommends staying under **5,000**. When a list,
library or folder holds **more than 100,000 items**, you can't break (or
restore) inheritance **on that container**, but you can still break it on
individual items inside it, up to the unique-permission limit. The compiler
therefore checks both the per-library scope count and whether any container
it needs to break exceeds 100,000 children.

### 3.2 How Deny works on each platform

| Platform | Deny? | Evaluation |
|---|---|---|
| **NTFS / Azure Files** | Yes | ACEs are evaluated **in order** until every requested right is granted or any is denied. The canonical order is: explicit deny, explicit allow, inherited deny, inherited allow. So an **explicit Allow overrides an inherited Deny**. Share-level permissions are intersected with the NTFS result. |
| **SharePoint Online** | No | Role assignments are unioned. There's no construct that subtracts access. |
| **ADLS Gen2** | No | The first matching identity class wins (owner, then named user, then groups, then other), capped by the mask. Removing an entry isn't a deny: a group that grants access still grants it. Azure RBAC is evaluated **before** ACLs, so a container-level data role bypasses them completely. |
| **Blob (flat)** | No (in practice) | RBAC is allow-only for customers. Azure *deny assignments* exist but can't be created directly, only by platform features such as managed applications, so they're not a per-object mechanism. |

**Consequence.** File share → file share (NTFS semantics to NTFS semantics) is
the only pair where Deny survives natively. Every other destination needs the
compiler's allow-only rewrite, or fails closed.

---

## 4. Evaluation of the proposal

| # | Proposed | Verdict | Change |
|---|---|---|---|
| 1 | Canonical model with typed properties, per-algorithm hashes, principals in one identity space, normalised ACL | **Keep** | Add native passthrough, propagation flags, owner/group, a share-level scope, and an atomic rights vocabulary (§5). |
| 2 | Capability declarations, machine-readable | **Keep** | Add commit protocol, exposure-on-write behaviour, `rbacOverridesAcl`, ACL entry and descriptor-size limits, and identity auth modes (§7). |
| 3 | Effective permissions with "Deny overriding Allow" | **Fix** | Use ordered evaluation (explicit Allow beats inherited Deny), intersect share permissions, and evaluate per membership atom (§8.3). |
| 4 | Hard invariant: never widen, fail closed | **Keep** | Define it formally (§8.5) and prove it with each destination's own evaluator. Report that allow-only rewrites are point-in-time (`SEC_MEMBERSHIP_SNAPSHOT`). |
| 5 | Per-item sub-orchestration | **Change** | Use batch activities inside shard sub-orchestrations. Per-file instances multiply history rows and cost with no reliability gain (§9). |
| 6 | `WriteToDestination` → `ApplySecurity` | **Change** | Security first: create with the final ACL, or stage then publish (§9.3). The proposed order leaks content through the parent's permissions. |
| 7 | `ResolveIdentities` per item | **Move** | Resolve once per job during compilation, for distinct principals only. Items look them up (§6). |
| 8 | Each item fully committed or not at all | **Qualify** | Atomicity differs per store, so it becomes a declared commit protocol per adapter (§7, §9.3). |
| 9 | Plan held by the orchestrator | **Change** | Store the manifest, plan and loss report as blob artefacts and pass references. Durable payloads and history can't hold a large job. |
| 10 | SharePoint via the Migration API | **Agree, later** | Best for fidelity (authors, versions, role assignments in the package) and throughput. It needs a SharePoint app permission with a certificate and a packaging pipeline. Graph stays for small jobs. |

---

## 5. Canonical model (v1)

Versioned as `polaris.migration/v1`. The models are written in Pydantic; JSON
Schema is generated from them and checked in under
`migration-manager/canonical/schema/`. Manifests are stored as JSON Lines
shards in blob storage, never as one document.

```python
class Item:
    schema: Literal["polaris.migration/v1"]
    id: str                    # stable, adapter-scoped: "azfiles:<acct>/<share>#<fileId>"
    path: str                  # POSIX, relative to the job's source root, NFC-normalised
    kind: Literal["file", "folder", "listItem"]
    content: Content | None
    timestamps: Timestamps     # created, modified, changed, accessed; each optional, with precision
    authors: Authors | None    # createdBy / modifiedBy: PrincipalRef
    attributes: set[FileAttribute]         # readOnly, hidden, system, archive, …
    properties: dict[str, Property]        # typed metadata
    versions: list[Version]                # empty where the source has none
    security: Security
    extensions: dict[str, NativeBlob]      # dialect-tagged passthrough, e.g. "ntfs.ads"

class Content:
    size: int
    hashes: dict[HashAlg, str] # {"md5": …, "crc64": …, "quickXor": …, "sha256": …}, never forced to one
    stream: StreamRef          # adapter locator; bytes are never in the model

class Property:
    name: str                  # canonical name after mapping
    source_field: str          # the field it came from
    type: Literal["text", "note", "number", "boolean", "datetime", "choice",
                  "multiChoice", "person", "taxonomy", "lookup", "url"]
    value: Any                 # validated against `type`
    # person → PrincipalRef, taxonomy → {termSetId, termId, label}, lookup → {list, id, display}

class PrincipalRef:
    canonical: str | None      # Entra object ID or a well-known constant; None if unresolved
    kind: Literal["user", "securityGroup", "m365Group", "servicePrincipal",
                  "wellKnown", "local", "unknown"]
    source: SourceIdentity     # {space: "ad-sid"|"entra-sid"|"upn"|"spo-login"|"posix-id", value}
    display: str | None

class Security:
    owner: PrincipalRef | None
    group: PrincipalRef | None # NTFS primary group / POSIX owning group
    protected: bool            # inheritance broken at this node
    entries: list[Ace]         # in source evaluation order
    native: NativeSecurity | None   # {dialect: "ntfs-sddl", value: "O:…G:…D:…"} — kept when the source has one

class Ace:
    principal: PrincipalRef
    effect: Literal["allow", "deny"]
    rights: frozenset[Right]   # atomic rights, below
    inherited: bool
    applies_to: set[Literal["self", "childFolders", "childFiles"]]   # OI/CI/IO
    propagate_once: bool       # NP
    condition: str | None      # conditional ACE; always a loss where unsupported

class ScopeSecurity:           # per job root: SMB share ACL, RBAC on a container
    entries: list[Ace]         # intersected with item security
```

**Rights vocabulary.** Atomic rights mirror the most granular source (NTFS),
so nothing is lost on read:

- **Data:** `readData`/`list`, `writeData`/`addFile`, `appendData`/`addSubfolder`, `execute`/`traverse`
- **Attributes:** `readAttributes`, `writeAttributes`, `readExtendedAttributes`, `writeExtendedAttributes`
- **Deletion:** `delete`, `deleteChild`
- **Control:** `readPermissions`, `changePermissions`, `takeOwnership`, `synchronize`

Bundles such as `Read`, `Modify` and `FullControl`, SharePoint roles and POSIX
`rwx` are defined **as sets of atomic rights** in each capability declaration.
That is what makes "is this grant a subset of that one" computable.

**Identity mapping table** (per job, stored with the plan):

```json
{ "source": {"space": "ad-sid", "value": "S-1-5-21-…-1107"},
  "canonical": "8c3e…-object-id", "kind": "user",
  "relation": "equal", "method": "onPremisesSecurityIdentifier", "resolvedAt": "…" }
```

`relation` is `equal` or `narrower`, **never broader**. A mapping that widens
is rejected when the table is loaded.

---

## 6. Identity resolution

The canonical identity space is **Entra object IDs**. Principals are resolved
once per job, during compilation, for the distinct principals the scope uses.
A share usually has hundreds of distinct principals across millions of files,
not millions.

Resolution order:

1. **Entra SIDs** (`S-1-12-1-a-b-c-d`) encode the object ID deterministically.
   No lookup is needed.
2. **On-prem AD SIDs** are resolved with the Graph filter
   `onPremisesSecurityIdentifier eq '<sid>'` on users and groups, which works
   for identities synced by Entra Connect.
3. **Explicit mapping file** for local accounts and other SIDs in the
   tenant's own shares that won't resolve. Everything maps into the same
   tenant (D7); a mapping file can't point at another tenant.
4. **Well-known SIDs** (Everyone, Authenticated Users, CREATOR OWNER, SYSTEM,
   BUILTIN\Administrators, BUILTIN\Users) map to canonical constants. Each
   destination declares what they translate to, and with which relation. For
   example, NTFS *Everyone* → SharePoint *Everyone except external users* is
   `narrower`, so it's allowed.

**When a principal can't be resolved:**
- An **Allow** entry is dropped. That narrows access: `ID_UNRESOLVED_ALLOW`,
  degraded.
- A **Deny** entry is dropped only if the principal provably can't exist at
  the destination, for example an orphaned SID confirmed as deleted in the
  source directory. Otherwise it's `ID_UNRESOLVED_DENY`, **blocking**: an
  unknown group from an unsynced domain may have members who hold access
  through another grant.

**Group membership** (transitive, through Graph) is expanded only for groups
that take part in a Deny interaction (§8.3). That keeps Graph traffic
proportional to the problem, not to the size of the share.

---

## 7. Capability declarations

Each adapter ships a declaration as versioned YAML. It is validated at load
and queried by the compiler.

```yaml
id: azure-files-smb
version: 1
security:
  model: ntfs                  # ntfs | spo-roles | posix-acl | rbac-container | none
  deny: true
  orderedEvaluation: true
  perItemAcl: true
  inheritance: live-per-ace     # live-per-ace | live-per-object | copy-on-create | none
  maxDescriptorBytes: 8192      # larger descriptors go through the Create Permission key
  principalSpaces: [ad-sid, entra-sid]
  authModes: [ad-ds, entra-kerberos-hybrid, entra-only]
  rbacOverridesAcl: false
  shareScope: {model: rbac-share-roles, roles: [Reader, Contributor, ElevatedContributor]}
  bundles: {Read: [...], Modify: [...], FullControl: [...]}
content:
  hashes: [md5, crc64]
  maxFileBytes: 4398046511104   # 4 TiB
  versions: none
metadata:
  typed: false
  maxBytes: 8192
  visibleToSmbClients: false    # x-ms-meta isn't exposed over SMB
timestamps: {created: settable, modified: settable, changed: settable}
authors: none
naming: {maxPath: 2048, maxSegment: 255, invalidChars: '"\/:|<>*?', caseSensitive: false}
extras: {alternateDataStreams: verify, reparsePoints: false, hardLinks: false}
commit:
  protocol: create-with-sd-then-rename   # §9.3
  exposureOnWrite: none
  serverSideCopy: {available: true, permissionOverride: true}
throttling: {class: moderate, signals: [503 ServerBusy]}
```

### 7.1 Capability matrix

| | On-prem SMB/NTFS | Azure Files (SMB) | SharePoint Online | Blob (flat) | ADLS Gen2 |
|---|---|---|---|---|---|
| Deny | Yes | Yes | No | No | No |
| Per-item ACL | Yes | Yes | Unique scopes: 50k supported, 5k recommended per library | No | Yes, 32 entries (28 named) per access ACL and per default ACL |
| Inheritance | Live, per ACE | Live, per ACE | Live, per object; no break on containers > 100k items | n/a | Copy on create |
| Principals | AD / local / well-known SIDs | SIDs: AD DS, Entra Kerberos, Entra-only (`S-1-12-1`) | Entra users and groups, M365 groups, SharePoint groups | Entra (RBAC) | Entra object IDs |
| Rights | 14 bits | 14 bits | Role definitions over base permissions | Built-in data roles | r/w/x plus mask |
| Container scope | Share ACL (intersects) | Share-level RBAC roles (intersects) | Site/library | Container RBAC, which is the *only* scope | RBAC evaluated **before** ACL |
| Typed metadata | No (ADS/FCI only) | No (untyped `x-ms-meta`, 8 KiB, invisible to SMB) | Yes (typed columns, schema via Graph) | No (strings, 8 KiB; 10 index tags) | No (strings) |
| Hashes | None native (computed) | MD5, CRC64 | QuickXorHash | MD5, CRC64 | MD5 |
| Versions | No | No (share snapshots only) | Yes (authors/versions settable only via Migration API) | Blob versioning (timestamps not settable) | No |
| Timestamps settable | Yes (restore privilege) | Created / last write / change | Created / modified | No (store as metadata) | No |
| Path limits | 32,767 (long paths) / 255 per segment | 2,048 / 255 | 400 decoded | 1,024 name | 1,024 name (per-segment limit: verify) |
| Commit | Create with SD (SMB2 CREATE context) | Create with SD → put ranges → rename | Graph: upload, then break inheritance (exposure). Migration API: package import (none) | Put blocks → commit list | Create in staging dir → rename (or ACL on create — verify) |
| Throttling | Server / network bound | Per-share IOPS | Aggressive (429 + Retry-After) | Light | Light |

Cells marked *verify* are confirmed against the service before the adapter ships.

---

## 8. Policy compiler

### 8.1 Contract

**Inputs**
- The canonical manifest (all items in scope, with security).
- The source scope security (share ACL / container RBAC).
- The identity map.
- The source and destination capability declarations.
- The destination's live schema: SharePoint library columns via Graph,
  existing paths, and existing group names.
- Job policy (`requireApproval`, `perUserExpansionLimit`,
  `exceptionGroupBudget`, conflict behaviour). Blocking losses always fail
  the job, and exception groups are always available (§14.1), so neither is
  a job option in v1.

**Outputs**
- A plan: per-item decisions (destination path, security to apply, metadata to
  write, commit protocol), content-addressed. Its `planHash` covers the inputs.
- A loss report.
- A job verdict: `ready`, `needsApproval` or `blocked`.

### 8.2 Stages

1. **Resolve identities** (§6).
2. **Compute source effective permissions** per node, per membership atom (§8.3).
3. **Lower** each node to the destination using the most faithful strategy that
   applies:
   - **L0 · Native passthrough.** Same security dialect on both sides
     (NTFS → Azure Files). The security descriptor is copied with SIDs
     rewritten through the identity map. Order, Deny, propagation flags and
     owner are all preserved. If the map is the identity, which happens when
     both sides share the same AD DS or hybrid SIDs, Azure Files → Azure Files
     can use a server-side copy with the source's permissions.
   - **L1 · Canonical direct.** The destination supports allow and deny with
     compatible rights. Canonical ACEs are written in evaluation order.
   - **L2 · Allow-only rewrite** (§8.4).
   - **L3 · Fail closed.** A blocking loss for the node, and its subtree where
     the subtree inherits from it.
4. **Prove the invariant** using the destination's own evaluator (§8.5).
5. **Batch checks:**
   - unique-scope counts per library against the declared limits;
   - containers over 100,000 children that would need breaking;
   - ACL entry limits (ADLS: 32);
   - descriptors over 8 KiB, which go through the Azure Files permission key;
   - path and segment lengths and invalid characters, with proposed renames;
   - metadata type compatibility against the live destination schema;
   - the exception-group budget;
   - that the migration identity holds the permissions the plan needs.
6. **Emit** the plan and loss report, and apply job policy:
   - **Any blocking loss fails the whole job** before anything moves. There's
     no partial mode: an item left behind is a loss the requester didn't
     choose, and a half-migrated share is harder to reason about than an
     unmigrated one.
   - `requireApproval` sends plans with degraded losses to a human.

### 8.3 Effective permissions: membership atoms

"Per principal" is ambiguous when groups overlap, and overlaps are exactly
where Deny matters. The compiler works in **atoms**:

- **Referenced principals.** Let *P* be every principal referenced by the
  node's ACEs and by the scope ACL.
- **Signature.** Each user's signature is the subset of *P* they belong to
  (transitively), plus the well-known principals that always apply
  (Everyone, Authenticated Users).
- **Atom.** An atom is the set of users sharing one signature. It includes a
  "listed nowhere" atom for users covered only by Everyone or Authenticated
  Users.
- **Membership expansion** is needed only to find which atoms are non-empty,
  and only for groups involved in a Deny.

Effective rights for an atom are computed with the platform's algorithm. For
NTFS:

```python
def ntfs_effective(dacl, signature, scope_acl, is_owner) -> Rights:
    granted, denied = set(), set()
    for ace in dacl:                        # actual order, not re-sorted
        if ace.principal not in signature or "self" not in ace.applies_to:
            continue
        if ace.effect == "deny":
            denied |= ace.rights - granted   # bits already granted stay granted
        else:
            granted |= ace.rights - denied
    if is_owner and not has_owner_rights_ace(dacl):
        granted |= {"readPermissions", "changePermissions"}   # implicit owner rights
    return granted & share_effective(scope_acl, signature)    # share ACL intersects
```

Notes:
- A non-canonically ordered ACL is evaluated as written and reported as info.
- Privilege-based access (backup and restore operators) is out of scope and
  stated in the report.
- Conditional ACEs aren't evaluated. Any node that has one is blocking unless
  the destination supports the same condition.

### 8.4 Allow-only rewrite (L2)

For each node, the goal is a set of destination grants *G* such that for every
atom *a*: `rights_dest(a) ⊆ rights_src(a)`, as close to equal as the
destination allows.

1. **Direct grants.** Grant principal *p* the largest destination bundle that
   is ⊆ `rights_src(a)` for **every** atom *a* covered by *p*. Rights are
   rounded **down**, never up.
2. **Deny carve-outs.** When a group *G* is partially denied (some of its
   atoms have fewer rights), grant *G minus D* instead:
   - **per-user grants** when the remainder is at or under
     `perUserExpansionLimit` (default 5). This avoids creating a group for a
     handful of people;
   - otherwise an **exception group**: a Polaris-created Entra security group
     whose members are *G − D*, granted in *G*'s place (§8.7).
3. **Otherwise fail closed** with `SEC_DENY_NOT_EXPRESSIBLE`. With exception
   groups available, this only happens when the job would exceed
   `exceptionGroupBudget`, or when *G* or *D* can't be expanded (a group that
   can't be resolved, or one too large to expand).

Every carve-out adds `SEC_MEMBERSHIP_SNAPSHOT`. After migration, someone who
joins *D* at the source would lose access there, but not at the destination,
because the exception group's membership is fixed. §8.7 covers how that drift
is surfaced afterwards.

### 8.5 The invariant

For every node *n* and every non-empty atom *a*:

```
evaluate_dest(plan(n), a)  ⊆  evaluate_src(source(n), a)
```

`evaluate_dest` is the **destination's** evaluator:
- **NTFS:** ordered ACEs, share intersection.
- **SharePoint:** the union of role bundles.
- **POSIX:** the ADLS identity-class algorithm, **after** container RBAC, which
  takes precedence.
- **Blob:** container RBAC only.

The compiler refuses to emit a plan that violates this; a violation is a bug,
not a loss. The inverse gap (`src − dest`, someone loses access) is a
functional loss, reported as `degraded`.

The guarantee holds for the membership snapshot taken at compile time. The
verification pass (§9.4) re-evaluates against the destination after transfer.

**Which hypothetical people are covered** (settled while building P2):
- **Covered:** someone listed nowhere, and a newcomer to any group the
  item's *source* security references (its descriptor or the source's share
  roles).
- **Not proved:** a newcomer to a group that appears only at the
  destination, such as a site's owners or a destination share role.
  - Who joins those later is a decision about the destination, not
    something the migration causes.
  - Proving it would block every migration into a normal group site,
    because a future site owner always gets Full Control.
  - Where a destination scope is broader than the source's, the job says so
    as `SEC_MEMBERSHIP_SNAPSHOT` (degraded), so a person approves it.
- The property tests use exactly this definition of who's covered.

### 8.6 Loss report

```json
{
  "jobId": "mig-…", "planHash": "sha256:…", "generatedAt": "…",
  "capabilities": {"source": "azure-files-smb@1", "destination": "sharepoint-online@1"},
  "summary": {"blocking": 0, "degraded": 2, "info": 2},
  "entries": [{
    "id": "loss-000017",
    "itemId": "azfiles:polmigsrc/hr#…", "path": "Payroll/2026-salaries.xlsx",
    "category": "security",
    "code": "SEC_MEMBERSHIP_SNAPSHOT",
    "severity": "degraded",
    "detail": "Deny (read, write) for J. Smith inside Allow (modify) for HR-Staff is expressed as Contribute for exception group 'Polaris exception · HR-Staff except J. Smith' (37 members at compile time). People added to HR-Staff or J. Smith's groups later are not reflected.",
    "affectedPrincipals": ["8c3e…"],
    "decision": "exception-group",
    "remediation": "Review drift in recertification (§8.7)."
  }]
}
```

The same item also carries `SEC_DENY_REWRITTEN` and
`SEC_EXCEPTION_GROUP_CREATED` (info), and `SEC_RIGHTS_ROUNDED_DOWN` for
J. Smith's delete right (degraded).

| Code | Default severity |
|---|---|
| `SEC_DENY_NOT_EXPRESSIBLE`, `SEC_STRATEGY_UNAVAILABLE`, `SEC_CONDITIONAL_ACE`, `SEC_UNSUPPORTED_ACE`, `SEC_UNREADABLE_DESCRIPTOR`, `SEC_SCOPE_WIDER`, `SEC_SCOPE_LIMIT`, `SEC_BREAK_ON_LARGE_CONTAINER`, `SEC_EXCEPTION_BUDGET`, `ID_UNRESOLVED_DENY`, `STRUCT_PATH_TOO_LONG`, `STRUCT_INVALID_NAME`, `CONTENT_TOO_LARGE` | **blocking** |
| `SEC_RIGHTS_ROUNDED_DOWN`, `SEC_MEMBERSHIP_SNAPSHOT`, `SEC_SCOPE_NARROWER`, `ID_UNRESOLVED_ALLOW`, `META_TYPE_MISMATCH`, `META_TRUNCATED`, `CONTENT_ADS_DROPPED`, `VERSIONS_DROPPED`, `AUTHOR_NOT_SETTABLE` | degraded |
| `SEC_DENY_REWRITTEN`, `SEC_EXCEPTION_GROUP_CREATED`, `SEC_PROPAGATION_FLATTENED`, `SEC_NONCANONICAL_ORDER`, `SEC_SACL_DROPPED`, `ID_UNRESOLVED_PASSTHROUGH`, `STRUCT_RENAMED`, `TS_NOT_SETTABLE`, `ATTR_DROPPED`, `FILE_ID_CHANGED` | info |

Codes added while building P0:
- `SEC_STRATEGY_UNAVAILABLE`: no lowering exists yet for this pair (SharePoint until P2).
- `SEC_UNSUPPORTED_ACE` and `SEC_UNREADABLE_DESCRIPTOR`: entries the parser
  won't guess about, such as object ACEs or malformed SDDL.
- `SEC_SCOPE_WIDER` and `SEC_SCOPE_NARROWER`: destination share-level
  permissions compared with the source's (§8.8).
- `SEC_SACL_DROPPED`: audit entries, out of scope (Q7).
- `ID_UNRESOLVED_PASSTHROUGH`: an orphaned SID carried unchanged. In a single
  tenant it means the same at both ends.
- `STRUCT_PATH_TOO_LONG`, `STRUCT_INVALID_NAME`, `CONTENT_TOO_LARGE`: checks
  against the destination's naming and size limits. Renaming instead of
  blocking comes later.
- `ATTR_DROPPED`: file attributes the destination can't carry.

### 8.7 Exception groups

Migrations create Entra security groups to express Deny carve-outs (§14.1,
D5). They're needed only for destinations without Deny. Today that's
SharePoint; Blob and ADLS come later. Azure Files → Azure Files never creates
one, because Deny passes through natively (L0).

**Shape.**
- A security group only: `securityEnabled: true`, `mailEnabled: false`,
  `isAssignableToRole: false`. It's not a Microsoft 365 group, so it has no
  mailbox or site of its own.
- Named from the carve-out, for example `displayName`
  "Polaris exception · HR-Staff except J. Smith" and `mailNickname`
  `pol-exc-<12 hex>`.
- The `description` holds the job ID and the object IDs of *G* and *D*.

**Identity and reuse.**
- The key is `sha256(G, sorted(D), membershipSnapshotHash)`.
- A group is reused within a job, and across jobs only when the key matches
  exactly.
- Reusing on *(G, D)* alone would mean editing an existing group's membership,
  which silently changes access to items migrated earlier.

**Membership.**
- Members are the transitive users of *G* minus the transitive users of *D*,
  taken at compile time.
- Nested groups are flattened. That's part of `SEC_MEMBERSHIP_SNAPSHOT`.
- Guests in *G* stay in, because they have the same access at the source.

**Ownership.**
- The migration service principal is the only owner. The app keeps control
  of the group, and people don't edit it outside Polaris.
- Polaris records each group in a new `exception_groups` table: key, Entra
  object ID, *G*, *D*, snapshot hash, creating job, and the destination scopes
  that grant it.

**Creation.**
- Groups are created in `prepare_destination`, before any content moves.
- Creation is idempotent by key: look up the group by `mailNickname` first.
- New groups take time to replicate from Entra to SharePoint. The writer
  resolves each group at the destination (`ensureUser`), with retry, before
  it grants anything. On timeout the job fails, and no content has moved.

**Permissions for the migration identity.**
- `Group.Create` to create groups.
- `GroupMember.ReadWrite.All` to add members beyond the 20 allowed inline on
  create.
- Check that these are the least privilege needed before building.
- Both need admin consent.

**Budget.**
- `exceptionGroupBudget` defaults to 50 per job.
- A plan that needs more is blocked with `SEC_EXCEPTION_BUDGET`, which usually
  means the source ACLs need restructuring rather than more groups.

**Drift and lifecycle.**
- **Visibility:** exception groups appear in the site access dashboard as
  "Created by migration", with a link to the job and its loss report.
- **Daily drift check** (built in P2: the `exception_group_drift` timer in the
  engine, reading a registry of created groups from the job store): compares
  each group with the *current* `members(G) − members(D)` in Entra. *D* is
  the principals the source denied, recorded in the plan. Both directions
  go out as a `Polaris.Migration.ExceptionGroupDrift` event, which the API
  stores against its `exception_groups` row and shows in the UI:
  - someone added to *D* who is still in the exception group should lose
    access, and the certifier removes them;
  - someone added to *G* who is missing narrows access, which is safe; the
    certifier can add them.
- **Remediation is manual (D6).** The drift check only reports. The
  certifier removes or adds members during recertification, and the change
  is recorded against the exception group in Polaris. Polaris never edits an
  exception group's membership after creation. Automatic sync would make
  access follow Entra rather than the approved plan.
- **Deletion:** Polaris deletes an exception group when no destination scope
  grants it any more, or when the migration is rolled back. Entra keeps
  deleted groups restorable for 30 days.

### 8.8 Share-level permissions (scope security)

Share-level permissions intersect with every item's NTFS result. So even a
descriptor copied byte for byte (L0) widens access when the destination share
is broader than the source's. The compiler handles this in two steps.

1. **A membership-independent check, once per job.** Scopes are allow-only
   unions. So `dest(S) ⊆ src(S)` holds for *every* possible set of
   principals S exactly when each destination grant to principal *p* is
   covered by the source's grants to *p* and to the implicit principals
   (Everyone, Authenticated Users). If it holds, every L0 item is proved
   without looking at a single group membership.
2. **Otherwise, a per-descriptor proof over atoms.** Atoms come from the
   descriptor's and both scopes' principals, and the result is cached per
   distinct descriptor. An item any atom would gain on is blocked
   (`SEC_SCOPE_WIDER`). If no item is blocked, the job still records
   `SEC_MEMBERSHIP_SNAPSHOT`: the plan is safe for today's memberships only.

A destination that is *narrower* is reported as `SEC_SCOPE_NARROWER`
(degraded), because people lose access they had.

**Roles that bypass file ACLs** (found while building P1):
- **Which roles:**
  - *Storage File Data SMB Admin* and *SMB MI Admin* carry backup
    semantics over SMB.
  - The *Privileged Reader* and *Privileged Contributor* roles read and write
    any file over REST.
  - *SMB Take Ownership* lets its holder take ownership of any file.
- **How they're modelled:** as scope `overrides`, so effective rights are
  `(item ∩ entries) ∪ overrides`. Treating them as intersecting would
  understate what the destination allows.
- **Checks:** the same membership-independent check runs separately on
  overrides.
- **Unknown or conditioned roles fail closed:**
  - an unrecognised role whose definition carries file data actions, such
    as a custom role, raises;
  - so does an assignment with an ABAC condition, because ignoring the
    condition would overstate the *source*.

**The migration identity is left out of the comparison.** It needs
Privileged Reader on the source and Privileged Contributor on the
destination, which would otherwise count as a widening on every item. Its
grants are removed from both scopes before comparing (`SEC_MIGRATION_IDENTITY`,
info), and the report asks for them to be removed after the job.

---

## 9. Orchestration

### 9.1 Job flow

```
migration_orchestrator (one per job)
 ├─ wait for notBefore                                  (exists today)
 ├─ enumerate            → blob: jobs/{id}/manifest/*.jsonl   (sharded by directory)
 ├─ resolve_identities   → blob: jobs/{id}/principals.json
 ├─ compile              → blob: jobs/{id}/plan/*.jsonl, loss-report.json
 ├─ gate: blocked → end PolicyBlocked
 │        needsApproval → status AwaitingApproval,
 │                         wait_for_external_event("PlanDecision", timeout)
 ├─ prepare_destination  (folders parent-first with their security; exception groups, idempotent)
 ├─ transfer: shard sub-orchestrations (≤ 1,000 batches each)
 │      └─ transfer_batch activity × N  (per-destination concurrency)
 ├─ verify: sub-orchestration after transfer completes (batched reads, never interleaved)
 └─ summarise → status + links to the loss report and verification findings
```

- **New status events:** `Compiling`, `AwaitingApproval`, `Verifying`, and a
  terminal `PolicyBlocked`, all published through the existing sequence-guarded
  channel.
- **Approval:** reuses Polaris's segregation-of-duties rule. The requester
  can't approve their own plan.

### 9.2 Idempotency

- **Key:** each item has `key = sha256(migrationId ‖ sourceItemId ‖ planHash)`,
  deterministic and replay-safe.
- **Marker:** writers record the key on the destination object, as Azure Files
  or blob metadata, a SharePoint column, or the Migration API manifest's
  source ID.
- **Before writing:** if an object at the target carries the same key and the
  expected size and hash, the item is already committed and is skipped. If an
  object exists without the key, the job's conflict behaviour applies.
- **SharePoint Migration API:** resubmitting a package **replaces all versions**
  of a file. Each batch's import job ID is recorded under the batch key, and a
  batch is never resubmitted without first verifying what its previous import
  committed.

### 9.3 Commit protocols: security before content

| Adapter | Protocol | Exposure window |
|---|---|---|
| **Azure Files** | Directories are created parents first with their final descriptor and the key marker. The destination root must be new: Polaris never changes permissions on a directory it didn't create.<br>For each file:<br>1. `Create File` at `~polaris-<key>.tmp` next to the target, with the final descriptor (inline, or a permission key if over 8 KiB), `x-ms-file-property-semantics: Restore` (x-ms-version 2026-02-06+) so it's applied exactly, and the key marker in metadata.<br>2. Stream the content: `Get File` ranges → `Put Range`, 4 MiB each, with a per-range MD5. Server-side `Copy File` isn't used, because it authorises its source only with a key or SAS and migrations run keyless; `Put Range From URL` with an OAuth source is the server-side option still to evaluate.<br>3. Verify the length and MD5.<br>4. Rename to the final name (replace per conflict policy).<br>5. Set attributes, timestamps and `Content-MD5` last. Set File Properties clears the MD5 unless it's resent.<br>Directory timestamps are set after all files, deepest first. | None: the object never exists without its final ACL. A crash leaves only the temp file, which the retry replaces. |
| **SMB (on-prem, deferred)** | SMB2 CREATE with a security-descriptor create context on a temp name, write, set basic info, rename. | None |
| **SharePoint (Graph + REST)**, built in P2 | 1. The job root is created and given its planned permissions before anything goes in. The root must be new.<br>2. Exception groups are created (idempotent by `mailNickname`) before any folder.<br>3. A `_polaris-staging` folder under the root gets unique permissions with **no grants**.<br>4. An item whose grants equal its parent's is created in place: it inherits exactly the plan.<br>5. An item with its own permissions is uploaded or created in staging, given them through SharePoint REST (`breakroleinheritance(copyRoleAssignments=false)`, then `addroleassignment`), then moved into place. Unique permissions travel with a moved item.<br>6. Committed items are recorded in the job store's commit log. A marker column would change the library's schema.<br>7. Staging is deleted at the end. | None: nothing is ever reachable through a parent with more access than planned. Staging is visible only to site administrators, who can see everything anyway. |
| **SharePoint (Migration API)**, built in P3 | Folders, exception groups and the staging folder are created as for Graph.<br>Per batch, a package imports **files only, with no role assignments**:<br>- a file that inherits lands in its final folder, whose permissions already are the plan's;<br>- a file with its own permissions lands in the no-grant staging folder, then gets its permissions through REST and moves into place.<br>The package uses SharePoint-provided containers with mandatory AES-256-CBC (their key, a fresh IV per blob in `IV` metadata) and a snapshot on every blob. The job is polled with `GetMigrationJobProgress`. File IDs are UUID5 of the idempotency key, so a re-import replaces rather than duplicates. Pending markers let a retry confirm what already landed instead of re-importing. | None. It doesn't rely on package role assignments, whose atomicity Microsoft doesn't document. |
| **Blob** | Put blocks, then commit the block list with metadata. | Container scope only, which is the destination's whole security model |
| **ADLS Gen2** | Create in a staging directory whose ACLs are migration-only, set the ACL, then rename (or set the ACL on create — verify). | None |

**Retries.**
- Activities keep today's retry options, which handle crashes and platform
  faults.
- Adapters honour `Retry-After`, 429 and `ServerBusy` themselves.
- A non-transient failure is an item result (`HardFailure`), never an
  exception out of the batch. That's the current `copy_batch` contract,
  unchanged.

### 9.4 Verification

After the transfer phase completes, a separate pass:
- re-reads each destination object's security (descriptor, role assignments or
  ACL) and metadata;
- re-evaluates effective rights per atom;
- diffs against the plan.

Any mismatch is a job-level finding. A widening mismatch marks the job
`PartiallySucceeded` with a security finding, however many files copied.

---

### 9.5 SharePoint Migration API: what's confirmed and what isn't (P3)

Checked against Microsoft Learn's migration API and content-migration schema
pages on 2026-09-26.

**Documented, and relied on:**
- `CreateMigrationJobEncrypted` (REST body with `options.AES256CBCKey`) and
  `GetMigrationJobProgress` (poll about once a minute).
- Encryption is mandatory with SharePoint-provided containers: AES-CBC-256,
  a unique IV per blob, including the manifests.
- Every blob needs a snapshot.
- `SourceType` is mandatory in ExportSettings.
- Resubmitting a file replaces it and all its versions.
- Packages should stay under 250 MB or 250 items.

**Not documented, so the design doesn't rely on it:**
- An item imported atomically with its role assignments.
- The package's permission semantics: `ObjectType` values, built-in role IDs,
  and the Entra group login. Permissions go through REST instead, and files
  land only where permissions are already right.

**Unconfirmed, and to verify on the first tenant run:**
- the REST forms of `ProvisionMigrationContainers` and how its response
  encodes `EncryptionKey`;
- whether the user map is read as `UserGroup.xml` or `UserGroupMap.xml`
  (both are written);
- that `FileValue` names the content blob;
- whether a File needs a companion ListItem object;
- whether managed-identity app-only tokens are accepted.

## 10. File share → file share (first slice)

### 10.1 Order

1. **Azure Files → Azure Files**, within one tenant, same account or across
   accounts. It's entirely in the cloud, so it can be built and tested in the
   tenant now. It exercises the canonical model, NTFS evaluation, L0
   passthrough, the commit protocol and verification.
2. **Azure Files → SharePoint Online.** This reuses the Azure Files reader and
   adds the SharePoint writer's security path: the SharePoint evaluator, L2
   allow-only rewrite and exception groups (§8.4, §8.7, §10.6). It's the
   first pair where Deny has to be rewritten rather than copied.
3. **Deferred:** on-prem SMB sources (§10.3), and SMB → SMB.

### 10.2 Reading Azure Files

- **Listing:** `List Directories and Files` with timestamps, attributes and
  permission keys.
- **Security:** `Get Permission` by key. Files share descriptors by key, so
  the reader caches by key; a share usually has few distinct descriptors.
- **Share-level permissions:** these are RBAC roles on the share, or the
  account's default share-level permission. They're read through ARM and
  intersected with each file's security.
- **Authentication:** the Function's managed identity with
  `x-ms-file-request-intent: backup` and *Storage File Data Privileged
  Reader/Contributor*. Backup semantics read and write regardless of each
  file's ACL, as backup software does.

### 10.3 On-prem SMB (deferred)

On-prem sources are out of scope for now (§14.1, D1). Nothing in the first
slice connects to on-prem networks. The design keeps room for them: an SMB
reader is one more adapter behind the same interfaces, and the NTFS evaluator
and L0 passthrough already cover its security. When it's picked up, there are
two options for reaching the file server without VMs:

- **VNet-integrated Function** (Flex Consumption supports VNet integration)
  reaching the file server over VPN or ExpressRoute, using `smbprotocol` (pure
  Python SMB 2/3).
- **A small on-prem agent** that reads locally and streams to the job's
  staging storage.

**On-prem SIDs without on-prem connectivity.** An Azure Files share joined to
AD DS, or one using hybrid identities with Entra Kerberos, holds on-prem AD
SIDs in its descriptors. Those still resolve through Graph
(`onPremisesSecurityIdentifier`) with no network path to the domain, so §6
step 2 stays in scope.

### 10.4 What doesn't survive, even NTFS → NTFS

These become loss entries rather than surprises:
- **File content and structure:**
  - alternate data streams (Azure Files support to verify);
  - reparse points, junctions and symlinks;
  - hard links;
  - EFS-encrypted files (unreadable without the key: blocking or excluded);
  - sparse files (materialised at the destination).
- **Security details:** SACL audit entries (out of scope unless requested;
  they need the security privilege); share-level permissions coarsened to
  three RBAC roles (rounded down).
- **Identifiers and names:** file IDs change (info, for applications that
  store them); 8.3 short names; DFS links (out of scope).

**Identity.** Migrations are single-tenant (D7), so both shares see the same
identities. The identity map is the identity, and every file can use
server-side `Copy File` with `x-ms-file-permission-copy-mode: source`. The
compiler still resolves every SID. That catches orphaned SIDs and feeds
verification, and it's the same step Azure Files → SharePoint needs.

### 10.5 Worked example A: Deny, Azure Files → Azure Files (lossless)

`polmigsrc/hr/Payroll/2026-salaries.xlsx`. The identities are cloud-only
(`S-1-12-1-…`), and the share-level role grants HR-Staff and FileAdmins
*Storage File Data SMB Share Elevated Contributor*. The effective result
therefore comes from NTFS alone.

```
O:S-1-12-1-…(FileAdmins) G:S-1-12-1-…(FileAdmins)
D:AI(D;;FRFW;;;S-1-12-1-…(J.Smith))         explicit Deny    J. Smith    read+write
    (A;ID;0x1301bf;;;S-1-12-1-…(HR-Staff))   inherited Allow  HR-Staff    Modify
    (A;ID;FA;;;S-1-12-1-…(FileAdmins))       inherited Allow  FileAdmins  Full
```

**Atoms.** J. Smith is in HR-Staff:
- `{HR-Staff}`: HR-Staff members other than J. Smith
- `{HR-Staff, J.Smith}`: J. Smith
- `{FileAdmins}`
- `{HR-Staff, FileAdmins}`: only if someone is in both groups

**Effective rights** (ordered evaluation):

| Atom | Result |
|---|---|
| HR-Staff | Modify (`0x1301bf`) |
| J. Smith | Deny `FRFW` (`0x12019f`) is evaluated first, then Allow Modify grants what's left: **`DELETE` + `FILE_EXECUTE` (`0x10020`)**. J. Smith can't read or write the file, but *can still delete it*. The raw ACE list hides that; effective evaluation shows it. |
| FileAdmins | Full Control |

**Lowering.**
- **Strategy:** L0. Same tenant, so the identity map is the identity.
- **Applied:** the temp file is created with the *planned* descriptor
  (`Restore` semantics), the content is streamed in, and the file is renamed
  into place. The planned descriptor is what was proved; it drops the SACL
  and any other difference the plan introduces.
- **Proof:** the destination evaluator (NTFS) returns identical rights for
  every atom. The invariant holds with equality.

**Loss report:** one info entry, `FILE_ID_CHANGED`. Nothing is lost, and
J. Smith's delete right is preserved too. That matters: a tool that
"simplifies" the ACL would silently change it.

### 10.6 Worked example B: the same file → SharePoint Online

SharePoint has no Deny, so this goes through L2. The declared bundles:
- **Contribute** = Read ∪ {writeData, appendData, delete, writeAttributes}, which is ⊆ Modify.
- **Read** = readData, attributes, extended attributes, synchronise. It
  deliberately leaves out NTFS *execute*: SharePoint doesn't execute files,
  and with execute in it, a plain NTFS Read (`FR`) would map to no role at
  all, so people would lose read access.
- **Every SharePoint role includes view and open**, so none is ⊆
  `{delete, execute}`.

As built, carve-outs are made only for members who would *gain* from one.
So someone who already gets the larger role through their own grant doesn't
cause a redundant group.

| Attempt | Result |
|---|---|
| Grant HR-Staff *Contribute* | J. Smith's atom would get read and write, which isn't ⊆ `{delete, execute}`. **Rejected** by the invariant. |
| Per-user grants to HR-Staff − J. Smith | 37 users > `perUserExpansionLimit` (5). Not used. |
| **Exception group** `pol-exc-…` = HR-Staff − J. Smith (37 members, snapshot), granted *Contribute*; FileAdmins *Full Control*; J. Smith nothing | **Chosen.** Holds for every atom. One unique scope on the file, and the group is reused for every other item with the same carve-out. Losses: `SEC_DENY_REWRITTEN` and `SEC_EXCEPTION_GROUP_CREATED` (info); `SEC_MEMBERSHIP_SNAPSHOT` (degraded); and `SEC_RIGHTS_ROUNDED_DOWN` for J. Smith, who loses delete (degraded, a narrowing). |
| The job needs more than `exceptionGroupBudget` groups | **Fail closed:** `SEC_EXCEPTION_BUDGET`. The whole job stops pre-flight with nothing transferred. The report lists which carve-outs drove the count, so the source ACLs can be simplified. |

SPMT, by comparison, is documented as not preserving Deny. It would grant
HR-Staff *Contribute*, and J. Smith would be able to read the salaries file.

---

## 11. Changes to the codebase

```
migration-manager/
  canonical/        v1.py (models), rights.py, principals.py, schema/*.json (generated)     [P0]
  capabilities/     __init__.py (schema, loader), azure-files-smb.yaml, sharepoint-online.yaml [P0]
                    blob.yaml, adls-gen2.yaml (P4)
  dialects/         ntfs.py: descriptors, SDDL parse and emit, canonical view               [P0]
  adapters/
    azure_files/    reader.py: walk over a ShareClient protocol, share-level scope         [P0]
                    client.py (protocols), rest.py (REST, OAuth + backup intent),
                    writer.py (commit protocol), verify.py, arm.py (share scope)          [P1]
    sharepoint/     client.py (protocol), writer.py (staged, security first), rest.py (Graph
                    content + SharePoint REST roles, site administrators)                  [P2]
    entra/          groups.py: exception groups over Graph (Group.Create, GroupMember.ReadWrite.All) [P2]
    blob/  adls/    (P4); smb/ (deferred)
  compiler/         identity.py, atoms.py, evaluators/ntfs.py, compile.py, plan.py, report.py [P0]
                    graph_directory.py (Directory over Graph, Directory.Read.All)          [P1]
                    lower_spo.py (L2 allow-only rewrite), evaluators/spo.py                [P2]
  drift.py          daily exception-group drift check                                     [P2]
  adapters/sharepoint/migration_api/  package.py (manifests), crypto.py, storage.py (SAS blobs,
                    snapshots), client.py (REST), writer.py (import per batch, security first)  [P3]
                    evaluators/{spo,posix,rbac}.py, L2 lowering (P2+)
  store/            job_store.py — manifest, plan and report shards in blob                [P1]
  multiplex.py      activity bodies: enumerate, compile, prepare, copy, finalize, verify    [P1]
  function_app.py   multiplex_orchestrator (approval gate, waves); shard sub-orchestrators
                    when a job outgrows one orchestration's history (later)                [P1]
```

The NTFS descriptor code lives in `dialects/`, not under an adapter, because
the Azure Files adapter, a future SMB adapter and the compiler's evaluator all
share it. Azure Files is read and written in SDDL: it's the default format of
*Get Permission* and is accepted by `x-ms-file-permission`, so P0 has no
binary descriptor codec.

- **`models.py`:** `source` and `destination` become a discriminated union on
  `kind`: `sharepoint | azureFiles`, with `smb | blob | adls` added in later
  phases. Options gain a `security` block (`mode: preserve |
  inheritDestination`, `requireApproval`, `perUserExpansionLimit`,
  `exceptionGroupBudget`).
- **Compatibility:** existing SharePoint requests validate unchanged. They run
  as the SharePoint adapter pair with `security.mode: inheritDestination`,
  which is today's behaviour.
- **Polaris API:**
  - **Built in P1:**
    - `POST /migrations/file-share` (a separate body, so the SharePoint
      request is unchanged);
    - `GET /migrations/{id}/loss-report`: plan hash, verdict, summary, the
      first entries, and verification findings;
    - `POST /migrations/{id}/decision`: approve or reject. It's refused for
      the requester, and it names the plan hash;
    - both accounts must be in `MIGRATION_AZURE_FILES_ACCOUNTS`.
  - **Alembic `0008` (built):**
    - source and destination kinds and locations;
    - `destination_workspace_id` becomes nullable;
    - plan hash, verdict, loss summary and entries;
    - findings;
    - decision;
    - the four new statuses.
  - **P2:** the `exception_groups` table (§8.7) comes with exception groups.
- **UI:**
  - Source and destination type pickers in the migration form.
  - A plan review screen: the loss report grouped by severity, blocking first,
    with Approve and Reject.
  - Exception groups shown as "Created by migration" in the site access
    dashboard, with drift surfaced in recertification.
- **Infra:**
  - A `jobs` container for artefacts in the migration storage account.
  - A test storage account with two SMB shares, using Entra Kerberos for
    cloud-only identities.
  - The Function identity gets *Storage File Data Privileged Contributor* on
    the test account only.
  - For Azure Files → SharePoint: `Group.Create` and
    `GroupMember.ReadWrite.All` on the Function identity, with admin consent.
  - No VNet integration: nothing on-prem is reached.

---

## 12. Testing

- **Invariant property tests** (Hypothesis): generate random ACLs (with Deny,
  non-canonical order, propagation flags and conditional entries) and random
  group memberships. Compile to every capability declaration, evaluate with
  the destination evaluator, and assert `⊆` for every atom. These run in CI
  and are the guarantee's proof.
- **Evaluator golden tests** against known Windows access-check outcomes,
  including the J. Smith delete case.
- **Fake Azure Files**, in the style of `tests/fake_sharepoint.py`: an
  in-memory descriptor store with permission keys, rename and copy.
- **Tenant end-to-end:**
  1. Seed a share with descriptors (including Deny) set over REST, using the
     tenant's real users' `S-1-12-1` SIDs.
  2. Migrate to a second share.
  3. The verification pass must report zero findings.
  4. Migrate the same share to a SharePoint test library. Verification
     must show J. Smith has no access. The exception group must exist with
     the snapshot membership, and a rerun must reuse the group, not create a
     second one.
- **Fake Graph groups** for exception-group creation, replication delay and
  idempotent lookup by `mailNickname`.

---

## 13. Positioning

- **Defensible:** a pre-flight, per-item loss report and a *proved* "no
  widening" invariant, with fail-closed on Deny. SPMT's handling of Deny is
  documented by ShareGate and ClonePartner (third parties). It should be
  checked against Microsoft's own SPMT documentation before we use it
  externally.
- **Not yet verified:** that no competitor treats Blob or ADLS as a
  first-class peer with a no-widening guarantee. Treat it as a hypothesis
  until checked against AvePoint Fly, ShareGate and Quest's current products.

---

## 14. Decisions and open questions

### 14.1 Decided (2026-09-25)

| # | Decision | Effect on the design |
|---|---|---|
| D1 | **No on-prem connectivity for now.** | No SMB reader, VNet integration or agent in scope (§10.3). The identity map covers cloud-only and synced SIDs through Graph. |
| D2 | **Build order:** Azure Files → Azure Files, then Azure Files → SharePoint Online. | P1 and P2 (§15). The SharePoint writer's security path arrives in P2, before the Migration API. |
| D3 | **On-prem network path:** not applicable until on-prem is picked up. | §10.3 lists the options for later. |
| D4 | **Any blocking loss fails the whole job.** | No `excludeItems` mode, and `onBlocking` isn't a job option (§8.2). |
| D5 | **Migrations create Entra security groups for Deny carve-outs.** | Always available, not an opt-in. The lifecycle, ownership, budget and drift handling are in §8.7. |
| D6 | **Certifiers remediate exception-group drift manually.** | The drift check only reports. Polaris never changes an exception group's membership after creation (§8.7). |
| D7 | **Single tenant only.** Source and destination are always in the same Entra tenant. | The identity map is the identity for Azure Files → Azure Files. SIDs are never rewritten across tenants, and there's no cross-tenant mapping file (§6, §10.4). |

### 14.2 Still open

| # | Question | Why it matters | Proposed default |
|---|---|---|---|
| Q6 | Are **share-level permissions** in scope? | They intersect with NTFS; ignoring them could *overstate* the source. | In scope |
| Q7 | Are **SACL / audit ACEs** in scope? | Needs the security privilege on both sides. | Out of scope, reported |
| Q8 | **Cutover:** one-shot copy, or incremental sync plus a final cutover? | Idempotency marker design, and change detection. | One-shot first |
| Q9 | **Who approves** plans with degraded losses? | The approval gate and UI. | Workspace owner + governance approver |

**Risks.**
- **Graph cost of membership expansion.** Mitigated by expanding only groups
  involved in a Deny.
- **Nested-group cycles and very large groups.**
- **The migration identity itself.** Backup semantics can read everything, so
  it needs Key Vault, least-privilege scope, and PIM activation per job.
- **Durable history growth on very large jobs.** Mitigated by shard
  sub-orchestrations.
- **Point-in-time membership** in allow-only rewrites. Mitigated by the drift
  check (§8.7).
- **Exception-group sprawl.** Mitigated by reuse on an exact key, the per-job
  budget, and deletion once nothing grants the group.
- **Broad Graph permissions.** `GroupMember.ReadWrite.All` lets the migration
  identity change the membership of any group, not only its own. Keep it on
  the migration identity only, not the Polaris API.

---

## 15. Phasing

| Phase | Scope | Exit criteria |
|---|---|---|
| **P0** ✅ | Canonical v1, capability schema and declarations, NTFS evaluator, compiler L0 and L3, loss report; fake Azure Files | Property tests green; the §10.5 example compiles to a report with only `FILE_ID_CHANGED`. **Met 2026-09-25.** |
| **P1** 🟡 | **Azure Files → Azure Files.** Reader and writer (REST, backup intent), streamed content (Copy File needs a key or SAS), temp-then-rename commit, verification, job artefacts in blob; API plan and report endpoints; UI plan review and approval | A tenant share-to-share migration with a Deny descriptor verifies with zero findings. **Built and passing in memory (2026-09-26); the tenant run waits on `infra/setup-azure-files-test.sh`.** |
| **P2** 🟡 | **Azure Files → SharePoint.** SID → Entra resolution, SharePoint evaluator, L2 allow-only rewrite, exception groups with the `exception_groups` table and drift check, staged Graph writer with unique scopes | The §10.6 example behaves as specified in every row; verification shows J. Smith has no access at the destination. **Met in memory (2026-09-26): `tests/test_lower_spo.py`, `tests/test_multiplex_spo.py`, and property tests with mutation checks. The tenant run waits on the grants in `infra/setup-sharepoint-destination.sh`.** |
| **P3** 🟡 | SharePoint Migration API writer (fidelity and throughput) | Same results as P2 on a large share, with no exposure window. **Met in memory (2026-09-26): `tests/test_multiplex_spo_api.py`. The tenant run must first confirm the unconfirmed REST forms and schema details (§9.5).** |
| **P4** | Blob and ADLS adapters (RBAC-first evaluator for ADLS) | Invariant tests cover the RBAC-overrides-ACL case |
| Deferred | On-prem SMB reader (§10.3) | — |

---

### References

- Azure Files REST: [Create File](https://learn.microsoft.com/en-us/rest/api/storageservices/create-file) (security descriptor at creation, 8 KiB inline limit, `Restore` semantics, backup intent), [Copy File](https://learn.microsoft.com/en-us/rest/api/storageservices/copy-file) (server-side, `x-ms-file-permission-copy-mode`)
- [ADLS Gen2 access control lists](https://learn.microsoft.com/en-us/azure/storage/blobs/data-lake-storage-access-control) (32 entries, no deny, evaluation order, default ACLs at creation only) and the [access control model](https://learn.microsoft.com/en-us/azure/storage/blobs/data-lake-storage-access-control-model) (RBAC before ACL)
- [SharePoint limits](https://learn.microsoft.com/en-us/office365/servicedescriptions/sharepoint-online-service-description/sharepoint-online-limits) (50,000 / 5,000 unique permissions; the 100,000-item container rule; 400-character paths)
- [Azure Files Entra-only identities](https://azure.microsoft.com/en-us/blog/azure-files-entra-only-identities-advancing-cloud-native-identity-and-security/)
- SPMT and Deny (third party): [ShareGate](https://sharegate.com/blog/sharepoint-migration-tool-user-mapping-and-permissions-metadata), [ClonePartner](https://clonepartner.com/blog/sharepoint-migration-tool-spmt-limits-what-actually-breaks)
