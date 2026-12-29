# RENORYS – Archive, Restore and Migration demonstration readiness

Date: 23 December 2026 · Read-only assessment: no code, settings, Azure or production change.
Builds on the Azure cost review (`docs/reports/azure-cost-optimisation-2026-12.md`).

## 1. Recommendation in one view

| Capability | Status today | Recommended demonstration approach | Development | Idle cost (Dev/UAT) | Ready in |
|---|---|---|---|---|---|
| Microsoft 365 site and file Archive & Restore | **Ready (simulated)** in UAT: Demonstration Mode | Demonstration Mode, as built. Add a "simulate a failure" option. | Optional, ½–1 day | £0 | Now; +1 day for failures |
| RENORYS Blob Archive & Restore | Built and live-capable; **refused in UAT** (no approved account) | **Both.** Demonstration Mode for routine demos; one small real UAT storage account for integration tests and on-request real demos. | 2–3 days (simulation); ½ day (real UAT test config) | ≈ £0 (a few MB in an existing account) | 3–4 days |
| Azure File Share migration & restore | Built; **no engine in UAT**. The only engine is connected to production. | **Demonstration Mode** (simulated engine) for demos. A separate UAT engine only if real-copy testing is needed. | 3–4 days (shared with SharePoint migration) | £0 (simulated); ≈ £1/month (optional UAT engine, scale-to-zero) | 4–5 days |
| SharePoint migration | Built; same engine and same gap | Same simulated engine as above | Included above | £0 | With the above |

**Overall: about 7–9 working days** to make every capability demonstration-ready on UAT, with
**no new recurring Azure cost**. That covers one shared simulation pattern, the configuration, tests
and one rehearsal per capability. Production is unchanged.

## 2. Principles

- **One pattern, already proven.** Microsoft 365 Archive Demonstration Mode:
  - swaps the provider for a simulated one, scoped to the request;
  - keeps state in RENORYS records, so it survives UAT scaling to zero;
  - speeds time up;
  - labels everything "Simulated", including in the audit trail;
  - sends no emails;
  - has a Reset that clears only simulated records.

  The same pattern is extended to Blob Archive and Migration, not reinvented.
- **No new menu.** The existing Settings row ("Microsoft 365 Archive: Disabled / Demonstration Mode
  / Live Mode", Service Administrator only, reason required, audited) becomes a small
  **Demonstration Mode** section with one row per capability:
  - Microsoft 365 Archive;
  - Blob Archive;
  - Migration (covering both Azure File Share and SharePoint migration).

  Each row uses the same three states.
- **Same gates as today.**
  - Demonstration is offered only where `TESTING_DEMO_ENVIRONMENT=true` and the environment isn't
    production.
  - Live is offered only where the live service is configured.
  - In production the Demonstration option does not exist, so licensed customers always get the
    real service.
- **On/off stays where it is.** Service Management (Administration → Services) already switches
  Archive and Migration on and off. Switching off keeps configuration, data and history, refuses new
  operations, pauses the background work and counts running operations before asking for
  confirmation. That remains the deactivation control.
- **Simulated is always visible.** There is a "Simulated" badge and banner on every list, detail and
  history row, a "Simulated" mark in the audit trail, and no emails.

## 3. Per capability

### 3.1 Microsoft 365 site and file Archive & Restore

1. **Status:** done (`7945dc6`, on UAT).
   - Site archive, file archive and restore all have their real processing stages:
     - site archive: Archiving, then Recently archived, then Archived;
     - reactivation: Reactivating;
     - file archive and restore: jobs run per file.
   - Completion, history and audit work as for a real operation.
   - Times are shortened: 20 s, 3 min, 1 min, and 1 s per file.
   - It reads real site and file metadata only.
2. **Approach:** Demonstration Mode for every customer demonstration. Live Mode only for a planned
   real test (it bills to the subscription through Microsoft 365 Archive pay-as-you-go).
3. **Development:** optional, a **"simulate a failure"** choice on a simulated operation. It would
   show a failed stage, an error message, history and retry, which isn't possible today. ½–1 day.
4. **Activate or deactivate:** Settings → Microsoft 365 Archive → Demonstration Mode (or Disabled).
   Reset demonstration data when it's done. Service Management → Archive switches the whole module
   off.
5. **Cost:** £0 idle and £0 per demonstration. Live use is charged by Microsoft per GB archived per
   month and per GB reactivated (pay-as-you-go through the Syntex billing link). It is not needed for
   demonstrations.
6. **Effort:** ready now.

### 3.2 RENORYS Blob Archive & Restore

1. **Status:** built and live-capable.
   - Each file goes through copy, verify the size, leave a link stub, then remove the original (to
     the recycle bin).
   - Hot, Cool and Cold tiers are supported.
   - Progress shows counts, bytes and errors; a job ends completed, partial or failed. Interrupted
     jobs resume, and everything is audited.
   - Restore and rehydrate work, with a permission hold.
   - **In UAT every job is refused, because no storage account is approved**
     (`BLOB_ARCHIVE_ACCOUNTS` is unset; it fails closed).
   - A simulation exists only for local development with no credentials, it is held in memory and
     lost on restart, so it is unsuitable for UAT.
2. **Approach: both.**
   - **Demonstration Mode** for routine demonstrations: real site and file listings, simulated
     storage and moves, and a demonstration-only failure option. Originals are never touched.
   - **Real integration testing** on one **small, dedicated, existing** account: the test account
     `polmigdstqhcnxibi` (Standard LRS, Hot), which already has a `sharepoint-archive` container,
     and the UAT app registration already has Storage Blob Data Contributor on it. Use test sites
     only, because "replace" mode removes the originals.
3. **Development and configuration:**
   - Simulated blob store and file mover, kept in records (the Microsoft 365 Archive Demonstration
     pattern), plus a "Blob Archive" row in Demonstration Mode, labelling and tests: 2–3 days.
   - Real test, configuration only: set `BLOB_ARCHIVE_ACCOUNTS=polmigdstqhcnxibi` on the **UAT API
     only**, and run one archive and restore rehearsal on a test site: ½ day.
   - That setting is UAT-only and changes no permission, but it is on the list I don't change
     without your approval.
4. **Activate or deactivate:** Settings → Blob Archive → Demonstration Mode, or Live (Live is
   possible only where an account is approved). Service Management → Archive switches it off. The
   UAT account approval stays in place; with Blob Archive off, nothing runs.
5. **Cost:** simulation £0. Real tests store only kilobytes or megabytes, under £0.01 a month.
   Transactions per test cost fractions of a penny. There is no compute, because jobs run inside
   the API.
6. **Effort:** 3–4 days in total.

### 3.3 Azure File Share migration & restore and 3.4 SharePoint migration

1. **Status:** built end to end through the native migration engine (Durable Functions on Flex
   Consumption, Event Grid, a status queue).
   - Stages are Queued, Enumerating, Compiling plan, Awaiting plan approval, Copying, Verifying, then
     Succeeded, Partially succeeded, Failed, Cancelled or Blocked by policy.
   - The UI shows stage progress, failed files and a "may be stuck" warning.
   - **UAT has no engine:** create returns "No migration engine is configured".
   - **The only engine is connected to production.** Its status queue must have exactly one reader;
     a second reader once silently consumed production's status events (development log,
     27 Sep 2026). **UAT must therefore never point at it.**
   - There is no simulated engine. The sample migration jobs exist only in the local in-memory store.
