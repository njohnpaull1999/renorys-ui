# Divisions from Taxonomy, with short codes (28 Dec 2026)

## The finding (CloudAventa UAT)

The Create Workspace wizard offered **RBN (RBN)** as a division. Administration → Taxonomy showed
seven active divisions and one deprecated term, **Redburn**.

## Root cause

Taxonomy was never the source of divisions. Two hard-coded lists were:

- `services/api/app/domain/divisions.py` (`DIVISIONS`, the API). It served `GET /divisions` (read by both
  Create Workspace flows, enrolment, agents and Power Platform). It was also used by the creation policy
  check, the naming engine, Settings (Information Barriers, Initial Approval, Controlled Ownership) and the
  `divisions` table seed (`db/bootstrap.py`).
- `lib/divisions.ts` (the web). It fed the Workspace Registration page and the agents fallback.

Taxonomy's Division term set was **seeded once** from the API list. The code went into the description
("Division code IT") because terms had no code field. After that, nothing read Taxonomy back.

So relabelling RBN to Redburn and deprecating it in Taxonomy changed nothing that creation used. The
wizard's "RBN (RBN)" was the hard-coded entry, whose name was literally "RBN". It was not stale cache or
legacy configuration. The UAT read (read-only) confirmed the following:

| Term | Label | Description | Deprecated | Code |
|---|---|---|---|---|
| `division:information-technology` … `division:compliance` | 7 divisions | "Division code IT" … | no | none |
| `division:rbn` | Redburn | Redburn | yes | none |

Two live UAT workspaces still use RBN.

## What changed

- **Single source:** a live registry (`app/domain/divisions.py`) holds Taxonomy's divisions. Taxonomy
  publishes to it when it is read (start-up, `/divisions`, creation, registration, the Settings pages) and
  on every change. `LEGACY_DIVISIONS` is only the first seed.
- **Short code:** Division terms have a mandatory, unique, upper-case `code`, from 2 to 8 letters or digits.
  - Uniqueness covers deprecated terms and every former code.
  - A clash with a deprecated term returns 409, naming the term, and the page offers **Reactivate** instead
    of adding a duplicate.
  - Changing a code keeps the old one in `formerCodes`, so existing workspaces still resolve to the
    division and the old code stays reserved. **Nothing is renamed:** not workspaces, site URLs or access
    groups. New names use the new code.
- **Reconciliation:** done once, on first read, and audited as `taxonomy.division.codes-reconciled`.
  - A code in a "Division code X" description becomes the term's code, and that generated description is
    cleared.
  - Otherwise the code comes from the seed the term was created from, matched by its id
    (`division:rbn` → RBN).
  - Labels, ids, deprecation and edited descriptions are kept.
- **Active-only for new assignments, enforced in the UI and the API:**
  - `GET /divisions` returns active divisions; `?include=all` adds deprecated ones for filters and history.
  - Creation's `division-valid` policy rule refuses a deprecated division, in the live check and at submit.
    Requests already submitted aren't re-checked.
  - Inventory registration and enrolment refuse a deprecated division.
  - Settings lists show every division, so existing configuration that names a deprecated one (Information
    Barriers uses RBN) is never dropped.
- **No redeploy and no stale data:**
  - `/divisions`, creation and registration read Taxonomy as it is at that moment.
  - Taxonomy changes write the `divisions` table straight away. That table is the foreign key target of
    `workspaces.division_code`. Every current and former code is written with the term's current name;
    rows are added or renamed, never removed.
  - The web reads divisions with `no-store`. There is no other cache.
- **Explicit actions:** each row's "⋯" menu has Edit, **Deprecate** or **Reactivate**, and **Delete
  permanently**.
  - Delete permanently is only offered for a deprecated term that no workspace (archived and deleted
    included) and no tag uses. Otherwise it explains that the term stays deprecated for history.
  - Every add, edit, deprecation, reactivation and deletion is audited (`taxonomy.term.*`).
- **Display:** "Name (CODE)" in Taxonomy, Create Workspace, workspace details, My Workspaces filters,
  registration, enrolment and the Governance Report (table, details and division filter).

## Other term sets

Department, Document Type, Business Function and Record Category are used only for workspace tagging.
Tagging already hides deprecated terms (except ones a workspace already has), and the API refuses to apply
a deprecated term anew (`validate_tags`). So they were consistent already, and they get the same explicit
actions.

Classification in Create Workspace is the **sensitivity label** list (Purview), not the Taxonomy
Classification term set. Changing that would affect label mapping, so it is reported here and not changed.

## Not changed

- Existing workspace metadata, names, site URLs and access groups.
- No schema migration: terms are JSON records and the `divisions` table already exists.
- No Microsoft 365 change.

## UAT validation (signed in, Service Administrator)

See TAX1–TAX9 in `docs/UAT-OUTSTANDING-TEST-REGISTER.md`.