2. **Approach:** **Demonstration Mode, with a simulated migration engine** for both migration types.
   - It plugs in where the real engine does: the same plan, approval, copy and verify flow, with
     progress over a few minutes, a plan listing the real share or library contents (read-only), and
     completion, history and audit.
   - Success, partial success and failure scenarios are offered, so failure handling can be shown on
     demand.
   - No Azure resources are involved.
   - A separate UAT engine (its own scale-to-zero Function App, topic and queue) only if real-copy
     integration testing is wanted later. It is not needed for demonstrations.
3. **Development:**
   - Simulated engine behind the existing engine interface, kept in records, with time-based
     progression on read (as the archive demonstration does, no background loop). One "Migration" row
     in Demonstration Mode. Labelling, scenarios and tests. **3–4 days** for both migration types.
   - Small fix found during this review: the migration status reader keeps polling while Migration is
     switched off in Service Management. Gating it on the module saves idle transactions. About 1 hour.
   - Optional real UAT engine: about 1½ days (deploy, its own queue, one real test per type), plus
     the scale-to-zero caveat below.
4. **Activate or deactivate:** Settings → Migration → Demonstration Mode. Service Management →
   Migration switches it off and keeps history.
5. **Cost:**
   - Simulated: £0.
   - Optional UAT engine, scale-to-zero: about £1 a month for storage and logs, plus pennies per
     migration.
   - With an always-ready instance it would cost about £25 a month, so it is not recommended for
     UAT.
6. **Effort:** 4–5 days for both migration types together.

## 4. Commercial live

- Production never offers Demonstration Mode (the gate is environment-based), so customers always get
  the live services. Availability depends on their licence (module seats) and on Service Management.
- **The production migration engine should keep its always-ready instance.** It was added because
  scale-to-zero stopped migrations that were running. This **withdraws recommendation R2** of the
  cost review (≈ £24 a month) for production. The cost review saving drops from about £65 to about
  **£41 a month** (R1, removing the SPMT proof of concept, still stands).
- Microsoft 365 Archive Live Mode in production needs `M365_ARCHIVE_ENABLED` and is billed per use by
  Microsoft. Budgets and alerts (R3) are recommended before it is switched on for customers.

## 5. Suggested order

1. Now: use Microsoft 365 Archive Demonstration Mode (ready).
2. Migration Demonstration Mode (3–4 days). It is the largest demonstration gap and covers two
   capabilities.
3. Blob Archive Demonstration Mode (2–3 days), then the real UAT test configuration (½ day, after
   your approval).
4. Failure scenarios for Microsoft 365 Archive (½–1 day) and the migration reader fix (1 hour).
5. One full rehearsal across all four capabilities in both themes (½ day).

## 6. Risks

- **Simulations show the RENORYS experience, not Microsoft's or Azure's real timings.** That is
  stated by the "Simulated" labels and should be said in demonstrations.
- **A real Blob Archive test in "replace" mode removes the originals** (to the recycle bin). Use
  test sites only.
- **Any future UAT migration engine must have its own topic and queue.** It must never use
  production's.
- **Settings entered for a Live mode stay in place when a service is switched off.** Switching off
  stops the work; it doesn't remove the configuration.
