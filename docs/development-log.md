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

### 2026-09-27 · Terminal migration-status events were poison-queuing after their real save already succeeded

**What.** Every terminal-status `Polaris.Migration.StatusChanged` event for a
file-share migration (`Cancelled`, `Failed`, `PolicyBlocked`) was ending up in
the `api-migration-status-poison` Storage Queue, even though the job's real
status had already been correctly written to `migration_jobs` — the review
sheet's "still Enumerating forever" symptom was actually a lost *audit log*
write masquerading as a lost status update, and it caused a real, healthy
migration to look stuck and get manually cancelled.

**Why.** `_apply` in `app/services/migration_service.py` calls
`container.migrations.save(job)` (the real status write) and then, only when
`job.status.is_terminal`, an unconditional `await container.audit.record(...)`.
Confirmed by peeking the poison queue directly (`az storage message peek`,
key auth): every message there was a terminal status, none were
`Enumerating`/`Compiling`/`AwaitingApproval`, and one (`mig-22aba8206a37`'s
`Cancelled`) was provably *both* correctly saved to the DB *and* sitting in
poison — only explainable by the function throwing **after** `save()`
succeeded, which only the audit-record call runs. Azure Functions' queue
trigger doesn't know the essential work already succeeded; it retries and
eventually poison-queues the whole message on any unhandled exception,
non-essential or not. The exact reason `audit.record` itself throws in
production is still unconfirmed (needs DB access I don't have — see below);
that's a separate, follow-up investigation.

**Fix.** Wrapped the terminal-status audit-record call in `_apply` in a
`try/except`, logging and continuing rather than propagating — a
non-essential side effect can no longer erase visibility into a status
update that already landed. Added
`test_a_broken_audit_log_does_not_lose_a_terminal_status` in
`tests/test_file_share_migrations.py` (a fake `audit.record` that always
raises; asserts the job's real status still lands). Full API suite: 251
pass, 22 skipped, and the 4 pre-existing failures (`test_health_reports_engine`
et al., environment-dependent on real `MIGRATION_ENGINE`/Graph settings in
this shell) reproduce identically on `master` without this change — confirmed
by stashing it and re-running just those four.

**Alternatives rejected.** Moving the audit call before `save()` — doesn't
fix anything, just changes which write is the one at risk of being silently
lost. Retrying the audit write — masks the real question (why does it fail)
without answering it. A reconciliation timer with correct queue plumbing
would still hit this exact failure mode, so it isn't a substitute for this
fix.

**Follow-ups.**
- Root-cause why `container.audit.record` itself throws for these events
  (candidates: something schema-specific to `audit_events` in the live DB
  not matching `0001_initial_schema.py`, or a value that only appears for
  terminal file-share statuses). Needs either DB read access (blocked this
  session by the permission classifier, `[Production Reads]`) or a local
  repro against a real copy of the production schema.
- Deploy this fix, then drain/replay the existing poison-queue backlog
  (7 messages found spanning 01:16–19:36 today) once confirmed safe.
- The broader observability gap remains open: a queue-triggered function's
  unhandled exception here left zero trace in Application Insights
  (`exceptions` and `traces` both empty for `migration_status` across a
  6-hour window) — worth a follow-up on why Python exceptions in this
  isolated-worker queue trigger aren't reaching App Insights at all.

### 2026-09-27 · The real reason `migration_status` never ran: a startup race in `get_container`, not the queue

**What.** Chased "the migration_status queue trigger has never executed, ever"
through exhaustive telemetry (Event Grid delivery metrics, App Insights
inventories, KQL the user ran directly against the correct resource) without
finding a reason — until the user pulled the actual Python traceback behind
a cluster of `http_app_func` failures: `AttributeError: 'NoneType' object
has no attribute 'migrations'` at `app/api/routes/migrations.py:155`. The
container itself was `None`.

**Why.** `get_container` in `app/api/deps.py` read `request.app.state.container`
directly. Under Azure Functions, the FastAPI ASGI lifespan that sets it only
runs on the first HTTP request — so any request racing that startup (a
redeploy, a worker restart, or just a burst of concurrent traffic) can see
`None`. The queue trigger and timer already avoid exactly this by going
through `started_container()` (a lock-guarded, lazy-init helper) instead of
touching `app.state.container` directly; only the HTTP dependency skipped it.
Every occurrence lines up with a worker restart in the traces (`python
exited with code 143` right after each burst of these errors) — and each
restart also tears down and rebuilds the `migration_status` `QueueListener`,
which never got a clean, uninterrupted window to actually attach while this
was repeatedly crash-looping.

**Fix.** `get_container` now awaits `started_container(request.app)`,
matching the queue trigger and timer. `services/api/app/api/deps.py`.

**Verified.** Full suite: 251 pass, 22 skipped, same 4 pre-existing
environment-dependent failures as before this change (confirmed unrelated
earlier in the session).

**Correction (later the same day): this was NOT the fix for the queue
problem.** `mig-9502243ab59d` did go `Queued → Succeeded` right after this
deployed, but the next two jobs (`mig-ea6c7f467148`, `mig-19f6fd85e545`)
stuck exactly as before. Re-reading `app/main.py`: the lifespan's shutdown
path disposes the container and sets `app.state.container = None`, and the
`NoneType` errors fell seconds before the worker exited with SIGTERM (143)
during a revision swap. So they were a shutdown symptom, and the one
success lined up with a fresh revision starting (the same "works briefly
after a restart" pattern seen earlier). The `get_container` change is
still correct (no 500s while a worker shuts down) but doesn't touch the
queue trigger. Root cause of the queue trigger still open.

**Alternatives rejected.** Making `list_migrations` (and every other route)
defensively check `container is not None` — treats the symptom at every
call site instead of the one shared dependency that's actually racy.

### 2026-09-27 — `mig-ea6c7f467148` ("Manual Test"): correctly `PolicyBlocked`, not a bug

- Engine finished this job cleanly (`multiplex_orchestrator` completed,
  verdict `blocked`, 36 blocking losses) — confirmed by reading
  `jobs/mig-ea6c7f467148/loss-report.json` (the user downloaded it directly,
  since I lack blob read RBAC). Every blocking entry is `SEC_SCOPE_WIDER`
  for principal `f79cc47a-2847-452f-b221-d0d989509302` — resolved via
  `az ad user show` to **`revathi.johnpaul@cloudaventa.onmicrosoft.com`**,
  destination workspace `ws-9d746dbcf336`'s site collection admin.
- This is the design working as intended: she isn't covered by a matching
  RBAC role on the source (`polmigsrcqhcnxibi`), the same gap that
  `ws-bab32b71b1a0`'s admins (`nithish.rajkrish`, `daniel.okoro`) had until
  granted `Storage File Data Privileged Contributor` earlier in this
  session. Remediation is the same: grant her that role at the source, or
  pick a destination whose admins are already covered. Not done — needs the
  user's confirmation before changing RBAC.
- Ruled out my own size-limit theory for why the API never showed this
  status: the real payload is well within Storage Queue limits. The
  underlying "queue listener goes idle and doesn't resume" issue (separate
  from the `get_container` fix, not yet root-caused) is still what hid this
  correct, by-design result from the UI — worth keeping open as a follow-up
  even though this specific job's substantive question is answered.

### 2026-09-27 · RBAC grant for `ws-9d746dbcf336`, and a UI staleness warning

- Granted `revathi.johnpaul@cloudaventa.onmicrosoft.com` (site collection
  admin of `ws-9d746dbcf336`) `Storage File Data Privileged Contributor` on
  `polmigsrcqhcnxibi`, matching what `ws-bab32b71b1a0`'s admins already had —
  resolves the `SEC_SCOPE_WIDER` block on `mig-ea6c7f467148`. Not re-tested
  (the job itself is done; a fresh submission would be needed to confirm).
- Added a staleness warning to the migration list/detail UI
  (`components/operations/migration-shared.tsx`): a non-terminal job with no
  status update in 5+ minutes now shows "No update in ~N — this may be
  stuck" instead of an indefinite, silent "Waiting for the engine…". This
  doesn't fix the underlying queue-listener reliability issue from earlier
  today, but it means a user hitting it again gets a signal instead of
  guessing (and possibly cancelling a perfectly healthy job, as happened
  earlier). Deliberately scoped to the `filesTotal === 0` (Queued/Enumerating)
  case only — `AwaitingApproval` legitimately waits on a human for up to
  the configured approval timeout and must not be flagged as stuck.
  `tsc --noEmit` passes; no existing test asserted the old "Waiting for the
  engine…" text.

### 2026-09-27 · ROOT CAUSE: a stale local container was eating the status queue

**What.** Every file-share migration stuck at `Enumerating` today (and
before) had the same cause: a Docker container on the developer's Mac,
`polaris-api-local` (image `polaris-api:migration-engine`, built and
started 2026-09-22), running the API with `MIGRATION_STATUS_QUEUE_URL`
pointed at the **production** `api-migration-status` queue (via a SAS) and
`DATABASE_URL` pointed at the **production** Neon database. Its
`consume_forever` loop polled the queue every 5 s. Its code predates
`bcc44e6` (2026-09-26), so its `MigrationStatus` has only `Queued,
Enumerating, Copying, Succeeded, PartiallySucceeded, Failed, Cancelled`. It
applied `Enumerating` to the shared database, silently ignored `Compiling`,
`AwaitingApproval`, `Verifying` and `PolicyBlocked` (`apply_status` returns
`False` on an unknown status), and `sync_status` deleted every message it
read either way.

**How it was found.** Turned on diagnostic logging for the queue service
(`queue-access-debug`). Two readers appeared: the Functions host
(`azsdk-net-Storage.Queues`, account key, polling once a minute when idle)
and `python-httpx/0.28.1` with a SAS polling every ~5 s from `82.4.47.141`,
the same public IP as the agent's own `curl` calls. `docker ps` then showed
the container; its logs showed `received: 3, applied: 1, ignored: 2` at
22:00:49 for test job `mig-24961392d183`.

**Why every earlier theory looked plausible.** The native trigger won the
race only when polling fast (right after a restart, 100 ms backoff), which
made it look "flaky"; the stale reader's `Enumerating` updates made the
first event always work; and nothing logged *why* an event was ignored.

**Fix.** `docker stop polaris-api-local` (stopped, not removed; restart
with `docker start` only after pointing it at a separate queue/database or
unsetting `MIGRATION_STATUS_QUEUE_URL`). Removed the fallback timer
`sync_migration_status` added in `0c5ed4a` — a second reader of this
queue is exactly the failure mode; `function_app.py`'s docstring now says
the queue must have exactly one reader and why.

**Consequences / follow-ups.**
- Jobs whose later events were eaten stay at `Enumerating` in the database
  while their orchestrations wait on `PlanDecision` (e.g. `mig-19f6fd85e545`,
  `mig-24961392d183`, `mig-704ac638dfd2`, `mig-6babb3d399a3`). The events
  are gone; cancel and resubmit.
- Several earlier entries today are wrong about the cause (the
  `get_container` "fix", "the native trigger is unreliable"); they're kept
  for the record and marked below. The audit-log try/except, the
  `get_container` change and the UI staleness warning are still correct on
  their own merits.
- Worth doing: log *why* `apply_status` ignored an event (stale sequence,
  terminal job, unknown status) — this would have been a one-minute
  diagnosis.
- Revert the temporary `host.json` listener logging and delete the
  `queue-access-debug` diagnostic setting once a fresh migration is
  confirmed end to end.

### 2026-09-27 · (Superseded — wrong cause) The `get_container` fix wasn't the whole story: the native queue trigger is just unreliable

**What.** Submitted `mig-19f6fd85e545` (a clean retest, same destination as
the RBAC fix above) to verify the `get_container` fix from earlier today.
Engine side: fully healthy, `AwaitingApproval` in ~2.6s, no blocking losses
(confirming the RBAC grant worked too). API side: `migration_status` never
executed — zero requests for it since submission, same symptom as before,
despite Event Grid again reporting 100% successful delivery and no worker
crash/restart in this window. The one earlier success (`mig-9502243ab59d`,
logged a few entries up) was real but not a lasting fix for this — the
native Storage-queue trigger fired for one burst right after a fresh
restart and has not fired since, across multiple new jobs and one forced
restart.

**Why (for the record, not fully root-caused).** This looks like a
genuine reliability defect in the Storage-queue trigger *binding* itself on
this Container-Apps-hosted Function App — not application code. Everything
that would explain it at the application layer (message size, a code
exception, tenant/container mis-scoping, `is_terminal` miscategorizing a
status) was checked and ruled out this session.

**Fix.** Rather than keep chasing the native binding, added a second,
independent path: `sync_migration_status`, a new 2-minute timer trigger in
`services/api/function_app.py` that calls the existing
`migration_service.sync_status` — the same plain-HTTP queue-polling loop
the uvicorn deployment already uses, previously left disabled for the
Functions deployment in favor of the (now proven flaky) native trigger.
Timers have been completely reliable all session (`reconcile_provisioning`
has never missed a 5-minute tick), so this sidesteps the broken binding
entirely rather than trying to fix it. Running both at once is safe:
`apply_status` ignores an event whose sequence it has already applied, so
a message the queue trigger *does* manage to pick up and one the timer
later re-reads are both harmless to apply twice.

**Not yet live**: needs `MIGRATION_STATUS_QUEUE_URL` set on
`func-polapi-perrm346wmhua` to a SAS-authenticated URL for the
`api-migration-status` queue (`https://stpolmighx6pkce7wovkc.queue.core.windows.net/api-migration-status?<SAS>`,
permissions `rp` at minimum) — `MigrationEngineClient.receive`/`.delete`
call that URL directly over HTTP. Generating that SAS needs storage
credentials I don't have (the same `Storage Queue Data Reader` gap from
earlier); needs the user to generate it and set the app setting. Without
it, `sync_migration_status` is a no-op (`can_receive` is `False`) and the
code change alone does nothing yet.

**Verified**: `function_app.py` still imports cleanly; full suite 251
pass / 22 skipped, same 4 pre-existing unrelated failures.

**Alternatives rejected.** Debugging the native trigger further via Kudu/
process-level access — still on the table as a follow-up, but blocked on
tooling I don't have this session, and a working fallback is more valuable
right now than a fully-diagnosed root cause. Removing the queue trigger
entirely — no reason to, since it's harmless when it does fire and may yet
turn out to be fixable.

## Decisions

_The decisions and audit entries below dated 2026-10-03 and marked “Microsoft 365 Archive” / “Restoring archived sites” / “File Archive” / “notification” come from `master`, merged in on 2026-10-05 alongside the RenOrisX redesign work below._
### 2026-12-24 · Governance Reports Phase 1: report store, sources and refresh (branch `feature/governance-reports`)

**What:**
- `app/domain/reports.py`: one set of rules for the report states:
  - guest activity (pending invitation, not available, no sign-in recorded, inactive, active);
  - renewal buckets, scan and lock states;
  - report settings (off by default) and the overnight window.
- `app/store/reports.py`: `InMemoryReportStore` and `PgReportStore` over the 0028 tables, with:
  - dashboards, pages, drill-downs and batched export iterators;
  - daily counts (400 days);
  - refresh runs (one running per tenant, stale after 30 minutes).
- `app/providers/report_sources.py`: Graph sources (guest delta, sign-ins since a time, sponsors by `$batch`, the SharePoint usage report) and in-memory sources for tests and demo.
- `app/services/report_refresh_service.py`: workspaces, guests, sign-ins, then daily counts.
  - Each stage is recorded; the run is *partial* on failure.
  - The guest change link is saved after every page.
  - An expired link (410) leads to a full read.
  - The sign-in watermark is re-read with a 48-hour overlap and advances only after a full read.
  - A manual-refresh limit applies per tenant. Every run is audited.
- `governance_service.open_violation_counts` (additive).
- Container wiring, plus a lifespan loop that checks once a minute and does nothing while the schedule is off or 0028 is missing.

**Why:**
- To meet the approved requirements for refresh, accuracy and isolation; see `docs/reports/governance-reports-acceptance-tests.md`.

**Found and fixed while testing:**
- asyncpg returns -1 rows for multi-row executes, so changed-row counts were wrong. Upserts now send one `jsonb_populate_recordset` statement per 500 rows, which gives exact counts and one round trip.
- `last_cursor()` skipped an empty cursor and so brought back an expired change link. The newest run's cursor is now authoritative.
- A removed guest who reappeared unchanged stayed removed in the memory store. Fixed.
- Reverse sorts broke ties differently in memory and Postgres. Postgres's order is now the reference: the tie-break stays ascending and missing values stay last.
- No time-zone database on Windows dev machines. The schedule falls back to UTC there; the API image has tzdata. No new dependency.

**Rejected:**
- Adding the `tzdata` package (not needed in the image).
- Reading lock state from the oversight row's display text (the lock record is used instead).
- One directory lookup per guest for sponsor validity (one lookup per page instead).

**Follow-ups:**
- Phase 2 (API: Service Administrators only, exports).
- Export iterators use offset batches; use keyset paging if Phase 5 timing at 30k needs it.
- `sign_in_view` behaviour to raise with the user: it counts days since creation when no sign-in is recorded. This is pre-existing and unchanged here.

### 2026-12-24 · Migrations approved for UAT after the demonstrations; scan states in the report; 0028 on its own branch

**What:**
- The draft 0028 `report_workspaces` gains `unique_detailed` and `permission_scan_state` (complete, capped, failed, running, not scanned).
- The Workspace mock-up shows a scan-results chart, a column and the state in the details panel.
- 0028 is prepared as an Alembic revision on `feature/governance-reports`, not on the demonstration branch.
- New `docs/database-housekeeping-backlog.md`, with HK-1 for orphaned scan records.
- New implementation-readiness runbook.

**Why:**
- The user asked for complete, capped, failed and unscanned results to be clearly distinguished. The workspace page already does this (Complete, Partial, Scanning, Last scan failed, Not scanned); the report needs the state stored.
- Keeping 0028 off the demonstration branch means no `alembic upgrade head` there can apply it before the demonstrations.

**Rejected:**
- Deriving the scan state at query time from `permission_scans`: the dashboard must read only the report tables.
- Committing 0028 to `feature/renspace-v1` now.

**Follow-ups:**
- Visual approval of the mock-ups.
- Apply to UAT after the demonstrations, using the runbook.
- HK-1 needs its own approval.
- Isolate the sort route test from `DATABASE_URL`.

### 2026-12-24 · Migration sequence 0026 → 0028 validated on a UAT copy; backup by dump, not Neon branch

**What:**
- The full sequence (0026, 0027 and the draft 0028) was validated against an isolated restore of the current UAT database: upgrade, idempotent rerun, downgrade to an identical 0025 schema, re-upgrade.
- Scan-detail growth was measured with the application's own repository.
- Mock-up tables changed from `<table>` to ARIA `div` tables.

**Why:**
- A Neon branch or point-in-time restore is branch-wide. It would include Production's `neondb`, so a `pg_dump` of `renorys_uat` is the only backup that cannot touch Production.
- The mock-ups' table rows sit in `<sc-for>` and `<sc-if>`. A browser's HTML parser moves those out of `<tbody>` and `<tr>`, so the rows rendered empty when the boards were opened locally.

**Rejected:**
- A Neon branch as the backup.
- A separate migration branch for 0028 (two heads).
- Validating on synthetic data only: the user asked for the current UAT data.

**Follow-ups:**
- Final approval to apply, after the demonstrations.
- A fresh dump immediately before applying.
- Later: remove scan rows when a workspace is deleted (pre-existing behaviour).

### 2026-12-23 · Governance Reports: Phase 1 migration checked; guest states separated; one filter set

**What:**
- Proposed migration 0028 (four `report_*` tables) written and tested on a throwaway local database. It is not committed as a migration file and not applied anywhere.
- New `docs/reports/governance-reports-migration-safety.md`: safety, rollback, tenant isolation, performance, refresh robustness and decisions needed.
- Specification Part 7, addendum B.
- Mock-ups: report filters above the tiles drive every tile, chart, trend and the table; guest states separated.

**Why:** the user approved the architecture and the migration in principle, subject to evidence. Measuring on a real Postgres schema at 15k and 30k workspaces gives that evidence without touching UAT.

**Rejected:**
- Applying 0028 alone on a separate migration branch: two heads to manage.
- Counting pending invitations or "no sign-in recorded" as inactive: forbidden.
- Per-chart filters: charts could then disagree with the table.

**Follow-up:** the user decides migration order and timing (0026 → 0027 → 0028 after the demonstrations is recommended) and the UAT backup; visual approval of the mock-ups.

### 2026-12-23 · Governance Reports: refresh design settled by validation; mock-ups refined

**What:**
- Specification Part 7, addendum A: the nine refinements, the sign-in validation results and the refresh design that follows from them.
- Mock-ups updated with:
  - the schedule setting;
  - one refresh at a time, with a per-tenant manual limit;
  - the last successful refresh time for locked workspaces;
  - filtered or complete export, in CSV or Excel;
  - compliance-percentage trends;
  - the guest report without sign-in data.

**Why:** `signInActivity` can't be used with `/users/delta`, which was verified. Filtering on `lastSuccessfulSignInDateTime` alone works. So sign-ins are read once a night as "signed in since the last run", and identity changes come from the delta query.

**Rejected:**
- A full nightly pass over every user's sign-in: unnecessary Graph load.
- Combining the guest and sign-in filters: Graph rejects it.
- Counting missing data as inactive: forbidden.

**Follow-up:** in UAT, confirm an exact timestamp against a fresh guest sign-in before release.

### 2026-12-23 · Governance Reports: requirements consolidated, clickable mock-ups (no implementation)

**What:**
- Recorded the product owner's design decisions as Part 7 of `docs/specs/RENSPACE-V1-SPECIFICATION.md`, covering:
  - one Reports menu with two tabs;
  - separate report permissions for Service Administrators, enforced by the API;
  - every agreed field;
  - Entra-only guests, for reporting only;
  - last successful sign-in with a configurable 120-day threshold;
  - a 02:00 UK overnight refresh with controlled manual refresh;
  - incremental, database-backed reporting with p95 under 500 ms, validated at 15,000 workspaces and assessed to 30,000;
  - no unnecessary recrawl; last-known data for locked workspaces;
  - configurable columns, search, filters, sorting, CSV and Excel;
  - 12 months of daily counts;
  - dashboards from one pre-computed dataset.
- Built clickable mock-ups of both tabs on a design canvas (https://claude.ai/artifact/UxoatJMHgYzwXBoSEyPJDL), with:
  - clickable tiles, donut segments and bars that filter the table;
  - trend lines with hover;
  - column chooser, search, filters and sorting;
  - drill-down panels;
  - export and refresh states;
  - a Modern/Classic theme switch.

  The data is illustrative and labelled as such.
- Charts use the dataviz reference categorical palette (blue, orange, aqua, yellow). The validator passes every hard check; the contrast warning is met with legends that show counts and percentages, and with the table.

**Why:** the product owner asked for consolidated requirements and clickable mock-ups for approval before implementation.

**Rejected:**
- Implementing now: not approved, and the demonstration release must stay stable.
- Showing missing sign-in data as inactive: forbidden by the requirement.
- Offering actions on Entra-only guests: reporting only.

**Follow-ups, each needing approval:**
- the Phase 1 migration;
- consent for `AuditLog.Read.All`;
- in the tenant, checking that guests' sign-ins populate `lastSuccessfulSignInDateTime`;
- testing `signInActivity` on `/users/delta`.

### 2026-12-23 · Nominee approval message: display names, not addresses

**What:** `notification_service.person` has a new `name_only` option, which returns "Aisha Rahman" rather than "Aisha Rahman (aisha.rahman@…)". The nominee approval message in `workspace_service._ask_for_decision` uses it for the requester and both owners. The address is still used when the directory records no name.

**Why:** the product owner asked for display names, not email addresses, in this message.

**Rejected:** changing `person` for every notification. Other notices keep "Name (address)", which was decided on 21 Dec and is not part of this request.

### 2026-12-23 · Nominated-owner approval wording: who requested, who holds which role, what comes next

**What:** `workspace_service._ask_for_decision` now has a clearer bell and email body under nominee approval, when the recipient holds a Primary or Secondary role.
- **The requester nominated themselves:** "You requested X (type) and nominated yourself as its Primary Business Owner, with \<Secondary\> as its Secondary Business Owner. Please approve to confirm you accept the responsibility of Primary Business Owner. \<Secondary\> will then be asked to approve as Secondary Business Owner. The request moves forward once both Business Owners have approved."
- **Someone else nominated you:** "\<Requester\> requested X and nominated you as its …". The Secondary is also told that the Primary has already approved.
- **Requester's title:** "Your workspace request is awaiting your approval as Primary Business Owner".
- **Unchanged:** the email greeting ("Hello \<first name\>,"), the button, the approval rules and order, and the wording for non-nominee stages.

**Why:** the product owner found "Your request for … names you as its Primary Business Owner. Approve to accept the responsibility (both nominated owners approve…)" unclear. It didn't say that the reader made the request, nominated themselves, or who the other owner is.

**Rejected:** changing the title to "Please approve …". Other wording and tests rely on "awaiting your approval", so the role was added to the existing title instead.

**Follow-up:** the workspace *change* approval wording (`workspace_change_service`) was not changed; it was not reported. An email template customised in Customer Branding still controls the email layout; the message text is this wording.

### 2026-12-23 · Production deployments keep hand-set app settings

**What.**
- `services/api/infra/main.bicep` takes `extraAppSettings` (secure object, name → value), added to the app's settings after the template's own.
- `services/api/infra/deploy.sh` reads the live app's settings before deploying. The new `services/api/infra/keep_settings.py` passes every setting the template doesn't define into the parameters file (600-mode, deleted on exit), printing names only.
- With no existing app, nothing is carried over.

**Why.** The product owner does not want to lose the live Blob Archive or Microsoft 365 Archive & Restore through later work. The template's `appSettings` replace the app's whole list, so the next production deployment with `deploy.sh` would have removed `BLOB_ARCHIVE_ACCOUNTS` (set by hand today, approved) and `M365_ARCHIVE_ENABLED` (not in the template either), silently switching both features off.

**Rejected.**
- Adding each setting to the template by hand: the next hand-set setting would be lost the same way.
- Refusing to deploy when a setting would be dropped: safe, but it leaves the deployer to restore values by hand.
- Re-applying settings after the deployment: the app would restart without them in between.

**Follow-ups.** None. Production was not deployed or changed by this.

### 2026-12-23 · Blob Archive Demonstration Mode; Microsoft 365 Archive banner removed

**What.**
- New Service Administrator setting **Blob Archive mode** (Disabled, Demonstration Mode, Live Mode), `GET/PUT /governance/blob-archive-mode` and `POST …/reset-demonstration`, with the same rules as the other two modes (`blob_archive_mode_service`). Live Mode is Blob Archive as it is, with every control, including `BLOB_ARCHIVE_ACCOUNTS` failing closed. With nothing stored, the mode is Live where Blob Archive exists and Disabled where it doesn't, so **no deployment changes until someone chooses**. Health reports `blobArchiveMode`.
- Every Blob Archive route takes its container from the mode (`blob_container`).
- `blob_demo.Simulation` keeps `blob_archive_service` unchanged and swaps four parts:
  - `blob_archive`: `DemoFiles` lists files with the existing read-only SharePoint browse, and never writes or removes anything; `DemoStore` stands in for Azure Blob storage and stores nothing (about 1.5 s per file, so progress can be followed). A file archived with "replace" counts as moved: it is left out of later archives and comes back on rehydrate, while SharePoint stays untouched.
  - `records`: jobs and files in their own kinds (`blob-demo-job`, `blob-demo-file`), marked `simulated`.
  - `settings`: the demonstration account and container (`renorysdemoarchive` / `renorys-demo-archive`) are the only ones allowed, so the approved-account control still applies and no real account is named.
  - `audit`: entries prefixed `simulated: `.
- Demonstration jobs that a restart stopped carry on (UAT scales to zero).
- In Disabled, Blob Archive says it is turned off in Settings.
- Front end (both themes): the Settings row and reset (`ModeRows`); a "Simulated: Demonstration Mode" note on the Blob Archive form; "Simulated" on the job, each archived file and the rehydrate page.
- **Microsoft 365 Archive Demonstration Mode banner removed** from Archive & Restore in both themes, with its storage total, at the product owner's request. Simulated items and dialogs still say "Simulated".

**Why.** The product owner asked for Blob Archive & Restore to be demonstrable through the existing interfaces, controlled in Service Administration settings, with simulated work clearly marked, live functionality unchanged and nothing written to real storage. They then asked for the archive page banner to be hidden.

**Rejected.**
- Real archiving to `polmigdstqhcnxibi` for demonstrations: the isolation steps are not approved, and it would write to SharePoint.
- Creating real stubs or removing originals in Demonstration Mode: that would change customers' SharePoint content.
- Hiding the "Simulated" labels too: simulated work has to stay distinguishable from real work.

### 2026-12-23 · Migration Demonstration Mode: the real workflow on a simulated engine

**What.**
- New Service Administrator setting **Migration mode** (Disabled, Demonstration Mode, Live Mode), stored with the app settings and changed through `GET/PUT /governance/migration-mode` with a reason (10 characters or more); every change is audited. It reuses the Microsoft 365 Archive mode rules (`archive_mode_service`): Demonstration Mode only where `TESTING_DEMO_ENVIRONMENT=true` and never in production; Live Mode only where the migration engine is already connected. This setting can never connect an engine.
- `migration_mode_service.scoped` gives every migration route its container: the real one (Live), a `Simulation` (Demonstration) or one without an engine (Disabled).
- `migration_demo.Simulation` swaps four parts and keeps everything else real (workspaces, permissions, licensing, the approval rules):
  - `migration_engine` → `DemoEngine`, the engine's own port (publish, receive, delete). A requested migration becomes a run in records; its status events (Enumerating, Compiling, AwaitingApproval when the plan needs approval, Copying with progress, Verifying, and the chosen ending) are derived from time and applied by the existing `sync_status`, exactly as live status messages are.
  - `migrations` → simulated jobs in their own records, apart from real migration history.
  - `audit` → the real audit log, each entry prefixed `simulated: ` and marked as Demonstration Mode.
  - `settings` → a demonstration Azure Files account (`renorysdemofiles`, shares finance, hr-share, projects) added to the governed list in Demonstration Mode only.
- The presenter picks each migration's ending in the form (`demoOutcome`): completes, needs a second person's approval (file shares), partly succeeds, fails part-way, or blocked by policy (file shares). Ignored outside Demonstration Mode.
- SharePoint sources are listed with the existing read-only browse where Graph is configured; otherwise, and for file shares, the file list is illustrative.
- `POST /governance/migration-mode/reset-demonstration` removes only the simulated migration records (audited).
- Health reports `migrationMode`.
- Front end (both themes): the Settings row and reset (the archive row is now one generic `ModeRows`, its test ids unchanged); a banner on New Migration and Migration History; a "Simulated" badge on each history row; the Simulated outcome picker in the form.

**Why.** The product owner approved demonstrating the complete Azure File Share and SharePoint migration workflow (selection, configuration, submission, progress, completion, history), controlled by Service Administrators in the existing settings, with simulated work clearly told apart from real work, live functionality and history preserved, no new recurring cost, UAT only. UAT has no engine, and the real engine is connected to production with a single status reader, so it cannot be shared.

**Rejected.**
- Connecting UAT to the real engine or a second engine: a second status reader broke migrations before (27 Sep), and it adds recurring cost.
- A separate demonstration page: the approval asked for the existing workflow.
- Mixing simulated jobs into real history: they are kept apart and labelled.

**Follow-ups.** Blob Archive & Restore Demonstration Mode next, on the same pattern.

### 2026-12-23 · Workspace Sort menu: served in order, remembered per browser

**What.**
- `GET /me/workspaces` takes `sort`: `newest` (the default), `oldest`, `name`, `name-desc` or `active`.
- Both inventory stores serve that order and page it with a keyset cursor that carries the sort, so Load more, search and every filter keep it.
  - In Postgres, `inventory_sites` is left-joined to `workspaces` by primary key, for the RENORYS workspace's created date and its `last_activity_at`.
  - The in-memory store reads the same through `workspace_dates`.
- The registration date (`registered_on`) is the earlier of the administrator registration and the RENORYS workspace record, falling back to when RENORYS first recorded the site.
- Recently active uses the existing background last-activity reading, with no new Microsoft Graph or SharePoint call. Sites without a reading come last.
- `name` keeps the existing query and cursor.
- A cursor made for another sort restarts from the top; it never skips rows.
- Front end: `useWorkspaceSort` stores the choice in localStorage (`renorys-workspace-sort`) and keeps every list in step across tabs. `WorkspaceSortMenu` is a compact menu in My Workspaces (both themes; next to search) and in the list header of Manage Workspaces (both themes).
- The My Workspaces table resets any column-header sort when the menu changes.
- The CSV export uses the chosen order.

**Why.** The product owner asked for newest first by default, oldest first, both name orders and recently active, on both lists and in both themes. It has to work with pagination, search and filters, be remembered between visits, and add no Graph calls.

**Rejected.**
- Sorting only the loaded rows in the browser: wrong beyond the first page.
- Microsoft 365's own site creation date: it would need Graph reads.
- A server-side per-user preference: a new setting and store for a convenience. The browser keeps it, as it does the theme.

**Notes.**
- Name order follows the database collation, as it always has. Postgres ignores the hyphen at the first comparison level, so "X-CONF" sorts among "Xc…".
- Recently active covers RENORYS workspaces only, because registered existing sites have no activity reading.

### 2026-12-22 · Email action button refined: compact 42 px, rounded, in every client

- **Finding (UAT screenshot):** after `fbae769`, Outlook for Windows drew the button as an oversized square block. The padded table cell gained Word's own line spacing, and Word ignores `border-radius`.
- **Change (`email_render.button_html`):** one button, two renderings.
  - **Outlook for Windows (`<!--[if mso]>`):** a VML rounded rectangle, 42 px high, filled with the brand colour, label centred. Word draws it exactly. Its width follows the label.
  - **New Outlook, Outlook on the web, Gmail, Apple Mail and the RENORYS preview:** a link 42 px high (`line-height`), with 24 px side padding, 6 px corners and no underline. Outlook for Windows hides it (`mso-hide:all`).
  - Both open the same deep link. The page declares the VML namespace.
- **Colour:** the Customer Branding colour, or RENORYS navy `#12233D` when none is set. White text where the contrast is at least 4.5:1 (WCAG AA); otherwise navy text, which covers a legacy colour saved before the contrast check. The contrast check now lives in `email_render` and is reused by `branding_service`, so it is one rule. There is no new setting.
- **Unchanged:** the same renderer serves previews, test emails and notifications. Email content, deep links, the plain-text version and approval logic are unchanged.
- **Alternatives rejected:**
  - a separate button colour setting (not needed);
  - an image button (blocked images, accessibility);
  - keeping the table cell with a fixed `height` (Word still adds spacing, and the corners stay square).

### 2026-12-22 · Approval badges read with the list; Outlook-safe email buttons

- **Approval counters (UAT, LenovoProject: Approvals list 1, Approvals tab 0, My Tasks 4).** Release-blocking.
  - **Established on UAT (read-only):**
    - Replaying the request's pending state in the UAT container through the real code gives Approvals 1, My Tasks 5 for the Primary Business Owner, directly, inside a request scope and through `page_cache`. Both casings of the sign-in name agree. The counting rule (`my_work_service.open_decisions`) is correct and shared.
    - The UAT request log shows the list and the badges being read at different times. Opening Approvals (14:41:23) and pressing its Refresh (14:43:49) read the list only; no `/me/counters` read followed.
    - The badges are read once per page and then only on a change signal. The bell's change-stamp baseline was kept per bell instance, so a bell mounted again started a fresh baseline and could miss a change made meanwhile, while the badges stayed as they were.
    - So a session whose badges were loaded before the request arrived (another browser, window or tab, or a missed signal) showed the fresh list beside old badges: 0 and 4 are the figures from before submission.
  - **Change:**
    - Opening Approvals, and its Refresh, now also re-read the badges (`forgetCounters`).
    - The Access Reviews Refresh does the same.
    - The bell's baseline is kept for the whole page (module level), so a remount never loses a change.
    - No new timer, no new counting logic, no Microsoft Graph call.
  - **Not the cause:** the sequential approval workflow, the counting rule and the server cache (all unchanged).
  - **Alternatives rejected:**
    - Polling the badges: no polling was a requirement.
    - Counting on the page from the list: that would be a second rule.
    - Shortening the cache: the server answer was already right.
  - **Also seen:** a tab left open across a deployment keeps running the earlier web code until it is reloaded.
- **Email action buttons (UAT: the delivered approval email showed a small highlighted, underlined link).**
  - The button was a link styled `display:inline-block` with padding. Browsers, Gmail and the RENORYS preview show that as a button. Outlook for Windows (Word's engine) ignores padding on a link, which gives the small highlighted link seen.
  - `email_render.button_html` now puts the colour and padding on a table cell (`bgcolor`, `mso-padding-alt`), with the link filling it: the usual email-client-safe button. It is used for every action label (Review & Approve, View Request, View Workspace, Review & Renew, Review & Certify, View Guest Users, View My Tasks, Open in RENORYS).
  - The customer's brand colour is used. Saved colours are already checked for contrast with white, and an unexpected value falls back to the default.
  - Deep links, template bodies, Terms of Use, the plain-text version and approval logic are unchanged.

### 2026-12-22 · Microsoft 365 Archive & Restore Demonstration Mode (1A, 2A, 3A)

- **What.** A Service Administrator setting, Microsoft 365 Archive mode: Disabled, Demonstration Mode or Live Mode (`archive_mode_service`, stored in the app-settings record as `m365ArchiveMode`, reason of 10+ characters, audited).
  - **3A:** Live Mode is offered only where the deployment already has an archive provider, which `deps.build_archive` builds only with `M365_ARCHIVE_ENABLED`. The setting cannot switch live archiving on. With nothing stored the mode is the deployment's previous behaviour (Live where enabled, else Disabled), so production is unchanged.
  - Demonstration Mode is offered only where Testing/Demo automatic approval is (`TESTING_DEMO_ENVIRONMENT=true` and not `ENVIRONMENT=production`); a stored Demonstration Mode is ignored anywhere else.
- **How (reuse).** The archive routes (site archive, eligibility, reactivation, file archive, restores) take a scoped container (`get_archive_container`):
  - Live: the real container, unchanged.
  - Disabled: archive and file archive absent, so every route answers "not enabled", as before.
  - Demonstration Mode: `archive_demo.Simulation`, a proxy that runs the **existing** `archive_service`, `restore_service` and `file_archive_service` code against simulated providers (`DemoSiteArchive`, `DemoFileArchive`), separate repositories (`OverlayWorkspaces`, `DemoRestores`, `DemoFileJobs`, all in `records` kinds `m365-archive-demo-*`) and an audit wrapper that prefixes "simulated: ". State transitions use the existing `next_state`, advanced at most every 3 s on request (the live reconciler's job).
- **1A.** The real workspace's archive state is never read or written by the simulation; the real inventory is not updated (`archive_service._apply` returns early); restores notify no one (`restore_service._notify` returns early). Manage Workspace and the workspace lists keep `m365ArchiveConfigured` (false in Demonstration Mode), so only Archive & Restore shows simulated state, labelled "Simulated". Reset removes only the simulation records.
- **2A.** Simulated site sizes (the site's real `Usage.Storage` where it can be read, else none) and file sizes, with the total archived, on Archive & Restore only: the banner total and a "Size (simulated)" column. `GET /archive-demonstration/inventory` (permission `archive.view`).
- **UI.** `components/shared/archive-demonstration.tsx` (hook, banner, badge), used by both themes' Archive & Restore pages; Settings rows for the mode and the reset; the archive dialog says "Simulated" when the service does (`eligibility.simulated`). Archive & Restore polls the inventory every 4 s only while a site is mid-stage.
- **Alternatives rejected.** Writing simulated state onto the real workspace (rejected by 1A: it would lock a real workspace in RENORYS); enabling `M365_ARCHIVE_ENABLED` with the mock provider in UAT (the mock is replaced by the Graph provider when credentials exist, and it would mark real workspaces); a separate storage panel (rejected by 2A).
- **Limitations.** Accelerated timings (20 s, 3 min, 60 s; 1 s a file). A file job interrupted by a restart isn't resumed. Site facts, sizes and library contents are real Graph **reads** where credentials exist; no write reaches Microsoft 365. The Archive & Restore "Settings" tab placeholder is unchanged. Blob Archive and Migration unchanged.
- **Follow-ups.** None required; a product owner may choose Demonstration Mode in UAT Settings.

### 2026-12-22 · Entra group refresh; counts that follow decisions everywhere; RENORYS email footer

- **Entra group details: Refresh.**
  - A small icon-only Refresh button now sits beside the Owners and Members tabs. A SharePoint group has no tabs, so there it sits in the line above the members. It shows in every group dialog, not only with the enhanced group view.
  - It calls the existing per-group read (`GET /workspaces/{id}/groups/{ref}?refresh=true`; the agent dialog uses its own `GroupApi`), so no workspace or directory scan.
  - The icon spins (`aria-busy`). A second press, or a press while a change is being saved, does nothing. No polling.
  - After add or remove: Microsoft Graph can list members a moment late. `group_service.with_added` and `without` (also used by `agent_registry_service`) make the answer show the change, list and counts. They drop the lagging read from the display cache (`access.forget`), so the next read asks Microsoft 365 again.
  - Permissions, audit and the change itself are unchanged.
- **Counts (UAT finding: Approvals 1 and My Tasks 5 after TalentRecognition completed, with nothing pending and 4 reviews).**
  - Investigated both the cache and the counting.
  - **Cache, the cause of the finding:**
    - `page_cache` kept a person's badge figures. When working them out had taken 1.5 s or more (always on UAT: Microsoft 365 reads and a cold start), `invalidate()` after a change only marked them out of date, and the next read was served the old figures once more.
    - The browser re-reads its counts once after its own change. It got that old "1", and nothing read them again until the page was reloaded.
    - My Tasks (5) is approvals plus reviews, so it carried the same stale 1.
  - **Counting:**
    - The rule was written out three times: `home_service.counters` (badges, tab, sidebar), `renspace_service.summary` (summary counters and task list) and `my_work_service.my_approvals` (Home list).
    - The Home list left out a nominee's own request they may approve; the other two counted it.
    - All three now use `my_work_service.open_decisions`: only requests still awaiting a decision, and only while it is this person's turn. It covers all workflows: workspace creation, access, enrolment, Business Owner and guest-access changes, guest creation, sponsor changes.
    - The Home KPI uses it too. Its own-open-requests part is now `home_service._own_open`.
  - **Fix, server:**
    - `invalidate()` drops every kept figure, so after any change the next read is worked out afresh. Showing old figures while a fresh set is worked out now applies only when they have aged past the TTL with no change known.
    - A background refresh that spans a change is no longer kept.
    - `page_cache.stamp()` (process start plus change counter) is returned on `GET /notifications`.
  - **Fix, browser (approved proposal; reuses the bell's existing 60 s poll, no new timer):**
    - When the stamp or the newest notification changes, `lib/work-changed.ts` signals.
    - On that signal, the counters (`use-counters`), the RenSpace summary (`use-renspace`), Approvals, Access Reviews, guest renewals and My Requests read themselves again.
    - Returning to the tab polls at once (at most every 15 s). A hidden tab defers to its return.
    - Signals within 2 s are coalesced, and a re-read in flight is not repeated; a change during it is read once more.
    - The browser's own changes still re-read through `onApiChanged`, and the bell takes the new stamp quietly, so the next poll doesn't repeat it.
  - Neither the poll nor the stamp makes a Microsoft Graph call.
  - Approval rules, sequence, access checks, scale-to-zero and AI governance (AI-ready included) are unchanged.
- **Email footer.**
  - Every email ends with a centred RENORYS footer, "Create. Govern. Protect." over "Sent by RENORYS | Powered by REN-IT" (`email_render.TAGLINE`, `SENT_BY`).
  - It replaces "Sent by RENORYS on behalf of <company>".
  - It applies to notifications, template previews and test emails, which all render through `email_render.render`. The plain fallback wrapper (`providers/mail.render_html`) and the Branding page preview match it.
  - The customer's header, footer text and support contact are kept, above it.
- **Alternatives rejected:**
  - A separate counter poll: duplicate requests.
  - Polling every list on a timer: unnecessary reads.
  - Keeping stale-after-change for administrators only: the finding was exactly that path.
  - A per-person change marker: finer, but needs stored state; the per-instance stamp costs at most one extra read.
- **Follow-ups:**
  - The stamp is per API instance; with several instances a poll may re-read once without need.
  - Background jobs that change state without an API call show within the 30 s TTL and the next poll.
  - Production unchanged until approved.

### 2026-12-21 · Sequential approval visibility; email buttons by destination; dynamic fields from the record; Insert dynamic field

- **Sequential approval (UAT finding, IT-ApprovalSC-CONF).**
  - Two causes:
    1. On submission `workspace_service._tell_owners_pending` told the Secondary Business Owner "A workspace request names you as an owner" (bell and email) before their stage opened.
    2. `governance_service.approvals` listed every request naming the person, decidable or not. The Approvals page counts ("Awaiting approval", "Pending approvals (n)") counted that list, while the My Tasks badge counted only what they could decide, hence 1 against 0.
  - Fix:
    - Under nominee approval the advance notice is not sent; each nominee is notified when their stage opens, as before.
    - For anyone but an administrator, Approvals' pending list holds only what they can decide now (or self-approve). The counters follow from it.
    - Administrators keep oversight of all.
  - Business Owner changes, Guest User creation and Guest Sponsor nominations already listed and notified only the current stage; their tests confirm it.
  - Approval rules and order are unchanged. Notices already delivered in UAT are left as they are.
- **Email button.**
  - The label comes from the page the link opens (`notifications.action_label`): Review & Approve (Approvals), View Request (My Requests, Find & Request Access), View Workspace, Review & Renew (workspace and guest renewal), Review & Certify, View Guest Users, View My Tasks; otherwise "Open in RENORYS".
  - The link is unchanged: it opens the item in RENORYS behind normal sign-in. Nothing is decided from an email, and Terms of Use, sequence and audit are unchanged.
  - The approved email to the requester reads View Request and opens it in My Requests.
- **Dynamic fields, all templates.**
  - Root cause: the email read workspace fields only from the workspace record a notification points to. A workspace request's emails (awaiting, approved, rejected) are sent before the workspace exists, and some access-request notices have no workspace record, so `workspace.name` and `workspace.classification` came out blank. The template preview used samples and hid it.
  - Fix: `email_template_service._about` resolves them from the record the notification concerns, when the email is sent (so retries and older notifications too):
    - the workspace request (governed name and classification);
    - an access request (its site name and address);
    - then the workspace once it exists (which also gives `workspace.url`).
  - Workspace requests also store name and classification with each notification.
  - Guest name, role and due dates were already stored per notification (gap 6); now proven on real emails.
  - Customised templates are used unchanged.
- **Insert dynamic field (template editor, both themes).**
  - The chips under the editor went to the subject even when the cursor was in the text.
  - Now they insert where the cursor last was, subject or text, and keep it there (the chips don't take focus).
  - The toolbar's Insert field menu shares the text's insertion, which now goes to the end when the text was never clicked.
  - The heading reads "Insert dynamic field".
- **Rejected:**
  - hiding the item in the page only (the API would still count it);
  - a separate "named, not yet your turn" list (not asked for);
  - per-email fixes for each template (the cause is common).
- **Follow-up:** none.

### 2026-12-21 · Allowed classifications configurable per workspace template

- **What:** in Administration → Templates, each template's details now has **Allowed classifications**.
  - A Service Administrator ticks Internal, Confidential and/or Strictly Confidential for that workspace type, gives a reason (at least 10 characters) and saves. "Restore default" brings back the built-in list.
  - Others see the list read-only.
  - Every change is audited ("changed workspace template classifications", previous and new lists, reason).
- **Defaults:** the built-in lists in `app/domain/specs.py` are unchanged and stay the default. Only a changed type is stored (`workspace-type-classifications` / `list` in the records store; no migration).
- **One configuration for both checks:** `classification_service.effective_spec` gives the type's spec with the chosen list.
  - `/catalog/workspace-types` serves it, so the creation conversation (Modern and Classic) offers exactly those.
  - The policy check (`/workspaces/policy-check`) and submission (`workspace_service.submit` → `plan_request` → `policy.evaluate`) validate against it.
  - The type's fallback label moves to the first chosen one if its default was removed.
- **Unchanged:**
  - The guest label (External Limited) follows the guest-access answer as before.
  - External Collaboration's label is automatic, so it isn't configurable.
  - Sensitivity label mapping, the Strictly Confidential internal-only sharing rule, guest and governance blocks: all key on the classification, not the type, so they apply to a Strictly Confidential Team as to any other.
  - Approval rules, existing workspaces' classifications and other governance rules are not touched.
- **Rejected:** editing `specs.py` per customer (needs a release for each change); putting the setting in Policies (it belongs to the template); letting the guest label be chosen (it is tied to guest access by rule).
- **Follow-up:** none.

### 2026-12-21 · Approval notifications say "Your request" to the requester; greeting by first name

- **What:** Business Owner and Guest Sponsor approval notices, bell and email, now read per recipient.
  - Recipient is the requester: "Your request for …", "Your guest request: …", "Your sponsor nomination …", "Your ownership change …"; the requester is never named in the third person.
  - Someone else: the requester is named as "Display Name (sign-in name)" where the directory records a name (otherwise the sign-in name), plus the recipient's nominated role ("nominated you as its Secondary Business Owner", "as their Primary Guest Sponsor").
  - Covers: workspace request approval (`workspace_service._ask_for_decision`, and the "names you as an owner" notice), Business Owner changes (`workspace_change_service._notify_approvers`), Guest User creation (`guest_lifecycle_service._notify_approvers`) and Guest Sponsor nomination (`_ask_sponsors`).
  - The default email for the four approval-request templates now opens "Hello {{recipient.first_name}},", which reads "Hello," when the directory records no first name. Customised templates are used unchanged; they can use the same field.
- **How:** the notices' `title`/`body` may be functions of the recipient; `notification_service.person` and `same_person` are shared. The role is the same `role_for` value as the `{{role}}` email field.
- **Unchanged:** approval rules, who is asked, the Primary-then-Secondary order, Testing/Demo automatic approval, Service Administrator Override, other notifications' wording and default templates.
- **Rejected:** a separate template for "your own request" (more templates for the same decision); naming the requester by address only (less readable where the directory has the name).
- **Follow-up:** none.

### 2026-12-21 · Nominee eligibility and exclusion list; directory search in four more pickers; renewal lock wording; gap 6 email templates and fields

- **Eligibility, one check everywhere** (`services/nominee_service.py`):
  - Applies to workspace creation, enrolment, Business Owner add and replace, and Guest Sponsor nomination, creation and replacement. It runs when choosing (the people searches return `nominationBlocked`, with the reason) and again on submission.
  - Confirmed ineligible: an external guest, a disabled account, not in the directory, a technical ownership identity, or on the exclusion list. Groups and applications are never returned as people.
  - Nothing is decided from a name, address, job title or licence. An account whose state can't be read stays available.
  - Creation and enrolment now also refuse disabled and unknown accounts, as owner and sponsor changes already did.
- **Nomination exclusion list:** record `nomination-exclusions`. Each entry holds the Entra object id, sign-in name, reason, who added it and when.
  - Service Administrators only, a reason of at least 10 characters, and every change audited. Shown in Administration → Settings.
  - It affects nominations only, never membership or group access.
- **Existing owners and sponsors:**
  - **Business Owners:** owner validity and workspace renewal now mark an excluded, guest or technical-identity owner with `flag`. Nothing is removed, and the validity state (which can lock a workspace) is unchanged by a flag.
  - **Guest Sponsors:** an existing sponsor keeps the earlier validity rule (a member, enabled, in the directory).
    - Excluded or technical-identity sponsors are flagged: `flag` in the renewal's sponsor checks, and a `sponsor-review` flag on the guest from the lifecycle pass.
    - Renewal isn't blocked, nobody is notified to replace them, and nothing is removed.
    - New nominations use the full check.
- **Pickers:**
  - Creation conversation (both themes): ineligible people are shown with the reason instead of being silently missing.
  - The people and groups picker greys them out with the reason; the enrolment owner list and the default Primary sponsor leave them out.
  - Search in four more pickers (enrolment owners, Create Environment, agents' person field, DMS people fields) now goes through the directory search, via `hooks/use-directory-search.ts`. Each picker's own eligibility filtering is unchanged.
- **Renewal escalation wording:** "It is locked under the policy" only when the policy's action is to lock and carrying out locks is on. Otherwise it says the lock is recorded as pending and the workspace stays open.
- **Gap 6:**
  - **New notification kinds with their own templates:** `sponsor_nomination_awaiting` and `sponsor_nomination_decided` (previously sharing the guest creation kinds), and `owner_change_awaiting` and `owner_change_decided` (previously sharing the access request kinds). Guest creation keeps `guest_request_*`, relabelled "Guest User creation".
  - **New fields:** `recipient.first_name`, `recipient.last_name`, `recipient.display_name`, `workspace.url`, plus `guest.name`, `due_date` and `role` where they apply.
    - The editor offers, and saving accepts, only the fields that apply to that notification.
    - Recipient names are read from the directory at send time, never from the address. A missing value is left out and the punctuation around it closes up.
  - **Storage:** per-notification values are kept in the records store (`notification-fields`), so a retried email keeps them. There is no database change.
  - **Preview and test email:** the preview also shows the email for a recipient without names; a test email uses the sender's own directory names.
- **Not changed:** approval workflows, Testing/Demo automatic approval, the override.
- **Alternatives rejected:**
  - Marking existing owners invalid when excluded: it would trigger locks.
  - New notification table columns: that needs a migration.
  - A separate "nomination search" endpoint: the existing searches carry the reason, so each picker decides.
- **Follow-ups:** none.

### 2026-12-21 · Testing/Demo automatic approval; both owners approve every type; default Primary; editable answers; directory search; notification gaps 1–5

- **Approval bypass corrected:** SharePoint Site, Microsoft Team and DMS Workspace were defined with `requires_approval=False` in `domain/specs.py`, so they went straight to provisioning. All six types now need the Primary, then the Secondary, then any configured governance approval. The creation interface and the requester being Primary make no difference.
- **Testing/Demo automatic approval** (`services/auto_approval_service.py`; Administration → Settings):
  - Available only with `TESTING_DEMO_ENVIRONMENT=true` and `ENVIRONMENT` not `production`; a stored value is ignored elsewhere. Off by default. Service Administrators only, with a reason, audited.
  - Reuses the approval stages: each is completed at submission with basis "Testing/Demo – Auto-approved", then provisioning starts as after the last approval. New workspace requests only; policy, naming and guest checks still apply; waiting requests are untouched.
  - The requester and both owners get a bell and email notice saying it was automatic and no manual action is required. That notice always uses the default email text, so a customised template can't hide it. No Terms of Use acceptance is recorded. Separate from Service Administrator Override.
  - Rejected: keeping `requires_approval=False` as the switch (code, no history), and reusing the override (one person's justified decision, shown neutrally to users).
- **Guests are never owners or sponsors:** `services/nominee_service.py` adds the server check to workspace creation and enrolment; pickers leave guests out. Owner change and sponsor nomination already refused them.
- **Default Primary:** the signed-in requester is the Primary Business Owner or Primary Guest Sponsor, shown by name with Edit. The Secondary is still asked for. Not for a guest requester. The dialog that enrols existing guests is unchanged.
- **Editable answers:** the request is always replayed from the answers (`lib/create-answers.ts`), so changing one keeps the other valid ones and rechecks name, URL and policy. Edit is beside each answer and in the summary; submission waits for the recheck. Rejected: restarting from the changed question.
- **People search:** the picker searched only one unordered page of 25 people. It now searches the directory (display name, first name, surname, sign-in name, mail), and the opening list is ordered by name.
- **Notification gaps 1–5:** Approvals is offered to anyone with an approval to give; the Secondary is asked when the Primary approves (its own event key); guest renewal wording follows the policy's enforcement; creation completed (name and URL) and failed notices; links open the request, task or workspace (`/?view=…&item=…`).
- **Follow-ups:** eligibility filters await a decision (`docs/design/nominee-eligibility-findings.md`); gap 6 awaits review; four other pickers still list only a first page. Rolling the API back after new-kind notifications are stored could stop it reading them.

### 2026-12-21 · Terms of Use built (phase 3); email on in UAT; guest CSV template

- **What changed:**
  - **Terms service:** `app/services/terms_service.py`, built on the records store with no migration.
    - **Templates:** two, `workspace` and `guest`, each one record holding a draft and its versions (number, Published/Retired, title, cleaned HTML, SHA-256 of title and text, who, when, reason).
    - **Administration:** publishing retires the previous version. Draft, publish and retire are for Service Administrators only, and they and any refusal are audited.
    - **Acceptance records:** each acceptance is an append-only `terms-acceptance` record (person from the signed-in identity, role, template, version, hash, workspace or guest, request, context, time, tenant), and is also written to the audit log.
  - **Where acceptance is asked:**
    - **Nominee approvals:** checked only when the decider is the designated nominee of the current stage. This covers workspace creation (`workspace_service._decide`), Business Owner addition and replacement (`workspace_change_service.approve`, nominated kinds only), guest creation (`guest_lifecycle_service.approve`) and sponsor nomination (`decide_sponsor_change`).
    - **Guest renewal:** `complete_renewal` asks for an acknowledgement of the Guest User Terms before any change.
    - **Not asked:** with no published version, nothing changes. Rejection needs no acceptance.
  - **Mismatch:** a missing or outdated `terms` gets a 409 (global handler in `main.py`) carrying the current terms.
  - **Override:** the existing audit entry gains "Terms of Use not accepted by the nominated individual (…): … no acceptance was recorded on their behalf". No acceptance row is written.
  - **API:**
    - Administration: `GET /administration/terms`; `GET/PUT /administration/terms/{template}`; `DELETE …/draft`; `POST …/publish`; `POST …/retire`; `GET …/versions/{n}`; `GET /administration/terms-acceptances` (filters, `format=csv` with formula-safe cells).
    - Reader: `GET /terms/{template}/current`, for any signed-in person: the terms plus branding for the card.
    - Approve and renewal bodies take an optional `terms`.
  - **UI:**
    - The acceptance card (`components/shared/terms/terms-acceptance.tsx`) is built to the approved design. `useTermsGate` shows it when an approval comes back 409, then resends with the accepted version. Placeholders are filled with escaped values.
    - It is wired into the workspace request approval card, the Business Owner change card, the guest request card, the sponsor change card and the guest renewal ("Acknowledge & Renew").
    - Administration → Terms of Use has Workspace, Guest User and Acceptances tabs, with draft, preview as reader, publish or retire with a reason, version history and CSV export. It is in both themes, for Service Administrators only.
  - **Guest CSV template:** the new guest request page has "Download CSV template" next to "From a CSV file".
    - The file holds one header row: `Email,First name,Last name,Organisation`.
    - Parsing is unchanged: columns are read by position, and the header row has no address so it is skipped.
- **Why:** the product owner's Terms of Use decisions of 21 Dec 2026, and the request for a CSV template, so users know the supported columns.
- **Alternatives rejected:**
  - Fetching the terms before every approval to show the card first: one extra call per card, and it would duplicate the server's "is this person the nominee" rule in the browser. The 409-then-card flow keeps the rule on the server.
  - Header-based CSV parsing: it would change how existing files are read. The template documents the existing positional order instead.
  - Asking existing owners and sponsors to accept on publish: not approved.
- **Follow-ups:**
  - The retention of acceptance records, still to be clarified. Nothing is deleted.
  - An administrator exception approval of a Business Owner change does not show the card; such an approver is not the nominee.

### 2026-12-20 · Customer Branding and Email Templates built (phases 1–2); override and Terms of Use decided; Exchange Mail.Send scoping confirmed

- **What changed:**
  - **Customer Branding:**
    - `app/services/branding_service.py` stores one record (`branding`/`tenant`, records store, no migration) holding the company name, a PNG or JPEG logo (≤256 KB, ≤600×200 px, size read from the file header, SVG refused), a brand colour (WCAG AA ≥4.5:1 against white), header and footer text, and a support contact (email or https).
    - The record carries the tenant ID; a record from another tenant is ignored.
    - Only an explicit Service Administrator can change it. Changes and refusals go to the administration audit with previous and new values, never the logo bytes.
  - **Email Templates:**
    - `app/services/email_template_service.py` offers every customer-facing `NotificationKind` (all except licence and subscription notices) with a code default (`{{notification.title}}` / `<p>{{notification.message}}</p>`).
    - A customised template is a record per kind, and "Restore default" deletes it.
    - Unknown fields are refused. Values are escaped, then the body is cleaned again.
    - Preview uses sample values. A test email goes to the caller's own mailbox only (5 an hour), only when email is on, and is audited.
  - **Formatted text:** `app/domain/rich_text.py` is an allow-list HTML cleaner (`p br h2 h3 strong b em i u ul ol li a`; links `https:`, `mailto:` or a `{{field}}` only). The output is rebuilt from parsed tokens, and the module also produces a plain-text version. The Terms of Use will reuse it.
  - **Branded email:**
    - `app/domain/email_render.py` builds a table-based HTML email: brand-colour header with the logo (inline `cid:` attachment), the body, an "Open in RENORYS" button, then a footer with the footer text, support contact and "Sent by RENORYS on behalf of {company}".
    - `notification_service._email` now sends this for every notification, using the template.
    - `GraphMailer` sends the rendered HTML and the inline attachment, still with `saveToSentItems: false`.
    - The legacy wrapper footer "Sent by Polaris Workspace Governance." became "Sent by RENORYS." It is used only by commercial notices.
  - **API:** `GET/PUT/DELETE /administration/branding`; `GET /administration/email-templates`; `GET/PUT/DELETE /administration/email-templates/{kind}`; `POST …/{kind}/preview`; `POST …/{kind}/test`. All are for Service Administrators.
  - **UI:**
    - Administration → Customer Branding and Email Templates (both themes; Service Administrators only), built to the approved designs.
    - A reusable `RichTextEditor` provides text style, bold, italic, underline, lists, insert/remove link with an https/mailto check, and insert field.
    - The preview is shown in a sandboxed iframe.
- **Why:** the product owner asked for branding, email templates and email notification to be complete before consolidated UAT.
- **Alternatives rejected:**
  - Per-request fields (`requester.name`, `stage`, `waiting_for`, `due_date`): the notifications table has fixed columns, and migrations are not allowed. Storing the context elsewhere would touch every notification producer. These stay for later approval; `{{notification.message}}` already carries those details.
  - A MIME `sendMail` with a plain-text part: it would save copies to the shared mailbox's Sent Items and change existing behaviour. Exchange produces the text part instead.
  - A third-party sanitiser: a small allow-list rebuild avoids a new dependency.
  - Rejecting `{{link}}`-less templates: every email ends with the button, so it isn't needed.
- **Decisions recorded:**
  - A Service Administrator's override is permitted where the nominee has not accepted the Terms of Use. It is recorded in the existing administrative audit log with the administrator, justification, comments and "Terms of Use not accepted by the nominated individual"; acceptance is never recorded on their behalf. This is for the Terms build.
  - Branding scope taken from the approved designs: logo, one colour, header and footer text.
- **Exchange investigation (read-only):**
  - Mail.Send (application) is restricted by an application access policy to the group "RENORYS Mail Senders". Its only member is `renorys-notifications`.
  - `Test-ApplicationAccessPolicy`: the notification mailbox is Granted; an administrator mailbox is Denied.
  - UAT has no `NOTIFICATION_SENDER` and no pending email backlog.
  - UAT steps are in section 11 of the design document.
- **Follow-ups:**
  - Approval to set `NOTIFICATION_SENDER` in UAT.
  - The remaining Terms of Use decisions.
  - Deploying these phases to UAT.

### 2026-12-20 · UI designs for branding, email templates and Terms of Use approved (visual designs only)

- **What changed:** the design document records the product owner's approval of the six UI designs. It also records that every applicable email template is available by default, and that Service Administrators select and customise individual templates. The two Terms of Use templates (Workspace, Guest User) are retained. No code changed.
- **Why:** the product owner reviewed and approved the designs. They approved the visual designs only; the business-rule decisions (design section 9) and the implementation sequence (section 8) stay separate and unapproved.
- **Follow-ups:** the open business-rule decisions; approval of a delivery phase before any build.

### 2026-12-20 · Terms of Use simplified to two templates; UI designs for branding, email templates and terms (design only)

- **What changed:** the design document `docs/design/customer-branding-email-templates-terms.md` and the documentation backlog, following the product owner's decisions. No code changed.
  - Terms of Use are now exactly two templates, Workspace Terms of Use (Business Owners) and Guest User Terms of Use (Guest Sponsors), with no scoping by classification or workspace template. The scope-matching rule and its decision question were removed.
  - Bodies are HTML with formatting and hyperlinks, sanitised on the server with an allow-list (`p br h2 h3 strong b em i u ul ol li a`; links `https:` / `mailto:` only). Email template bodies use the same editor and allow-list, for consistency.
  - The Guest User Terms cover the sponsor's lifecycle responsibilities, including reviewing the requirements before renewing a guest.
  - "Permanent" retention of acceptance records was removed: retention is to be clarified, and no deletion job is built until then.
  - Where the Guest Sponsor accepts is proposed (the sponsor approval stage of a guest request and of a sponsor change) and left for confirmation. Showing terms again at renewal is not included, since it would be a new acceptance rule.
- **UI designs:** an illustrative design canvas (private Claude artifact "RENORYS branding, email templates and Terms of Use: UI designs") with six screens: Customer Branding, Email Template editor, branded email preview, Terms editor (two templates, insert-link dialog), and the Business Owner and Guest Sponsor acceptance screens. Sample company "Northwind Group" and sample people are placeholders.
- **Policies / Activity / Settings tabs (explained, not changed):** they are placeholders in `components/workspace/manage-workspace-page.tsx` (`available: false`, "Coming soon") from the 2026-09-29 Manage Workspace redesign; requirements traceability WG-42 lists them as "Partially implemented, decide if required for release". No backend exists for them.
- **Alternatives rejected:** Markdown bodies (the product owner asked for HTML formatting); per-classification terms (replaced by intranet links, as decided).
- **Follow-ups:** product owner review of the designs and the open questions in section 9 of the design document.

### 2026-12-20 · Governance approval configurable per workspace template; a sole owner's replacement nominates a Secondary

**Why.** Product owner decisions of 20 Dec 2026 ("Consolidated UAT Decisions"):
- Make the additional governance approval configurable against workspace templates instead of hard-coding it.
- Replacing a sole Business Owner must nominate a Secondary in the same request, so two valid Business Owners remain afterwards.
- Override (all outstanding stages), third and subsequent owners (Primary, then the nominee), administrator exceptions, multiple-guest ordering and override visibility stay as they are.

- **Governance approval by template:**
  - New `governance_approval_service`. The `app-settings` record key `governanceApprovalTemplates` lists the workspace templates (types) that need a "Governance approval" stage after the Primary and Secondary Business Owners.
  - Only a Service Administrator changes it. A reason of at least 10 characters is required, and each change is audited.
  - Nothing is stored by default, which keeps today's behaviour.
  - Applies to new requests. A waiting request keeps its stages.
  - Decided by a delegated Workspace Approver whose scope reaches the request (as before `cfd0816`). The requester and a nominee who approved are refused (segregation of duties), and an administrator does not decide it as such.
  - A configured template always waits for approval; the catalog reports `requiresApproval`.
  - API: `GET/PUT /governance/governance-approval-templates`. Settings gains a "Governance approval by workspace template" row.
  - `approval.nominee_based` now accepts nominee stages followed by governance stages, so the stage display shows "Awaiting Governance Approval" and waits for the delegated approvers.
- **Sole owner's replacement:**
  - `workspace_change_service.submit` takes `secondary`. Replacing a workspace's only Business Owner now requires it, and it is refused otherwise.
  - The Secondary must be a different person from the new Primary and from the owner being replaced. They must be a member with an enabled account, and not a technical identity.
  - Stages: the new Primary approves first, then the Secondary.
  - Applied together: the replacement, then the Secondary's addition, each validated again at apply time.
  - The request dialog shows a required "Secondary Business Owner" picker in that case.
  - Record-only replacements (renewal and owner validation) and the Service Administrator remediation path are unchanged.
- **Rejected:**
  - Seeding the template list from `GOVERNANCE_APPROVAL_TYPES`. That would have brought the extra stage back for four templates without a decision.
  - Letting the replaced owner be the Secondary. That is an addition, not a replacement; the user is told to ask for an addition.
- **Proposed, not built:** Customer Branding, Email Templates and Terms of Use. The design is in `docs/design/customer-branding-email-templates-terms.md`, for review.

### 2026-12-20 · Sequential nominee approval (Primary, then Secondary); one approval-stage display everywhere; override shown neutrally to users

**Why.** The product owner's "Approval Workflow Corrections and UAT Findings":
- Business Owner and sponsor approvals must be sequential: the Primary first, then the Secondary, never in either order.
- Every view must show the same stage, each nominee's status and time, and who the request waits for.
- An override must show users the normal result. It must not claim the nominee personally approved, and it must be recorded, stage included, in the administrators' audit log.

- **Sequential rule (`app/domain/approval.py`):**
  - `ApprovalState.waiting` returns only the current stage.
  - A later nominee is refused with "Primary approval comes first (…); yours opens once they have approved." This applies to approving and rejecting, because the Secondary task is not actionable before the Primary approves.
  - Guest requests order every Primary sponsor before every Secondary sponsor (`guest_lifecycle_service._nominees`).
  - Notifications go to the current nominee only:
    - At submission the Primary is asked.
    - The Secondary is asked once the Primary approves. The sponsor-change path did not do this before; it now calls `_ask_sponsors`.
    - On workspace creation, a nominated Secondary is told, for information, that their approval opens after the Primary's.
  - Applies to workspace creation, Business Owner add and replace, guest creation, and sponsor changes.
- **Stage display:**
  - `approval.progress()` / `progress_of()` produce `approvalProgress`, which has three parts:
    - the stage: Awaiting Primary Approval, Awaiting Secondary Approval, Approved – Processing, Completed, Rejected; "Awaiting Additional Business Owner Approval" for a third owner's nominee;
    - each approver's role, name, status and time;
    - `waitingFor`.
  - It is returned by the governance approvals and request views, the guest request and sponsor change views, the nominated workspace changes, My Requests / My Approvals items (`stage`, `waitingFor`) and All Requests (row stage and detail).
  - Frontend: a shared `ApprovalProgressPanel` (`approval-rules.tsx`) in the Approvals cards and pending-list header, ChangeCard, GuestRequestCard, SponsorChangeCard, request details and All Requests detail. My Requests rows show the stage and "Waiting for …".
- **Override presentation:**
  - User-facing views redact override stages (`redact_overrides`) and override history events (`redact_override_events`; access requests likewise). Such a stage shows as "Approved" with its time and no decider. It is never shown as the nominee's approval.
  - The `override` field was removed from user views. The workspace "approved by override" notification is now the neutral "Workspace request approved".
  - Service Administrators' All Requests detail shows "Approved by Override" per stage and an override record (who, when, justification, stages).
  - Every override audit entry now names the stage overridden and that the approvals were recorded by override, not by the nominees (`override_summary`).
  - The override still approves every outstanding stage, from whichever stage the request is at. The environment enable/disable settings are unchanged.
- **Preserved:**
  - Existing decisions and history. NonRenSpaceTeams `chg-fde548996cab` keeps John Smith's earlier Secondary approval and now waits only for the Primary.
  - Nominee model, requester approval, administrator exceptions for owner remove and transfer: all unchanged.
  - No unrelated approvers were added.
- **Rejected:**
  - Letting the Secondary see a disabled task early. The task appears when it becomes actionable, so nothing is shown that can't be acted on.
  - Re-ordering or discarding an out-of-order decision already recorded. The history must be kept.
  - A stage-only override. That is a rule change; it is offered to the product owner as a question.
- **Follow-ups:** the product owner to decide whether the override should approve only the current stage.

### 2026-12-20 · My Tasks → Approvals: one pending list with categories; counters count it; completed below

**Why.** In UAT, CloudAventa had two pending approvals: one near the top, one at the bottom, with completed requests between them. Both counters showed 0, because they counted only workspace creation requests. The product owner asked for a UI organisation and counter consistency change only.

- **What (`approvals-page.tsx`):**
  - Every source is read together (workspace creation, access, enrolment, ownership and guest access changes, guest user requests, guest sponsor changes); one failing source never empties the others.
  - All pending items are in one list at the top, oldest first. Each is labelled with its category (Workspace Creation, Workspace Access, Workspace Enrolment, Business Owner Change, Workspace Guest Access, Guest User Creation, Guest Sponsor Change) and keeps its own card and actions.
  - "Awaiting approval" and "You can decide" count that list. "With blocking findings" stays for workspace requests.
  - Completed decisions (workspace creation, access with Retry, enrolment from the last 30 days) are in one table below.
  - There is a single "Nothing is waiting for your approval" note instead of one empty section per category. Failed workspace requests still appear only when there are some.
- The per-category section components that only this page used were removed. `AccessApprovalCard` is now exported; `Figure` takes a test id.
- No approval rule, permission or API changed.
- **Rejected:** a new combined API (not needed: the page already reads each source, and the counters are now derived from the same list).

### 2026-12-20 · Nominee approval: both nominated Business Owners or sponsors approve, the requester included

**Why.** The product owner said the independent-approval implementation did not reflect their requirement. Independent approval means a second, distinct individual: the nominated Secondary (or the other of the two nominees). It does not mean an unrelated Workspace Approver or Workspace Administrator. A requester who is a nominee approves as that nominee. They also asked that a Service Administrator can always approve by override with an audited justification.

- **The rule (`domain/approval.py`):**
  - A new `nominee` stage, one per distinct nominee: `build_nominees`.
  - Nominee stages wait together, decided in either order (`ApprovalState.waiting`, `stage_for`).
  - The request completes only when every nominee has approved, and either nominee may reject.
  - The requester is allowed on their own nominee stage, matched by UPN or by the object id from their token.
  - Nobody else decides a nominee stage: not delegates, not administrators.
- **Workspace creation (`workspace_service`):** the Primary and Secondary Business Owners named in the request approve. The extra "governance" stage for sensitive templates is gone, because it asked an unrelated approver. A legacy request saved without owners keeps its earlier routing, so it is not left with nobody to approve it.
- **Guest creation (`guest_lifecycle_service`):** one stage per distinct sponsor of the request's guests. The "record my own approval" path is no longer used for these requests.
- **Business Owner addition or replacement (`workspace_change_service`):**
  - The two Business Owners the change results in approve it: the nominee, and the other of the Primary/Secondary pair (for an addition, the Primary). The requester is included when they are one of the two.
  - The owner being replaced, and other owners, do not decide it.
  - A sole owner replacing themselves leaves one resulting owner, so only the successor approves.
- **Guest sponsor change (new):**
  - The change is a request (`guest-sponsor-change`) instead of an immediate edit. Both nominated sponsors approve it, and the sponsors change only then.
  - Routes: `/guest-sponsor-changes/…` for approve, reject, override and cancel.
  - It appears on the guest's page, under My Tasks (Approvals and My Requests) and in All Requests.
- **Administrator exceptions:** kept only for owner removal and for transfer of the Primary role, when no uninvolved owner or delegated approver can decide. They are never used for additions and replacements.
- **Service Administrator override:**
  - Extended from workspace and guest creation to every ownership change, sponsor changes and workspace access requests.
  - The rules are unchanged: the setting, the Service Administrator role, a justification of at least 20 characters, audited.
  - The override is offered from All Requests.
- **Existing requests keep their history:**
  - A waiting request under the earlier rules is moved onto nominee stages when next read (`renominate`). The earlier stages are kept in `approval.superseded`, and any approval a nominee already gave is carried over.
  - For ownership changes, `workspace_change_service.reroute` does the same explicitly, records "Approval rules updated" and asks the nominees.
- **Rejected:**
  - keeping "one other approval is enough" (not the requirement);
  - asking an administrator when an owner has no second owner (not genuine exceptional circumstances; the nominee is the second person);
  - a new role for John Smith (Workspaces User already carries approval);
  - recreating the NonRenSpaceTeams request (history would be lost).
- **Follow-ups:**
  - Email cannot be verified in UAT, because no sender is configured by design. In-app notifications are created.
  - The owner-removal and transfer exception paths are unchanged.

### 2026-12-20 · Guest invitation link (inviteRedeemUrl) and deleting never-created guest records

**Why.** The UAT resend at 15:30 was accepted, but the email still did not arrive. The product owner asked for an authorised "Copy invitation link", protected and audited, as an alternative to the email. They also asked to confirm and implement manual deletion of unprovisioned guest records, with the audit history kept. The test Gmail guest must not be deleted, because its Entra account exists.

- **Copy invitation link:**
  - `POST /guests/{id}/invitation-link` asks Microsoft Graph afresh each time. It invites the same address again with `sendInvitationMessage: false`, so no email is sent, and returns `inviteRedeemUrl` once.
  - The link is never stored in RENORYS. The response is `Cache-Control: no-store`.
  - Authorisation:
    - only a sponsor of the guest or a Workspaces administrator;
    - anyone else gets "not found", and the refusal is audited;
    - only while the account exists in Entra ID and has not accepted;
    - only while invitations are on in the guest policy.
  - Each issue is audited as "was given the invitation link of" with the Entra object id and the invitation id, never the link. It is also added to the guest's history.
  - The link works only for the invited address: Microsoft requires the guest to sign in as that address to redeem it.
  - Rejected:
    - storing the link from the original invitation (it would sit in the records);
    - showing it on screen by default (it is copied to the clipboard and shown only if copying fails);
    - a new permission (User.Invite.All is enough).
- **Delete record (never-created guests only):**
  - `POST /guests/{id}/delete-record`, available to a sponsor or an administrator, with a reason of at least 10 characters.
  - It is refused when the record has an Entra object id, when Entra ID holds any account for the address, or when Entra ID cannot be read (fail closed). The test Gmail guest is therefore protected by rule, not only by our care.
  - Before the record is deleted, its details and its whole history are written to the audit log.
  - The request that created the guest records "Record deleted (never invited)" and stays; a request whose other guests are done becomes Completed.
  - Rejected:
    - deleting guests that exist in Entra ID (deleting accounts is the lifecycle's job, and it is off);
    - a soft-delete flag (it would leave a ghost row in every list).
- **Ownership change for NonRenSpaceTeams (questions only; no change):** answered in the report, with the read-only UAT check in the Audit entry. Override Approval was not extended: it covers only new workspace and guest requests, as decided earlier.

### 2026-12-20 · Guest invitation: record what Microsoft Graph answered, read the account back, allow resend

**Why.** UAT reported "Invitation sent" at 15:00 for the test guest while the Account field said "Not created yet". The tester received no email in any folder. The product owner asked for the actual Graph response, the Entra object id and the delivery status, and said that the RENORYS history alone is not enough.

- **Found (read-only, through the existing Azure CLI sign-in):**
  - Entra holds the guest: object id `f4c0bd15-…`, `userType` Guest, `creationType` Invitation, enabled, `externalUserState` PendingAcceptance, created 2026-12-20 15:00:22 UTC.
  - The Entra audit log shows "Invite external user", result success, initiated by the Polaris Workspace API app at 15:00:23 UTC, for the tester's address.
  - So Graph accepted the invitation and created the account. Microsoft sends the email itself, from invites@microsoft.com. Neither Graph nor the audit log reports whether it was delivered, and the UAT test stays failed on delivery.
  - "Not created yet" was a RENORYS defect: the invitation step never recorded the account's state, and the screens read "no state" as "not created".
- **What:**
  - `_invite` records Graph's answer (`graphInvitation`: invitation id, status, guest object id, time). It then reads the account back from Entra (enabled, invitation state). The event says exactly that, and says that delivery is not reported.
  - The guest details show the Entra object id and the Graph answer.
  - "Account" reads "Created in Entra ID; state not read yet" rather than "Not created yet" when an object id is known.
  - "Resend invitation" (sponsor or administrator) is offered while the guest has not accepted. Microsoft Graph sends the invitation again when the same address is invited again, which needs User.Invite.All (already granted). Once the guest has accepted, it is refused.
- **Rejected:**
  - claiming delivery (not observable);
  - storing or showing the redemption URL (a sign-in link best not kept in RENORYS records);
  - sending a custom email (no sender is configured in UAT, by design).

### 2026-12-20 · UAT feedback on 9dc0c65: Access Reviews context, ownership approvers, My Requests counter

**Why.** The product owner's UAT feedback on 9dc0c65 raised three issues. Functionality already validated in that round was not revisited.

- **Access Reviews keeps its list.**
  - What: a workspace opened from My Tasks → Access Reviews passes `reviewScope` (the tab's state and search) through `ManageOptions`. Manage Workspaces then lists the same Access Reviews rows (`ReviewScopeList`, read from the existing `/governance/access-reviews/page`) instead of the inventory. "Show all workspaces" returns to the ordinary list. Opened any other way, nothing changes.
  - Rejected: filtering the inventory list on the client (it is paged, so it would miss rows); a new endpoint (the Access Reviews list already answers this).
- **Ownership change approvers: who, and never nobody.**
  - Found: an ownership change is never decided by the requester, by the person it is about (the nominee), or by a person it replaces. This is segregation of duties, by design. So a nominee has no approval task, and in a single-owner workspace no other Business Owner can decide either.
  - The route then goes, in order:
    1. a delegated Workspace Approver for the division or workspace (escalation);
    2. failing that, one administrator-exception stage, decided by a Workspaces administrator whose scope reaches the workspace. That is the deployment administrator (`GOVERNANCE_ADMINS`) or an assignment holding `workspace.inventory.manage` there.
  - When the requester is the only such administrator, nobody can decide the request. Before this change it waited anyway.
  - What:
    - `workspace_change_service.deciders` names who may decide the current stage (people, groups, or none), by the same rules `_authority` applies.
    - `submit` refuses (Conflict) a request that nobody could decide, and says what to do: assign a Workspace Approver for the division.
    - The requester's view (`waitingOn`), the My Requests row and the change card show who can approve.
    - Named administrators are now notified in-app of an exception waiting for them. Before, nobody was notified.
    - `approval_authority.holders` lists assignments by permission and scope.
  - Rejected:
    - letting the nominee approve their own appointment (self-approval);
    - letting the sole owner self-approve or use Override Approval for ownership (Override Approval is limited to Guest and Workspace Creation, by the earlier decision);
    - creating any role assignment automatically.
  - A request raised before this change stays open. It now shows who can decide it, or that no one is assigned.
- **My Requests counter.** The My Tasks tab and the Workspaces home counted only Workspaces requests. The My Requests page's "Open requests" figure counted every module the person uses: environments and migrations as well. The page is the one My Requests list, so the summary now counts the same rows (`my_work_service.my_requests`). The difference in UAT (2 against 3) is consistent with one open environment or migration request. The UAT data was not read.

### 2026-12-20 · One policy catalogue; two Business Owners mandatory (High); corrective actions from tasks and violations

**Decided by the product owner** (after the UAT review): proposals 1–6, in UAT only.

**What:**
- **One authoritative catalogue.**
  - `app.domain.policy.CATALOGUE` holds every policy: code, name, description, severity, applicability, remediation, the request-time rules and the live rules, whether it is switchable, and its kind (violation or question).
  - `SWITCHABLE_POLICIES` is derived from it. The live evaluation (`governance_service.violations_for`) now honours the same switches (`live_rules_off`), so the request-time and live rule sets no longer diverge.
  - `GET /governance/policies` returns the catalogue with its enabled status.
  - Service Administration → Policies (both themes) shows it through the shared `PolicyCatalogue`, replacing the hardcoded mock list. The misleading "static preview… no effect" footnote is gone.
- **POL-003, two valid Business Owners, for every classification.**
  - `minimum_owners` is 2 everywhere.
  - Missing Primary or Secondary, or an invalid owner (from the owner-validity record), is **High** and sorted first among High violations.
  - It is not switchable (a stored "POL-003 off" is ignored).
  - Removing one of two owners is now refused for Internal and External Limited too.
- **Optional questions apart.** AI-ready and file archiving are catalogue "questions": `GET /governance/questions?workspaceId=` serves them, and the workspace shows them in a neutral panel, never as violations. AI-ready editing is deferred to the AI governance module.
- **Severity presentation.** The workspace panel is red only when a High violation is open; Medium and Low are amber.
- **Corrective actions.**
  - Each violation carries an `action` (`nominate-owner` → Members tab with the ownership change open; `access`; `answer`; `control-gaps`; `recertify` → Workspace Renewal; `oversight` for a Workspaces Administrator who isn't an owner).
  - Policy Violations and the workspace banner open the action directly.
  - `openWorkspace` gained `{tab, action, returnTo}`. Manage Workspace (both themes) shows "Back to …" and returns automatically once an ownership change is sent.
  - Workspace Renewal & Ownership opens on the target workspace, offers "Add a Business Owner" whenever fewer than two are recorded, and returns after a successful remediation.
  - Access Review rows open the workspace (Access tab) with the way back. Renewal pages return to the My Tasks Access Reviews tab.
- **Access Reviews duplicate removed.** The separate menu entry is gone (both themes); the `access-reviews` address opens My Tasks on that tab. Everyone the entry was offered to (`governanceOverview`) keeps the tab. Access Governance is unchanged as the administrators' overview.
- **Workspace Administrators.**
  - `governance_service.violations` includes the workspaces in their scope (tenant-wide or by division, read by division, not the whole estate), each with the `oversight` action. That path is the existing record-only remediation: no content access, and owners' own ownership changes still go through approval.
  - They can't change rules (`may_configure`).
- **Smaller fix.** The ownership summary no longer says "Primary and Secondary" when only one owner is recorded.

**Why:** the product owner's decisions on the UAT review. Remediation reuses the ownership-change dialog, the oversight remediation and the renewal pages; no new engine, page or workflow.

**Alternatives rejected:**
- A second policy store, or a page per rule.
- Keeping POL-003 switchable ("mandatory" was decided).
- Treating Workspaces Administrators as owners. That would grant content access and bypass approvals.

**Follow-ups:**
- AI-ready editing, with the AI governance module.
- No live single-owner workspace exists in the local E2E database, so the screen test injects one; the rule itself is unit-tested.

### 2026-12-20 · Service Administration separated from Workspace Administration; guest inactivity, recovery and deletion

**What (administration):** central configuration is now a Service Administrator's job, enforced in the API and mirrored in the UI.
- One check, `app_settings_service.may_configure` (platform administrators, or an explicit Service Administrator: `platform.services.manage` through an explicit assignment), now gates Settings, the governance settings read, approval authority, the lifecycle policy (`PUT /lifecycle-policy`), the taxonomy term store, and Override Approval.
- The module guard (`require_module`) gained a `CENTRAL` marker: central routes check the caller themselves instead of the Workspaces module. `CENTRAL_READS` (policy read and preview, term sets, coverage) are also allowed for Service Administrators.
- Workspaces Administrators lost Taxonomy, Templates and Policies; they keep registration, ownership reconciliation, renewal and ownership, access governance and All Requests.
- Audit is split by `admin_scope.audit_scope`: platform administrators, Service Administrators and auditors see everything; Workspaces Administrators see an operational audit with central-configuration events removed (`is_central_event`).
- Navigation (both themes) groups central configuration first, then a "Workspace administration" heading. `use-entitlements` gates Templates, Policies and Taxonomy as `platform`, and Audit for either audience.
- A Service Administrator does not inherit Workspaces Administrator access: the two are assigned separately.

**What (guests):**
- **Sign-in.** It is read on its own (`guest_directory.sign_in`, `$select=signInActivity`). A refusal means "unavailable", which is said in words and never treated as inactivity.
- **Inactivity.** It counts from the later of the last sign-in and the last renewal, so a sponsor's renewal isn't undone on the next pass.
- **Policy.** New guest fields `inactivityDays` (120, range 30–730) and `recoveryDays` (30, range 1–180), plus an `enforcement.guestDelete` switch, off by default. The guest deadline action defaults to `disable`; with the switches off this only records "Disable pending".
- **Tick.**
  - An inactive or overdue guest is disabled (pending while `guestDisable` is off).
  - A disablement by RENORYS starts the recovery period and tells the sponsors.
  - A valid renewal (`_restore`) ends recovery, withdraws pending flags and re-enables the account RENORYS disabled.
  - When recovery expires, the account is deleted (`guest_directory.delete`: guests only, never protected ones, Entra recycle bin), or the deletion is recorded as pending.
  - The RENORYS record, sponsors, history and audit are always kept, and a deleted guest can't be renewed.
- **Notices and tasks.** Renewal notices and guest renewal tasks carry:
  - last sign-in and days inactive, with an INACTIVE highlight;
  - the workspace count and list, with an explicit coverage statement (`WORKSPACE_COVERAGE`: registered workspaces through group ownership or membership only, no tenant-wide discovery);
  - sponsors, invitation status, the deadline and the recovery date.
- **Scale.** The workspace lookup is now an index built once per pass. The 5,000-guest × 12,000-workspace test hung without it.

**Why:** these are the requested separation of duties and guest lifecycle rules. Destructive steps sit behind the existing pattern: a policy switch (off), then a Graph permission (not granted).

**Alternatives rejected:**
- A new role or new settings page: the existing Service Administrator and Settings page were reused.
- Taking sign-in from `$select` on the list call: a 403 there would fail the whole guest read.
- Treating unknown sign-in as "never signed in".
- Deleting immediately at the deadline: the 30-day recovery window was required.

**Follow-ups:**
- Graph permissions needed, not requested: AuditLog.Read.All (plus Entra ID P1/P2) for sign-in, User.EnableDisableAccount.All for disabling, User.ReadWrite.All for deleting.
- The platform administrator (GOVERNANCE_ADMINS) still holds both roles as the provider's break-glass account.

### 2026-12-20 · Guest and Workspace Creation: independent approval, requester's own approval, Override Approval

**What:** one rule for both request types, in the shared approval engine (`app/domain/approval.py`):
- The nominated stage lists every nominated Sponsor / Business Owner. Any nominee other than the requester
  approves, and one such approval is enough (workspaces previously routed to one named owner only).
- A requester who is a nominee may record their own approval (`endorse`: kept on the stage and in the
  history, audited); it never completes the stage. A requester who isn't a nominee is still refused, and a
  requester can't reject (they cancel). Older stored requests load unchanged (new fields default).
- **Approved by Override** (`approval_override_service.py`, `POST /requests/{id}/override`,
  `POST /guest-requests/{id}/override`): an authorised Service Administrator (platform administrator or
  `platform.services.manage`; not a Workspaces Administrator) with a justification of at least 20
  characters approves every outstanding stage; each is stored with the administrator, justification and
  time, flagged `override`, shown as "Approved by Override", and audited. Only the approval is bypassed:
  workspace requests have already passed policy to be waiting and provisioning runs its usual steps; guest
  invitations still go through every invitation check.
- **Setting** `approvalOverride` in the `app-settings` record (`GET/PUT /governance/approval-override`,
  Settings page row, reason required, audited, changeable by a Service Administrator only). With nothing
  stored it is **on outside production** (UAT runs `ENVIRONMENT=development`) and **off in production** —
  no deployment setting changes.
- Views: `outstanding` (stage and who may still approve, and whether the requester's own approval is
  recorded), `canSelfApprove`, `canOverride` on workspace approvals, guest requests and the All Requests
  detail; Approvals shows "Record my approval"; the override dialog is on approval cards, the guest request
  card and All Requests.
- Defaults: the workspace conversation lists the requester first as the default primary Business Owner
  (changeable); secondary mandatory and different (existing policy rules POL two-owners / distinct). Guest
  creation already proposed the requester as Primary sponsor. Explanatory text updated on both.

**Why:** the product owner's approval workflow specification of 2026-12-20. This supersedes Part 6,
addendum D, R1 ("nobody becomes an owner by default") and reintroduces a governed override in place of the
retired `APPROVAL_ADMIN_OVERRIDE` (that setting stays retired and unused).

**Rejected:** an environment variable for the override (would need a UAT settings change and is invisible
to administrators); letting override skip only the owner stage (governance stages would still block
demonstrations — override approves every outstanding approval stage, nothing else); pre-filling the owner
answer in the conversation (the chat asks every question explicitly; the requester is listed first and
marked "you (default)").

**Follow-ups:** decide whether governance approval for sensitive workspace types should be excluded from
override in production before it is ever switched on there.

### 2026-12-20 · A later guest invitation is carried back to the request that created the guest

**What:** `retry_invitation` (Guest Users → Invite, `POST /guests/{id}/invite`) now calls a new
`_reconcile_request` in `guest_lifecycle_service.py`. When the guest record came from a request
(`source = "request gr-…"`), that request's row for the guest gets the new status and result, an
"Invitation: …" history entry is added, the request status is recomputed (Completed when every guest is
Invited or Already a guest) and the outcome is audited under the request reference. Commit `75decc2`.

**Why:** before this, inviting later updated only the guest record. The request stayed "Completed with
exceptions / Invitation not sent" in My Requests and All Requests even after a successful invitation, so the
request history the product owner asked to verify would have been wrong.

**Rejected:** re-running the approval (would duplicate decisions); creating a new request (duplicate
record); leaving the request untouched and pointing people to the guest record (inconsistent views).

**Follow-ups:** none. Test `test_inviting_later_reuses_the_guest_and_closes_the_request`.

### 2026-12-19 · All Requests (Administration): a central, read-only view of every request

**What.**
- New `services/api/app/services/all_requests_service.py`. It lists every request in the services the caller
  oversees, reading each module's own records (the ones My Requests reads):
  - workspace creation;
  - workspace access;
  - ownership, guest access and permission changes;
  - guest creation and invitation;
  - guest renewal;
  - workspace renewal and recertification (open and completed);
  - workspace registration;
  - environments;
  - migrations;
  - file archive, site reactivation and Azure Blob archive jobs.
- Each row gives the reference, type, service, requester, target, submitted, status (the My Requests
  vocabulary, with the module's own status kept), current stage, pending approver, last updated and the
  failure or exception reason. A closed request has no stage or approver.
- Opening a request reads only its own source. It returns the approval stages and decisions (with
  alternates), the record's own history, the execution (provisioning steps, each guest's result, renewals)
  and the audit trail linked by correlation id.
- Routes:
  - `GET /administration/requests` (search, type, status, service, open/closed filters, paging);
  - `GET /administration/requests/export` (CSV; the export is audited);
  - `GET /administration/requests/{family}/{id}`.
- Who may see it:
  - a platform administrator or Service Administrator (`platform.services.manage`): every active service;
  - a service's administrator: that service (Workspaces: tenant-wide `workspace.inventory.manage`);
  - everyone else: 403.
- Page: `components/shared/administration/all-requests-page.tsx`, under Administration after Audit, in both
  themes. It reuses the existing page building blocks (GovernancePage, Figure, CountTabs, ListSearch, Table,
  Dialog, `downloadCsv`). `canSeePage` offers it to the same people.
- Tests:
  - `test_guest_lifecycle.py` `RequestVisibilityTests`;
  - `e2e/tests/all-requests.spec.ts`.

**Why.** The product owner asked for a central administrative monitoring view of all requests, reusing My
Requests, Approvals, My Tasks and Audit, without a new approval engine or duplicated records.

**Alternatives rejected.**
- *Copying requests into one table:* duplicates records, and they drift.
- *Reusing each module's `get` for the details:* those show a request only to the people involved, so a
  Service Administrator would be refused. The details are read directly, read only, behind the oversight check.
- *Deciding from this page:* not wanted; "Open where it is handled" goes to the module's page.

**Follow-ups.**
- Site archive itself is immediate (no request record), so only reactivations are listed; the archive is in
  the audit log.
- Access reviews and certifications are campaigns, not requests, and stay on their pages.
- The list reads every source on each load (about 1.2 s for about 500 requests locally). Paging the sources
  is the next step if the estate grows.

### 2026-12-19 · Guest creation requests: visible at once, and open while an invitation is outstanding

**What.**
- `my_work_service._guest_item`: a guest creation request that was approved but where a guest wasn't invited
  (invitations switched off, User.Invite.All missing, or Microsoft 365 refused) stays **open** in My Requests.
  The detail reads "Invitation not sent: <reason>". Before, it was "Completed with exceptions" under
  Completed with "None" to do.
- My Requests adds that status (warning tone and a pending action).
- Guest Users gains "Your guest requests": the person's own requests, from `/guest-requests/mine`, whatever
  their status. They open the existing guest request card (stages, decisions, each guest's result). Before,
  Guest Users showed only guests the person sponsors, and only after approval.
- Submitting refreshes the counters, so My Tasks shows the request at once.

**Why.** In UAT the product owner submitted a guest request, received no invitation and couldn't see the
request on Guest Users. The request was recorded and approved, but the invitation couldn't be sent, and
nothing on Guest Users showed the request or why.

**Alternatives rejected.** *A separate guest request history page:* My Requests and Guest Users already hold it.

**Follow-ups.** Sending invitations needs User.Invite.All granted to the RENORYS app registration, and the
guest policy's Invitations switch on (see the audit entry).

### 2026-12-19 · Microsoft 365 Archive: "Coming soon" / "Preview" replaced by "Not enabled" wording

**What.** Archive & Restore (both themes): where the deployment has Microsoft 365 Archive off
(`/health` `m365ArchiveConfigured` false, i.e. `M365_ARCHIVE_ENABLED` not true), the card's badge now reads
"Not enabled" (was "Coming soon"), its buttons "View details" (was "Preview"), the disabled actions' tooltip
"Not enabled for this organisation" (the wording Manage Workspaces already uses), and the forms' notice says
the feature isn't enabled and what turns it on. Where it is on, nothing changes: "Open" and the live forms.
Out-of-date header comments corrected. No switch, licence (`archive` module) or permission
(`archive.request`, `archive.restore.request`, `archive.blobmove.execute`) check changed.

**Why.** The product owner asked why working archive functions were labelled "Coming soon". Review found site
and file archive/reactivate built (Graph beta `archive`/`unarchive`) and passed live against the tenant on
3 Oct 2026 (`3c8a5bd`; `docs/specs/m365-archive/tasks.md` T10, `docs/specs/m365-file-archive/tasks.md` F7);
Azure Blob archive/rehydrate built and released (`b32b521`), with only a live configuration check recorded.
The label came from UAT's `M365_ARCHIVE_ENABLED=false` (deliberate: no pay-as-you-go Archive calls in UAT),
and "Coming soon" described that wrongly.

**Alternatives rejected.**
- *Removing the switch so the actions are always enabled:* the API refuses when Archive isn't configured, so
  the actions would only fail; the switch stays.
- *Turning `M365_ARCHIVE_ENABLED` on in UAT:* a UAT setting change with a pay-as-you-go cost; needs approval.

**Follow-ups (genuine gaps).** No live run in UAT of any of the three; site restore tracking and email (S7)
not proven live; Blob: modified date/author and versions lost on rehydrate (ARC-14), unique permissions not
restored (ARC-15), integrity by size only (BLB-10), no retry (BLB-09), no approved storage account in UAT;
Archive Settings tab and storage reporting not built; no Playwright archive tests; the traceability matrix
rows ARC-01, ARC-02, ARC-11 don't cite the October live passes.

### 2026-12-19 · Normal Workspaces users: simpler navigation; Taxonomy under Administration

**What.**
- `GET /me/renspace` gains the capability `governanceOverview`: administrators, or anyone holding
  `workspace.inventory.manage`, `workspace.reports.view` (Workspaces Reviewer) or `platform.services.manage`
  (Service Administrator). Access Reviews, Certifications and Policy Violations in the Workspaces group need it
  (both themes); an owner's reviews, recertifications, guest renewals and owner replacements stay in My Tasks
  (Approvals, Access Reviews and Renewals tabs, unchanged).
- Taxonomy moved from the Workspaces group to Administration → Workspaces (after Policies), offered only to a
  platform or Workspaces administrator or a holder of `workspace.taxonomy.manage`, the permission its API
  routes already require (`ADMIN_PAGE_PERMISSION` now per page).
- Administration is offered only with an administrative role, enforcement on or off (unchanged since the
  previous entry; now covered by the tests with Taxonomy in it).
- Tests: `test_renspace.py` (capability for administrator, reviewer, Service Administrator; not for an owner),
  `guest-users-access.spec.ts`, `renspace.spec.ts` (normal user's order; administrator-only entries absent).

**Why.** The product owner asked that normal users not see separate governance pages, that actions reach them
through My Tasks, that Service Administrators keep the overview pages, and that Taxonomy be central
configuration for authorised administrators only, in the UI and the API, regardless of enforcement.

**Alternatives rejected.**
- *Removing the governance pages:* their functions and history stay; deep links still open them, with data
  scoped as before.
- *A new role for the overview:* the existing permissions express it.

**Follow-ups.** The governance pages' tenant-wide data scope still uses the deployment administrator list
(`governance_service._is_admin`): an RBAC Workspaces Administrator or Service Administrator sees the pages but
only their own workspaces' items. Question for the product owner. Under enforcement ON a Service Administrator
without the Workspaces service has no Workspaces entries at all (by design: service entitlement is separate).

### 2026-12-19 · Guest Access lists only workspaces that have guests

**What.** `renspace_service.guests`: the list (and `total`, and paging) contains only workspaces with at least
one guest or external user; the `totals` (workspaces scanned, with guests, guests, not checked yet) are
unchanged. Guest Access figures now read "Workspaces with guests", "Guests", "Not checked yet"; the empty
state explains whether the person owns no workspace or none has guests, and points to "Request guest access"
on the workspace. Owner scoping (owners see their own; administrators all) unchanged. Tests:
`test_renspace.py`, `renspace-closure.spec.ts`, `renspace.spec.ts`; the guest request flow test now starts
from Manage Workspaces → the workspace's Guest access.

**Why.** The product owner asked that Guest Access show only workspaces that currently contain guests, with
the counters updated, reusing the existing page and RBAC.

**Alternatives rejected.** *Filtering in the browser:* paging and counts would be wrong.

**Follow-ups.** Workspaces never scanned are counted under "Not checked yet" but not listed.

### 2026-12-19 · Users & Access shows deployment platform administrators; lifecycle policy changes follow RBAC

**What.**
- `user_access_service.list_users` and `detail` return `deploymentAdmin` (the UPN is in `governance_admins`);
  Users & Access shows "Platform Administrator (deployment)" in the list and a read-only note in the panel.
- `lifecycle_policy_service.may_change`: changing the policy needs `workspace.inventory.manage` at tenant scope
  (`authz.permitted`, so platform administrators still pass); `GET /lifecycle-policy` `canChange` and `save` use
  it. Before, only `app_settings_service.can_change` (the deployment list).
- The Lifecycle policies section is also rendered on Administration → Workspaces → Policies (both themes); its
  read-only note names the Workspaces Administrator role.
- Tests: `test_user_access.py` (deployment administrator shown), `test_guest_lifecycle.py` (Service
  Administrator and division-scoped Workspaces Administrator read only; tenant Workspaces Administrator saves).

**Why.** The product owner wants Users & Access to be the one place to assign service access and administrative
roles, and to configure UAT test users without code or database changes. Lifecycle policies could only be
changed by people named in the deployment, and Cloud Aventa's platform administration was invisible on the page.

**Alternatives rejected.**
- *A new role or a new user management screen:* the Service Administrator switch and the Workspaces role
  (User / Administrator) already exist; specialist roles stay under Advanced.
- *Making `GOVERNANCE_ADMINS` editable on the page:* it is the deployment's recovery path, deliberately outside RBAC.
- *Moving lifecycle policies out of Settings:* kept there for platform administrators; added to Policies.

**Follow-ups.** None required. Removing Cloud Aventa from `GOVERNANCE_ADMINS` would be a UAT setting change
and is not proposed.

### 2026-12-19 · Administration pages follow RBAC with licence enforcement off

**What.** `canSeePage` (`hooks/use-entitlements.ts`): an Administration page (the `ADMIN_PAGES` map) is offered
to a platform administrator, a module administrator, or someone holding the permission the API requires
(`ADMIN_PAGE_PERMISSION`: `workspace.inventory.manage` for the Workspaces pages), whether licence enforcement
is on or off; before, enforcement off offered them to everyone. `EntitlementGate` shows "For administrators only"
for such a page. New `e2e/tests/guest-users-access.spec.ts` (enforcement OFF and ON; administrator,
Workspaces-only and Migration-only users; both themes).

**Why.** The product owner asked that licence enforcement OFF never bypass RBAC or administrative
restrictions. The API already refused non-administrators; the sidebar and pages didn't follow it.

**Alternatives rejected.**
- *Leaving the navigation as it was because the API refuses:* it offered pages that could only fail.
- *Gating on `adminModules` alone:* with enforcement off it reflects licensing groups only, so a person given
  an administrator role through RENORYS RBAC would lose the pages the API lets them use.
- *Changing UAT's enforcement setting to test:* not needed; tested locally, and the setting is not changed.

**Follow-ups.** `canSeePage` still shows pages while entitlements are unknown (loading, or the request failed);
the API refuses either way. Agents' AI & Platform page has no permission mapped, so it is offered only to
platform and Agents administrators.

### 2026-12-19 · Guest Users in the sidebar, above Guest Access

**What.** A `guest-users` entry (label "Guest Users") directly above Guest Access in both nav configs, with no
capability gate; `guest-users`, `guest-renewal` and `workspace-renewal` added to the Workspaces module in
`moduleOfPage` (`hooks/use-entitlements.ts`); on the page, the "Create Guest Users" button (larger), an
Account column (`accountText`), the form titled "Create Guest Users", and texts that still described the
retired policy-dependent second sponsor and guest approver corrected; the status filter's width fixed.

**Why.** The product owner could not find Guest Users in UAT: it was reachable only from the Workspaces
home, Guest Access and tasks. They asked for the entry above Guest Access, without restructuring the navigation.

**Alternatives rejected.**
- *Gating the entry on `guestOversight`:* that is the administrators' Guest Access; every Workspaces user may
  register and sponsor guests (the API's `guestUsers` capability is already true for all).
- *Merging Guest Users into Guest Access:* asked to keep Guest Access for the workspace access of existing guests.

**Follow-ups.** None.

### 2026-12-19 · Corrections: sponsors, simple workspace renewal, continuous owner validity, Workspace Renewal & Ownership (UAT)

**What.**
- Guest creation: the requester is proposed as Primary sponsor; a Secondary sponsor is always required (the
  `secondSponsorRequired` and `approval` policy keys are retired and stripped from stored policies); one
  "Sponsor approval" stage (`_route` in `guest_lifecycle_service.py`).
- Workspace renewal (`workspace_renewal_service.py`, `workspace-renewal-page.tsx`) rewritten as one page with
  no stages or saved progress: Business Owners with validity, people from the Members view (`members_view`,
  site groups expanded, System Account hidden), classification; invalid people must be removed; invalid
  Business Owners block completion; owner nomination is a record-only `OWNER_REPLACE`.
- New `owner_validity_service.py` (daily check in the lifecycle pass, notices, tasks, escalation, lock reason
  "owners"), `workspace_lock_service.py` (lock reasons owners, renewal and manual; unlocked only when none
  remain), `providers/site_lock.py` (SharePoint site lock state through the tenant admin endpoint),
  `workspace_oversight_service.py` and the `/workspace-oversight` routes, Administration → Workspace Renewal &
  Ownership (`workspace-oversight-page.tsx`, both nav configs, `ADMIN_PAGES`).
- Guest disable and re-enable (`guest_lifecycle_service.disable`/`enable`, `GraphGuestDirectory.set_enabled`).
- Lifecycle policy: deadline action per schedule (workspaces record or lock with a lock mode; guests record or
  disable) and an `enforcement` section (`workspaceLock`, `guestDisable`, both false by default).
- `workspace_change_service.submit(record_only=...)` and `remediate_owner` for record-only owner changes.

**Why.** The product owner's corrections to the previous delivery: simpler guest sponsorship, a simple
renewal, continuous ownership validation independent of renewal, and a central administrator view.

**Alternatives rejected.**
- *Locking by removing permissions:* the requirement is to keep content and permissions; the SharePoint site
  lock state does that and is reversible.
- *Carrying out locks and disablement straight away:* site locking is unproven in this tenant (G7) and
  disabling needs User.EnableDisableAccount.All (not held, G6); both sit behind switches that are off.
- *Granting native ownership to replacement owners:* the instruction is not to assign SharePoint or Microsoft
  365 group ownership to Business Owners automatically; the new flows are record-only. The existing ownership
  change flow is unchanged and raised as a question.
- *Paths under `/admin/...`:* that prefix belongs to the operator router; the routes are `/workspace-oversight`.
- *A separate inventory for the portal:* the view reads the existing workspace records, review history, owner
  validity and lock records.

**Follow-ups.** Approval to switch on locking and to prove it on a disposable site (G7); User.EnableDisableAccount.All
and the disable switch (G6); whether the existing ownership change flow should become record-only; the
sidebar Guest Users entry; the duplicate "Certify … every" rows; scheduler availability (G4).

### 2026-12-19 · Guest User Creation, Management and Renewal; Workspace Renewal and Recertification (UAT)

**What.**
- API: `guest_lifecycle_service.py` (requests, checks, approval stages with leave-out, inventory, enrolment of
  existing directory guests, sponsor renewal, notices and escalation), `lifecycle_policy_service.py` (policies
  per INT, CONF, SCONF, EXT and Guests, validation, timeline preview, versions), `workspace_renewal_service.py`
  (guided renewal that signs off the access review), `lifecycle_tick.py` (one throttled pass in the existing
  reconcile loop), `providers/guest_directory.py`, routes `guests.py` and `renewals.py`, `OPERATIONS` entries;
  My Work, Home counters and the Workspaces summary include guest requests, approvals and renewals.
- Web: `components/shared/lifecycle/` (Guest Users, guest request form, guest renewal, workspace renewal,
  renewals table, guest request card and approvals, lifecycle policy section, shared step and decision parts),
  `lib/api/lifecycle.ts`, `lib/lifecycle-target.ts`; the access review's scope fields and outcomes extracted
  from `access-reviews-page.tsx` and reused by the workspace renewal.
- Tests: `test_guest_lifecycle.py`; `e2e/tests/guest-lifecycle.spec.ts`; small expectation updates in
  `renspace.spec.ts`, `renspace-governed-changes.spec.ts`, `test_renspace.py`.

**Why.** The product owner asked for these four processes in this order, in UAT, reusing existing components,
with the AvePoint screenshots as functional references only and the written requirements taking precedence.

**Alternatives rejected.**
- *One renewal workflow for guests and workspaces:* they govern different objects (an identity, a workspace)
  with different owners and outcomes; only the parts are shared.
- *New tables and migrations:* the records store holds requests, renewals and policy versions; no migration.
- *Sending invitations through Graph:* needs User.Invite.All, which is not consented; the switch exists and
  is off, and approved guests read "Approved: invitation not sent".
- *Locking or removing access when overdue:* not approved; overdue renewals are recorded and escalated only.
- *A sidebar entry for Guest Users:* proposed for approval instead; reached from the Workspaces home, Guest
  Access and renewal tasks.
- *Removing the existing "Certify … every" rows in Settings:* kept, as the policy mirrors them; removal is
  proposed.

**Follow-ups.** User.Invite.All consent and the invitations switch; the sidebar entry; removing the duplicate
"Certify … every" rows; scheduler availability at minimum replicas 0 (G4); last sign-in (AuditLog.Read.All).

### 2026-12-19 · Renewal implementation plan; answers on migrations, approvals, enforcement and AD groups (no code)

**What.** New `docs/design/renewal-implementation-plan.md`: one plan covering Workspace Renewal and
Recertification and Guest User Creation and Renewal. It includes:
- renewal period, first-notice lead time, notice count and interval, grace period and escalation, set
  independently for INT, CONF, SCONF and EXT;
- the guest policy;
- timing validation and a dry run;
- lifecycle states and the seven-stage guided recertification;
- locking by SharePoint lock state and Team archive, leaving every permission in place;
- the guest identity record, creation, renewal and disablement;
- the scheduler, delivery steps against the existing gates, and decisions P1 to P9.

**Why.** The product owner asked for the combined plan before any renewal development, together with answers on
migrations 0026 and 0027, R7, T1 to T9, O5, enforcement, and whether AD group changes can widen access.

**Alternatives rejected.**
- *Lock by removing members and restoring them later:* the instruction is to keep existing permissions, and a
  restore could widen access.
- *Microsoft 365 Archive as the lock:* it is billed, slow to reverse, and a different feature.
- *Sponsors written to Entra ID:* needs User.ReadWrite.All; kept in RENORYS (P7).
- *A new My Tasks tab or navigation entry:* the specification keeps three tabs.

**Follow-ups.** Decisions P1 to P9; gates G1 to G7.

### 2026-12-19 · Outstanding UAT fixes, Phase 1

**What.**
- People search (`GraphWorkspaceAccess.search`, `GraphDirectory.search`): the `startswith` filters are kept and
  Graph `$search` (`ConsistencyLevel: eventual`) is added on users and groups; results merged, deduplicated by
  id, prefix matches first. `search_words` strips quotes and backslashes.
- Group dialog (both themes): a cached group is still shown once older than 60 seconds (`shown`) while it is
  reloaded; `onChanged` lets the Access tab reload its group tree after an add or remove.
- `lib/api/client.ts`: any successful non-GET call notifies `onApiChanged` listeners (debounced 400 ms);
  counters and the RenSpace summary reload on it.
- My Requests: "Open" and "Completed" headings over the same rows.
- Sharing links: SharePoint's `SharingLinks.<item>.<type>.<id>` groups become `GrantKind.SHARING_LINK`, labelled
  with their type; a specific-people link gets its recipient count (one read per link during the scan). Not
  removable from RENORYS; a "Sharing links" filter.
- Ownership card: Business Owners line points to the list below instead of repeating names. Group tree: a
  direct row for a person also shown via the Microsoft 365 group claim is hidden and the claim row marked
  "Direct"; AD group rows show the SharePoint group's level.

**Why.** "RENORYS – Outstanding UAT Fixes and Next Development Requirements", Phase 1. John Smith's Entra
surname field holds "John" (first name empty), so prefix search never matched "Smith"; UAT logs show his
Visitors add returned 201 while the dialog had dropped its expired cache and showed "Loading members…".

**Alternatives rejected.**
- *Fix John Smith's directory record:* not ours to change, and others will have the same shape.
- *Remove sharing links without recipients:* they are legitimate SharePoint objects; the instruction is not to
  remove them. Labelled instead.
- *Force Access Reviews and Manage Workspaces counts to match:* different data, as the instruction allows.
- *Nested Open/Completed tabs in My Requests:* headings are enough and keep the existing rows and tests.
- *Reading recipients for every link type:* only specific-people links have recipients.

**Follow-ups.** Rescan to relabel existing sharing links; PO validation, checklist section 22; Phases 2 and 3
design once Phase 1 is accepted.

### 2026-12-13 · Simplified Members view; site administrators for administrators only; AD groups editable only by their Entra owners

**What.**
- Access tab (both themes): Business Owners once at the top, then only the SharePoint groups (collapsed, actual
  level) and direct library assignments. The Microsoft 365 owners, Members, Technical owners and Site
  administrators sections are gone; Microsoft 365 owners and members are shown inside the SharePoint group their
  claim sits in, with the existing Revoke action there.
- An AD group (in a SharePoint group, given directly, or nested) opens the existing group dialog with its
  Owners and Members tabs, at its real `via` path (`GroupMembersDialog` gained a `via` prop; `GroupTree` an
  `onOpenGroup` and `claimActions`).
- Backend: `members_view` drops `SITE_ADMIN` entries (and `LIBRARY_OWNER` when administrator status couldn't be
  read; `AccessSnapshot.site_admins_read`) from `GET /workspaces/{id}/access` for every caller.
  `GET /workspaces/{id}/ownership` returns `siteCollectionAdministrators` only to callers with
  `workspace.inventory.manage`; Administration → Ownership reconciliation shows them. `GET .../groups/{ref}`
  no longer lists SharePoint's System Account (it stays locked in the service).
- `directory_group_refusal`: the `sg-<workspace>-` name exception is removed; only the group's Entra owners may
  change an AD group here. Dynamic, synced and mail-enabled groups stay read-only; nested groups the same.

**Why.** The product owner's "Simplify Members and Permissions View" request with UAT screenshots showing the
same people up to four times, and the instruction that RENORYS must not use its application permissions to let
non-owners of an Entra group change it.

**Alternatives rejected.**
- *Hide site administrators in the UI only:* the instruction is backend enforcement too.
- *Keep site administrators on the Access tab for administrators:* the instruction places them in
  Administration; the existing Ownership reconciliation workspace view already lists them for standalone sites.
- *Show a library owner whose administrator status couldn't be read:* it may be an administrator; it is left
  out (read failures only).
- *Keep the Microsoft 365 Members section so Revoke has a home:* Revoke is offered on the person's row inside
  the SharePoint group instead, so nothing is listed twice.
- *Expand AD groups in place, as before:* the request is the existing Owners/Members tabs.
- *Change the Ownership card above the list:* not asked; it still names the Business Owners in its summary.

**Follow-ups.** UAT visual acceptance (checklist section 21; signed-in screenshots are a manual step).

### 2026-12-13 · Next delivery decisions: test proposal, recovery policy defaults, delivery sequence (no code)

**What.**
- The D4 test identities and workspaces were proposed from what the directory actually shows.
- The D3 recovery defaults were written down as one versioned policy record, with nothing in code. A
  customer-owned alternative route was added for when RENORYS can't run.
- A consolidated delivery sequence with gates was written.

**Why.** The product owner's "Ownership Corrections and Next Delivery Decisions" message.

**Alternatives rejected.**
- *Buy or move licences for the test users:* the product owner prefers existing users. The only licensed
  non-administrator is John Smith, so he is offered as optional and only with confirmation, and the member-view
  checks fall back to reading permissions.
- *Use Cloud Aventa as a test Business Owner:* it would muddy the oversight tests (R5, D5).
- *Use existing workspaces such as IT-TestSite01-INT for the access-changing tests:* the instruction is not to
  modify existing business workspaces, so they are used for read-only checks only.
- *Build the recovery policy settings now:* D3 is approved in principle, and the build waits on T7–T9 and O5.
- *Keep the background loops for monitoring and reminders with minimum replicas at 0:* they don't run while UAT
  is idle. A scheduled job is proposed under its own approval gate (G4) instead.

**Follow-ups.** N11, N12 (O5) and N13 (G1).

### 2026-12-12 · Part 6 addendum E: ownership and governance corrections R1–R6

**What.**
- **R1:** the Create flow (both themes) asks for the Primary Business Owner explicitly. Nothing is pre-filled from the signed-in person.
- **R4:** enrolment approval needs a chosen primary and secondary owner. Microsoft 365 owners are suggestions only, and site administrators are excluded.
- **R3:** a library-root owner user row is "Site collection administrator" when SharePoint lists the person as one (`SharePointSiteAdminReader`, a GET only), otherwise "Owner of the document library (Full Control)". Neither is revocable, and System Account is skipped.
- **R5:** `_can_review` no longer includes governance administrators, except for a review whose last outcome is "Escalated". Administrator rows carry `oversight`. Counters, Home, My Work and the dashboard's pending actions count only role-based tasks.
- **R2:** `deploy-uat.sh` sets `SITE_COLLECTION_ADMINS` empty instead of copying production's value, and the setting is deprecated in `config.py`.
- **R6:** the UAT administrator is a required `RENORYS_UAT_ADMIN`.
- **Group view:** the claim headings are flattened into rows with badges.
- **Policy Violations badge:** it excludes AI agent findings, matching the page.

**Why.** Addendum E approved D1, D2 (UAT only), D5, the D3 design and the D4 preparation.

**Alternatives rejected.**
- *Admins keep sign-off but aren't counted:* it still leaves unrestricted sign-off authority, which the approval rules out.
- *Hide the panel's Microsoft 365 owners and members sections to remove the duplicate headings:* that loses the revoke actions there. The heading inside the group view was the redundant one.
- *Read site administrators from the scan:* that needs a rescan and gives stale results. A per-panel GET is current and uses the existing permission.
- *Unify the administrator source onto RBAC now:* deferred to the RBAC enforcement work (O6). Enforcement stays off this phase.

**Follow-ups.**
- Live tests T1–T9 need approval.
- O4–O7 need decisions.
- Ownership & Recovery is to be built after those.
- R7 still needs separate approval.

### 2026-12-12 · Part 6 addendum D: Cloud Aventa's Full Control and break-glass (investigation and proposal, no code)

Instruction: "Unexplained Full Control Assignments and Break-Glass Configuration" (saved verbatim as addendum D). Investigation first, then a proposal; nothing changed. Full account: `docs/design/full-control-investigation-and-break-glass.md`.

- **Finding: three mechanisms, and one mislabel.**
  - The creator is always the Primary Business Owner: `live-create-flow.tsx` pre-fills `ACTING_USER` and asks only for the secondary owner.
  - `SITE_COLLECTION_ADMINS` makes a standing site collection admin on every new site (added 2026-10-13; UAT copies production's value).
  - `GOVERNANCE_ADMINS` is Cloud Aventa in UAT.
  - The access panel maps a library-root `owner` user row to a revocable "Document library permission · Full control" row, with no check for site administrators or system principals.
- **Why no code yet:** the addendum says to complete the investigation before proposing remediation, and asks for approval.
- **Proposed** (R1–R7, D1–D5):
  - ask for the Primary owner explicitly;
  - retire standing site collection admin in favour of time-bound break-glass;
  - show administrators as administrators;
  - enrolment stops deriving Business Owners from Full Control;
  - one eligibility rule for tasks, notifications, counters and sign-off;
  - no hardcoded account in `deploy-uat.sh`;
  - a separately approved per-workspace clean-up.
- **Rejected:**
  - Removing Cloud Aventa now: forbidden by the addendum, and a removal must go through ownership change requests.
  - Keeping `SITE_COLLECTION_ADMINS` as the recovery mechanism: it is standing, unreviewed and outside the governed model.
  - Reusing the tenant's Global Administrator emergency-access accounts as workspace recovery accounts: the two should stay separate.

### 2026-12-12 · Part 6 addendum C: AD groups and scalable Unique Permissions

Instruction: "Additional clarification — AD Groups and Scalable Unique Permissions" (saved verbatim as Part 6 addendum C of the specification). This builds on the existing displays rather than replacing them; there is no new permission engine. Status: **Implemented — Pending UAT Acceptance**. Full account: delivery report P6.15.

- **Indexed detail in a new table, `permission_scan_scopes` (migration `0027`).** It holds one row per unique item, with library, path, depth, kind, change counts, principal kinds, search text and the item as JSON. Indexes: path (`text_pattern_ops`) and depth order.
  - What it changes: the scan record keeps a 500-item preview plus every guest-bearing item, so Guest Access and the group checks see what they did; the routes page, filter, search and walk the tree in SQL.
  - Why: the scan was one JSON record per workspace, capped at 500 detailed items. Paging, searching and a lazy tree over 50,000 items can't come from decoding one record per request.
  - Rejected: raising the cap without a table, because every read would decode the whole record; and a separate search service, which would be new infrastructure.
  - **Without `0027`** (UAT today) the code falls back to the record, as before. The scanner cap stays 500 by default (`PERMISSION_SCAN_MAX_DETAILED`, up to 50,000) and should be raised only after `0027` (decision N9).
- **Inventory routes**, all mapped to `workspace.view` in `operation_permissions.py` and governed like the scan:
  - `permission-scan/overview` gives figures, completeness, last success and age.
  - `items`, `tree` and `item` read the store only.
  - `export` builds an xlsx from stored data and is audited.
  - Rejected: putting figures on the existing scan route, which would have grown every scan read.
- **Last results kept on a failed rescan** (`last_complete_at`).
  - Why: the user asked for the age and completeness of the data. A failure used to blank the panel.
  - A payload stored before the field existed treats a complete scan as its own last success.
- **Group membership snapshots** go in the existing generic record store, kind `group-snapshot`, so no migration is needed.
  - They are written only when a group is displayed (best effort, up to 5,000 members), and read only by the export.
  - Why: the user asked for reusable snapshots and exports without new reads.
  - **Snapshots never authorise.** Opening a group still goes through the live path check, and a test asserts it.
  - Rejected: a dedicated snapshot table, because it needs a migration for a reporting-only use.
- **Group view search and paging**: `q`, `offset` and `limit` on the group and effective-members routes, applied only when given, so existing callers are unchanged.
  - The existing group view with its 30 s cache and in-flight de-duplication is reused; it is not a new resolver.
  - Owners are shown with the existing `GroupOwners` (Contact kept), apart from members.
  - The rule that Business Owners can't change a shared security group is unchanged and now tested.
- **One Unique Permissions implementation for both themes.**
  - The Classic file now wraps the shared one (`theme="classic"`): Classic badges, plain icons, a smaller button.
  - Why: two near-identical 500-line copies would have needed the same new behaviour twice.
- **Two performance fixes from the local benchmark:**
  - Inventory calls read only the scan header (`payload - 'scopes'`) when the detail is indexed. Before, each call decoded the whole record, about 300–450 ms a call at 50,000 items.
  - The workbook escapes cells with C string methods instead of per character, with identical output (checked on 50,000 random strings). It is built in a worker thread so other requests are not held up.
- **Follow-ups:**
  - apply `0027` to UAT and raise the cap (N9);
  - a background export, if 100,000-item exports should not be a synchronous download;
  - the missing "Excel reporting specification" (none in the repository);
  - signed-in validation on the CloudAventa UAT workspaces (checklist section 19).

### 2026-12-12 · Workspaces V1, Part 6 Phase 1: stabilisation and performance at scale (`2a3cbc8`, `cf9de04`)

Instruction: "RENORYS — Consolidated Workspaces V1 Stabilisation and Lifecycle Governance Delivery Specification" (received 10 December 2026; saved verbatim as Part 6 of the specification). Only Phase 1 (section B) was worked on. Phases 2–5 have a reuse and gap analysis only; no lifecycle code was written. Status stays **Implemented — Pending UAT Acceptance**. Technical ownership enforcement stays OFF. Full account: delivery report, Part 6.

- **The design is unchanged (B1).**
  - No change to: navigation, icons, names, My Tasks tabs, My Requests, the four My Workspaces tabs, themes, or the inventory scope.
  - The performance changes below are API-only. The one web change is the addendum A display correction (last entry).
- **Fewer database round trips for a page.**
  - **Ping only when idle.** `pool_pre_ping` was replaced by a ping only for connections idle for 10 s or more (`session.py`, `PING_AFTER_IDLE_SECONDS`). A failed ping still discards the connection and opens a new one.
  - **Single-statement page.** The My Workspaces page reads its rows, its total (first page only, a window count) and the person's grants in one statement (`inventory.py`, `with_total`).
  - **Owners alongside workspaces.** Workspace owners are read as a subquery of the workspace read (`repositories.py`).
  - **Parallel reads.** Independent reads run side by side (`asyncio.gather`) in the inventory page, Home, the counters and the access queue.
  - Why: each statement and each pooled checkout is a round trip. Pages made 7–26 of them one after another; at Neon's latency that was most of the time.
  - Rejected: a longer cache TTL. Caching does not make the first visit quicker, and figures would lag behind access changes.
- **A person's Home reads only their own workspaces.**
  - What: Home's workspace and archive modules, the restore list, `/home/kpis` and the non-administrator `/dashboard/metrics` use `governance_service.workspaces_for(…, admin=False)`, which the PostgreSQL store answers from the owners table. Before, they read and filtered the whole estate (`workspaces.list()`).
  - Why: at 10,000 workspaces, Home took about 4 s even for someone who owns nothing.
  - The answers are the same: a new test compares them with the whole-list filter for three people and fails if `list()` is called.
- **Connection pool 20 (was 5).**
  - Why: Home reads about 20 things at once. With 5 pooled connections, the rest were opened and closed on every request, each paying the TLS and SCRAM handshake. cProfile showed 41,000 HMAC calls for one Home.
  - Neon's pooler accepts far more client connections.
  - Rejected: fewer parallel reads (slower on every page).
- **The counters are worked out once when asked for twice at once.**
  - What: `/dashboard/metrics` now uses the same cached counters as `/me/counters`, under the same key and entitlement fingerprint. `page_cache.cached` shares a computation already running for the same key.
  - An answer worked out across a change (`invalidate`) is returned to its caller but not kept. This closes a race that existed before.
  - Nothing in the cache decides access: keys are per tenant, person and whole entitlement.
- **Request timing (B2).**
  - What: `app/request_timing.py` logs, for each `/api/` request, the method, route template, status, duration in ms and number of SQL statements. It sends `Server-Timing: app;dur=N`. `REQUEST_TIMING=off` switches it off.
  - No user, tenant, query string or identifier is logged; a test checks this.
  - Why: UAT timings can then be read from Log Analytics or the browser, without a debugger and without a new permission.
- **Scale benchmark.**
  - `renspace_pg_bench.py` gained a person reached through a nested group, Home and the administrator landing calls, and medians and 95th percentiles of 10 warm and 10 uncached samples.
  - `renspace_pg_groups_seed.sql` adds SharePoint-group, Entra-group, nested-group and Everyone grants (52,207 grants at 10,000 workspaces).
- **Not done, deliberately.**
  - Administrative enrolment (N5): proposal only, awaiting approval.
  - Min replicas (N6): cost estimate only.
  - Migration `0026`: plan only. It is not needed by this code.
  - Nithish's role: product-owner steps; unverified.
  - Administrators' uncached counters at 10,000+ workspaces remain a pass in Python (median 1.7 s, P95 2.1 s locally at 10,000). Moving them into SQL needs real date columns: that is the Phase 2 migration (D4).
- **Ownership and group membership display (addendum A, received 11 December).**
  - What:
    - People and groups lists the RENORYS Business Owners (Primary, Secondary) from the RENORYS record, apart from Microsoft 365 group owners.
    - SharePoint Owners shows at Full control (`AccessRole.FULL_CONTROL`, read only, never granted). Graph's `owner` role had been read as Edit.
    - Groups open inline (`components/shared/workspace-access/group-tree.tsx`), on demand, with nested groups, Direct and "Through this group" marks, an on-request "Everyone", and explicit empty, "Not shown" and "Not resolved" states. This applies in Manage Workspaces (both themes), the unique permissions sheet and the access review dialog.
    - System Account and the Owners and Members claims are locked in the real provider, not just the demo.
  - Why: the UAT screenshots of FA-TrudoProject-INT showed Business Owners conflated with Microsoft 365 owners, Owners at Edit, and dialog-in-dialog group tabs.
  - Rejected:
    - Resolving every group at page load: the addendum forbids it, and it would be slow on large sites.
    - A new resolution engine: the existing group endpoints and service are reused.
    - A redesign of the panel: the addendum asks for a targeted correction.
  - FA-TrudoProject-INT was not read live (no credential or session available); the causes come from the code and recorded tenant shapes. No ownership, membership or permission change was made; enforcement stays OFF.
- **Addendum B (automated recertification)** is mapped onto Phase 3 (D4, D5, D12) in the specification. No code, because Phase 2+ awaits approval.
- **Follow-ups:** signed-in UAT timings (acceptance checklist section 18); decisions N5, N6, `0026`; Phase 2 approval.

### 2026-12-09 · Workspaces V1, Part 5: final targeted UAT refinements (`7f0c77d`, `5f72fb9`)

Instruction: "RENORYS — Workspaces V1: Final Targeted UAT Refinements" (saved verbatim as Part 5 of the specification). Continues from UAT `556f374`. Status stays **Implemented — Pending UAT Acceptance**. Technical ownership enforcement stays OFF. Full account: delivery report, Part 5.

- **"Workspaces" is the customer-facing name again; only strings changed.**
  - What: `RENSPACE.name`, the sidebar group (plain text, no lettering component), landing page, Administration and licensing labels, built-in role display names (Workspaces User, Workspaces Reviewer, Workspaces Administrator) and API messages.
  - Why: §2 restores the name and forbids renaming internal services, endpoints, entities, routes or permission identifiers.
  - Rejected: renaming files, components (`renspace/*`), the `RENSPACE` constant or the module id `workspace` (internal; churn with no customer effect). Role names live in code (`rbac.BUILTIN`), so no migration.
- **Staging navigation, with headings that follow visibility.**
  - What: both `nav-config.ts` files reordered to the §3 arrangement; Access Reviews moved back to a governance entry (`?view=access-reviews` opens the governance page again); new `shown()` in `nav-visibility.ts` carries a section heading to its first visible entry and drops it when the whole section is hidden.
  - Why: §3 requires Operations to disappear when neither Migration nor Archive & Restore is available, without a redesign. Before, a heading sat on its first entry and vanished with that entry even when the rest of the section was visible.
  - Rejected: separate collapsible groups for each section (a sidebar redesign, which §3 forbids); hard-coding the Operations case.
  - Icons: none changed (checked entry by entry against `452b842`).
- **My Requests is one list; details are read on opening.**
  - What: `my-requests-page.tsx` shows `/me/requests` only, with "Open" on each row; the new `request-details.tsx` reads the request's own record through the endpoint its page uses (access request, workspace request with its approval stages, enrolment, ownership or guest change) and shows the existing enrolment and change cards. `WorkItem.family` (API `my_work_service.py`) says which record to read. Approvals and the enrolment approver list leave out the person's own requests.
  - Why: §4 found the same request in the list, the nested tabs and the sections below; it asks for each request once and for the request's facts in one place, from the same authoritative records.
  - Rejected: a combined details endpoint (a second read model of every request type); loading every request's details with the list (cost on every visit for rows nobody opens); keeping the nested tabs hidden.
- **My Tasks waits for the capabilities instead of loading My Requests first.** Found in the performance investigation: the page drew the My Requests tab (five calls) before it knew whether the person had Approvals, then drew Approvals as well.
- **Default theme Modern.**
  - Found: the theme is per browser (local storage); a browser with no saved choice got Classic. That was the whole "longer and different on another computer" report: the page's code, calls and data were identical across 14 captures.
  - What: default `modern` in `ui-theme.tsx` and the first paint in `app/layout.tsx`; Classic's start box no longer fills the window.
  - Rejected: storing the theme on the server per account (new setting and API, outside the scope); forcing Modern for everyone (removes a choice people have made).
- **Performance: measured, not assumed.** Production builds of `452b842` and `556f374` (and of this release) against the same local database; cold start separated from warm; UAT cold starts measured from Log Analytics. No change was made to caching, security checks or tenant isolation. Min replicas for UAT recommended, not changed (cost and configuration need approval).
- **Enrolment authority: investigated, recommendation only.** No change to who may approve, no role granted, no self-approval path. The administrative enrolment route in the delivery report (P5.4) needs product owner approval before any work.
- **Follow-ups:** signed-in UAT retest (acceptance checklist, section 17); the decision on administrative enrolment; the decision on UAT min replicas; `/me/home` is about 26 sequential queries and misses 2 s in both releases.

### 2026-12-08 · RenSpace V1, Part 4: consolidated UAT findings and targeted refinement (`58951e5`, `76f834b`, `556f374`)

Instruction: "RenSpace V1 Consolidated UAT Findings and Targeted Refinement" (saved verbatim as Part 4 of the specification). A refinement of the Part 3 baseline, not a new cycle. Status stays **Implemented — Pending UAT Acceptance**. Technical ownership enforcement stays OFF. Full account: delivery report, Part 4.

- **My Workspaces has four tabs; the rest are filters.**
  - What: views `all`, `owned`, `shared`, `favourites` in the existing inventory store (both stores), split by the person's highest role, so a workspace is in Owned by Me or Shared with Me and never both. Filters for type, governance, role, division, sensitivity and needs attention. The five earlier view ids still resolve (`resolveInventoryView`) to a tab plus a filter, so landing cards and old addresses keep working.
  - Why: UAT found seven tabs hard to read, with "Manage My Other Sites" the least understood.
  - Rejected: keeping the old views as hidden tabs (two definitions of the same rows); a second query path for the new tabs (the instruction forbids a parallel inventory, and the existing page query already takes a view and filters).
- **Navigation of four entries; My Tasks is a container, not a rewrite.**
  - What: `MyTasksPage` renders the existing My Requests, Approvals and Access Reviews pages as tabs, through an `EmbeddedPages` context that only removes their own page heading. `my-requests`, `approvals` and `access-reviews` remain valid addresses and open their tab.
  - Why: the instruction asks to preserve the workflows, history, deep links and authorisation rules. Re-using the pages keeps all four by construction.
  - Rejected: merging the three lists into one new list (new code for accepted behaviour); redirecting the old addresses (breaks notifications that link to them).
  - Decided: the Approvals and Access Reviews tabs follow the same capability rule the navigation entries did. The API decides every request either way.
- **Guest access is contextual for owners.** `WorkspaceGuestAccess` in the workspace's access panel uses the existing guest request, approval and expiry. The tenant-wide page is kept for administrators. No second guest workflow.
- **Access sources: stored where grants already are, resolved live only in the details.**
  - What: `Grant` gained `via` and `name`; several sources for one grantee are kept as a JSON list in the existing `site_grants.source` column. The list shows "Access via" from stored data. The details add the chain and nesting from `membership_paths`, bounded to 4 seconds and 12 groups.
  - Why: the instruction says extend the model minimally, invent nothing, and add no expensive scanning to the ordinary journey.
  - Rejected: a new table and migration (a migration needs separate approval, and the column already holds the source); resolving group names for every row of the list (a Microsoft 365 call per row).
  - Consequence, stated in the report: a workspace last verified before this release shows a generic source in the list until it is verified again. Nothing is guessed in the meantime.
  - Duplicate "Microsoft 365 group owner — Full Control": one owner recorded under two keys (sign-in name and object id) is now one line.
- **Team membership comes from the Microsoft 365 group only.** A Visitor of a Team's site is "site only" and is not offered Open Teams; the Team link endpoint refuses them. A licence is never treated as access. The permission engine was not changed: the instruction says not to treat the UAT observation as a confirmed engine defect.
- **Enrolment approval: the cause was a screen that was never connected.**
  - Found: the list and decide endpoints had no caller in the UI; the requester is excluded by design; approval left the row in onboarding for good.
  - What: `enrolment_service.py` (request, describe, list, approve, reject, request information, answer, onboarding plan). Approvers are resolved by the existing RBAC with the same rules as the permission check, so nobody is named who would then be refused. Approval needs the onboarding details, creates the governance record and only then marks the row Managed. Nothing in Microsoft 365 is changed.
  - Decided: when nobody but the requester is eligible, say so with the remedy; grant nothing automatically. The pending `NonRenSpaceTeams` request in UAT was not read, approved or changed.
  - Rejected: letting an administrator approve their own request to unblock the test (a bypass of separation of duties); making every administrator an approver; marking Managed at approval and collecting details later (governance applied without the information it needs).
- **Three times, not one.** "Last refreshed by you", "last inventory synchronisation" and "last membership check" are separate values. Manual Refresh is unchanged. The five-minute target is reported as met for membership and not met for site-level permission changes at this scale; no Graph change notifications or delta queries were added (a design change, not a refinement).
- **Access Reviews paged on the server.** `access_reviews_page` (50 a page, 200 at most) with search, state filter and counts; the unpaged list is kept for callers that only count, which now ask for a slim answer. 18 MB to 30 KB at 15,000 workspaces. Left open: the server still builds the page from every workspace in scope.
- **Found by the browser tests and fixed in `556f374`: opening My Tasks was slower than it needed to be.**
  - Found: a trace showed about a dozen calls at once, with `/me/requests` asked twice (once only for the tab's count) and the enrolment list re-checking authority for every decided request, and for other people's requests even on My Requests.
  - What: the tab count comes from the summary the navigation already loads; `GET /inventory/enrolments?mine=true` reads only the caller's own; a decided request is described without an authority check; one list reads each site once; requests decided more than 30 days ago are left out (the page already hid them).
  - Measured locally: the approver's enrolment list 2.9 s to 0.5 s.
- **Not done, deliberately:** database-side counting for an administrator's landing figures (reaches into the landing and policy services); applying migration `0026` to UAT (needs separate approval); a dark-mode switch (the product has two themes, Modern and Classic, and no such switch); anything on the six separate blockers named in the instruction.
- **Follow-ups:** signed-in UAT retest (acceptance checklist, section 16); a second eligible enrolment approver in UAT if Cloud Aventa is the only one; migration `0026`; database-side paging of Access Reviews and counting for the administrator's landing view; a completion path for rows approved under the old enrolment flow, if any exist.

### 2026-12-08 · RenSpace V1, Part 3: final closure and UAT acceptance preparation (`6ff0eb5`, `452b842`)

Instruction: "RenSpace V1 — Final Closure and UAT Acceptance Preparation" (saved verbatim as Part 3 of the specification; it was cut off at the end of section 10). Status stays **Implemented — Pending UAT Acceptance**.

- **Refusals by the service-entitlement guard are audited (`6ff0eb5`).**
  - What: `denial_audit.py`; the guard in `routes/entitlements.py` records every refusal branch, then answers 403 as before. Actor, tenant, operation (method and route template), reason code, time, correlation id.
  - Why: the Part 2 review found the guard refused silently. A person probing services left no trace.
  - Decided: the route **template** is stored, never the URL, so nothing typed into an address is kept. One event per person, operation and reason per 10 minutes, with a count of what was suppressed. The audit write can't change the answer.
  - Rejected: auditing in a middleware on every 403 (it would record refusals that are already audited deeper in, twice, and would see the raw URL); a database-backed throttle (a write per refused request is what the throttle exists to avoid).
  - Follow-up: the throttle is per API instance. Two instances can each record the same refusal once per window.
- **Single-owner workspaces: an administrator exception as the last approver (`6ff0eb5`).**
  - What: when a Business Owner change has no eligible Business Owner and no delegated approver, it is routed to one `administrator-exception` stage. Only `workspace.inventory.manage` at a scope that reaches the workspace may decide; a justification of at least 20 characters is mandatory; never the requester or the person concerned; the minimum-owner rule is re-checked when applied.
  - Why: such a workspace could not change its owner at all (decision D2 of Part 2).
  - Decided: precedence is structural, not a preference. The exception stage is created only when the first two have nobody, so an administrator is not an approver while an owner or delegate exists. Guest requests are not routed this way.
  - Rejected: making every administrator an approver of every ownership request; switching on `RENORYS_ADMIN_OWNERSHIP_CHANGES` (a change with no request and no decision record).
- **Standalone SharePoint site ownership is in V1 (`452b842`).**
  - What: `domain/standalone_ownership.py` (the rule), `providers/standalone_sites.py` (SharePoint REST and an in-memory stand-in), `services/standalone_ownership_service.py` (preview, reconcile, rollback), wired into the existing ownership routes and page.
  - Model: the technical identity in the site's Owners group; Business Owners in the Members group; a Business Owner's direct Full Control removed. Site collection administrators are shown and never changed.
  - Decided: privilege RENORYS doesn't change (a Business Owner who is a site collection administrator, groups holding Full Control, other people) is reported as an exception and stops the site being called "Separated". A run that leaves such exceptions is "completed with exceptions".
  - Decided: the technical identity is **not** made a site collection administrator. That would be more privilege than the model needs.
  - Rejected: removing site collection administrators automatically (the instruction forbids it without an approved plan); expanding groups in the Owners group (it would need directory reads per site and could not be changed here anyway).
  - **Not verified:** `SharePointStandaloneSites` has never run against a tenant. It is exercised only through the stand-in. Scenario S1 of the validation plan is its first real run.
- **Technical ownership identity by UPN or object ID (`452b842`).**
  - What: `GET /ownership/technical-identities` and a box on Ownership Reconciliation: for each configured identity, how it was supplied, whether the directory has it, and any problem. An object ID is resolved to a sign-in name before SharePoint is asked.
  - Decided: the proposed UAT account `RenSpace-TechnicalOwner-UAT@CloudAventa.onmicrosoft.com` was not looked up, created or configured. The check exists so that its existence is observed, not assumed.
  - Limitation: directory roles are not read (RENORYS does not hold that permission, and none was requested). "No administrator role" is confirmed by the owner in Entra.
- **Teams channels deferred to V2.** Recorded in the register. A Team's preview now says that private and shared channels are not governed by reconciling the Team.
- **Performance at 30,000 registered workspaces (`452b842`).**
  - Found by measuring, not by reading: the administrator's landing page and sidebar counters did not finish. The cause was not in RenSpace: the AI-agent rule context asked for every workspace's permission scan one at a time (one query per registered workspace) on every page that counts policy violations.
  - Fixed: that context reads the list of scans once; it is not built when there is no agent. The daily inventory refresh reads its rows once instead of once per workspace. Approvals no longer reads every workspace to build a history nobody asked for. Certification dates are parsed once per distinct text.
  - Guest Access: PostgreSQL now filters, counts and pages (`scope_page`, `scope_counts`), from only the scans that mention a guest (`with_guests`). The old code built every row and cut the list.
  - Non-administrators: figures are worked out from the person's own workspaces (`list_for_person`), not from the estate.
  - Cache: `page_cache.py`. Landing figures and badge counts are kept per tenant, person and exact permission set, for 30 seconds, and go out of date on any successful change through the API. Figures that were slow to work out are shown once more while a fresh set is worked out.
  - Decided: the cache key includes a fingerprint of the whole entitlement, so a change of role is a different entry by construction.
  - Decided: invalidate everything on any change. Working out which person's figures a given change affects is where such caches go wrong; dropping all of them is cheap and can't be wrong.
  - Rejected: a shared cache (Redis) for one page; caching the workspace list across requests (stale reads after a write on another instance); materialised counters (a schema change, and a second source of truth for figures that already have one).
  - Migration `0026`: one index on `workspace_owners (lower(upn), workspace_id)`. Index only; images before and after run against a database with or without it. **Not applied to UAT**: the image-only deployment runs no migration.
  - The administrator's Ownership Reconciliation list is found, counted and paged by PostgreSQL for a tenant-wide administrator (`scope_page` with `short_name` and `archived`). A scoped administrator still gets the per-workspace check: their scope is not expressible as one SQL filter here, and a wrong shortcut would show workspaces outside it.
  - Measured before and after on the previous release as well, bounded to 90 seconds a page: the unbounded baseline never returned.
  - Open: the administrator's first view after a restart is still slow at this scale, and the administrator's Access Reviews list returns every workspace in one response. Both are in the delivery report with their numbers.
- **UAT deployment script: controlled retirement plan.** Written into the security document, section 7.4 (P-0 to P-7). Nothing was changed in Azure for it. The steps that change production RBAC or credentials are marked as needing separate approval. The shared container registry is called out as the one place where "UAT-only" is not automatic.
- **Found by the suites, fixed before commit.** The new technical-identities route was not in the permission map; a search on the paged administrator list failed on PostgreSQL. Both are recorded in the audit entry.
- **Follow-ups:** database-side counting for the administrator's landing figures; paging for the administrator's Access Reviews list (36 MB at 30,000 workspaces); a shared cache and throttle if more than one API instance is run; applying `0026` to UAT; the first live run of `SharePointStandaloneSites` (scenario S1).

### 2026-12-07 · RenSpace V1, Part 2: outstanding implementation and UAT acceptance (`b3617cf` to `4c3cff3`)

- **Why:** the owner's "Outstanding Implementation and UAT Acceptance" instruction, saved verbatim as Part 2 of `docs/specs/RENSPACE-V1-SPECIFICATION.md` (`8919003`). Status of everything below: **Implemented — Pending UAT Acceptance.** Not production-ready.
- **Navigation and labels (`b3617cf`):**
  - Migrations and Archive & Restore are back where they were before RenSpace, under their "Operations" heading.
  - Administration now says "RenSpace" for the service and its roles. Display names only: role ids, entitlement ids, routes, tables and assignments are untouched.
  - **Rejected:** renaming the identifiers. They are commercial and contractual keys, and the instruction says to keep them.
- **Ownership and guest changes by request and approval (`8748895`, `385f711`):**
  - One service, `workspace_change_service.py`, for add, replace, remove and transfer of Business Owners and for adding or removing a guest. It reuses the approval engine and the approval-authority policy.
  - Nothing is applied until the last approval; the workspace is re-checked at that moment.
  - The requester, the person being added or removed, and the person being replaced can't approve. With no one else left it goes to a delegated Workspace Approver, or is refused at submission.
  - Direct owner grants and revocations through the access panel are closed, and refusals are audited.
  - The administrator exception exists but is off (`RENORYS_ADMIN_OWNERSHIP_CHANGES`).
  - Guest requests are for guests already in the directory. RENORYS never invites and never changes a sharing setting.
  - Guest removal applies at once: it only reduces access, and waiting for approval would leave an unwanted guest in place.
  - **Rejected:** a separate approval mechanism for ownership (a second engine to secure and audit); letting an administrator approve by default (business approval belongs to owners; administrators have the audited exception); inventing an extra approval stage for Confidential guest requests (not in the configured policy, so removed).
  - **Known consequence:** a workspace with one owner and no delegated approver can't change its owner. Owner decision D2.
- **Access reviews (`694506c`):** a review now asks for a decision on each kind of access present, and lists what it can't review with the reason. Completion is refused while a mandatory decision is missing.
  - **Rejected:** hiding kinds RENORYS can't read. The instruction says not to exclude them silently.
- **Ownership preview, rollback, standalone assessment, administrator page (`439d8ca`, `385f711`):**
  - Preview changes nothing and shows the rollback actions. Each run stores its steps and the state before it; rollback restores Business Owners' native ownership before removing the technical identity.
  - Standalone sites get an assessment only. They are not treated as group-connected.
  - **Rejected:** bulk or scheduled reconciliation (too much blast radius before a single live run has been proven).
- **Enforcement stays off everywhere.** The Microsoft 365 validation plan is written in `docs/design/renspace-ownership.md` and has not been run: it needs the UAT technical identity and test workspaces from the owner.
- **Old UAT deployment script (`731840f`):**
  - `deploy/uat/deploy-uat.sh` reads production secrets. Recorded as a high-severity finding in `docs/security/credential-rotation-procedure.md`, section 7, with a retirement proposal.
  - It now refuses to run unless `RENORYS_UAT_ALLOW_PRODUCTION_SECRET_READ=owner-approved`.
  - **Rejected:** deleting it now (it is the only way to rebuild UAT's settings until UAT-only credentials exist); rewriting it to read UAT-only credentials (they don't exist yet, and creating them needs approval).
  - The guard is not an access control. The control is removing UAT deployers' right to read production settings (R-2).
- **Scale (`731840f`):** with 30,000 registered workspaces an administrator's Guest Access answer was 13.5 MB. It is now bounded to 100 workspaces with a server-side search; the totals still cover everything.
  - **Rejected:** paging in the browser only (the answer would still be 13.5 MB).
- **Teams channels:** assessed and documented. Private and shared channel owners are not read or changed; adding that needs new Graph permissions and approval.
- **Follow-ups:**
  - Owner: D1 technical identity and test workspaces; D2 single-owner workspaces; D3 retirement of the old script; D4 standalone sites and channels.
  - Audit refusals made by the shared entitlement guard (today 403 without an audit entry; in a frozen area).
  - Cache or count the administrator's landing figures before production (1.5 s at 30,000 registered workspaces, in memory).
  - Run the 27 Postgres-only tests in CI.
  - `tests/test_repositories.py` still needs Postgres to run; the live external-collaboration browser test remains opt-in and unrun.

### 2026-12-07 · RenSpace V1: branding and navigation, landing page, ownership model, requests and reviews (`8fff5e0`, `25da678`, `e5d34a0`)

- **Why:** the RenSpace V1 specification (`docs/specs/RENSPACE-V1-SPECIFICATION.md`). RenSpace is the customer-facing name of the workspace governance service inside RENORYS; not a new platform, database or licence.
- **What stays as it is:** the module id `workspace`, every route, table, entitlement and role id, and everything under SaaS Administration V1. Administration still says "Workspace Governance" for the service and its roles.
  - **Rejected:** renaming the service and role labels in Administration. They are the commercial identifiers the frozen licensing and role screens are built on, and the specification says not to reopen them. Listed as an owner decision.
- **Palette (stage 1):**
  - The approved colours are tokens under `:root[data-service='renspace']` in `app/globals.css`. `hooks/use-service-scope.ts` sets `data-service` on `<html>` for RenSpace pages, so portalled dialogs and menus are themed too.
  - Home, Administration and every other service keep their tokens. The shared sidebar surface is left alone.
  - **Rejected:** changing the global tokens (it would restyle the frozen Administration design), and a wrapper element around the page (dialogs render outside it).
  - **Contrast, measured:** four approved pairs fail WCAG AA as text: muted text on the page background (4.39:1), Security Risk Red on its tint (4.41:1), Success Teal (3.74:1) and Pending Amber (3.19:1) on white. The approved colours are kept for fills, dots and borders; *text* in those roles uses a darker shade of the same hue (`#b91c1c`, `#0f766e`, `#b45309`) and muted text uses Secondary Text. The ratios are in a comment beside the tokens.
- **Navigation (stage 1):**
  - The group is "RenSpace", in the specified order. The group header is the landing page (no separate Home entry). Templates, policies and the other administration entries are unchanged.
  - Manage Workspaces, Certifications, Policy Violations and Taxonomy sit under a "Governance" heading in the same group: the specification's list doesn't mention them and removing them would lose function.
  - Migrations and Archive & Restore move out to a new "Operations" group. They are other services and can't sit under the RenSpace name.
  - My Requests stays cross-service. If someone has no RenSpace it moves beside Home rather than disappearing (`nav-visibility.ts`).
  - Classic's header subtitle changes from "Workspace Governance" to "Cloud Governance"; the browser title becomes "RENORYS | Microsoft 365 Governance".
- **Landing page and capabilities (stage 2):**
  - `GET /me/renspace` (`renspace_service.summary`) returns the person's own figures, lists and responsibilities, built from the same services as the sidebar badges and My Requests, so a card and the page it opens agree.
  - Approvals, Access Reviews and Guest Access are offered only to someone who holds that responsibility (owner, delegated approver, accountable reviewer, administrator). A counter for a responsibility the person lacks is omitted, not sent as zero. The navigation hides those entries until the server has confirmed them.
  - "Workspaces I Own" is two cards (Sites I own, Teams I own): each opens My Workspaces on exactly that view. One combined card would have opened a view that doesn't exist.
  - **Rejected:** computing capabilities in the browser from role names. The API already knows who may decide what.
- **Guest Access (stage 2):** read-only: guests on the workspaces a person owns, from RENORYS's record and the latest stored permission scan. No Microsoft 365 call and no scan is started.
  - The specification's Guest Access section was not received. **Rejected:** building invitation, removal or expiry on a guess.
- **Ownership model (stage 3):** see `docs/design/renspace-ownership.md`.
  - `RENORYS_OWNERSHIP_MODEL` (default `native`), `RENORYS_TECHNICAL_OWNERS`, `RENORYS_OWNERSHIP_PILOT_WORKSPACES`. Identities only; no credential is configured or stored.
  - Enforced only when the model is `business` and a technical owner is configured. Otherwise the API and the panel say native ownership is not separated. An unknown model value is `native`.
  - When enforced: a new workspace's group is created with the technical identities as owners and the Business Owners as members; granting Owner adds a member. If a technical identity can't be resolved, provisioning fails rather than quietly making the Business Owners native owners.
  - Existing workspaces are never changed by deployment or by reading. `ownership_service.reconcile` runs only for an administrator, only for a designated workspace, and adds and confirms the technical owner before removing any Business Owner's native ownership. Each step is audited; a failure stops it.
  - The last-owner and minimum-owner rules count Business Owners under either model (`ownership.present`), and a technical owner doesn't count towards the minimum.
  - **Rejected:** removing native owners from existing workspaces when the setting is switched on (the specification forbids it); a hardcoded technical account; a scheduled or bulk reconciliation in V1; a service principal as the technical owner (Teams and SharePoint don't treat it as an owner consistently).
  - **Defect fixed on the way:** `access_service.grant` and `revoke` returned a snapshot ruled on the workspace as it was before the change. Harmless under the native model, wrong under the business model.
  - **Known limit:** the Reconcile button appears where the person can open the workspace. An administrator who isn't one of its owners doesn't see it in Manage Workspaces (the frozen inventory is per person) and uses the API route.
- **Requests, approvals, reviews (stage 4):** engines untouched. My Requests gains Service, Submitted and Pending action; Access Reviews gains Classification and Review due; the approval card's three decisions wrap on a narrow screen (Approve ran off the card at 390 px).
  - "Ask for more information" was checked at 1280, 820 and 390 px in both themes: no overlap, text readable, the count and buttons reachable. No change was needed to the dialog itself.
- **Browser tests changed, and why:**
  - `personalised-access.spec.ts`: Migrations is now under Operations.
  - `find-access.spec.ts`: the second "ask for information" round switched user before the question had been saved. It now waits for the question to appear, as the first round always did.
- **UAT deployment:** a new `deploy/uat/deploy-uat-image.sh` replaces the two images and nothing else. It reads no secret and no production resource.
  - **Why:** `deploy-uat.sh` copies production's secrets into the operator's shell on every run, which is the weakness the credential isolation workstream exists to remove. RenSpace V1 adds no setting, so there is no reason to handle them.
  - **Rejected:** changing `deploy-uat.sh` to UAT-only credentials here. That needs the owner's Neon role and Entra registration (isolation steps I-1 and I-2), which are not approved.
- **Follow-ups (owner decisions):**
  - The rest of the specification: section 14 after "Where supported, review:", Guest Access, and anything after it.
  - The service and role names in Administration.
  - A technical ownership identity and designated test workspaces for UAT, to validate the ownership model against Microsoft 365.
  - An ownership-change request workflow (My Requests lists "Ownership changes"; none exists today: an owner adds or removes a Business Owner directly, audited and protected by the minimum-owner rule).
  - Standalone (non-group) SharePoint sites and channel owners under the ownership model.

### 2026-12-07 · SaaS Administration V1 finalisation: items A–I (`7f2256a`), feature register, baseline

- **Why:** the user's "Finalise, Freeze and Progress" instruction. Complete only items A–I, freeze what is done, record it in `docs/FEATURE-COMPLETION-REGISTER.md`, and establish a development baseline before RenSpace V1.
- **A. Provider/customer separation:**
  - `platform.services.manage` joins `EXPLICIT_ONLY` (`rbac.SERVICES_MANAGE`), so `deployment_grants` (`GOVERNANCE_ADMINS`) no longer carries it.
  - `is_service_admin` no longer short-circuits for deployment administrators.
  - `entitlement_service.resolve` keeps an explicit Service Administrator grant for a deployment administrator who is also appointed. Without that, UAT would have lost its only Service Administrator: Cloud Aventa is in both.
  - Customer threshold notices go to Service Administrators only. The UI's `isServiceAdmin` uses `serviceAdmin` only.
  - **Rejected:** removing Cloud Aventa from UAT's `GOVERNANCE_ADMINS`. That's a deployment decision for the owner, and the code no longer depends on it.
  - **Test change, required by the new rule:** `ActivationOverHttpTests` encoded the old rule (deployment administrator = Service Administrator). It now has Tom, an explicit Service Administrator, switch the service off. It asserts the deployment administrator isn't a Service Administrator, and the same "switched-off service refuses its administrators" assertion is kept.
- **B. Self-assignment:** `rbac_service._plan` refuses when a Service Administrator assigns themselves, or a group they belong to, any role carrying a module. Another Service Administrator can. Existing assignments are untouched and can be removed by their holder.
- **C. Database-level protection:** `records.lock(name)`.
  - Postgres takes `pg_advisory_xact_lock(hashtextextended('renorys:<tenant>:<name>'))` in its own transaction for the block. It is transaction-scoped because Neon's `-pooler` endpoint is transaction-pooled, where session locks are unsafe.
  - In memory it is an asyncio lock.
  - The Service Administrator removal (re-read, authority, last-administrator check, delete) runs under it.
  - **Rejected:** a SQL-only count-and-delete. It would duplicate the validity rules (status, start, end) in SQL.
- **D. Home's workspace card:** `/workspaces?mine=true`, which Home uses in both themes, now returns the RENORYS workspaces in the person's registered inventory (`inventory_service.workspace_ids`, All Workspaces, every page). If the inventory can't be read it falls back to the old relationship filter, which is never broader. No UI change and no discovery.
- **E. Directory refresh:**
  - `directory_service.sync_if_due` runs every 15 minutes from `main.py`. It syncs when the last completed sync is older than `RENORYS_DIRECTORY_SYNC_HOURS` (default 6), with Graph only, under `records.lock('directory-sync')`, and is audited.
  - Refresh directory is unchanged, and Service Administrators already hold `platform.directory.sync`.
  - **Rejected:** delta sync. It's an architectural enhancement, so it goes to the backlog.
- **F. Provisioning race:** `workspace_service._execute` no longer saves a Completed request before the workspace exists. `_register_completed` saves the workspace, tracks it into the inventory, then saves the request. If registration fails the request is saved anyway, and the error is logged and raised.
- **G. Pagination:** `useInventoryList` loads every page, 100 at a time, up to 2,000 rows, so rows equal the counter. Load more remains only beyond that. The API and counters were already complete.
- **H. Commercial recipients:**
  - `Settings.commercial_recipient_list` validates syntax, de-duplicates and applies the optional `RENORYS_COMMERCIAL_RECIPIENT_DOMAINS`. The policy reports `configuration: pending | configured` and a count of rejected recipients, never addresses.
  - `deploy-uat.sh` takes `COMMERCIAL_RECIPIENTS` from the operator at run time and stores it as a Container App secret (`secretref`).
  - The Licensing page reads "configuration pending (REN-IT)".
- **vercel.json:** `git.deploymentEnabled` is false for `feature/licensing-entitlements`, so pushing the branch starts no Vercel build. No other Vercel setting changes.
- **Tests:** 13 new: 12 in the default API run (1238 → 1250), plus one real-Postgres two-engine lock test. 1250 passed and 27 skipped. Browser tests: 30 of 30 administration and regression.
- **Pre-existing, not fixed (backlog):** `test_repositories.py::test_the_approval_stages_round_trip` (Postgres-only) still passes `admin_override`, which `addaf62` removed.

### 2026-12-07 · SaaS Administration V1: security review fixes (`53baebb`)

- **Why:** the user asked for every outstanding security investigation to be completed before manual acceptance. An independent review of `e27d0b1..3c5dbce` found the following, and each was confirmed in the code.
- **High: saving reveals a person to anyone.** `PUT /administration/principals/{kind}/{id}` had no administration check of its own. With no change in the body it returned the person's full detail: department, roles, assignment ids and effective access. That worked for any signed-in user.
  - **Fix:** the route and `user_access_service.save` now call `require_service_admin` before reading anyone. Someone without the right also no longer gets the 409 confirmation text.
- **Medium: an RBAC Administrator could use Users & Access.** Saving relied on `rbac_service`'s own authority, so a tenant RBAC Administrator could switch services on, which allocates licences. Reads also admitted anyone holding `platform.identity.view` at any scope, including the exports and directory search.
  - **Fix:** every administration route needs a Service Administrator. The only exception is the administration audit, which also admits a *tenant-wide* Auditor.
  - **Rejected:** keeping Auditor read access to the users list and exports. The specification restricts RENORYS Administration to Service Administrators.
  - The UI already showed these pages only to Service Administrators, so no UI change was needed.
- **Medium: CSV formula injection.** Names come from Entra ID. Export cells starting `= + - @ tab CR` are now prefixed with `'`.
- **Medium: the last Service Administrator could be lost in a race.** Two administrators removing each other at the same time could both succeed.
  - **Fix:** a Service Administrator removal now runs under one lock: re-read the assignment, check authority, check it isn't the last one, delete.
  - **Limit:** the lock is per process. UAT runs a single API replica. Several replicas would need a database-level guard, which is a follow-up.
- **Low: a refused save wasn't atomic.** It added roles before finding that the remove of the last administrator was refused. The last-administrator check now runs before anything is saved.
- **Low: bootstrap with no tenant configured.** It now fails closed ("tenant unknown") instead of skipping the tenant check.
- **Low: commercial confidentiality.**
  - The message no longer carries subscription status or renewal date, matching the documented fields (organisation, service, purchased, used, threshold).
  - Delivery failures record only the error kind. The provider's text can name recipients, and customers can read this audit.
- **Left for the owner** (recorded in the remediation plan and the report):
  - `GOVERNANCE_ADMINS` counts as Service Administrator, which combines provider and customer privileges if provider staff are listed there.
  - A Service Administrator can give themselves service access.
- **Tests:** 8 new API tests in `SecurityReviewTests` and `CommercialConfidentialityTests` (`test_user_access.py`), plus a bootstrap test in `test_service_admin.py`. No existing assertion was changed.
- **Production remediation plan:** `docs/reports/production-security-remediation-plan.md`. Each step needs approval, and nothing was done in production.

### 2026-12-07 · SaaS Administration V1: Service Administrator, service activation, Users & Access, Licensing, licence notifications

- **Why:** the user's "Final SaaS Administration Implementation Specification" (stages 1–6), after a UAT report that John Smith (a new directory user with no RENORYS role) could use every module.
- **Root cause of John Smith's access (confirmed, read-only):**
  - John Smith signed in to **production**, not UAT. His `principals` row was created 2026-12-06 22:08 UTC.
  - Production runs with entitlement enforcement off, in development licence mode, with 0 role assignments. So `baseline_grants` gives every signed-in user every licensed module. That is the documented pre-enforcement behaviour, not a code defect. It is reported to the user as a production security concern, and nothing was changed in production.
  - UAT has enforcement on and the API denied him every module. A secondary UAT defect was fixed in stage 2: the navigation failed open when the entitlements read failed (it showed every page, and the failure was cached).
  - Identity → Users didn't list him because the directory index is only synchronised manually (last 2026-12-04).
- **Stage 1 (`4ac5b5d`):** one governance vocabulary ("Managed by RENORYS", "Not managed by RENORYS", "Enrolment pending") in Find & Request Access and the inventory API.
- **Stage 2 (`7dc4344`):**
  - **Role:** a built-in Service Administrator role (`builtin:service-administrator`, permission `platform.services.manage`, tenant scope, users only, no end date). It manages RENORYS only: no module and no Microsoft 365 content permission.
  - **Last administrator:** removing the last valid Service Administrator is refused and audited.
  - **Onboarding bootstrap:** `RENORYS_INITIAL_SERVICE_ADMIN` (`<tenant id>:<object id>`). It runs once at start-up, checks the tenant, writes a marker record, and never re-creates the role after a removal. There is no endpoint, no first-user rule, and nothing based on Microsoft 365 roles.
  - **Service activation:** a `service-activation` record per service. A switched-off service is refused by `require_module` ("… is disabled for your organisation"), removed from entitlements and navigation, and its background work pauses.
  - **Navigation fails closed:** it shows nothing until entitlements are known, and retries.
- **Stages 3–5, API (`9f9fc1c`):** `app/api/routes/administration.py`, `app/services/user_access_service.py`, `app/services/licence_monitor.py`.
  - **Users & Access:**
    - A list of people who hold a RENORYS role, with filters, CSV export and directory search.
    - A per-person and per-group panel. Service switches map to the existing built-in roles: no new RBAC framework, and specialist roles are untouched.
    - Workspace Governance role is User (`workspace-user`, own scope) or Administrator (`workspace-administrator`, tenant scope).
    - Every change goes through `rbac_service.assign_many` / `remove` (same checks and audit). Removals and administrator changes need confirmation.
    - Capacity is checked under a lock before any licence is allocated; at 100 % the change is refused and audited.
  - **Licensing:** subscription, per-service utilisation, entitlements, consumption (CSV), and the customer's threshold settings (75/85/95/100 %).
  - **Licence monitor:** runs every 15 minutes and after access changes. Each threshold notifies once per episode and re-arms 5 % below. Lifecycle notices cover renewal at 90/60/30 days, trial end at 14/7/1 days, expiry, a new entitlement and a capacity increase.
  - **Commercial notifications** (85/95/100 %) go only to `RENORYS_COMMERCIAL_RECIPIENTS`, a deployment setting the customer can't see or change. They contain only the organisation, service, purchased, used and threshold. They are queued in an outbox with retry (5 attempts, exponential back-off) and stay off unless `RENORYS_COMMERCIAL_NOTIFICATIONS` is true.
  - **Audit:** events under correlations `administration`, `identity`, `licensing` and `commercial`, with previous value, new value and outcome; refusals are audited.
- **Stages 3–5, UI (`c09d943`), shared by both themes** (`components/shared/administration/`):
  - RENORYS Administration overview (four rows);
  - Service Management (counters, five rows with the approved service artwork, green switches, a lock for services outside the subscription, a confirmation before switching off);
  - Users & Access (list, Groups tab, Add user or group, the access panel);
  - Licensing (subscription, capacity monitoring with 75/85/95 marks and a Capacity reached card, entitlements, consumption, Licence notifications);
  - Audit → Administration tab.
  - The approved screenshots for Service Management, Users & Access and the user panel were not supplied in this session, so those pages follow the specification text and the existing design system. They need the user's visual sign-off.
- **UAT deploy settings (`d7e56a5`):** `RENORYS_INITIAL_SERVICE_ADMIN` for Cloud Aventa, plus the customer name and plan for display. Commercial notifications are off and no commercial recipients are set in UAT.
- **Alternatives rejected:**
  - Making the deployment's `GOVERNANCE_ADMINS` the Service Administrator: provider configuration would then grant customer privileges, and those can't be audited or removed in the product.
  - A bootstrap endpoint: publicly reachable.
  - Separate per-service licence records: duplicates the licence.
  - Letting customers edit the commercial recipients: forbidden by the specification.
- **Follow-ups:**
  - Production still has enforcement off; the user must decide on enabling it.
  - In UAT, Cloud Aventa is also a deployment administrator (`GOVERNANCE_ADMINS`), which was kept to preserve existing behaviour. Separating provider-level from customer-level privileges needs that setting reviewed.
  - The directory index is synchronised manually.
  - Home's workspace card still summarises RENORYS workspace records.

### 2026-12-06 · Manage Workspaces: one registered-workspace list, the same seven views as My Workspaces

- **Why:** the user saw "RENORYS workspaces (0)" next to "All Workspaces (1)" in Manage Workspaces. That entry, the page's default, was the pre-inventory list: it read `/workspaces`, the RENORYS workspace store, not the registered inventory (`/me/workspaces`). So it had its own counter, and the inventory views sat under a separate "My sites and Teams" heading. The inventory simplification had changed My Workspaces but left this picker.
- **What changed (UI only, both themes):**
  - `components/shared/my-workspaces/inventory.tsx`:
    - `ManageSourcePicker` and the `renorys` source are replaced by `ManageViewPicker`: the seven `INVENTORY_VIEWS` with their `/me/workspaces/counts` counters, and no heading or separator.
    - New `useManageInventory`: opens on All Workspaces; or on a view and site (a My Workspaces row); or on a RENORYS workspace id (`openWorkspace` from Home, Needs attention, Archive…), which stays selected until another row is picked.
    - `GovernanceBadge` and `governanceOf` moved here from `my-workspaces-panel.tsx`. Every Manage Workspaces row and the site detail now show the same Managed / Not managed / Enrolment pending badge as My Workspaces' Governance column. `NotManagedBadge` is removed, and so is its "Not Managed by RENORYS" spelling.
  - `components/workspace/manage-workspace-page.tsx` and `components/classic/workspace/manage-workspace-page.tsx`:
    - the left pane is only the inventory;
    - `/workspaces` is still read, only to give a managed row its existing workspace detail;
    - the "Sites discovered… / tenant inventory" line is replaced by the same Refresh and "Synchronised" stamp as My Workspaces;
    - the permission chips (All / Unique perms / Not scanned) and Scan all stay. The chips lost their counters, which counted the old list;
    - the modern search placeholder says "by name or URL", which is what the inventory search matches.
- **Unchanged:** no API, RBAC or data change, and no new view or filter. The rows, counters and the management check come from the same server-side inventory as My Workspaces, so ownership and visibility are enforced as before. No tenant-wide discovery or scanning.
- **Effect for administrators:** for a platform administrator, the old list showed every RENORYS workspace (`/workspaces` is unscoped for them). The views show only workspaces they own or can open, as everyone's do. They still open any workspace through Home's workspace card (`openWorkspace`, kept), and they register sites in Workspace Registration.
- **Alternatives rejected:**
  - Keeping a "RENORYS workspaces" entry with an inventory-based count: still a second category for the same thing.
  - Making All Workspaces unscoped for administrators: the counters would then differ from My Workspaces.
- **Review of other categories:**
  - Home's workspace card (both themes) still has its own "Managed by RENORYS / Owned by me / Needs attention" tabs over `/workspaces`. It is a summary of managed workspaces and is labelled as such, so it was left for the user to decide.
  - Find & Request Access spells "Not Managed by RENORYS" (from the API's `managedLabel`); not changed, because that text comes from the API.
  - The app has no dark colour mode (no dark tokens, `colorScheme: 'light'`). The change uses theme tokens only, and is verified in the Modern and Classic themes.

### 2026-12-05 · My Workspaces reads each page's workspaces once

- **What changed:** `inventory_service.page` reads the page's RENORYS workspaces with one `workspaces.list()` (two queries), plus a `get` only for an archived one, which `list()` leaves out. Each record is passed to `authority(..., ws=...)`. Before, every row read its workspace twice: once for the management check and once for the governance columns.
- **Why:** found while verifying the approval change. On the local e2e database, Amara's 28 rows took 8 s on both this commit's parent and this change: about 100 round trips to the database. Five browser tests timed out on "Loading…". After the change the same call takes about 1 s, and those tests pass. A tenant with many RENORYS workspaces per person would see the same delay.
- **Alternatives rejected:** a cache across requests (staleness and invalidation for no extra gain), and a joined SQL page query (a larger change to the inventory store just before release).
- **Unchanged:** the same records, the same management rules, and the same output.

### 2026-12-05 · Approval authority: workspace owners approve; RBAC only for administration and explicit delegation

- **What changed:**
  - **Owners approve by ownership, read live** (`app/services/approval_authority.py`, new):
    - Access to a registered workspace is approved by its owners, with no approver role.
    - At decision time ownership is re-read from Microsoft 365 (`verify_site`). That covers Site Owners, site collection administrators and Full Control on a standalone site, and the Microsoft 365 group's owners on a group-connected site or Team.
    - A RENORYS workspace follows Microsoft 365 too, not only its own record.
    - An owner added after the request was raised may decide it. An owner who was removed can't, and the request leaves their Approvals.
    - An unverified read grants nothing.
  - **Stages say how their deciders are found** (`app/domain/approval.py`: `resolve` = `named`, `site-owners` or `delegated`; `basis` records how the decider was authorised).
    - Access requests use `build_access`: one or two site-owner stages, then any delegated stages.
    - New workspace requests keep their named proposed owners (`build`).
    - Stored requests are upgraded on load (`upgrade`).
  - **No administrator override:**
    - `may_decide` no longer takes an administrator list. `APPROVAL_ADMIN_OVERRIDE` is retired (no effect; its default is now false).
    - `GOVERNANCE_ADMINS` and Workspace Governance Administrators see and retry requests but don't approve them.
  - **Delegated approvers are explicit:**
    - A new permission, `workspace.approvals.delegated`, is in `rbac.EXPLICIT_ONLY`. It is never in the Platform Administrator or Workspace Governance Administrator role, nor in the deployment grants.
    - It counts only at division or workspace scope, through a direct or group assignment.
    - The Workspace Approver role is division- or workspace-scoped only; tenant scope was removed. It gains `workspace.requests.approve` so it can reach the governance stage of a new workspace request.
    - `grants_for` drops an assignment at a scope its role no longer allows (fail closed). Identity marks it "no longer allowed for this role; grants nothing" (`scopeRetired`).
  - **Approval policy** (Settings, `approvalPolicy` in the `app-settings` record; audited):
    - one or two owner approvals;
    - sensitivity labels that need two owners;
    - `divisionApprovals` = `escalation` (the default: delegated approvers step in when no other owner can decide, including when owners leave after the request), `additional` (a division approval after the owners) or `off`.
  - **Routing at submission:**
    - Delegated approvers decide the governance approval for workspace types in `GOVERNANCE_APPROVAL_TYPES`, for ethical-wall workspaces (deal templates, whatever the setting says) and for hidden labels.
    - A request that nobody other than the requester could approve is refused with the reason (409), rather than left waiting.
  - **Decisions:**
    - Enforced server-side at the point of action (`_authorise_decision`).
    - Only for registered workspaces (`in_scope`).
    - Self-approval is refused, and so is one person deciding two stages.
    - Refusals are audited ("was refused permission to …"). Approvals record the basis in the request history and the audit ("as current site owner (verified with Microsoft 365)", "as delegated approver (Workspace Approver, Division: GA)").
    - Approvals inboxes list the requests the person may decide now.
  - **New workspace requests:**
    - The proposed owners approve.
    - "The requester is every owner" and the governance stage go to delegated approvers for the request's division, not administrators.
    - Notifications go to those approvers (`_approvers`).
  - **Enrolment stays administrative** (`workspace.enrolment.approve`, RBAC). It now refuses sites that are no longer registered, and audits refusals.
  - **Registration can name a division** (single form and CSV `division` column), so division approvers can cover registered sites RENORYS didn't create.
  - **UI:**
    - Settings has "Owner approvals for access", "Two owners for these labels" and "Delegated approvers decide".
    - Approvals and Find & Request Access say "the site's owners" or "delegated approvers", and show the basis on hover.
    - Workspace Registration has a division picker and shows a site's division.
- **Why:** the user's brief. Ownership drives standard approval authority; RBAC handles administrative responsibilities and exceptional delegation. Administrators are not automatic business approvers, and no approval authority is tenant-wide.
- **Alternatives rejected:**
  - **Excluding `workspace.access.approve` from administrator roles instead of a new permission:** the Workspace Governance User role needs it at own scope for owners to reach the decision routes. One permission can't mean both "owner may decide" and "delegated approver".
  - **Snapshotting owners at submission (as before):** it can't recognise new owners or revoke removed ones, which the brief requires.
  - **Leaving requests with no possible approver waiting, as administrators used to resolve them:** nobody could ever decide them. Refusing at submission tells the requester at once.
  - **Leaving new workspace requests to administrators:** the brief asks for every approval workflow to follow the same rule.
  - **Checking Information Barriers:** Microsoft Graph has no Information Barriers API. RENORYS doesn't claim to check segments: Microsoft 365 still refuses an incompatible addition, which shows as a failed, unverified grant. RENORYS's own control is the mandatory delegated governance approval for ethical-wall workspaces.
- **Tests:**
  - `tests/test_approval_authority.py` (new, 18 tests) covers every requirement:
    - owners without a role;
    - an owner added after the request may decide, and a removed owner can't;
    - Team owners;
    - a RENORYS workspace following Microsoft 365;
    - administrators not approving;
    - no tenant-wide approver, and a retired assignment inert and flagged;
    - escalation, escalation switched off, owners leaving, additional approval;
    - a delegated approver's own request;
    - governance approval for sensitive workspaces;
    - two owners, and two owners by label;
    - unregistered sites;
    - the policy setting;
    - registration with a division.
  - Updated tests that asserted the retired administrator override (`test_workspace_approval.py`, `test_access_requests.py`, `test_governance.py`), and the e2e deal-site flow: an administrator is now refused, and a division approver is assigned for the governance approval and removed afterwards.
- **Follow-ups:**
  - Assign Workspace Approver per division (or workspace).
  - On UAT, nithish.rajkrish's tenant-wide Workspace Approver assignment (ends 2027-01-04) now grants nothing. It wasn't changed or deleted; reassign it per division if wanted.
  - Delegated approvers assigned through a group see requests under Approvals, but aren't emailed one by one.

### 2026-12-05 · Workspace Governance covers registered workspaces only (final inventory decision)

- **What changed:**
  - **Scope:** Workspace Governance covers registered workspaces only (`app.domain.inventory.in_scope`, and `IN_SCOPE_SQL` for Postgres):
    - workspaces RENORYS created (a `workspace_id`);
    - workspaces it governs or is enrolling (governance `managed` or `onboarding`);
    - existing sites and Teams an administrator registered (`registered_at`, migration `0025`).
  - **Where the scope applies:** every personal view, counter, total, export (pages of `/me/workspaces`), Home's counters, site detail, enrolment request, Find & Request Access search and its site options.
  - **Manage My Other Sites** therefore lists only registered sites the person owns that RENORYS doesn't manage yet.
  - **The tenant is never listed:**
    - `GraphSiteDiscovery.list_sites` (`/sites/getAllSites`) was removed, and so was the demo's.
    - `inventory_service.discover` (daily, and the administrators' refresh) now writes RENORYS's own workspaces' rows, looking a site up by URL only when it has no row yet.
    - `verify_due` re-reads permissions for in-scope sites only (`scope_sites`).
  - **Registration** (Administration → Workspace Registration, both themes; `workspace.inventory.manage`, relabelled "Register workspaces"):
    - `POST /inventory/registrations` takes a URL, a Graph site ID, or a Microsoft 365 group or Team ID (`find_by_id` reads `/groups/{id}/sites/root`). It validates the site in Microsoft 365, rejects OneDrive, root and channel sites, prevents duplicates, and reads owners and members at once.
    - `POST /inventory/registrations/bulk` takes a CSV of up to 1,000 rows (a `url`/`siteUrl`/`resourceId`/`id` column, or the first column). It deduplicates within the file, validates each row (4 at a time), and reads owners and members in the background. A row that turns out to be a channel site is taken back out, and the history records it.
    - `GET /inventory/registrations` returns the registered sites and the history (`workspace-registration` records). Each attempt is audited.
    - `DELETE /inventory/registrations/{siteId}` removes a registration. A site that is managed or being enrolled is refused (409).
  - **Registering** changes no permission and applies no policy. The site is "Not managed by RENORYS" until the existing enrolment workflow runs. An approved enrolment updates the same row, which keeps its registration.
  - **The naming-clash check** still searches every row kept (`search(..., everything=True)`), registered or not.
  - **Demo:** a new unregistered demo site (Legal Contracts Archive) proves exclusion. The demo's other sites are seeded as registered on first use.
- **Why:** the user's final architectural decision. Tenants with 30,000+ sites shouldn't pay for tenant-wide listing, membership scanning and the Graph calls they need. Only registered workspaces are synchronised.
- **Existing data:**
  - Rows discovered by the earlier versions keep `registered_at` null, so they are out of scope: they are not deleted and not registered, and their audit records stay. The local e2e database showed `outOfScope: 6, registered: 0` before anything was registered.
  - RENORYS workspaces are in scope through `workspace_id`.
  - Approved enrolments (`onboarding`) stay in scope.
- **Alternatives rejected:**
  - **A separate registration table:** every personal query would need another join. Two nullable columns on `inventory_sites` with a partial index keep one row per site, so the enrolment updates the same record.
  - **Deleting the discovered rows:** the brief says not to delete them.
  - **Registering every discovered site where someone holds an Owner grant:** that is automatic registration, which the brief rules out.
  - **Reading permissions synchronously in a CSV:** 1,000 sites would exceed the request timeout. The CSV only validates and registers; the reads follow in the background.
- **Unchanged:**
  - targeted updates after creation, ownership and membership changes, archive, deletion and approved access requests (`track_workspace`, `verify_site`);
  - Entra directory sync for Identity, Roles & Licensing;
  - Migration, archive and restore discovery (separate providers);
  - the enrolment workflow;
  - the simplified My Workspaces layout.
- **Follow-ups:**
  - On UAT, the administrator registers the existing sites that should be governed. Until then they don't appear: the administrator's 21 previously discovered sites now show nowhere.
  - The single-flight refresh needs the database lease for more than one replica (already listed).

### 2026-12-05 · My Workspaces simplified onto one inventory (UAT finding)

- **What changed:**
  - My Workspaces (both themes) is now one shared panel (`components/shared/my-workspaces/my-workspaces-panel.tsx`). It has one row of tabs: All Workspaces (the default), Sites I Own, Teams I Own, Sites I Have Access To, Teams I Belong To, Manage My Other Sites and Favourites.
  - The table, the tab counters and the total line all come from `/me/workspaces`, the same grants query.
  - The second row of tabs (All, Owned by me, Needs attention) and the separate RENORYS-only table on that page were removed. The modern `my-workspaces-table.tsx` was deleted.
  - Needs attention is now a filter, alongside Governance, Type and Sensitivity. Search, Refresh and Export remain; Export fetches every row of the tab with its filters.
- **Governance status:** every row has one status: Managed by RENORYS, Not managed by RENORYS, or Enrolment pending (a waiting request, or an approved enrolment still under way). It is shown as a column and is filterable (`governance=managed|not-managed|pending`). Nothing is enrolled automatically.
- **Counters:**
  - The first page of `/me/workspaces` now returns `total` for the view and its filters (`InventoryRepository.total`, in memory and in Postgres), so the counter doesn't depend on how many pages are loaded.
  - Tab counters remain `/me/workspaces/counts`, and Home's site and Team KPIs already read them.
  - A Team and its site are one row, so All Workspaces counts each workspace once. Manage My Other Sites and Favourites are views of the same rows and don't add to All.
- **One "Needs attention" rule:** `governance_service.needs_attention`, which is true when any of these holds:
  - certification is due or overdue (the sidebar's window);
  - the workspace has a policy violation or an open control gap;
  - it is awaiting approval.

  It drives the new `attention=true` filter and the new `needsAttention` field on `WorkspaceOut`, which the Home cards now use. Home's certificationsDue KPI now uses `needs_certification`, the same rule as the sidebar.
- **Managed rows** carry their RENORYS status, type, certification date, PII/GDPR answer, last activity and gap count. Membership lists are not included. The existing columns stay; Governance was added.
- **Administrators:** the views are built only from the signed-in person's own grants (site collection administrator, owners group, group owner, and so on). Tenant-wide RENORYS administration never adds a row. A new test checks that an administrator's All Workspaces is smaller than the tenant.
- **Home card:** its RENORYS-only tab is now labelled "Managed by RENORYS" instead of an ambiguous "All". Its Needs attention tab and metric stay.
- **Automatic refresh:**
  - Service-side updates already existed for creation, owner and member changes, access grants and removals, archiving, deletion and enrolment; they update the row and clear the person's cached memberships.
  - New on the page: a favourite change or an enrolment request reloads every list and count. Coming back to the tab reloads them too, at most every 30 seconds.
  - Manual Refresh stays as a fallback. No tenant scan is involved.
- **Opening rows:** a row opens its workspace detail, or for a site RENORYS doesn't manage, the site detail in Manage Workspaces. If that site isn't on a loaded page, it is read on its own (`useRequestedSite`).
- **Alternatives rejected:**
  - Keeping two tables and relabelling the counters. That is the confusion reported in UAT.
  - Joining the RENORYS list in the browser. That gives two sources and two sets of counts.
  - Storing "pending" as a governance value. A request isn't an enrolment, and the site must stay not-managed until an administrator decides.
- **Follow-ups:**
  - Channel sites (private or shared channels) are still separate SharePoint rows; they are separate resources in Microsoft 365.
  - Sorting a column sorts only the rows loaded so far. Server-side sort is a later change.

### 2026-12-05 · Workspace Governance completion and module readiness (second brief)

The 5 December brief made Workspace Governance and RBAC the release priority, with other modules done where the existing licences, permissions and infrastructure allow.

- **Naming clashes before approval** (`4fb4abf`).
  - What: `workspace_service.naming_conflicts` checks the governed name, site URL and group alias against RENORYS workspaces, open (waiting, provisioning or failed) requests, the central inventory and, read-only, Microsoft 365 (`name_in_use` in the Graph and mock provisioners).
  - A clash refuses the submission (409) and is audited. The name preview shows clashes while the conversation fills in (local checks only, on every keystroke), and the Provision button is disabled. `reserve_name` still repeats the authoritative check before anything is created.
  - Rejected: reserving names, because Microsoft 365 has no reservation primitive.
- **Failed workspace requests** (`4fb4abf`).
  - What: a panel on My Requests and on Approvals shows the failure, the step history and what exists in Microsoft 365. It offers Retry (resumes at the failed step, adopting what the earlier run created), **Close without deleting** (new, audited, lists what was left) and Discard.
  - Governance administrators may act, as well as the requester, owners and approver.
  - Rejected: automatic clean-up, because the brief forbids deleting partially created resources automatically.
- **Access request expiry** (`b6adc37`).
  - What: a tenant period on Settings (default 30 days; 0 never; administrators only; audited). Each request carries `respond_by`. The tenant sync reminds approvers (or the requester, when asked a question) 3 days before, then expires the request with `lapsed=true`.
  - A decision or answer after the date is refused and expires the request immediately, without waiting for the sweep. The requester can resubmit: a new request, checked afresh and linked to the old one.
  - Granted-access expiry is unchanged and is shown separately.
- **Certifications** (`b577b93`, `31a9b43`).
  - What: the preview page (mock data) is replaced by one shared live page in both themes, `GET /governance/certifications`. It shows state, primary and secondary owner, what the review covers (members, groups, unique permissions, guests, access granted since last certified), history and export.
  - Certifying is the existing access review signed off clean. Intervals now follow sensitivity: Internal 12, Confidential 8, Strictly Confidential 4 and External Limited 4 months. They are tenant-configurable and apply to new workspaces and each renewal.
  - Remediation must finish before renewal: after an Escalated review only a governance administrator can certify, and after Changes requested the sign-off must say what changed.
  - Owners and reviewers are reminded when certification falls due and when it is overdue, once per date.
  - "Needs certification" uses the same function as the sidebar badge. The Recertify & Renew preview and its mock helpers are removed, and that route opens the live page.
  - Behaviour change: before this, intervals came from the workspace type (90 or 180 days). Dates already set stay; External Limited at 4 months was my choice (most restrictive) and can be changed on Settings.
- **Blob restore never widens access** (`b27bbde`).
  - What: archiving records each file's own access from the site's latest complete permission scan (inherited, unique with grants, or unknown).
  - Rehydrating a file that had its own permissions, or a confidential one whose permissions are unknown, is held (423). Only someone with `archive.restore.execute` for the site can release it, and only by confirming they will re-apply the recorded grants (audited). Kept originals and inherited files restore as before.
  - Rejected: re-applying item permissions automatically, because no permission-write capability exists in the providers, and building one was out of scope.
- **Blob job recovery** (`b27bbde`).
  - What: a job left running with no progress for 20 minutes is resumed by the reconcile loop or the Functions timer. Recorded files are not copied again. An original left in place after recording is deleted only once its copy's size is verified.
- **Module readiness** (`88aaa1e`).
  - What: `app/domain/readiness.py` (catalogue), `readiness_service`, `GET /entitlements/readiness` and a Module Readiness tab on Licences & Consumption. For each capability it shows separately the RENORYS licence, the person's entitlement, the Microsoft licence (`subscribedSkus`), the Graph permissions (the app token's roles), the infrastructure (settings) and the result.
  - What can't be checked is "not verified". Unsupported Microsoft capabilities say so. Optional capabilities never make a module unavailable.
- **Tests**:
  - `test_site_restore_routes` now counts restore notifications only (`47ddc30`).
  - Two existing tests were updated deliberately for the new behaviour, not to hide failures: the duplicate-name provisioning tests now simulate a clash appearing after submission, and the W2 escalation test now expects the administrator rule and sensitivity intervals.
  - Follow-ups: a permission-writing provider, so held restores could be re-permissioned automatically; Entra ID P2 access reviews are not used (RENORYS-managed reviews instead).

### 2026-12-05 · Pre-release review (unattended run): authorisation and functional fixes

The 4 December brief asked for an unattended review against the Phase 1–7 requirements, then fixes, testing and release preparation. Five read-only reviews (workspace governance; access requests and inventory; identity, licensing and security; migration and archive; Copilot, agents, Power Platform and document generation) produced the requirements traceability matrix in `docs/reports/requirements-traceability.md` and the findings below. Each fix has a regression test in `services/api/tests/test_authorisation_findings.py` unless noted.

- **D3, high. The older licensing allocation API went round the role rules.**
  - What was wrong: `POST`/`PUT /entitlements/assignments` writes straight through to role assignments. A Licensing Administrator holding that role (not named in the deployment) could make their own group a module administrator, with no approval and no self-assignment check.
  - Fix: only a licensing administrator named in the deployment (the recovery path) keeps the whole API. Anyone else may allocate *user* access only, and only to a group they don't belong to. Module administrator access goes through Role Assignments, where approval applies.
  - Rejected: removing the API, because the Licensing page still uses it.
- **D1, high. Workspace and Archive routes on shared routers ignored module licensing.**
  - What was wrong: someone without Workspace Governance could read `/governance/violations`, `/governance/access`, `/governance/access-reviews` and `/governance/approvals`, sign off an access review, and use DMS. `/site-restores` ignored Archive. `/home/kpis` reported every module.
  - Fix: DMS joins the Workspace router guard. Those governance routes and `/site-restores` get a route-level `require_module` guard and permissions in `OPERATIONS`. `/home/kpis` counts only entitled modules.
  - The operation-map test now also checks route-level guards, and it caught eight unmapped DMS routes.
  - Shared administration (audit, settings, features, tenant sync, policies) and notifications are unchanged.
- **M1, high. A Migration Engineer could switch off plan approval.** `requireApproval: false` was passed through to the engine. Waiving it now needs `migration.approve` tenant-wide, because waiving approval is an approval decision.
- **D2, high. Viewing a user took a licence seat for them.**
  - What was wrong: the user details sheet, Explain Access and `GET /entitlements/check` resolved the viewed person's entitlement as if they had signed in. With seats enforced, that claimed a seat in their name (or freed one).
  - Fix: `entitlement_service.resolve(..., claim_seats=False)` for administrative views. Seats are only read: `licence_seats.would_hold` reports a seat they hold, or one that is free. Nothing is taken or released, and the result isn't cached. The person's own next sign-in takes the seat as before.
  - Test: `test_licence_seats.py::test_an_administrator_looking_at_someone_takes_no_seat`.
- **D4, medium. A role manager could widen a role that is already assigned, including their own.**
  - What was wrong: only *privileged* additions to an assigned custom role were refused. Ordinary permissions could be added to a role held anywhere in the tenant, or held by the editor.
  - Fix: below deployment level, adding permissions to an assigned role needs every assignment to be within the editor's assigning authority, and the editor (directly or through a group) must not hold it.
- **D5, medium. Division administrators could grant "Own resources" roles to anyone.**
  - What was wrong: `Scope.within` treated Own resources as inside every scope. An own-scope role reaches whatever the assignee owns anywhere, so a Finance division administrator could give it to anyone in the tenant (and it takes seats).
  - Fix: Own resources is now within tenant scope only. Divisions belong to resources, not people, so there is nothing to bound it by. A division administrator assigns at their division; own-scope roles need a tenant-wide administrator.
  - Also: a delegated administrator can no longer assign *any* role to themselves (previously only privileged or tenant-wide roles were refused).
  - Three tests in `test_rbac.py` asserted the old behaviour. They were updated to the new rule, with comments, because the behaviour was deliberately changed (this is not hiding a failure).
- **D6, medium. Division-scoped identity viewers read tenant-wide reports.**
  - Fix: the directory export, licence consumption, identity audit and directory refresh need `platform.identity.view` tenant-wide. The assignments list shows a division viewer only assignments within their scopes.
  - Looking people and groups up stays open at division scope, because assigning a role needs it and Entra ID has no division boundary on people.
  - Rejected: hiding the whole directory from division administrators, which would make delegated assignment unusable.
- **AI1, high. Demo agents were seeded into a live tenant.**
  - What was wrong: on first read of an empty agent store, five demo agents (CloudAventa names, a real-looking HR Policies site) were saved, in UAT and production alike. The registry dropped their demo flag, so "HR Policy Assistant" raised a CP-009 finding on the live Copilot Policy Violations page, and its knowledge URL fed the oversharing map.
  - Fix: `agents_service.demo_allowed` means demo mode or no Microsoft credentials. Seeding happens only then. Demo agents already stored are neither listed nor discovered into the registry in a live deployment, so they raise no findings.
  - Follow-up (data, not done): the five `agt-demo-*` records stay in the UAT store, hidden. Deleting them is a business-data operation for the user to approve.
- **AI2, high. Copilot Notebooks and retention showed invented data in live mode.**
  - What was wrong: Microsoft offers no API for either, yet the sampler always filled them, so the Notebooks page listed fake notebooks with owners and labels and never showed its "Not available from Microsoft yet" card.
  - Fix: only parts that *could* be read live but currently aren't (permission pending, not synced) are sampled, as the user asked earlier, and still under the "Sample data" banner. Notebooks, notebook counts and retention are never sampled.
  - `test_copilot_live.py`: one assertion that the notebooks were sampled was removed in favour of a new test asserting the opposite. This was a deliberate change.
- **W3, high. Workspace members could read the whole membership.**
  - The Phase 1 and 2 specs say membership isn't exposed "solely because the user is a workspace member". `GET /workspaces/{id}/access`, a group's members and its effective members were open to any member.
  - Fix: a new `authz.governed_workspace` (owners, secondary owners, reviewers, platform administrators) guards those three reads. Members see a neutral note in both themes ("The workspace's owners and reviewers manage its membership…") instead of an error.
  - Rejected: trimming the list to the member's own entry, which adds a second shape of the same response for little value.
- **W1, high. DMS Workspaces skipped the configured governance approval.**
  - `GOVERNANCE_APPROVAL_TYPES` lists DMS Workspace by default, but the opening status came only from the type's spec (`requires_approval=False`), so DMS requests provisioned at once and the governance stage never applied.
  - Fix: `plan_request` takes the configured types. A listed type waits for approval (owner stage, then governance) even if its spec doesn't require it. The type catalog reports `requiresApproval` the same way, so the create flow says so.
- **W2, high. A clean access review never renewed certification.**
  - Fix: a "No changes needed" or "Access removed" sign-off sets the next certification date one type interval ahead (the same rule as at creation). It returns a Certification Due workspace to Active, and records `certifiedUntil` on the review and in the audit. Escalated and Changes requested leave the date unchanged.
  - Not changed: the separate Certifications page is still the labelled proof of concept on sample data (`lib/mock/site-lifecycle.ts`). The real certification path is Access Reviews. This is recorded as outstanding in the traceability matrix.
- **A1, high. Home and the sidebar left out access and enrolment requests.**
  - What was wrong: Home's "Pending approvals" and "My requests" figures and the sidebar Approvals badge counted only workspace-creation requests, while My Requests & Approvals listed access and enrolment requests too.
  - Fix: `home_service._access_queue` counts them from the same lists that page uses (`my_work_service`), so all three agree.
- **A2. The approver's comment was stored but never shown.** The stage view now carries `comment`, and the "approved" history entry includes it, so the requester sees it in Request history.
- **A3. Group membership changes didn't reach My Workspaces until the next daily run.** `group_service.add` and `remove` now forget the person's cached memberships (everyone's, for a group member) and update the workspace's inventory row, as owner and member changes already did.
- **A5. A question to the requester, and the answer, weren't audited.** Both are now recorded.
- **A6. A retry didn't re-check the approver's authority.** A non-administrator who decided a request but has since lost ownership can no longer retry its provisioning.
- **M2. A Migration Requester's SharePoint migration ran at once.**
  - The Phase 7 role model says a Requester requests and a Migration Engineer executes.
  - Fix: while entitlements are enforced, a SharePoint-to-SharePoint migration from someone without `migration.execute` over the destination is saved as Awaiting approval, and nothing is sent to the engine. It appears in My Approvals for engineers who may execute there. New `POST /migrations/{id}/start` (`migration.execute`) sends it to the engine. Cancelling a held request ends it at once, without the engine. Both themes show Start (to engineers) and Cancel on such a row.
  - Without enforcement (production today) owners run their own migrations as in Phases 1–6. Holding them would stop every owner's migration in production, because everyone then holds only Requester permissions. This is recorded as a release decision for when enforcement is switched on.
  - No schema change: `AwaitingApproval` is already an allowed status (migration `0008`).
- **B5. Blob archive storage failed open.**
  - With `BLOB_ARCHIVE_ACCOUNTS` empty, anyone allowed to choose storage could name any account the app identity can write to.
  - Fix: an empty list now refuses ("No archive storage accounts are approved"). Neither UAT nor production sets it, so Blob Move stays unavailable there until approved accounts are configured. This is a release checklist item. Non-administrators were already refused without a default.
- **B3. A former archiver could bring files back.** Having archived a file was standing permission to rehydrate it. It now needs a current role on the site (or the restore permission). Not done: unique item permissions are still neither captured at archive nor reapplied at rehydrate. A file comes back with its folder's permissions. This is recorded as an outstanding requirement.
- **Reviewed, not changed:**
  - B4: members can list their sites' archived files. They can open and rehydrate them by design, as they could the originals.
  - B6: integrity is checked by size before an original is removed.
  - B7: no job recovery after a restart.
  - B8: the restores route guard was added in the first batch (D1).
  - All are recorded in the traceability matrix.
- **W4. The administrator's dashboard disagreed with the sidebar.** `/dashboard/metrics` counted Certification Due and Policy Violation *statuses* and every awaiting request. The sidebar counts certification dates within 30 days, open violations and requests the person may decide, now including access and enrolment requests. Both now use `home_service.counters`.
- **AI4. An agent's owner could approve their own agent's audience or tools,** which cleared its findings. Classification, approved audience, approved tools, review interval and expiry are now governance administrator decisions. Owners and sponsors may still change owners and sponsor. A field counts as changed only if its value changes, because the form sends every field.
- **AI8. Home's Copilot findings linked to Policy Violations,** a page that needs `copilot.reports.view`, so ordinary users got a 403 page. They are now taken to My Workspaces. This has no dedicated automated test, because the demo data has no Copilot finding owned by an ordinary user.
- **D7. Permissive defaults.** At startup in staging or production, the API now warns for `AUTH_MODE=header` and `RENORYS_LICENCE_MODE=development`. Behaviour is unchanged, and the release checklist covers both.

### 2026-12-04 · UAT finding: My Workspaces showed a new site as "Owned by me" but not in Sites I Own

- **Root cause (established before changing anything):**
  - It was a missing inventory update after provisioning: two views read two sources, and nothing linked them at creation time.
  - In UAT, `IT-MyTestSite-CONF` (`ws-12bc66a48c5b`) was created at 21:32. The last full listing ran at 18:52, and the site had no inventory row.
  - The RENORYS table (All, Owned by me, Needs attention) reads RENORYS's own workspace records, so it showed the site at once.
  - Sites I Own, the other tabs, their counts and Home's KPIs read the central inventory. A new workspace reached the inventory only at the next daily full listing, and its permissions were read by a later verification slice.
- **Ruled out:**
  - The list and the count use the same predicate (memory and Postgres).
  - Type classification is right: a group-connected site is a SharePoint site.
  - Identity matching is right: UPN and object id keys, nesting through Entra.
  - Home's KPIs already read the inventory counts.
  - Platform administrators already see only their own relationships.
- **Fix (one inventory, targeted updates, no new lists):**
  - `inventory_service.track_workspace` brings one workspace's row up to date:
    1. finds the site in Microsoft 365 by URL (new `find` on the Graph and demo discovery providers);
    2. writes the managed row, using the row builder now shared with discovery;
    3. re-reads its permissions;
    4. forgets its people's cached group memberships.
  - It is called after:
    - provisioning completes (`workspace_service._execute`);
    - an owner or member is added or removed through RENORYS (`access_service._record`, which also forgets the removed person's cache);
    - deletion and restore in Microsoft 365 (`tenant_sync`);
    - archive transitions (`archive_service._apply`).
  - Access requests and enrolment already re-read or update the site.
  - **Microsoft 365 propagation:**
    - While Microsoft 365 doesn't yet show the site or a recorded owner or member, those people are kept as provisional grants (`renorys-owner`, `renorys-member`). The stores' `replace_grants(provisional=True)` keeps the site unverified.
    - The person sees the site, marked "Verifying with Microsoft 365", and management stays blocked.
    - Retries run at 20 seconds, 1, 3 and 10 minutes. The last attempt accepts what Microsoft 365 shows.
  - **Refresh:** new `POST /me/workspaces/refresh` (`workspace.view`). It re-reads the caller's memberships and updates their own RENORYS workspaces that are missing or unverified: at most 10, at most once every 20 seconds.
  - **UI (both themes):**
    - a compact Refresh with "Synchronised" or "Refreshed" time, on My Workspaces and in Manage Workspaces' site views;
    - every list and count reloads on Refresh;
    - a "Verifying with Microsoft 365" badge on rows;
    - a caption above the RENORYS table saying what "Owned by me" is.
  - **Views, overlap and administrator behaviour** are defined in `docs/design/site-discovery-inventory.md` §20:
    - ownership and membership don't overlap (the highest role decides);
    - All is their sum;
    - Manage My Other Sites is a subset of I Own;
    - administrators stay personal.
- **Rejected:**
  - Counting Sites I Own from RENORYS's records: two truths again, and it would miss sites RENORYS doesn't manage.
  - A full discovery after every creation: tenant-wide cost for one site.
  - Showing the site only after Microsoft 365 confirms it: the owner would see nothing, the reported defect.
  - Granting anything from provisional grants: never, as management checks freshness.
- **Follow-ups:**
  - Ownership changed directly in Microsoft 365, outside RENORYS, still arrives through the rolling verification (every 10 minutes, oldest first) or the site's Verify now. There is no change feed.
  - UAT's `IT-MyTestSite-CONF` enters the inventory on the first Refresh by one of its owners, or at the next daily listing.

### 2026-12-04 · UAT defect: access request text overflowed its table column

- **Root cause:** the shadcn `TableCell` sets `whitespace-nowrap`, and a `max-w-*` on a `<td>` is ignored by table layout. The approver's question was printed inside the Site or Team cell, so long text ran across the Access column. Long unbroken text widened the whole table.
- **Fix (UI only; shared components, so both themes):**
  - **My Access Requests** (`components/shared/access/find-access.tsx`):
    - Each row stays one compact line. Site, option and owner are truncated on an inner block span with a max width, and the full value is in `title`.
    - Under the row, a full-width details row (`colSpan`, `whitespace-normal`) holds:
      - **"Additional information requested"**, with the full question wrapped, who asked and when;
      - **"Reason for rejection"**;
      - failure text;
      - the full **Request history**, shown by a new **Details** button (`aria-expanded`).
    - Answer and Cancel request stay in the row.
  - **Answer dialog:**
    - shows the open question, and earlier questions and answers in a collapsible section;
    - has a labelled multiline "Your answer" field with a character count;
    - scrolls within 90vh.
  - All free text (questions, answers, reasons, justifications) uses `whitespace-pre-wrap break-words [overflow-wrap:anywhere]`, so line breaks are kept and unbroken strings wrap.
  - **Owner approval card:** the title and justification wrap, and the events list is replaced by a "Questions and answers" history showing every round.
  - **My Requests & Approvals** (`my-requests-page.tsx`): titles and subtitles are truncated within the cell, with `title`.
  - **Notification bell:** the title wraps, and the body keeps line breaks and is clamped to four lines (full text in `title`).
- **Approval comments:**
  - They are stored on the approval stage but not returned by `approval.view()`, so the UI cannot show them.
  - Exposing them would be a backend and privacy change, which this defect excluded. Left as a follow-up.
- **Rejected:**
  - `table-fixed` with column widths: it would squeeze the compact columns at high zoom.
  - Removing `whitespace-nowrap` from the shared `TableCell`: that would change every table in the product.
- **Tests:**
  - `e2e/tests/find-access.spec.ts`, per theme:
    - a 3-line question with 300 unbroken characters;
    - the row stays under 90px, and the question sits below it;
    - the table frame does not scroll sideways;
    - the answer dialog shows the question;
    - a second round shows the earlier answer;
    - Details shows "Answered".
  - An `afterEach` cancels the test user's open requests, so a failed run can't block the next one.

### 2026-12-04 · UAT findings: assign several roles at once; unassigned modules visible

- **Finding 2, root cause (configuration, not code):**
  - UAT was deployed with enforcement off, which is the default until an administrator switches it on and was the documented next step.
  - While enforcement is off, `entitlement_service.resolve` adds *baseline* user permissions for every licensed module to everyone (`rbac.baseline_grants`), the pre-Phase 7 behaviour.
  - Personal Home is used only when enforcement is on, and administration pages stay offered.
  - So `jp.krish@renit.co.uk`, holding only Workspace Governance User and Migration Requester (own scope, direct, no inherited roles), saw all six modules.
- **Verified before switching on:**
  - The same code, with enforcement simulated in memory, gives the user exactly `workspace` and `migration` with 10 permissions. `migration.execute`, `approve` and `configure` are refused, as are other modules, taxonomy management and identity.
  - The platform administrator keeps all six modules and 44 permissions.
  - Activation checks pass.
  - Break-glass was drilled earlier the same day.
- **Code changes:**
  - **Multiple role assignment (finding 1):**
    - `rbac_service.assign` is split into `_plan` (every existing rule, nothing saved) and `_apply`. `assign` is now `assign_many` with one item.
    - New `assign_many` and `preview_many`, exposed as `POST /identity/assignments/batch` and `/batch/preview`.
    - The batch is all-or-nothing at checking: a duplicate, a role chosen twice, or a role beyond the administrator's authority refuses the whole request.
    - Licence impact is computed per module across all chosen roles. People are a set, so a person counts once per module.
    - The preview also returns per-role refusal, approval need and "already held by", plus each chosen person's current roles.
    - The Assign Role dialog now offers a searchable role list with checkboxes, a scope per chosen role, and "Already held" / "Privileged" indicators.
  - **Taxonomy:** term editing is now shown only with `workspace.taxonomy.manage`, the permission the API checks. Before, the edit controls showed to anyone, though the API refused the edit.
  - **e2e:** new `personalised-access.spec.ts` (enforced, both themes, Home and navigation, direct API refusals, add and remove a role, administrator unaffected). `identity.spec.ts` drives the new dialog.
- **Rejected:**
  - Looping over the single-role endpoint from the browser: a later refusal would leave earlier roles applied, and licence impact would double-count.
  - Hiding modules in the UI while enforcement stays off: the API would still serve them.
- **Follow-ups:**
  - The user's Workspace Governance User assignment ends 2026-12-07 and Migration Requester ends 2026-12-11, as entered. After those dates the modules disappear by design.
  - `components/shared/restore-jobs.tsx` has two existing design-check findings (not touched).

### 2026-12-04 · UAT environment for Phases 1–7 (isolated Container Apps)

- **What:**
  - `deploy/uat/`: `Dockerfile.web`, `deploy-uat.sh` and `README.md` (configuration, deploy, rollback, teardown).
  - The script builds both images in the existing ACR from a clean `git archive` of a commit.
  - It runs them as two new Container Apps, `ca-renorys-uat-api` and `ca-renorys-uat-web`, in the existing environment `cae-polapi-perrm346wmhua`. The apps scale to zero.
  - The API uses a separate `renorys_uat` database on the existing Neon server.
- **Why:**
  - The user authorised a controlled UAT deployment, isolated from production.
  - Production's deploy workflows only run on `master`, and the Vercel project would have built the branch against production's settings. Building in Azure from the local commit needs no push, and no production pipeline or Vercel deployment runs.
- **Why a plain uvicorn Container App, not a second Function App:**
  - The Functions image binds a queue trigger to `api-migration-status`. A second reader would steal production's status events, the same failure as the 2026-09-27 stale-container incident.
  - The Functions image also runs timers.
  - Under uvicorn, the queue consumer starts only when the engine can receive, and UAT has no queue configured.
- **Left out of UAT on purpose:**
  - the queue, the Event Grid topic and the Azure Files migration accounts;
  - Microsoft 365 Archive;
  - the mail sender, so no email can reach business owners;
  - Foundry agent creation;
  - `ADMIN_TOKEN` and any acting-user override.
- **Rejected:**
  - A Vercel preview: it would use production's env, and it can't be configured without Vercel access in this session.
  - A Neon branch of production: UAT would be seeded with production data.
  - A new app registration: it would need fresh consent. One SPA redirect URI on the existing registration grants nothing.
- **FastAPI capped at `<0.142`** (`services/api/requirements.txt`):
  - The first UAT build resolved FastAPI 0.165.1, which fails every request in `fastapi/telemetry/_asgi.py`.
  - 0.141.1 is the tested version.
  - Production's image predates the break, but the next `master` build would hit it.
- **Follow-ups:**
  - Test users have no Microsoft 365 licences, and the tenant has no spare SharePoint or Teams seats. Opening a site after "access granted" needs a licence, which needs the owner's approval to buy.
  - Remove UAT with the README's teardown when testing ends.

### 2026-12-04 · Phase 7 (stage 2): Identity, Roles & Licensing UI, permission-driven controls, report

**What changed**

- **New page:**
  - Administration → **Identity, Roles & Licensing** (`components/shared/governance/identity-page.tsx`, `identity-parts.tsx`; client in `lib/api/identity.ts`), in both themes.
  - Sections: Overview, Users, Groups, Roles, Role Assignments, Licences & Consumption, Effective Permissions, Audit History.
  - It replaces "Licensing & Entitlements" in both navigations, keeping the page id `licensing`.
- **The page includes:**
  - a user details sheet with Explain Access;
  - a group sheet;
  - an assignment dialog with a live licence-impact preview and the approval requirement;
  - a custom role editor;
  - pending approvals, the eligibility policy, the migration report and directory refresh.
- **The Phase 1–6 licensing page is now `LicensingSections`,** embedded as Licences & Consumption, with an "Eligibility & Seats" tab. Its "Roles & Permissions" tab became "How Access Is Decided", describing the RBAC layers.
- **Permission-driven controls:**
  - `hooks/use-entitlements.ts` gains `can`, `canBeyondOwn` and `canTenantWide`, read from the new `permissions` and `scopes` on `/me/entitlements`.
  - The navigation shows Identity to holders of `platform.identity.view`.
  - File share migration requires tenant-wide `migration.execute`, in both themes; otherwise a clear message is shown.
  - Plan approval requires `migration.approve`, in both themes.
  - Approve is hidden on assignments you requested yourself.
- **Docs and evidence:**
  - Section 8 of `docs/design/licensing-operations.md`.
  - `docs/reports/identity-rbac-implementation-report.md`, with 28 screenshots in `docs/reports/identity-rbac/`.
  - The e2e spec `e2e/tests/identity.spec.ts`.

**Why**

Phase 7 asks for the enterprise administration experience on top of the stage 1 engine, with the UI following the same permissions the API enforces.

**Alternatives rejected**

- **A separate new navigation entry beside Licensing:** two places to manage access. One area with the licensing tabs embedded keeps one source.
- **Client-side paging of the directory:** it doesn't scale to large tenants. Paging stays on the server with keyset cursors.
- **Hiding the File Share card outright:** people wouldn't know why it's missing. It stays, and explains the role it needs.

**Follow-ups**

- Live CloudAventa verification.
- Delta directory sync.
- Release blockers as in the report.
### 2026-12-04 · Phase 7 (stage 1): enterprise RBAC engine, Entra directory index and identity API

**What changed**

- **Hierarchy:** commercial licence → licensed module → RBAC role → user or group assignment → resource scope → effective permissions. It extends the Phase 1–6 engine rather than replacing it: `entitlement_service.resolve` now builds the person's grants from role assignments, and modules, administrator modules and seats are derived from those grants.
- **New `app/domain/rbac.py`:**
  - a permission catalogue of 44 operations across six modules and the platform; privileged and reserved permissions are marked;
  - 27 built-in roles, version `2026.12.1`, protected and cloneable;
  - scopes: tenant, own, division, workspace, migration, archive job, storage, environment;
  - grant resolution where every grant keeps its own scope and source (direct, group, deployment, baseline);
  - Explain Access, layer by layer;
  - the legacy mapping.
- **New `app/services/rbac_service.py`:**
  - assign (justification, start and end, licence check, disabled and eligibility checks, duplicates);
  - delegation bounds (root, deployment or delegated, with scopes); two-person approval for high-privilege assignments from delegated administrators;
  - no self-assignment, directly or through a group you belong to;
  - custom roles: create, clone, edit with version compare-and-set, disable, delete only when unassigned, controlled reassignment;
  - eligibility policy for guests and service accounts;
  - licence-impact preview;
  - Phase 1–6 migration, idempotent, with the legacy API writing through.
- **Directory:**
  - new `app/domain/directory.py`, `app/store/directory.py` (in-memory and Postgres index, keyset pagination) and `app/services/directory_service.py` (sync from Graph `/users` and security `/groups`; demo directory locally);
  - migration `0024_identity_directory.py` adds directory columns and trigram and keyset indexes to `principals` and `entra_groups`.
- **Every module route** is mapped to a permission in `app/api/operation_permissions.py`. The module guard refuses unmapped routes and permissions the caller lacks. Resource checks across Workspace, Migration, Assessment, Archive and Blob, Copilot, Agents and Power Platform now use scoped permissions through `authz.permitted`, instead of the module-wide `module_admin`.
- **New `/identity` API (`app/api/routes/identity.py`):**
  - overview, users (search, filters, export), user details, groups, roles, assignments, approvals;
  - consumption, audit, the migration report, Explain.
- **Tests:**
  - new `tests/test_rbac.py` (39) and `tests/test_directory_pg.py` (Postgres parity, opt-in);
  - `tests/rbac_helpers.py` replaces `module_admin` mocks in seven existing test files with real role assignments.

**Why**

Phase 7 asks for enterprise RBAC under the commercial licence: least privilege per module and per resource, delegated administration, and separation of duties. Phase 1–6 customers keep exactly their access without recreating groups.

**Alternatives rejected**

- **Replacing the entitlement engine:** every Phase 1–6 guard, seat and break-glass rule would have needed re-proving. Grants feed the existing `Entitlement` instead.
- **Merging permissions across roles:** that breaks the "Finance engineer plus Technology reviewer" rule. Grants are never merged across scopes.
- **Letting custom roles carry platform administration:** that opens privilege escalation. The reserved permissions can't be put in custom roles, and only deployment administrators assign them.
- **Mapping legacy Copilot administrators to Copilot Governance Administrator:** that would silently widen their access. They map to Copilot Governance Reviewer (the same powers), with a note in the migration report.
- **Creating or editing Entra groups:** out of scope by instruction. Removing an assignment never touches the group.
- **A business-unit scope:** there's no such attribute in the tenant data; divisions are used.

**Fixes found while testing**

- A guard `Request` import inside the function made FastAPI treat it as a query parameter.
- The migration flag was keyed on `id(container)`, which can be reused. It now lives on the record store.
- Demo directory object ids are synthetic, so identity views resolve those people by UPN.
- The Postgres upsert used one parameter as both text and uuid (found by the parity test).

**Follow-ups**

- Web UI: Identity, Roles & Licensing, with permission-driven controls.
- Screenshots and the report.
- Live CloudAventa verification.
- Delta directory sync (full sync today).
### 2026-12-04 · Final consolidated implementation report (Phases 2–6)

**What changed**

- New `docs/reports/licensing-entitlements-implementation-report.md`, with 30 screenshots in `docs/reports/licensing-entitlements/`.
- Screenshots cover each licensed profile in both themes: platform administrator, owner, two module users, an unlicensed user, Archive without storage details, the Licensing page with seats held, and the Find & Request Access flow.
- It covers every point the request listed:
  - functionality by phase; owner and ordinary-user experience; the access workflow;
  - commercial licensing; security validation; test results; performance;
  - commits and changed files; migrations; deployment configuration; permissions;
  - limitations; known defects; recovery and rollback; release blockers.

**Why**

The user asked for one consolidated report to review before any push, merge, deployment or production enforcement.

**Alternatives rejected**

- Publishing the report to an external page: it describes the customer's tenant and identities, so it stays in the repository.

**Follow-ups (release blockers, from the report)**

- REN-IT production signing key and release.
- `RENORYS_LICENCE_MODE` defaults to `development`, so every customer deployment must set `commercial`.
- Seat policy commercial decisions.
- Live CloudAventa verification.
### 2026-12-04 · Phase 6: commercial licensing hardening, security regression

**What changed**

- **Seat allocation policy** (`app/services/licence_seats.py`, `entitlement_service`):
  - `seatPolicy` is either `report` (the default, unchanged behaviour: count and flag) or `enforce` (a person holds a seat from first use; when the seats are full, the module is refused with a "no seat available" message);
  - one record per module (`licence-seats`), changed only by compare-and-set; new `create` (insert-if-absent) on both record stores, so the first record can't be overwritten by a racing replica;
  - release paths:
    - at the person's next check, once no longer entitled (verified membership only, audited);
    - when the account is disabled;
    - **Reclaim seats** (refuses to run when any group couldn't be read in full);
    - an administrator frees one person's seat;
  - platform administrators take no seat.
  - New endpoints: `POST /entitlements/seats/reclaim` and `/seats/release`. `seatPolicy` and per-module `held` are returned on `/entitlements/licence`; `noSeat` on `/me/entitlements`.
  - Web: an "Enforce seat limits" switch and a Reclaim seats button on Tenant Licensing; seats shown as "N of M held".
- **Break-glass never bypasses commercial licensing:**
  - break-glass already granted only licensed, unexpired modules;
  - now seat limits also stay in force during break-glass (`Config.seats_enforced`), and the module guard still checks during break-glass when seats are enforced;
  - the banner says so.
- **Disabled accounts:**
  - `resolve` checks `accountEnabled`; a disabled account gets no module (platform administrators included) and its seats are freed;
  - the licence report reads `accountEnabled` on transitive members (no new permission: `User.Read.All` is already held) and excludes disabled accounts from consumption.
- **Docs** (`docs/design/licensing-operations.md`):
  - `GOVERNANCE_ADMINS` operating rules;
  - seat policy, and the commercial decisions still outstanding;
  - break-glass bounds; a recovery table;
  - the production signing key as a separate REN-IT release requirement (`TRUSTED_KEYS` is empty; never generate or store the private key in the customer app, tenant or repository);
  - live CloudAventa tests not yet run.
  - `config.py` now points to that runbook instead of a missing file.
- **Tests:**
  - `tests/test_licence_seats.py` (14): policy, last seat, concurrency (20 racing claims → 1), release on leaving, no release on failed checks, reclaim, admin separation, break-glass bounds, disabled accounts;
  - `tests/test_security_regression.py` (3): every plain GET of every module router is 403 without the module; licensing administration isn't reachable by module users; seats over HTTP;
  - `test_access_requests.py`: ID substitution on every access-request action.
- **e2e:** `create-workspace.spec.ts` had been stale since Section 10 / Phase 2a. The tenant dashboard is the platform administrator's Home, and Recent workspaces lists only the caller's own. Updated: the dashboard test signs in as the platform administrator; the create tests start from the Create workspace page as an ordinary requester (so segregation of duties still holds); the inventory check goes through the API.

**Why**

Phase 6 asks for:

- licence validation; group entitlements; seat quantities per an allocation policy;
- disabled users; cache invalidation;
- recovery that never bypasses commercial licensing;
- documentation of `GOVERNANCE_ADMINS`, recovery and the signing key;
- a security and performance regression.

**Alternatives rejected**

- Enforcing seats by default: that is a REN-IT commercial decision, so the default stays `report`.
- Counting seats from group membership at sign-in time (no stored holders): with more people entitled than seats, who gets in would change from request to request.
- A new table for seats: the record store with compare-and-set gives the same guarantee without a migration.

**Follow-ups**

- REN-IT decisions:
  - the default seat policy;
  - whether module administrators and platform administrators take seats;
  - the production key release.
- The live CloudAventa tests listed in the runbook, section 7.
- `diagnostics.spec.ts` needs a Postgres-backed API (it passes in CI, not against a local in-memory API).
### 2026-12-04 · Phase 5: module licensing, personalisation and resource authorisation across modules

**What changed**

- **Blob Archive (`/blob-archive/config` and the rest):**
  - `config` gives the storage accounts and the default account and container only to administrators (platform or Archive module administrators, `is_archive_admin`). Everyone else gets `destinationConfigured` and `isAdmin`.
  - Non-administrators always archive to the configured default destination, or get "not configured".
  - Job and file responses drop `account`, `container` and `blob` for non-administrators (`shown`). Audit details no longer name the account or container.
  - Archiving checks permission before touching SharePoint, and the library (drive) must belong to the site the caller was authorised for (`_drive_on_site`).
  - Module Archive administrators are treated the same as platform administrators in every check.
  - Web: the account and container fields show only to administrators; others see a note about the default destination.
- **File archive:** browse and reactivate check that the drive belongs to the workspace's site (`_own_drive`).
- **Migration:**
  - only module administrators decide migration plans;
  - destination owners no longer see the source location;
  - using a site as a migration source (create, library and item browsing) now needs owner or secondary owner of its workspace, or module administrator. It used to accept any role, but the app identity reads folders a member can't open.
- **Environments:** tenant-wide Power Platform access reviews, certifications and recertification are for Environment Governance administrators only, in the API and the menu. The "awaiting your approval" figure is 0 for people who can't decide.
- **Notifications** are filtered by the modules the caller is entitled to (`module_of`, `mine(modules=)`), and the unread count follows.
- **Tenant sync status** gives its last-run detail to administrators only.
- **Docs:** `docs/design/licensing-operations.md` section 6 (what a module licence lets someone do; residual risks; Microsoft limitations).
- **Tests:**
  - `TestStorageDetailsAreForAdministrators` (3);
  - `test_notifications_follow_module_entitlements`;
  - `tests/test_source_site_authz.py` (3);
  - the Power Platform governance route test now checks the 403.

**Why**

Phase 5 asks for licensing, personalisation and resource authorisation in every module, with the rule that a module licence never grants tenant-wide administration, and that `/blob-archive/config` and other responses expose no configuration or infrastructure details. A read-only audit of every module's routes found the gaps fixed here.

**Alternatives rejected**

- Hiding storage details only in the web: the API is the boundary.
- 404 instead of 403 everywhere: ids are random GUIDs. Changing every module's error contract wasn't worth the risk; it's recorded as a residual risk.

**Follow-ups (documented, not changed)**

- `/health` stays unauthenticated (it shows the auth mode, environment and version, no secrets).
- Agent owners and sponsors recertify their own agents: a policy choice for the customer.
- Migration loss reports show destination owners relative paths.
- `restore-jobs.tsx` has 2 pre-existing design-check warnings.
### 2026-12-04 · Phase 4: governance integration, central My Requests & Approvals

**What changed**

- **Access reviews see requested access:**
  - `access_request_service.granted_by_workspace` lists access added through Find & Request Access that still stands, by RENORYS workspace: person, group, levels, approvers, granted and expiry dates, justification;
  - `governance_service.access_reviews` adds the reason "N access requests granted since the last review", makes the review Due again when access was granted after the last sign-off, and returns `requestedAccess`;
  - the sign-off dialog lists the grants.
  - Certifications read live workspace membership (`useLiveSites`), so the same access appears there without change.
- **Central My Requests & Approvals** (`app/services/my_work_service.py`, `GET /me/requests`, `GET /me/approvals`, shared router):
  - reads each module's own requests through the functions its pages already use: workspace requests, access requests, enrolment requests, Power Platform environment requests and migrations;
  - lists only modules the caller is entitled to;
  - maps each module's statuses onto one vocabulary: Draft, Blocked, Awaiting Approval, More Information Requested, Approved, Provisioning, Completed, Failed, Rejected, Cancelled, Expired. Approved (decided), Provisioning (being made), Completed (verified) and Failed mean the same in every module, and the module's own word stays available.
  - Approvals include only what the person may decide by that module's own rule (`canDecide`, module administrator for environments, migrations and enrolment). Deciding still happens on the module's page.
  - One module failing never empties the list.
- **Web, both themes:** a "My Requests & Approvals" page under Home (tabs, counts, an Open/Decide button per row that goes to the module's page). Home's workspace "My requests" figure opens it.
- **Entra group authority checked, unchanged:**
  - `group_members.directory_group_refusal` already stops a workspace owner editing a shared Entra group they don't own;
  - Find & Request Access only ever adds people to the site's own SharePoint groups or its own Microsoft 365 group, never to a shared Entra group.
- **Tests:**
  - `tests/test_my_requests.py` (5): cross-module lists, owner-only approvals, no self-approval in the list, enrolment for administrators only, entitlement filtering under enforcement, access reviews with requested access and accountability trimming;
  - `e2e/tests/my-requests.spec.ts`.

**Why**

Phase 4 asks for:

- integration with Access Reviews and Certifications, reusing the existing engines with no duplicates;
- ownership that doesn't grant authority over shared Entra groups;
- central My Requests and My Approvals with consistent statuses.

**Alternatives rejected**

- A shared request table for every module: a migration of five stores for a read-only view. Aggregating at read time keeps each module's rules where they are.
- Deciding from the central page: it would duplicate five modules' decision dialogs and checks.

**Not changed, already covered by the existing engines for RENORYS workspaces:**

- Policy Violations, Unique Permissions (permission scans), nested Entra group explorer, SharePoint group management, Information Barriers, sensitivity labels, external sharing, PII/GDPR answers, lifecycle (archive, certification) and audit.
- Sites RENORYS doesn't manage are shown, verified and requestable, but not governed by those engines until enrolled. That is deliberate: specification 12.4 forbids auto-enrolment.

**Follow-ups**

- Turning an approved enrolment (`onboarding`) into a managed workspace (template, policies) is an administrator action still to be built.
- Policy Violations has no rule for access requests yet; for example, Failed for more than N days could become one.
### 2026-12-03 · Phase 3: Find & Request Access with owner approval and verified provisioning

**What changed**

- **Domain** (`app/domain/access_request.py`, new):
  - statuses Awaiting Approval, More Information Requested, Approved, Provisioning, Completed, Failed, Rejected, Cancelled and Expired, keeping the decision, the change and its verified outcome apart;
  - access options (`AccessOption`: Team membership, Microsoft 365 group membership, or a SharePoint group, with the levels SharePoint reports);
  - `is_requestable` leaves out anything owner-level, Limited Access and sharing-link groups;
  - durations, and a justification of 10–2000 characters;
  - one active request per person and site.
- **Approval engine reused** (`app/domain/approval.py`): `ApprovalStage.alternates` lets every live owner decide an owner stage, never the requester. It is backward compatible: older records load with none. Workspace requests are unchanged.
- **Options read live** (`app/providers/site_discovery.py`):
  - `access_options` reads the site's role assignments and each SharePoint group's members, and the Microsoft 365 group behind a Team or group site;
  - `options_from` folds groups holding the group's members or owners claim into the Microsoft 365 option, so they aren't offered twice;
  - a Team's other SharePoint groups appear as "SharePoint only" when `ACCESS_REQUEST_TEAMS_SHAREPOINT_ONLY` allows (default on);
  - the demo provider uses the same rules on the in-memory site groups, and remembers access it granted so a re-read shows it.
- **Service** (`app/services/access_request_service.py`, new):
  - search: at least 2 characters, against the inventory, security-trimmed. Deleted, archived, channel and excluded sites are left out. Sites labelled with `ACCESS_REQUEST_HIDDEN_SENSITIVITIES` (default "Strictly Confidential") are found only by people who already have access. No URL is returned for a site the person can't open.
  - submit:
    - re-reads the site live;
    - refuses existing access and duplicates;
    - routes to the workspace's primary and secondary owners, or the verified owners of a site RENORYS doesn't manage;
    - falls back to governance administrators when no owner is independent;
    - adds a governance stage for the configured types and hidden sensitivities.
  - decisions:
    - an owner's authority is re-read live before their decision counts;
    - approve may grant another eligible option;
    - reject needs a reason;
    - also ask for more information, respond, cancel and retry;
    - a per-request lock plus compare-and-set saves (`RecordRepository.save_if`, Postgres `update … where version`) stop double approval or provisioning across replicas.
  - provisioning:
    - re-validates the requester (account enabled, still entitled to Workspace Governance), the site (still active) and the option (still offered);
    - adds the person through the existing providers: workspace `access.grant`, Graph `add_group_member`, or SharePoint `site_groups.add`;
    - writes only when `GRAPH_ENABLED` is on;
    - is idempotent: an existing membership isn't added again;
    - reads the membership back, with short retries, before it is Completed. Otherwise the request is Failed with the reason, and the approver or an administrator can retry; after 5 attempts only an administrator can.
  - afterwards:
    - the inventory row is re-read and the person's cached groups dropped;
    - the requester is notified and everything audited;
    - access granted for a period is removed by the tenant sync when it ends (`expire_due`). Access the person already held is never removed.
- **Notifications:** six `access_*` kinds. Emails for decisions link to Approvals; the requester's link to Find & Request Access. Each step notifies once.
- **API** (`app/api/routes/access_requests.py`, Workspace module):
  - search, options, raise, mine, approvals, one request;
  - decision options;
  - approve, reject, more-info, respond, cancel, retry.
  - A request you're not part of is 404. The decider is always the signed-in caller.
- **Web, both themes:**
  - a new "Find & Request Access" page (`components/shared/access/find-access.tsx`): autocomplete combobox with keyboard support, the request form (options with their real levels, duration, requested-for, justification), and My access requests with answer and cancel;
  - an "Access requests" section on the existing Approvals page: approve (choose a group) / reject / ask for information, with Retry on failures;
  - a nav item in both themes (Workspace module);
  - notification bell routing.
- **Tests:**
  - `tests/test_access_requests.py` (18): routing, alternates, trimming, live options, the whole approve-and-verify flow, self-approval, uninvolved users, other-group approval, managed workspaces, more information, reject, cancel, Failed when writes are off then retried, disabled requester, lost ownership, compare-and-set, expiry, lists;
  - `e2e/tests/find-access.spec.ts` (3).

**Why**

The Phase 3 specification:

- autocomplete against the inventory, security-trimmed;
- owners decide;
- the real groups and levels, read dynamically;
- no self-approval or duplicates;
- revalidation before provisioning;
- verified membership before Completed;
- notifications, audit and expiry;
- idempotent, controlled retries.

**Alternatives rejected**

- A new approval engine: the workspace one already enforces segregation of duties and administrator override; it only needed alternates.
- Hard-coded "Members = Edit, Visitors = Read": levels are read from the site.
- Provisioning in the background with polling: inline with a short read-back is simpler at this scale, and the request records every step if it fails.
- A new table: requests are JSON records in `app_records`, with compare-and-set added.

**Follow-ups**

- Phase 4: show completed access requests in Access Reviews and Certifications (the grant is in the inventory and the request record; the review engines don't read them yet).
- The read-back can lag in a real tenant. Three tries over about 7 seconds, then Failed and retryable. A background re-check could make that automatic.
- Live test against CloudAventa needs `GRAPH_ENABLED` on and a test site. The phase 6 report records whether it was run.
### 2026-12-03 · Phase 2: My Workspaces on one central tenant inventory

**What changed**

- **One inventory for the tenant** (`app/domain/inventory.py`, `app/store/inventory.py`, migration `0023`, now finished from the 2026-11-22 stash):
  - one row per site collection, covering RENORYS-managed and discovered sites; standalone, group-connected, Teams, communication, classic and channel sites;
  - a Team and its site are one row (`team_id`);
  - lifecycle (active, archived, deleted), governance (managed, not-managed, onboarding, excluded) and permission status (verified, stale, unresolved, failed, with `permissions_verified_at`);
  - access stored as grants flattened to principal keys (`u:<upn>`, `g:<group id>`, `everyone`) with the real SharePoint permission level names;
  - `InMemoryInventory` (local, demo, tests) and `PgInventory` (one indexed query per page, keyset-paged on `(lower(name), site_id)`) behind one interface. `Container.inventory` uses the Postgres store whenever a database is available.
- **Discovery** (`app/providers/site_discovery.py`, `app/services/inventory_service.py`):
  - lists the tenant's sites (Graph `getAllSites`, falling back to `search=*`) once every 24 hours from the existing tenant sync, and merges RENORYS workspaces into the same rows;
  - re-reads the permissions of 300 sites per 10-minute run, oldest first: site collection admins, role assignments, each SharePoint group's members, and the Microsoft 365 group's owners and Team flag;
  - Scan now for Workspace Governance and platform administrators (`POST /inventory/scan`), plus `GET /inventory/status`;
  - live verification of one site (`POST /me/workspaces/sites/{id}/verify`).
  - It never runs at sign-in, on Home or on search. Locally and in the demo, it runs once on first use.
- **Effective role** (`effective`, `rank_of`):
  - the highest grant across site admin, Owners/Members/Visitors and other SharePoint groups, direct permissions, Microsoft 365 owners and members, and nested Entra groups;
  - nested groups are resolved on demand with Graph `transitiveMemberOf` (one paged call, cached for 5 minutes), never from a request parameter;
  - Limited Access alone is not access;
  - only built-in level names are ranked, and an unknown custom level never counts as more than read.
- **Authority is not access** (`inventory_service.authority`):
  - a RENORYS workspace is managed by its owners and secondary owners;
  - a site RENORYS doesn't manage, only by someone whose verified role is Owner;
  - an unresolved or failed permission read blocks management, with the reason shown;
  - enrolment re-reads Microsoft 365 before accepting.
- **API** (`app/api/routes/my_workspaces.py`, Workspace module):
  - `GET /me/workspaces` (views sites-owned, teams-owned, sites-access, teams-member, other-sites, favourites and all; filters for product, unique permissions, not scanned, division, sensitivity, governance and text; cursor paging, at most 100 a page);
  - `GET /me/workspaces/counts`;
  - site detail showing only the caller's own grants;
  - verify, favourite, and enrolment request;
  - administrators decide enrolment requests: no self-approval, approval moves the site to `onboarding`, and nothing on the site changes.
  - A site the person has no grant on returns 404.
- **Web, both themes:**
  - Manage Workspaces stays the one component. A source picker in its left pane switches between "RENORYS workspaces" (unchanged, the default) and the six views. The search and the All / Unique perms / Not scanned filters apply server-side in the views.
  - A RENORYS workspace opens in the existing workspace detail (tabs, group dialogs, unique permissions). Anything else opens a read-only site detail with:
    - your role and "Why you have access";
    - the "Not Managed by RENORYS" label;
    - verification status and last-verified time, with Verify now;
    - favourite and Request enrolment.
  - My Workspaces pages get a row of view links with counts.
  - Home's site and Team KPIs come from the inventory and open the matching view.
- **Tests:**
  - `tests/test_my_workspaces.py` (17);
  - `tests/test_inventory_pg.py`: Postgres and in-memory stores give identical answers across every view and filter; runs only with `INVENTORY_PG_URL`, against a local container;
  - `e2e/tests/my-workspaces.spec.ts` (2).
- **Benchmark:** `scripts/bench/inventory_pg_bench.py`, with 30,000 sites, 451,350 grants, 5,000 users and 2,000 groups:
  - typical person: 9–22 ms a page;
  - person in 400 groups: 16–57 ms;
  - search: 3–11 ms;
  - heaviest first page: 21 ms on the server (bitmap index scan on `site_grants_grantee`).

**Why**

- Section 12 requires one authoritative inventory for the tenant, no per-user inventories, effective roles from every access mechanism, and management that never follows from access alone.
- Section 11 requires server-side filtering, pagination, on-demand membership, entitlement-style caching and no tenant-wide work on sign-in.

**Alternatives rejected**

- A separate Manage Other Sites page, from the November design: the specification keeps Manage Workspaces as the primary component.
- A `user_group_closure` table maintained by a group delta sync: a tenant-wide job to build and run, where `transitiveMemberOf` per person is one call and is Entra's own answer to nesting. The table stays in `0023`, unused.
- Treating every member of the "Members" group as Contribute: levels are read, not assumed.
- Auto-enrolling discovered sites: forbidden by 12.4.

**Follow-ups**

- Discovery uses an in-process single flight. With more than one API replica, it needs the database lease from the design (`sync_runs_one_discovery`).
- Enrolment approval marks the site `onboarding`. Bringing it under a template's policies is an administrator action still to be built (Phase 4 governance integration).
- Discovery batch sizes are constants (24-hour listing, 300 a run); a Settings section can follow.
- Locally, every statement costs about 45 ms extra on a Windows-to-Docker loopback when `statement_cache_size=0` (TCP delayed ACK). That setting is required behind Neon's pooler, and the benchmark measures with and without it.
### 2026-12-03 · Section 10: shared API security, with Phase 2 badges and metrics scoped to the caller

**What changed**

- **New `app/api/authz.py`.** It holds the resource-level rules that every shared or module route now uses:
  - `is_platform_admin`, `may_view_workspace`, `may_manage_workspace`, `may_govern_workspace`;
  - `visible_workspace`: 404 when the person has no role in the workspace, whether or not it exists; 403 when management is needed and they aren't an owner;
  - `module_admin`: a platform administrator, or an administrator of that module through a licensing assignment;
  - `workspace_for_site`, `may_use_source_site`, `migration_access`, `require_platform_admin`.
- **Badges and metrics (section 10.1):**
  - new `GET /me/counters` (`home_service.counters`): Certifications, Policy Violations, Approvals and Access Reviews count only items the person may review, remediate or decide. Someone who owns nothing gets zeros, and someone without Workspace Governance gets `{}`. Platform administrators get tenant-wide counts.
  - Both themes' sidebars now read `/me/counters` (`hooks/use-counters.ts`). The classic theme's hard-coded badges (5, 2, 1, 3) are gone.
  - `/dashboard/metrics` is tenant-wide only for platform administrators. Anyone else gets their own scoped figures, or `[]` without Workspace Governance.
  - The browser no longer calls `/dashboard/metrics` for anyone but a platform administrator: everyone else gets the personalised Home (`/me/home`) whether or not enforcement is on. This reverses the Phase 2a choice of personalising only under enforcement, because section 10.1 forbids tenant-wide figures and unnecessary calls for ordinary users.
  - `/dashboard/pending-actions` and `/audit` are scoped:
    - pending actions: accountable workspaces, and decisions the person may make;
    - audit: the person's own actions, or events about their workspaces, requests, migrations or agents; never licensing events.
- **Workspaces and their resources (ID substitution):**
  - for anyone without a role, these return 404 instead of data: workspace get, access, groups, effective members, taxonomy tags, archive eligibility, DMS (including `get_item`), permission scan, favourite;
  - workspace lists, requests, migrations, permission scans, violations, access reviews, review history and archived blob files are trimmed to what the person is involved in;
  - site presence returns "unknown" for URLs outside the person's workspaces.
- **Administrator-only actions (403 for anyone else):**
  - platform administrators: scan-all (`POST /permission-scans`), `/governance/audit` and `/governance/settings`;
  - Workspace Governance administrators: term-store changes;
  - Migration administrators: file-share migrations and exception groups;
  - Environment Governance administrators: Power Platform approval decisions (others see an empty approvals queue);
  - Agent Governance administrators: AI-governance sources and Discover now;
  - Copilot Governance administrators: the Copilot governance pages and AI Foundry governance.
- **Migrations and assessments:**
  - creating a migration needs management of the destination, and either an administrator role or a role on the source site's workspace;
  - library and item browsing check the source the same way;
  - an assessment needs the workspace's owners, or a Migration administrator for a site RENORYS doesn't manage or a file share;
  - get, cancel, decide and the loss report return 404 without access, and requesters can't approve their own migration.
- **Agents:**
  - `GET /agents`, `/agents/{id}` and `/agents/{id}/activity` show only agents the person owns or created (404 otherwise), unless they administer agents;
  - the AI-governance registry, its findings and agent detail are trimmed to agents the person owns or sponsors.
- **Fail closed:** `app_settings_service.can_change` and `is_deployment_licensing_admin` no longer treat an empty `GOVERNANCE_ADMINS` as "everyone is an administrator".
- **Navigation (both themes, `canSeePage`):**
  - Audit and Settings are offered only to platform administrators;
  - Copilot Governance and AI Foundry Governance are offered only to platform or Copilot Governance administrators;
  - this holds whether or not enforcement is on, matching the API.
- **Tests:**
  - new `tests/test_api_authorisation.py` (11 tests: ID substitution, unknown and forbidden looking the same, administrator-only actions, assessments, agents, trimmed lists);
  - new `tests/test_shared_api_scope.py` (9 tests);
  - tests that encoded the old open behaviour now act as an administrator, or assert the refusal.

**Why**

- Section 10 forbids unrestricted access to shared endpoints, and requires enforcement on API methods and background operations, not only on menu routes.
- An audit of every route by a read-only subagent found tenant-wide reads and ID-substitution gaps that the module guard doesn't cover. The guard checks the module, not the resource.
- Returning 404 rather than 403 for resources the person can't see stops ID probing from revealing which workspaces, agents or migrations exist.

**Alternatives rejected**

- Filtering in the browser: an API call bypasses it.
- 403 for invisible resources: it confirms the resource exists.
- A per-route copy of each rule: one `authz` module keeps the rules consistent and testable.

**Behaviour changes to note before deploying**

- `GOVERNANCE_ADMINS` must be set in every deployment. Without it, nobody is a platform administrator, because the checks now fail closed.
- Ordinary users no longer list the tenant's workspaces; they find others through Find & Request Access (Phase 3).
- Copilot governance pages need a Copilot Governance administrator assignment or platform administration.

**Follow-ups**

- `GET /blob-archive/config` still answers any signed-in user; it returns configuration, not content. Low risk; revisit with the Archive module in Phase 5.
- Section 11's performance work and the central inventory follow in Phase 2 (My Workspaces).

### 2026-12-03 · Phase 2a: personalised Home built from the caller's entitlements

**What changed**

- **New `GET /api/v1/me/home`** (`app/api/routes/home.py`, `app/services/home_service.py`). It returns:
  - "My licensed services" (module and role);
  - one section per **entitled** module, with KPIs and a short list;
  - a combined "My approvals" list.
- **Module sections:**
  - **Workspace:** sites and teams owned, workspaces accessible, pending approvals the person can decide, their open requests, certifications due (within 30 days), access reviews due, and violations on owned workspaces.
  - **Migration:** their own jobs (active, completed, failed, with progress). Pending approvals count only for migration administrators.
  - **Archive:** eligible, archived, the person's own archive and restore requests.
  - **Copilot:** findings on content the person owns, plus a note that Microsoft Graph has no per-person list of Copilot notebooks or pages.
  - **Agents:** their agents, recertification due, registry findings.
  - **Environments:** their environments, apps and flows, DLP problems, and environment requests awaiting them.
- **Shared component** `components/shared/home/personal-home.tsx`, used by both themes' Home through `PersonalHomeOr`:
  - people whose entitlements are enforced (except platform administrators) get the personalised Home;
  - everyone else keeps the existing command-centre Home unchanged;
  - nothing renders until entitlements are known (`useEntitlementsState`), so the full Home never starts its module calls for someone who isn't entitled.

**Why**

- The specification calls for a Home driven by entitlements, with no calls to unlicensed module APIs and no irrelevant cards.
- Building the Home on the server, in one call, from the resolved entitlement means an unlicensed module's data is never read. A test proves the migration store isn't touched for a workspace-only user.

**Alternatives rejected**

- Having the browser call each module's existing endpoint and hide failures: that calls unlicensed APIs, makes six or more round trips, and moves the scoping into the browser.
- Personalising Home while enforcement is off: it would change every existing deployment's Home before regression testing.

**Resource-level scope applied now**

- Migration users see only their own jobs.
- Archive restores and requests are limited to those the person started.
- Violations are limited to owned workspaces.

**Follow-ups**

- The sidebar badges (Certifications, Policy Violations) still come from tenant-wide counters. Scope them in Phase 4 or 5.
- "Find & Request Access" and central My Requests and My Approvals arrive in Phase 3 and section 8; Home's "My requests" counts the person's open provisioning requests for now.
- The modern shell still calls `/dashboard/metrics` for everyone; review it with the shared-API security section.

### 2026-12-03 · RENORYS-TEST identities in CloudAventa for entitlement testing

**What changed**

- Created 9 dedicated `renorys.test.*` users and 9 `RENORYS-TEST-*` security groups in CloudAventa.
- Recorded every object id, purpose and membership in `docs/design/renorys-test-identities.md`, together with removal steps and results.

**Why**

- The user approved creating test identities.
- Dedicated users avoid changing any existing business user's access.

**Design choices**

- Users are disabled and unlicensed, with random passwords that were never stored, so they add no sign-in surface and cost nothing.
- Nesting (MultiModule-Users inside Workspace-Users and Migration-Users) and an overlap (test.all in two groups that both grant Workspace) cover the transitive and overlapping cases.

**Alternatives rejected**

- Reusing the existing demo users (aisha.rahman and others): they are the tenant's business demo identities, and the instruction was not to modify existing users' permissions.

**Follow-ups**

- To test sign-in as a test user, enable the account and reset its password, then disable it again.
- Remove all of these identities once licensing testing is finished.

### 2026-12-03 · Licensing Phase 1 additions: signed licences, commercial mode, licensing administrators, activation checks, break-glass

**What changed**

- **Signed licences** (`app/domain/licence_signing.py`, `scripts/renorys_licence.py`):
  - REN-IT issues an Ed25519-signed token bound to the customer's Entra tenant id;
  - RENORYS verifies it offline against `TRUSTED_KEYS` compiled into the code (empty until REN-IT generates its production key);
  - the CLI has `keygen`, `sign` and `show`.
- **Licence modes** (`RENORYS_LICENCE_MODE`):
  - `development` keeps the old unsigned settings, including the all-modules default, as a fallback;
  - any other value is commercial, where a missing or invalid signed licence licenses **nothing**.
  - The Licensing page shows the licence type, id, customer, fingerprint and any verification error.
- **Roles:**
  - new assignment role `licensing-administrator`, which carries no modules;
  - deployment licensing administrators (`RENORYS_LICENSING_ADMINS`, defaulting to `GOVERNANCE_ADMINS`) are the only ones who can grant, change or remove that role;
  - "Administrator" is now "Module administrator": only their modules' administration pages, never platform pages such as Audit and Settings, and not licensing (`hooks/use-entitlements.ts` `ADMIN_PAGES`);
  - `/me/entitlements` now reports `platformAdmin` and `breakGlass`.
- **Activation checks** (`GET /entitlements/activation-check`, also enforced by `PUT /entitlements/config`):
  - the licence is valid;
  - a usable module exists;
  - an enabled assignment grants a licensed module;
  - break-glass is off;
  - licensing administrators are configured;
  - the actor keeps access;
  - at least one deployment licensing administrator is an **active** Entra account (`accountEnabled`).
  - The page lists the problems and disables the switch until there are none.
- **Break-glass** (`RENORYS_ENTITLEMENTS_BREAK_GLASS`): an Azure-level setting that forces enforcement off without losing the stored setting. It writes a `break-glass` audit event once per process and shows a banner.
- **Runbook:** `docs/design/licensing-operations.md`.
- **Roles & Permissions tab:** lists the eight roles the specification names.

**Why**

- Deployment settings alone are not tamper-resistant: a customer administrator with Azure access could raise seats or add modules. A signature over the licence prevents that.
- Offline verification sends nothing to REN-IT.
- The activation checks stop an administrator from enforcing a configuration that locks everyone out.
- Break-glass gives an auditable way back that doesn't depend on RENORYS access.

**Alternatives rejected**

- An online licence server: sends tenant metadata to REN-IT, and becomes a runtime dependency.
- HMAC-signed licences: the verification secret would have to ship with the product.
- A break-glass switch inside RENORYS: useless if the people locked out are the ones who would use it.

**Follow-ups**

- REN-IT to generate the production signing key and add its public key to `TRUSTED_KEYS`.
- Switch customer deployments to `RENORYS_LICENCE_MODE=commercial` with a signed token.
- Enforcement stays off everywhere until security and regression testing is done.

### 2026-12-03 · Group-based licensing and module entitlements (Phase 1), behind an enforcement switch (off)

- **What:**
  - **Licence and entitlement model:** three layers.
    1. **Tenant licence:** set from the deployment settings `RENORYS_LICENSED_MODULES` (default `*`), `RENORYS_LICENCE_SEATS`, `RENORYS_LICENCE_EXPIRES` and `RENORYS_LICENCE_GRACE_DAYS`.
    2. **Module entitlements:** assignments of Entra groups to modules, as user or administrator, stored by the group's object id in `app_records` (kind `entitlement-assignment`).
    3. **Resource permissions:** each module's own existing checks.
  - **Code:**
    - `app/domain/entitlements.py` holds the rules;
    - `app/services/entitlement_service.py` handles storage, caching and audit;
    - `app/api/routes/entitlements.py` serves `/me/entitlements` and `/entitlements/*`;
    - `require_module` guards each module's routers in `app/main.py` (`ROUTER_MODULES`).
  - **Group membership:** read through Graph `checkMemberGroups`, which is transitive and takes 20 ids per call; it is `member_groups` on both access providers.
  - **Web app:**
    - `hooks/use-entitlements.ts` maps each page to its module and filters the menu in both themes;
    - `EntitlementGate` shows a "no services assigned" message or "not part of your services";
    - Administration → **Licensing & Entitlements** (`components/shared/governance/licensing-page.tsx`) has six tabs.
  - **Local testing:** the in-memory directory has demo licensing groups (`LICENSING_GROUPS` in `deps.py`), local only.
- **Why:**
  - **Backend authority:** enforcement is on the server, by module router, so hiding a menu is never the only control.
  - **Stable ids:** groups are kept by object id, so a rename changes nothing.
  - **Nested groups count:** `checkMemberGroups` is transitive, and it avoids the token group-overage problem.
- **Safety and rollout:**
  - **Off by default:** enforcement is off (`entitlement-config`). While it's off:
    - only the tenant licence applies, which defaults to every module;
    - no directory call is made;
    - the Administration menu isn't hidden;
    - so deploying changes nothing.
  - **Lock-out guard:** switching enforcement on with no assignments is refused.
  - **Fail closed:** a failed membership check denies access while enforced, and is retried after 15 s.
  - **Licensing administration:** limited to the configured `GOVERNANCE_ADMINS`. An administrator assignment never extends to licensing, so a module administrator can't widen their own access.
  - **Unlicensed modules:** customer administrators can't assign a module the licence doesn't include.
- **Alternatives rejected:**
  - **New tables:** the record store is enough, with no migration.
  - **Group claims in the token:** subject to overage, and stale until sign-in.
  - **Licensing in the UI:** customer administrators would be able to buy modules.
  - **Hiding menus only:** not enforcement.
  - **Administrator assignments administering licensing:** would allow privilege escalation.
- **Limitations and follow-ups:**
  - **Phases 2–6 are not built:**
    - personalised Home: a migration-only user still sees every product tile, and the workspace panels now return 403 for them;
    - My Workspaces filters, Find & Request Access, access-request approvals and provisioning, My Requests and My Approvals across modules;
    - module-level resource authorisation in Migration, Archive, Copilot, Agents and Environments.
  - **Router granularity:** the guard works per router. `restores` (site restores plus notifications), `governance`, `dashboard`, `home` and `catalog` remain shared.
  - **Licence integrity:** the licence is deployment configuration, not a signed key.
  - **Licensed Users report:** reads up to 5,000 members per group.
- **Site inventory:** the paused work was moved to `git stash` ("site-inventory WIP (paused 2026-11-22)").

### 2026-11-22 · Site inventory: design approved with conditions; migration 0023 drafted (uncommitted, paused)

- **What:**
  - **Design:** the site-inventory design now records the user's conditional approval in section 19 (`docs/design/site-discovery-inventory.md`).
  - **New migration (uncommitted):** `services/api/alembic/versions/0023_site_inventory.py`:
    - additive columns on the reused `principals`, `entra_groups` and `sync_runs`;
    - the `pg_trgm` extension;
    - the tables `inventory_sites`, `sp_groups`, `sp_group_members`, `site_grants`, `user_group_closure`, `discovery_checkpoints` and `site_scan_queue`;
    - a partial unique index that allows one running discovery job per tenant.
  - **Benchmark scripts:** `services/api/scripts/bench/` (a synthetic seed and the role-query benchmark).
- **Why:**
  - **D1:** a column-by-column check showed the dormant tables need only additive columns.
  - **D2:** nested membership is flattened at sync time. The closure stores grantee keys (`g:`, `m:`, `m:<oid>_o`), so the page query is a plain join, and it must be benchmarked before the UI is built.
  - **Freshness:** the default becomes a 7-day re-verification cycle (worst case about 8 days), replacing 1,000 sites a day (worst case 31 days at 30k sites and 51 days at 50k). Admins can re-verify a single site.
  - **D5:** Everyone counts only at site level, never through Limited Access or `SharingLinks` groups.
  - **D7:** hard limits from the start: a database lease, a cap on each slice, a kill switch and a latency guard. A Container Apps Job is the alternative, sized in vCPU-seconds because unit prices weren't readable.
  - **Also added:** retention rules, the visibility rule and a definition of "managed".
- **Alternatives rejected:**
  - storing a user × site table (D2);
  - prefix-only search (D8; `pg_trgm` is confirmed locally);
  - a separate worker from day one: it needs Azure changes, and the entry point makes it a later deployment change.
- **Found:**
  - `principals` isn't empty: `app/db/bootstrap.py` seeds demo users with CloudAventa UPNs. Discovery will adopt rows by UPN when the object id is missing.
  - Production runs on Azure Container Apps; `fly.toml` is a legacy path.
- **Follow-ups:**
  - finish the benchmark at 30k and 50k sites, then report the D2 gate;
  - a read-only check of `pg_trgm` on Neon and of Cost Management, each only with approval.

### 2026-11-22 · `b37d82d` (read-only "Not managed by RENORYS" list) withdrawn; enterprise site-inventory design proposed

- **What:** the local, unpushed commit `b37d82d` was removed from `master` (`git reset --keep ecbaae8`) and kept on branch `reference/b37d82d-other-sites-readonly`. `master` again equals production (`ecbaae8`).
- **Why it was withdrawn:**
  - it listed the tenant's sites live through Graph on every request, returned them all in one response, and was admin-only;
  - it wouldn't scale to 30–50k sites;
  - it isn't the agreed feature: per-user visibility, one central inventory, scheduled discovery and Scan Now, a separate Manage Other Sites page.
- **Proposal:** `docs/design/site-discovery-inventory.md`, awaiting the user's approval. Its main points:
  - reuse the dormant `principals`, `entra_groups`, `group_memberships` and `sync_runs` tables;
  - add the inventory, SharePoint groups, site grants, user-group closure, checkpoints and queue tables;
  - effective roles at query time from a materialised closure, with no user × site table;
  - a time-sliced job runner on the existing timer with a database lease;
  - Graph `sites/delta`, `groups/delta` and `users/delta`, audit-log hints, and rolling reconciliation;
  - no new permissions.
- **Not done:** no implementation. Decisions D1–D8 in the design wait for approval.

### 2026-11-21 · "Enhanced group view" run-time switch, for a staged rollout of the group-view changes

- **What:** a new admin setting, `enhancedGroupView`, sits in the existing run-time switches (`app_settings_service`, Settings page → Workspace requests; same store, same rule that only governance admins may change it, audited as "changed setting"). **Default off.**
  - **Off:**
    - group names in Manage Workspaces are plain text, as in production today, and groups open from the ⋯ menu or the Members button;
    - the group dialog has no Refresh or "retrieved at" row;
    - every group read goes to Microsoft 365 (`cached=False`).
  - **On:**
    - clickable names;
    - Refresh and the retrieval time;
    - display reads may reuse the 30 s view.
- **Not behind the switch:**
  - **Internals with the same results:** the faster parallel reads, the lighter access check, fresh reads for decisions, the timing log line and `Server-Timing`.
  - **Unique Permissions' group names:** they were already clickable before this work, and only their styling changed.
  - **"Show all" paging:** applies only above 200 rows.
  - Rolling these back means redeploying the previous version (no schema change).
- **How it is read:**
  - **API:** `enabled(container, key)` reads the setting at most every 15 s per process, and a change made through the API applies at once in that process.
  - **Web:** `useEnhancedGroupView()` reads `GET /governance/features` once a minute at most, shared by the page. It is false until known or if unreadable, so a failure leaves today's behaviour.
- **Why:** the user asked for a limited rollout or a flag so the new group view can be switched off independently. Deploying with the switch off changes nothing users see. An admin switches it on to validate against cloudaventa, and off again without a redeploy.
- **Rejected:**
  - **A build-time `NEXT_PUBLIC_…` flag:** every change needs a Vercel rebuild.
  - **An environment variable on the API only:** the web would need its own switch, and the two could disagree.
  - **Per-user rollout:** there is no targeting mechanism, and there is only one production governance admin.
  - **Keeping the old sequential read path behind the flag:** it duplicates code for no difference in results.
- **Follow-up:** once the full rollout is approved, change the default to on (or leave the stored setting on) and keep the switch as a kill switch.

### 2026-11-21 · Group names open the group dialog; faster, fresher group reads (branch `feature/group-navigation-perf`, local only)

- **What (navigation):** in Manage Workspaces → People and groups, every group name is now a button that opens the existing group dialog.
  - This covers SharePoint Owners, Members and Visitors, Entra security groups and Microsoft 365 groups.
  - Unique Permissions uses the same button, `components/shared/group-name-button.tsx`, in both themes.
  - It is keyboard-operable (native button, focus ring), has a pointer cursor and an accessible label: "View members of …" for SharePoint groups, "View owners and members of …" for Entra groups.
  - The ⋯ menu (modern theme) and the Members/Revoke buttons (classic theme) are unchanged. No new dialog.
- **Root cause of the delay (measured, not assumed):**
  - **Production timings** (Log Analytics `AppRequests`, last 30 days):
    - Entra group dialog: median 0.87 s, p90 1.8 s, max 2.4 s;
    - SharePoint group dialog: median 0.27 s;
    - add or remove a member: median 1.3 s.
  - **Microsoft's own latency is low:** replaying the same read-only Graph calls with the CLI user's token on the same group (`4fdc8e92…`) took 70–140 ms each, warm.
  - **The cause was RENORYS's call pattern:** about 8 Graph calls one after another for each open:
    - checking the group grants access read the whole workspace snapshot (M365 group owners, members, drive ID, library permissions);
    - then group info, then owners, then members, then the nested `$count`.
  - SharePoint groups: group info, then users, one after the other.
  - Production records no dependency telemetry, so the outliers (up to 2.4 s) can't be split further. They are most likely token acquisition or cold instances.
- **Changes (API):**
  - **Access check:** asks the latest scan first (RENORYS's own record). Only otherwise does it read the library's permissions (`grants_access`: drive ID, which is now kept, plus `root/permissions`), not the whole snapshot. Same answer, fewer calls; an outage now returns 503 instead of a misleading 404.
  - **Parallel reads:** the access check runs alongside the group read, and nothing read is returned unless the check passes. Group info, owners and members are read at once. A nested path's parent links are read at once. A SharePoint group's info and users are read at once.
  - **Display cache:** `group_view(cached=True)` reuses a group's info, owners and members for `GROUP_DISPLAY_CACHE_SECONDS` (default 30, 0 = off, max 300).
    - It lives in the provider, so it is per process and per tenant credential, and never mixes tenants.
    - Simultaneous display reads share one load.
    - Add and remove drop the view, and a read that started before the change is never cached (generation counter).
    - Failed owner lookups are not cached. At most 500 views are kept.
  - **Freshness for decisions:** access checks, add, remove and path verification always read now. The 60-second owner cache that fed the editing rule is gone. It closes the follow-up from the owners release (a removed owner could keep editing rights for up to a minute).
  - **Refresh:** `?refresh=true` on `GET /workspaces/{id}/groups/{ref}` and the agent-audience route reads now and replaces the cached view. Responses carry `retrievedAt`.
  - **Instrumentation:** `app/timing.py` records every Graph and SharePoint call and token fetch made during a group read. It logs one line per read (`Group read …: total=…ms graph=Nx/…ms token=… slowest=…`) and returns a `Server-Timing` header.
- **Changes (web):**
  - **Opening:** the dialog opens at once with a skeleton, as before, and shows "Retrieved from Microsoft 365 at hh:mm:ss".
  - **Refresh:** reads owners and members now. If it fails, the earlier data stays, with a notice that it is from the earlier read and may be out of date.
  - **Caching:** simultaneous opens share one request, and the session cache drops from 2 minutes to 60 s.
  - **Large lists:** show 200 rows, then "Show all N".
  - **Tab reset:** opening a different group now starts on Members. It used to keep the previous group's tab.
- **Measured before and after** (same service code, Graph and SharePoint doubles using the latencies measured on the tenant):

  | Case | Before | After |
  |---|---|---|
  | Entra group, cold (incl. token) | 1.02 s, 8 Graph calls | 0.51 s, 6 |
  | Entra group, reopened | 0.71 s, 7 | 0.16 s, 1 (access check only) |
  | Entra group, after the cache expires | 0.76 s, 8 | 0.22 s, 5 |
  | Refresh | — | 0.22 s, 5 |
  | Nested group | 0.84 s, 9 | 0.20 s, 6 |
  | SharePoint group | 0.23 s, 2 sequential | 0.13 s, 2 parallel |
  | From Unique Permissions (in the scan), cold | 1.03 s, 8 | 0.46 s, 4 |
  | Add a member | 1.50 s, 16 | 0.58 s, 12 |

  The "before" model matches production (0.9 s, 0.27 s and 1.3 s). Production "after" figures will come from the new log line once deployed.
- **Rejected or not done:**
  - **Separate owners and members requests:** the server now reads both at once, so a second request would only add a second access check and round trip.
  - **Caching the access check, or using cached membership for add/remove:** these are access decisions, and the spec forbids stale data there.
  - **Graph delta queries (`/groups/delta`):** they suit tenant-wide background sync, which RENORYS doesn't have. They would need per-tenant delta-token state and a sync service, and wouldn't make one on-demand dialog fresher than a direct read.
  - **Caching SharePoint groups:** their two calls now run in parallel (about 0.13 s), and the SharePoint-specific mechanism is unchanged.
- **Permissions:** none added; the same Graph and SharePoint calls (fewer of them).
- **Follow-ups:**
  - after deploying, compare the `Group read` log lines with the figures above;
  - the per-process cache means another instance may show a group up to 30 s old after a change made elsewhere (shown by "Retrieved at"; Refresh reads now);
  - Graph is eventually consistent, so even Refresh can briefly miss a change made seconds earlier in Entra;
  - a throttled read (429) still waits for Retry-After, capped at 30 s per retry.

### 2026-11-21 · Unique Permissions: Entra security group owners in the group dialog (branch `feature/group-owners`, local only)

- **What:** the group dialog now shows an Entra group's owners, so a site owner can contact them.
  - **Tabs:** Owners and Members. Members is the default and is exactly the dialog as it was.
  - **Owner details:** each owner shows name, email or UPN, a Contact (mailto) link, and a "You are an owner" badge.
  - **Notice:** "You do not own this security group…" when the viewer isn't an owner.
  - **When there are no owners, the reason is shown:**
    - no owners assigned;
    - owner information unavailable (on-premises-synced or Exchange-managed groups);
    - no permission to read owners;
    - Microsoft 365 didn't answer.
- **API:** `GET /workspaces/{id}/groups/{ref}` and the agent-audience equivalent gain `owners[]` (`id`, `displayName`, `kind`, `upn`, `email`, `isCaller`), `ownersStatus` and `callerIsOwner`. These are new fields only; SharePoint groups return `[]`, `null` and `false`.
- **Provider:** `GraphWorkspaceAccess.directory_group` already called `GET /groups/{id}/owners` for the editing rule. It now:
  - reads users and app owners with every page;
  - keeps successful reads for 60 s (`OWNER_CACHE_SECONDS`), so the dialog and a following add or remove don't ask Graph twice;
  - returns a status instead of raising on 401/403 or after the existing 429/5xx retries.
  - A failed owner read used to fail the whole dialog; now the members still show.
- **No new privilege:**
  - the editing rule still compares user UPNs only;
  - with owners unknown, nobody counts as an owner;
  - owning the SharePoint site still grants nothing over the group;
  - owner reads are GET-only and write no audit or scan records.
- **Permissions:** none added. The existing calls to `/groups/{id}/owners` run under the app's current Graph permissions (`Group.ReadWrite.All`, `Directory.Read.All`).
- **Rejected alternatives:**
  - **A separate owners endpoint:** a second round trip per dialog, and the owners are already fetched for the editing rule.
  - **Matching "you" in the browser:** the server knows the verified caller, so it sets `isCaller`.
  - **Caching failures:** a refusal is not kept, so a fixed permission shows at once.
- **Follow-ups:**
  - the 60-second cache means a removed owner may keep editing rights for up to a minute;
  - degraded states (forbidden, unavailable, not exposed) are verified with mocked Graph only, because local mode has no Graph credentials.

### 2026-11-03 · Demo mode switched off in production (real agent discovery)

- **What:** `AI_GOVERNANCE_DEMO=false` on `func-polapi-perrm346wmhua` (it was `true`).
- **Effect:** agent and Copilot governance pages show the cloudaventa tenant's real agents again, from Foundry, Copilot Studio, Entra agent identities and Microsoft 365 Copilot. The sample agents are hidden.
- **Why:** the user no longer needs demo data and wants real tenant sync.
- **Rollback:** set `AI_GOVERNANCE_DEMO=true`. Sample data was never written to the database, so switching back is clean.

### 2026-11-03 · Workspace approval released to production (cloudaventa tenant)

- **What:** `feature/workspace-approval` merged into `master` and pushed, which deploys:
  - the API through `deploy-service-container-api.yaml`, which applies migration 0022 automatically from the `DATABASE_URL` repository secret;
  - the web app through Vercel.
- **Why:** the user asked to deploy to production with the API connected to the cloudaventa tenant, and to hide the feature if the API has problems.
- **Validation before release:**
  - migration 0022 applied, rolled back to 0021 and re-applied on a throwaway local Postgres 16 container;
  - added 2 Postgres tests (approval stages round-trip; atomic transition); all 24 Postgres repository tests pass.
- **Known harness issue (not caused by this change):** with `DATABASE_URL` set, some API `TestClient` tests fail with "Event loop is closed". `master` fails identically (18 in the same files), and CI runs those tests without a database on purpose.
- **Fallback if the API misbehaves:**
  - roll back to the previous image;
  - turn the governance stage off with `GOVERNANCE_APPROVAL_TYPES=none`.

### 2026-10-29 · Production-ready workspace approval (SOC 2 Finding 01), branch `feature/workspace-approval`

- **What:** approval stages are fixed at submission and stored in a new `approval jsonb` column (migration 0022).
  - **Owner stage:** goes to the secondary owner. It falls to the primary owner, then to governance administrators, when the requester is that owner.
  - **Governance stage:** added for `GOVERNANCE_APPROVAL_TYPES`. The default is the four sensitive templates.
  - **Who may decide:** decisions come only from the server-validated caller (`current_caller`: UPN, `oid`, `tid`). They are checked server-side against the stage (`approval.may_decide`): requester excluded, one person per approval, governance administrators fail closed, admin override configurable.
  - **`decidedBy`:** refused with 400 when it differs from the caller. The frontend no longer sends it.
  - **Provisioning:** starts only when every stage is approved, through an atomic `requests.transition` compare-and-set (memory and Postgres).
  - **Audit:** verified identity (object id, tenant, verification source), stage, decision and request id; refused attempts are audited too.
  - **Notifications:** the designated approver or administrators by email; owners are informed.
  - **Approvals list:** scoped to involved people; administrators see all.
- **Why:** SOC 2 Finding 01. The approver came from the browser, and there was no approver authorisation.
- **Rejected alternatives:**
  - **Entra app roles for approvers:** these need tenant changes per customer. The configured admin list plus the per-request designated approver meets the requirement without them, and app roles remain a later option.
  - **A separate approvals table:** one JSON column on the existing row keeps the change additive and reversible.
  - **Requiring every admin to be a different person from the owner approver:** this is enforced per person across stages instead.
- **Follow-ups:**
  - scope `GET /requests` and `GET /requests/{id}`;
  - fix fail-closed `can_change` elsewhere (R-03);
  - a cross-replica decision lock if the API is ever scaled out.

### 2026-10-26 · Agent violations and recertification directly under Agents; fast lists

- **What:**
  - The "Agent Governance" group (Registry, Connected Platforms) is hidden in both themes.
  - Agent Policy Violations and Agent Recertification are top-level items under Agents.
  - Each violation has a **Fix** button, and each agent to recertify a **Recertify** button. Both open the agent's management view on its violations or recertify tab.
  - `/ai-governance/agents` and `/ai-governance/findings` read the stored registry with the 5-minute findings reuse (`refresh=False`). Discovery runs every 10 minutes and on Discover now.
- **Why:** the user saw these pages as empty (about 10 s loads) and wants agent fixes and recertification reached from the Agents area.
- **Rejected alternative:** linking to Manage Agents. It lists only agents created in RENORYS, while violations and recertification cover every platform's agents; the agent management view handles all of them.

### 2026-10-26 · Read-only agent findings reused for 5 minutes; Copilot violations point to the fix

- **Bug:** Copilot Governance Overview and Policy Violations looked empty.
  - Log Analytics showed both answering 200 after 10–12 s, so the page sat on its loading placeholder.
  - Locally, demo mode returned full data (50 licences; violations incl. CP-008/CP-009).
  - The cost was re-evaluating every agent's findings on each request (`with_findings`).
- **Fix:**
  - Read-only callers (`refresh=False`: Copilot pages, Policy Violations) reuse the last result for up to 5 minutes.
  - Discovery, governance changes and recertification clear it.
  - The registry pages still compute fresh.
- **Also:** each Copilot violation has a Fix button.
  - **Agent rows** open Agent Policy Violations.
  - **Site rows** open Access & Sharing.
  - **Licence rows** open licences.
  - **Others** open Usage & Audit.
- **Rejected alternative:** a timed background refresh. A cache cleared on write is simpler and always correct after a change.

### 2026-10-26 · Power Platform recertification and access review panel

- **What:**
  - Recertify & Renew rows now have a button (Recertify / Retire / Delete) that opens a review panel.
  - **Recertify mode** shows users and roles, apps, flows and data sources, each with Keep/Remove (Retire, Turn off, Block). It then certifies or revokes the environment.
  - **Access Reviews:** a Review button per environment opens the users-and-roles part.
  - **Starting decisions:** guests and anything unused for over 90 days start as Remove, and so do non-business data sources.
  - **After a decision:** the row shows "Certified today" or "Revoked today", with the number removed.
- **Sample data:** the details come from a deterministic generator keyed by the environment name, so the same environment always shows the same details. Decisions are kept on the page for the session only. The existing pages were already test data (`pp_governance.py`).
- **Why:** the user needs to demo environment recertification and access review; the pages had no action.
- **Frontend only:** no API restart before the demo.
- **Follow-up:** serve real users, roles, apps, flows and connectors from the Power Platform admin and Dataverse APIs, and persist decisions with an audit trail.

### 2026-10-26 · Workspace Policy Violations shows workspaces only; agents have their own

- **What:**
  - SharePoint & Teams Governance → Policy Violations hides the "AI agent" category.
  - Agents → "Agent Findings" is renamed **Agent Policy Violations** (nav in both themes, page title, AI & Platform link).
  - Copilot violations stay in Copilot Governance → Policy Violations.
- **Why:** the user wants workspace violations kept separate from agent and Copilot ones.
- **Frontend only:** no API restart before the demo. The API still returns agent rows on `/governance/violations` (decision of `4cd1f93`); removing them there is a later API change.

### 2026-10-26 · Administration → AI & Platform (read only)

- **What:** a new Administration page, `ai-platform-admin`, in both themes.
  - **Agent rules:** AG-001…015, KS-001/002, with area and severity.
  - **Copilot rules:** CP-001…009.
  - **Agent creation:** the platform options.
  - **Classification:** what audience and knowledge each classification allows.
  - **Recertification:** the rules that apply.
  - **Power Platform environments:** the defaults.
  - **Data policy:** RENORYS's connector groups.
  - **Live data:** connected platforms and the pricing used for agent cost.
- **Why:** the user asked for administration for Copilot and agents like the workspace pages, before a demo. A frontend-only change means no API restart.
- **Caveat:** the rule and policy contents mirror the API constants by hand. The editable version (rule switches, templates, approved models and tools) should serve them from the API instead.
- **Rejected alternative:** an editable page now. That needs API changes and a restart minutes before the demo.

### 2026-10-26 · AI governance demo mode (`AI_GOVERNANCE_DEMO`)

- **What:** one switch for demos.
  - **Agent discovery:** searches RENORYS's own agents plus seven sample agents (Microsoft 365 Copilot, Foundry, Copilot Studio, Entra). Their knowledge points at real RENORYS workspaces chosen by sensitivity, so the KS/AG rules fire on real classifications. They produce KS-001, KS-002, AG-013, AG-014, AG-008, AG-001, AG-007, AG-011 and AG-006.
  - **Stored agents:** agents from earlier tenant syncs are hidden while demo mode is on.
  - **Copilot Governance:** answered by the sample source.
  - **Unchanged:** Power Platform environment creation stays real.
- **Why:** the user has a demo within the hour and wants every option shown with data, with environment creation as the one live tenant flow.
- **Rejected alternative:** writing sample records into the production database. It's irreversible data mixed with real records; a switch is reversible.

### 2026-10-26 · Discover now runs in the background; catalogue details read 8 at a time

- **Bug:** Discover now showed "Could not reach the RENORYS API".
  - At 11:34 the run was cut off by a deploy restart.
  - Beyond that, discovery took 218 s, close to the 240-second request limit of Container Apps ingress. A dropped request has no CORS headers, so the browser reports it as unreachable.
- **Fix:**
  - `POST /ai-governance/sync` starts the run in the background (one at a time; a second request joins it) and returns at once.
  - `/ai-governance/sources` reports `running`; the button follows it and refreshes when the run ends.
  - Catalogue package details are fetched 8 at a time (`asyncio.Semaphore`) instead of one after another (about 360 Graph calls).
- **Rejected alternative:** raising the timeout. The ingress limit is fixed, and the run would still grow with the catalogue.

### 2026-10-26 · Copilot Governance and Policy Violations no longer wait minutes for the agent registry

- **Bug:** Copilot Governance pages took 100–234 s (Log Analytics, `AppRequests`), so the browser gave up and the pages were empty.
  - **Cause 1:** since `fa66902`, each page reads the agent registry (agent exposure, CP-008/CP-009). That read could start a full discovery when the registry was over 30 minutes old.
  - **Cause 2:** the read itself listed every workspace and fetched each governance record once **per agent**. There are about 365 agents, mostly Microsoft 365 catalogue packages.
- **Fix:**
  - `all_agents`/`with_findings` take `refresh`. Copilot Governance and the main Policy Violations read with `refresh=False`; discovery runs on the timer, on Discover now and from the registry pages.
  - The workspace index is built once per read.
  - Governance records come from one query (`records.by_id`, added to the memory and Postgres repositories).
- **Rejected alternative:** caching pages for a few minutes. It hides fresh changes and leaves the per-agent cost in place.

### 2026-10-26 · RENORYS data policies classify Copilot Studio's built-in connectors

- **Bug:** agents in "copilot renorys" hit a data policy conflict. Under Business data only the default group is Blocked, which blocked Copilot Studio's built-in ("virtual") connectors, including its channels and SharePoint knowledge.
- **Fix:** `policy_body()` uses the virtual connector ids from `Governance/v1/connectors/metadata/virtual`.
  - **Business:** SharePoint/OneDrive knowledge, document knowledge, the Teams + M365 and SharePoint channels, Direct Line, the Copilot Studio and Work IQ SharePoint MCP connectors.
  - **Blocked:** anonymous chat, Facebook, WhatsApp, skills, HTTP.
  - **Public-website knowledge:** Blocked under Business only; non-business under Standard.
- **Applied live** to "RENORYS - copilot renorys" (PATCH). The groups were read back.
- **Rejected alternative:** making the Business-only default Non-business. Copilot Studio's connectors would then sit in a different group from SharePoint, which is still a conflict.

### 2026-10-26 · "Copilot Studio" in "Where should it run?" (governed record)

- **What:** a new platform `copilot-studio`. RENORYS keeps the governed record (rules, audience, recertification) and shows it as a Copilot Studio agent in the registry; nothing is created in Microsoft. The "not created in Microsoft" notice now covers both record-only platforms.
- **Why:** the user asked for the option without implementing real creation, which isn't needed for the demo.

### 2026-10-26 · Copilot Studio discovery includes RENORYS-created environments

- **What:** `CopilotStudioSource` searches `COPILOT_STUDIO_ENVIRONMENTS` plus every active RENORYS-created environment with a Dataverse URL, deduplicated. Billing comes from the environment record.
  - An environment that refuses access, or can't be reached, is skipped and named in the source health; it no longer stops the others.
- **Why:** RENORYS's app creates these environments, so it's already their System Administrator (verified in "copilot renorys"). Adding each one to a setting by hand would be needless.
- **Rejected alternative:** appending to `COPILOT_STUDIO_ENVIRONMENTS` on every creation. It's an Azure setting change and restart per environment.

### 2026-10-26 · Environments deleted in Power Platform are noticed

- **What:** when an active, real environment is read and Power Platform reports it missing (404 or `Deleted`), RENORYS marks it Failed ("Deleted in Power Platform. Remove it here…") and audits `pp.environment.deleted`. It can then be cleared with Remove failed.
- **Why:** "Demo Environment for studio" still showed Active after the user deleted it in the admin centre.
- **Cost:** one admin-API read per active real environment per list.
- **Rejected alternative:** a scheduled reconcile. More machinery; the list read is where the user looks.

### 2026-10-26 · Remove failed environment requests

- **What:**
  - `POST /power-platform/environments/remove-failed` and `DELETE /power-platform/environments/{id}` remove **failed** requests only.
  - The requester can remove their own; a governance administrator can remove anyone's.
  - Each removal is audited (`pp.environment.removed`, with the failure reason).
  - My Environments shows "Remove failed (n)", and a failed environment's sheet has "Remove this request".
- **Why:** the user's list filled with failed attempts (capacity and licensing). A failed request was never created in Power Platform, so only the RENORYS record goes; nothing in the tenant changes.
- **Rejected alternatives:**
  - Deleting the database records directly: a production data write outside the app, with no audit.
  - Allowing removal of active environments: that would hide real tenant resources.

### 2026-10-26 · Trial environment type

- **What:** Create Environment offers **Trial**:
  - Power Platform SKU `Trial`;
  - Dataverse always included (switch locked on);
  - no approval;
  - 30 days, extendable once.
- **Why:** the tenant's Power Platform entitlement is trial-only, so Sandbox and Production fail the database capacity check ("Trial licenses are limited to being able to only create Trial environments"). Trial needs no capacity and hosts Copilot Studio.
- **Unverified live:** whether Microsoft lets an app (service principal) create a Trial environment.
- **Rejected alternative:** turning a Sandbox request into Trial silently. The 30-day expiry must be the requester's choice.

### 2026-10-26 · Macro-region provisioning (POWER_PLATFORM_MACRO_REGION)

- **What:** creating "Demo2" failed: "macroRegion must be specified for this request". Microsoft is moving tenants to macro-region provisioning (MC1444064). New environments then name a macro region geography (e.g. Europe & UK) instead of a datacenter location.
  - New setting `POWER_PLATFORM_MACRO_REGION`. When it is set, RENORYS sends a top-level `macroRegion` instead of `location` (they are mutually exclusive).
  - Without it, the refusal explains what to set.
- **Probing:** a deliberately invalid value (rejected at validation, so nothing is created) confirmed that BAP 2021-04-01 accepts a top-level `macroRegion` (`InvalidMacroRegion`) and rejects it under `properties`.
- **Still unknown:** the accepted value strings. Microsoft doesn't publish them, and guessing a valid one would create an environment. They will be read from the admin centre's own request.
- **Also:** the create result now shows "Environment wasn't created" (red) when the status is Failed. Before, it said "Environment is being created".

### 2026-10-26 · Developer removed from the Create environment form

- **What:** the form offers Sandbox and Production only. The API still refuses Developer when Power Platform is connected.
- **Why:** the user saw Developer still offered after `2d83a79`, which had only changed its hint and the default.
- **Rejected alternative:** keeping Developer with a warning. It invites a choice that can't work.

### 2026-10-26 · RENORYS no longer creates Developer environments for real

- **What:** when Power Platform is connected, a Developer request is rejected (422) with an explanation. The form now defaults to Sandbox, and its Developer hint says to create one at make.powerapps.com. Simulated mode is unchanged.
- **Why:** Microsoft makes a Developer environment's creator its owner, and Dataverse can only be provisioned for a user owner. "Demo Environment for studio" was created by the app, and Add Dataverse failed even from the admin centre: `MissingUserDetails` for the app's service principal. So an app-created Developer environment can never host Copilot Studio.
- **Rejected alternatives:**
  - Creating Developer environments on the user's behalf (OBO, delegated Power Platform scope): more consent and work, for a one-person environment.
  - Silently creating a Sandbox instead: it changes what the user asked for.

### 2026-10-26 · No security group on Developer environments

- **What:** Power Platform refuses a security group on Developer (and Default) environments: `CannotSetSecurityGroupIdForEnvironmentType`.
  - The create form now rejects the combination, with a message suggesting Sandbox.
  - The admin provider refuses it before calling Microsoft.
- **Why:** found while limiting "Demo Environment for studio" to the user's group.
- **Rejected alternative:** silently dropping the group. The user would believe the environment was restricted when it isn't.

### 2026-10-26 · One data policy per environment, found by its scope

- **Bug:** after the v1 fix, Power Platform held **three** identical "RENORYS – Demo Environment for studio" policies, created within 20 ms of each other.
  - Several parallel reads of the environment list each retried the policy.
  - The name lookup couldn't stop them, and the en dash read back as U+FFFD (possibly only `az` decoding on Windows).
- **Fix:**
  - Retries and first-time application are serialised per environment with an in-process lock. Inside the lock, the record is re-read, and nothing is done if a policy is already recorded.
  - The existing policy is found by its scope: a RENORYS policy covering only this environment, not by name.
  - New policy names use an ASCII hyphen.
- **Rejected alternative:** a database lease. It's more machinery than one Function App instance needs. The lookup by scope is the second line of defence across instances.

### 2026-10-26 · Power Platform: data policy via the v1 API; security group resolved and Dataverse added

- **Data policy bug:** RENORYS posted the flat policy (`displayName`, `connectorGroups`, …) to `PowerPlatform.Governance/v2/policies`. That endpoint expects a different shape: "Could not find member 'displayName' on object of type 'DlpPolicyDefinitionV2'".
  - **Fix:** now uses `v1/policies?api-version=2018-01-01`, which takes that shape (the one the Power Platform admin PowerShell `New-DlpPolicy` sends).
  - **Not verified live:** the tenant has no data policies to compare against. The first real creation will confirm it.
- **Environments that missed their policy** ("Environment ready, but the data policy wasn't applied") are retried the next time they are read. On success, the error clears and the action is audited.
- **Security group bug:** the "Demo Environment for studio" environment was created without its Entra group.
  - **Cause 1:** Power Platform applies a group only through the environment's Dataverse database, and Dataverse was off.
  - **Cause 2:** the form takes a group *name*, but Microsoft needs the object id.
  - **Fix:** a group name is resolved through Graph (security-enabled groups only; zero or several matches are refused before anything is created), and choosing a group adds Dataverse. The form shows the Dataverse switch on and locked when a group is entered.
- **Rejected alternatives:**
  - Refusing a group without Dataverse: more friction, for the same outcome the user wanted.
  - Keeping v2 and reshaping the body: its schema isn't documented.

### 2026-10-26 · Sites exposed through widely shared agents count as overshared; CP-009

- **What:** Copilot Governance treats a site as open widely when an agent shared with the whole organisation uses it as knowledge. For a Strictly Confidential site, any agent shared beyond its owners counts.
  - Such sites count in "Overshared sites", appear in the oversharing list (audience "Knowledge for <agent> (…)"), and raise CP-001 (sensitive, High) or CP-002 (unlabelled, Medium).
  - New CP-009 on the Copilot violations page: a Confidential or Strictly Confidential agent shared org-wide or sending data out (AG-013), or with knowledge above its classification (KS-002).
  - Agent rows now carry their finding's severity.
  - The overview's open/high violation counts include the agent rows, so they agree with the violations page.
- **Why:** the user pointed out that an org-wide agent grounded on a Strictly Confidential workspace opens that content to everyone, even though SharePoint itself isn't overshared.
- **Rejected alternatives:**
  - Writing agent exposure into the sync snapshot: the agent registry already holds it, and reading it live keeps it current.
  - Counting hidden (RCD) sites: they stay excluded, as before.

### 2026-10-26 · RENORYS-created Foundry agents keep their RENORYS knowledge and audience; KS-002

- **Bug:** a Foundry agent created through RENORYS was listed from Foundry's view only (RENORYS skips its own record to avoid duplicates). Foundry has no knowledge of the SharePoint sources, the approved audience ("Organisation") or the classification chosen in RENORYS, so KS-001 couldn't fire for "next demo agent foundry".
- **Fix:**
  - Foundry discovery records the `renorys_agent_id` from the agent's metadata (written by `FoundryPublisher`).
  - `_link_renorys_foundry` merges RENORYS's knowledge sources, audience (unioned with the project's role holders), owners and classification into the discovered agent.
- **KS-002** (High, blocks a clean sign-off): knowledge more sensitive than the agent's classification (Internal < Confidential < Strictly Confidential; External Limited ranks with Internal). For example, an Internal agent with a Strictly Confidential source.

### 2026-10-26 · Strictly Confidential in Copilot and agents: wider-audience risk, CP-008, tolerant knowledge linking

- **Copilot oversharing:** a Strictly Confidential site is High (CP-001) when **any** outside route exists: Everyone, guests, or SharePoint sharing 1, 2 **or 3 (existing guests only)**. Other labels keep the 1/2 threshold.
- **CP-008** on Copilot Policy Violations: an agent grounded on Strictly Confidential content beyond its source audience, from the registry's KS-001. The same finding is listed in Agent Findings and the main Policy Violations.
- **Knowledge linking** (`agent_registry_service._link_workspaces`): matched by the site name in the URL ignoring case and punctuation (so `/sites/FA-AssetManagementDemo-SCONF` matches the workspace's `/sites/faassetmanagementdemosconf`), or by a knowledge label equal to the workspace's governed or friendly name.
  - The user's "Finance Deal Calculation assitance" (an internal agent with Strictly Confidential knowledge) raised no KS-001: exact URL matching failed to link the source, so its sensitivity was never seen.
  - Linking runs at read time, so no re-discovery is needed.
- **Licence names:** Microsoft SKU codes are shown in words ("Microsoft 365 Copilot Business").
- **Copilot Studio connection:** read-only check. The tenant has only the default environment, with no Dataverse, so there are no Copilot Studio agents to connect yet.

### 2026-10-26 · Apply workspace policy; internal workspaces created with sharing off; agent violations in Policy Violations; labelled sample data in Copilot Governance

- **Apply workspace policy** (`POST /copilot/sites/apply-policy`; workspace owners or governance admins): for an internal-only RENORYS workspace, sets SharePoint `SharingCapability` 0 through the new `SharePointSiteSharing.restrict`, confirmed by reading it back. The action is audited and the snapshot updated. It's a button on mismatched rows (Access & Sharing) and on CP-007 violations.
- **New internal workspaces** (`external_sharing` Disabled): sharing is restricted inside the existing "Binding retention and audit policies" step (`runner` → `GraphProvisioner.restrict_sharing`). It never fails provisioning; a refusal is noted, and CP-007 then flags the site. Rejected: adding a new visible step to every workspace type.
- **Agent violations on Policy Violations:** `governance_service.violations` adds the agent registry's findings for organisation agents (AG-001 … AG-015, KS-001) as rows with category "AI agent". **Open** goes to Agent Findings. Microsoft and partner agents are excluded.
- **Sample data** (user request: "add some dummy data in Copilot governance if not able to fetch live data"): `SampledCopilotGovernance` fills a section from the demo source **only when that section's source isn't live** (Notebooks always). Every such section is listed in `sampleSections` and shown as "Sample data, not from your tenant: …". **Violations are never sampled.**

### 2026-10-26 · Copilot oversharing uses RENORYS's own truth; exact sharing levels; CP-007 policy mismatch

- **Labels:** names now come from RENORYS's own `sensitivity_labels` table (the labels it applies), merged over the Graph list. The Graph list can fail without `InformationProtectionPolicy.Read.All`. When SharePoint's label still can't be named, the **RENORYS workspace classification** is shown and used for risk.
- **Sharing:** "External sharing on" is replaced by SharePoint's exact level:
  - 0 only people in the organisation;
  - 1 new and existing guests;
  - 2 Anyone links, new and existing guests;
  - 3 existing guests only.

  The value is accurate: internal workspaces keep the tenant default, because RENORYS only sets sharing on External Collaboration sites.
- **CP-007** (High when sensitive, else Medium): the RENORYS workspace policy is "no external sharing", but SharePoint allows guests. Shown on Policy Violations, with a "Workspace policy: no external sharing" badge on Access & Sharing.
- **Follow-up offered:** an "Apply workspace policy" action that sets SharePoint sharing to match, through the existing site-sharing provider.

### 2026-10-25 · Azure OpenAI without a key (Entra sign-in as the app)

- **Why:** the AI Document Generator fell back to the demo engine ("free-form editing needs Azure OpenAI configured"), and the only path needed an API key in app settings.
- **What** (`app/providers/ai_engine.py`):
  - When `AZURE_OPENAI_ENDPOINT` and `AZURE_OPENAI_DEPLOYMENT` are set **without** a key, the engine signs in to Azure OpenAI as the API's app registration (`https://cognitiveservices.azure.com/.default`) and sends `Authorization: Bearer` instead of `api-key`.
  - A key still takes precedence if one is set.
  - A sign-in failure becomes an `AiEngineError`, not a 500.
  - +5 tests.
- **Needs:** the "Cognitive Services OpenAI User" role for the app on `polaris-aoai-newmy3smxp6lk` (endpoint `https://polaris-aoai-newmy3smxp6lk.openai.azure.com/`, deployment `polaris-agent-gpt`).
- **Rejected:** copying the resource key into app settings (a secret to handle and rotate).

### 2026-10-25 · Copilot oversharing accuracy, label names, DLP evidence (CP-006), and KS-001

- **Bug:** every site showed "External sharing on" and labels showed only "Labelled".
  - The bulk `GetSitePropertiesFromSharePointByFilters` doesn't report each site's own `SharingCapability` reliably, so sites are now listed in bulk and **each site's own properties are read** (`GetSitePropertiesByUrl`, up to 400, 8 at a time). That's the same call `site_sharing` uses to confirm what it set, parsed with its `_capability`.
  - **Label names** now come from Microsoft (`security/informationProtection/sensitivityLabels`, beta then v1.0, `SensitivityLabels.Read.All`), merged over RENORYS's own label map. Unknown ids show "Unknown label".
- **DLP evidence:** a second asynchronous Purview audit query (`operationFilters: ["DlpRuleMatch"]`, 7 days).
  - Kept: time, user, workload, policy and rule names, sensitive-information *types*, blocked or matched. **Never the matched values.**
  - Data protection shows the matches and blocked counts, and a matches table.
  - **CP-006** "DLP policy matched sensitive information (GDPR / PII)" is raised per match: High when blocked, Medium otherwise.
  - Policy settings still can't be read by apps, so the page says so.
- **KS-001** (agent registry, High, blocks a clean sign-off): a Strictly Confidential workspace used as an agent's knowledge while the agent is available beyond its owners.
- **Rejected:** reading DLP policy settings through Security & Compliance PowerShell for now (needs Exchange.ManageAsApp, a Compliance role and PowerShell in the container; offered as a later option).

### 2026-10-25 · Agent 365 catalogue: owners, origin, pending requests, identity link

- **Owners:** a catalogue `ownerId` (organisation agents) is resolved to a UPN through Graph `users/{id}` (`User.Read.All`, already held), cached per sync.
- **Origin:** from `type` and the publisher: Microsoft, Partner or Organisation. **Only the organisation's own agents can be Unmanaged (AG-015)**; Microsoft and partner agents are governed by the catalogue's own settings. The registry defaults to "Our organisation's agents", with views for pending approvals and for everything.
- **Pending approval:** a `requestStatus` other than none, approved, completed or rejected is shown as "Pending approval in Microsoft", with a view filter.
- **Identity:** `agentIdentityId` becomes the agent's `identity_id`. The Entra agent-identity source skips identities already shown with their catalogue agent, so they aren't listed twice.
- **Verification:** the distinct values of `type`, `platform`, `requestStatus`, `requestType`, `availableTo` and `elementTypes` are logged (counts only, no names) to confirm the mapping against the live tenant.

### 2026-10-25 · Agent 365 catalogue as a registry source; unmanaged agents (AG-015)

- **Source:** `M365CopilotSource` reads `GET /v1.0/copilot/admin/catalog/packages` and each package's details, as the app (`CopilotPackages.Read.All`).
  - Only agent packages are kept (by `elementTypes` when present).
  - Audience comes from `availableTo` and `allowedUsersAndGroups`; blocked means disabled; the manifest id becomes `external_id`.
  - The licence error is reported as requires-licence, and a 403 as needs-permission.
  - Fields are read defensively, because the API's documentation is thin. A one-line summary (count and field names, no content) is logged to Application Insights to confirm the live shape.
- **Linking:**
  - Catalogue agents whose manifest id matches a RENORYS-published Copilot agent (`ms_app_id`) take its owners and classification. RENORYS then stops listing that agent itself when the catalogue is connected, so there are no duplicates.
  - Other catalogue agents are **unmanaged** until they get a RENORYS governance record, which raises **AG-015** (Medium).
- **UI:** an Unmanaged badge, an "Unmanaged only" filter and a summary count in Agent Registry.
- **Rejected:** auto-approving discovered agents (the brief: discovered without RENORYS registration is Unmanaged).

### 2026-10-25 · Copilot Governance live from the tenant

- **Sync** (`app/services/copilot_sync.py`): one snapshot (`copilot.snapshot`), refreshed at most hourly by the tenant sync, or by `POST /copilot/sync` (governance admins). Each part records live, error, not-connected or pending, and why:
  - **licences:** `subscribedSkus` and users holding a Copilot SKU (`LicenseAssignment.Read.All`, `User.Read.All`);
  - **usage:** `getMicrosoft365CopilotUsageUserDetail` and `UserCountTrend`, D30 (`Reports.Read.All`). Concealed report names are detected (hex UPNs); then only counts are used and per-user rules are skipped;
  - **sites:** SharePoint admin `GetSitePropertiesFromSharePointByFilters` (sharing, label, `RestrictContentOrgWideSearch`, owner), joined with RENORYS permission scans (Everyone grants, guests). OneDrive and redirect sites are excluded; capped at 2,000;
  - **audit:** Purview `CopilotInteraction` via `security/auditLog/queries` (`AuditLogsQuery.Read.All`), 7 days, asynchronous (started on one sync, collected on the next). Only time, user, app, resources (name, site, label) and the jailbreak flag are kept; **no prompt or response text**.
- **Pages** (`app/providers/copilot_live.py`): the same shapes as before. Unexposed figures are `null` and shown as "Unavailable", never 0. Every page carries `availability` per source.
  - Copilot Notebooks, DLP-for-Copilot and Copilot retention are **unsupported** (no app-readable API), shown honestly with Purview links.
- **Rules:**
  - CP-001 (High): a sensitive site that's overshared and visible to Copilot;
  - CP-002 (Medium): an unlabelled site open widely;
  - CP-003 (Medium): Strictly Confidential content surfaced (audit);
  - CP-004 (High): a jailbreak attempt;
  - CP-005 (Low): a licence unused for 30 days, or on a disabled account.
- **Action:** "Hide from Copilot" / "Show to Copilot" (`POST /copilot/sites/visibility`, governance admins): PATCHes `RestrictContentOrgWideSearch` through the SharePoint admin API, reads it back to confirm, audits, and updates the snapshot.
- **Security:** the Copilot routes require a signed-in user (also now enforced router-wide).
- **Rejected:**
  - keeping demo figures alongside live ones;
  - estimating notebook counts or DLP state;
  - storing prompt text.

### 2026-10-25 · Security fix: every API router requires a signed-in user

- **Found** while adding the Copilot routes: 35 routes never asked who was calling, so `AUTH_MODE=required` didn't cover them. Examples: `/audit`, `/users`, `/directory/principals`, `/migrations`, `/permission-scans`, `/requests`, `/governance/audit`, `/copilot/*`, `/catalog/*`. The live `/api/v1/audit` answered 200 without a token.
- **Fix:** `current_user_upn` is now a router-level dependency for every API router in `main.py`. With `required`, every route needs a valid Entra token; `/health` and the separately token-protected `/admin` routes are unchanged.
- **Test:** `tests/test_auth_everywhere.py` checks those routes return 401 with only the header under `required`, and that `/health` stays open.
- **Rejected:** adding the dependency route by route, which is what let these through.

### 2026-10-23 · Create Agent creates real agents: Microsoft 365 Copilot (declarative) and Microsoft Foundry

- **What:** Create Agent has "Where should it run?": Microsoft 365 Copilot (default), Microsoft Foundry, or RENORYS only. It also has an Instructions field.
  - **Microsoft 365 Copilot** (`CopilotPublisher`):
    - RENORYS builds a Teams app package: manifest 1.19, a declarative agent (v1.3) with instructions plus the RENORYS governance rules, `OneDriveAndSharePoint` items from the agent's SharePoint knowledge, `WebSearch`, `CodeInterpreter` for "generate", conversation starters, and generated RENORYS icons.
    - It publishes the package to the org catalogue **as the signed-in user**: the API exchanges their token on their behalf for Graph `AppCatalog.ReadWrite.All`.
    - SharePoint is read as whoever uses the agent.
  - **Foundry** (`FoundryPublisher`): an agent in `FOUNDRY_PROJECT_ENDPOINT` on `FOUNDRY_MODEL` (gpt-4.1-mini), created as the app (Azure AI Developer). Its metadata carries the RENORYS id, owners, classification and division.
  - If Microsoft refuses, the agent is kept as a **draft with the reason**; publishing the draft retries for real.
  - Deleting removes it from Microsoft too: from the catalogue on behalf of the user, or from Foundry.
- **Registry:**
  - Published Copilot agents appear as platform Microsoft 365 Copilot, billing "included". There's no discovery source for them without Agent 365, so RENORYS's own record is the source.
  - RENORYS-created Foundry agents come back through Foundry discovery, with owners and classification from their metadata, so they aren't listed twice.
- **Rejected:**
  - publishing as the app (Graph's catalogue publish doesn't support application permissions, and it shouldn't bypass who's accountable);
  - writing Copilot Studio agents straight into Dataverse (see the earlier decision).
- **Follow-ups:**
  - restricting a Copilot agent's audience: Microsoft has no API, so it's done in the admin centre's Integrated apps;
  - Copilot Studio creation from a template;
  - Foundry knowledge (vector stores or SharePoint connection) beyond instructions.

### 2026-10-23 · Real Power Platform environments with DLP; agent cost per month (licence share and pay-as-you-go)

- **Environments** (`app/providers/power_platform_admin.py`, `power_platform_service`):
  - When a request is created (or, for Production, approved), RENORYS asks the Power Platform admin (BAP) API, as the registered management app, to build the environment: Dataverse, UK or EU, GBP, optional security group.
  - It reads progress until the environment is ready, then applies a **RENORYS data policy scoped to that environment only**:
    - business connectors (Microsoft 365, Dataverse, Azure OpenAI) are grouped as Business;
    - consumer and data-egress connectors (Dropbox, Gmail, X, Box, Google Drive, Twilio, Slack) are blocked;
    - under "Business data only", everything else is blocked too.
  - A refusal (e.g. no capacity) or a failed build ends as status **Failed** with the reason.
  - Without the admin connection, the old simulated behaviour is kept.
  - Records gain `ms_environment_id`, `dlp_policy_id`, `provisioning_error` and `billing`. The UI shows them, links to the admin centre, and hides the "simulated" notice when connected.
- **Cost** (`app/domain/agent_cost.py`): each agent's month is split into **licence** (covered by Copilot licences or prepaid Copilot Credit packs) and **metered** (pay-as-you-go via an Azure billing policy, and every Foundry agent). It always comes with its `basis` and an `estimated` flag:
  - Foundry: tokens per agent, summed from runs, × model price per million tokens.
  - Copilot Studio: conversations from Dataverse transcripts × messages per conversation × credits per message × the pay-as-you-go or prepaid credit price.
  - Microsoft 365 Copilot agents: included for licensed users; the unlicensed share is metered.
  - No usage gives no number, never a guessed 0.
  - Prices are editable by governance admins (`GET/PUT /ai-governance/pricing`); the defaults are list prices in GBP, labelled as such.
  - UI: a Cost (month) column, a "Pay-as-you-go this month" summary figure, a Cost tab per agent, and a Pricing card on Connected Platforms.
- **Rejected:**
  - showing Microsoft list prices as fact. They are editable and labelled; Microsoft's invoice is final.
  - estimating Foundry cost from deployment-level metrics, which aren't per agent.
- **Not built yet:**
  - creating agents in Microsoft 365 Copilot (declarative), Foundry and Copilot Studio from RENORYS;
  - creating Copilot Studio agents. There's no supported create API; the template-solution approach is planned. The user's request to "create one Copilot Studio agent for me" was answered with the reason.

### 2026-10-23 · `/me` uses the verified sign-in; `AUTH_MODE=required`

- **Why:** before requiring tokens, every route was checked for direct reads of `X-Polaris-User`. `GET /me` (the profile in the sidebar) read the header itself, so with tokens required it would still have shown whatever name a caller sent.
- **What:**
  - `deps.signed_in_upn` uses the same rules as `current_user_upn` (token first; the header only when not `required`), but returns None, not the demo user, when nobody is signed in. `/me` uses it.
  - Production then switches to `AUTH_MODE=required`.
- **Checked:** no server-side caller of the API relies on the header. Tenant sync and timers call services in-process. E2E runs its own API in `header` mode. Scripts in `services/api/scripts` are manual tools for local or header-mode APIs.
- **Rollback:** set `AUTH_MODE=optional` on the Function App.

### 2026-10-23 · Phase 1b: agent registry, findings AG-001 to AG-014, agent recertification with group drill-down

- **Why:** the user asked for Phase 1b: govern AI agents like workspaces, including drilling into audience groups and adding or removing people during recertification. There is no Agent 365 licence (see the decision of the same date).
- **Model:** `app/domain/agent_registry.py` gives one `RegistryAgent` for every platform. It records:
  - the source id, kept so the agent stays traceable to its platform;
  - owners, audience (users, groups, everyone, owners only), knowledge, tools;
  - whether it reads data as the user or as itself, and its identity's privileges.

  RENORYS's own `Governance` overlay (sponsor, owners, classification, approved audience and tools, review interval, expiry, exceptions) survives re-discovery.
- **Rules AG-001 to AG-014:** implemented with severities, remedies and a "blocks clean sign-off" flag.
  - AG-004 and AG-005 use the existing permission scans and workspace sensitivity and guests, for SharePoint knowledge linked to RENORYS workspaces.
  - AG-014 flags agents that read SharePoint with their own identity while shared beyond their owners.
- **Sources** (`app/providers/agent_sources.py`): each returns agents plus health, and never invented data.
  - RENORYS agents.
  - Foundry: Azure Resource Manager for projects and their role assignments (the audience), plus the project agent API. Needs `FOUNDRY_SUBSCRIPTIONS`, Reader, and Azure AI User.
  - Entra agent identities (Graph beta).
  - Copilot Studio via Dataverse `bots` (`COPILOT_STUDIO_ENVIRONMENTS` plus an application user).
  - Microsoft 365 Copilot catalogue: reported as "requires Agent 365". The live tenant answered 403 "Customer must be licensed for Agent 365".
  - Demo agents locally.
- **Service** (`app/services/agent_registry_service.py`):
  - sync, run on the tenant-sync timer and on demand, and refreshed when older than 30 minutes;
  - governance updates (governance admins, owners or sponsor);
  - audience group detail, effective members, add and remove, reusing `container.access`. The path is verified from a group in the agent's audience; groups are editable by their Entra owners or governance admins; dynamic, synced and mail-enabled groups are refused with the reason;
  - recertification with the same outcomes as workspace reviews. Clean outcomes are refused while blocking findings remain.
- **API:** `/ai-governance/*`; agent ids are URL-encoded and matched as `:path`.
- **UI** (`components/shared/ai/agent-governance.tsx`, both themes): Agent Registry, agent detail (Overview, Users & groups, Data & tools, Governance, Findings, Recertification), Agent Findings, Agent Recertification and Connected Platforms. Agent Governance appears in the navigation.
  - `GroupMembersDialog` gained an optional `api` prop. The workspace behaviour is the default, unchanged.
- **Rejected:**
  - the Graph Copilot catalogue (Agent 365-gated);
  - letting an agent's owner edit any group in its audience, since a group can reach far more than the agent. They must be the group's Entra owner or a governance admin, as with workspaces.
- **Follow-ups (approvals needed):**
  - Foundry: set `FOUNDRY_SUBSCRIPTIONS`, and grant Reader on the subscription and Azure AI User on the project.
  - Entra agent identities: `AgentIdentity.Read.All` or `Application.Read.All`.
  - Copilot Studio: an environment URL and an application user, once the first agent exists.
  - Teams org catalogue: optional `AppCatalog.Read.All`.

### 2026-10-23 · Phase 1a: Entra access tokens verified by the API

- **Why:** the API took the caller's identity from `X-Polaris-User`, a header anyone can set. The AI governance and Secure Notebook work (per-user source checks, Information Barriers) can't be trusted without a verified identity.
- **API:**
  - `app/auth.py` verifies Entra access tokens: RS256 signature against the tenant's published keys (cached, re-fetched on an unknown key id), issuer (v1 or v2), tenant, audience, expiry and not-before (5 minutes' leeway), and the `access_as_user` delegated scope. App-only tokens are refused as users.
  - `deps.current_user_upn` uses the token's UPN whenever one is sent. An invalid token gets a 401 whenever a tenant and audience are configured.
  - `AUTH_MODE` (`header` default, `optional`, `required`) decides what happens without a token.
  - `AUTH_AUDIENCES` defaults to the API app's client id and `api://<client id>`.
  - `/health` reports `authMode`.
- **Web:**
  - `msal-config.ts` adds `NEXT_PUBLIC_POLARIS_API_SCOPE`, consented at sign-in.
  - `auth-provider.tsx` registers a token getter (silent, with a redirect only when Entra requires one) when the MSAL instance is created. Children's effects run first, so their first calls already carry a token.
  - `client.ts authHeaders()` adds `Authorization: Bearer …` (plus the old header during the switch-over) to every call, including the three raw downloads (AI draft export, assessment CSV, DMS file).
- **Rejected:**
  - PyJWT or MSAL for Python: a new dependency for a few standard steps over `cryptography`, which is already installed.
  - Switching straight to `required`: production would lock everyone out until the web app sends tokens. Switching via `optional` avoids that.
- **Follow-ups:**
  - Tenant: expose `access_as_user` on the API app registration and pre-authorise the web app (awaiting approval).
  - Set `NEXT_PUBLIC_POLARIS_API_SCOPE` and `AUTH_MODE=optional`, then `required`.
  - Later: on-behalf-of for per-user Microsoft 365 reads (Phase 2).

### 2026-10-23 · No Agent 365 licence: RENORYS replicates its governance features

- **Decision (user):** Agent 365 won't be bought. Phase 4 becomes the "RENORYS Agent Registry and Control", built on licensed sources only:
  - the Graph Copilot agent catalogue;
  - Power Platform / Dataverse for Copilot Studio;
  - Foundry via Azure Resource Manager;
  - Entra service principals;
  - Purview audit;
  - Defender;
  - RENORYS's own records.
- **Full parity planned:** registry, requests and approvals, ownership and sponsors, management rules, policies (AG-001 to AG-014), audience recertification with group drill-down, permission analysis.
- **Partial:** block and allow (through existing Copilot, Power Platform and Azure controls, or a deep link), tool and MCP registry, observability for Microsoft-built agents (usage reports and audit only).
- **Not possible without Agent 365:** shown as "Requires Agent 365", never estimated:
  - per-agent tokens, latency and cost for Microsoft-built agents;
  - agent instances and AI teammates;
  - agent licence assignment;
  - native Agent 365 security signals (replaced by Defender and Entra ID Protection).
- **Rejected:** calling Agent 365-gated APIs without a licence (breaches Microsoft's terms and the brief).

### 2026-10-19 · "Coming soon" removed from SharePoint On-Premises migration

- **What:**
  - The SharePoint On-Premises card on New Migration (Modern and Classic) shows no "Coming soon" badge; Modern shows the same arrow as the other cards.
  - The page it opens no longer shows "Status: Coming soon". It still explains that the RENORYS On-Premises Connector is required.
- **Why:** the user asked for the badge to be removed.
- **Unchanged:** On-Premises migration itself, which still needs the connector.

### 2026-10-18 · Global search removed; "Test data:" notices hidden; demo seed renamed to CloudAventa

- **Global search:** the box in both top bars (Modern and Classic) is removed. The user said it didn't work; it was never wired to anything.
- **"Test data:" notices:** the shared `Frame` (`components/shared/ai/copilot-governance.tsx`) no longer draws its yellow "Test data: …" block. That covers Copilot governance, AI Foundry governance and Power Platform governance. The API still sends `note`; it just isn't shown.
- **contoso in code:**
  - No `@contoso.com` remained in the repository.
  - The demo seed (`app/store/seed.py` site URLs, `agents_service` demo knowledge sources) and the example addresses in error messages (site browser, assessment, blob archive) now use `cloudaventa.sharepoint.com`.
  - Kept: `contoso.sharepoint.com` where it is the "SHAREPOINT_HOST not configured" placeholder (`config.py` default, `presence.py`, `deps.py`, `exchange_labels.py`), along with infra defaults and tests. Changing those would break unconfigured-host detection, and the e2e expectation that follows the default.
- **contoso in production data (not done):**
  - Live data still has `@contoso.com` in 25 migration jobs (`requestedBy`, with `contoso.sharepoint.com` source URLs) and in the seeded demo agents (owners, `createdBy`, knowledge sources).
  - A startup cleanup that rewrote every text, text[] and jsonb column was drafted, then dropped before release. Auto mode blocked the work, and it is a broad, hard-to-reverse production database change, which needs the user's explicit approval first.

### 2026-10-18 · CORS: allow renorys.com and renorys.renit.co.uk

- **What:** `DEFAULT_ORIGIN_REGEX` (`services/api/app/cors.py`) now also allows, over HTTPS:
  - `renorys.com` and any of its subdomains;
  - `renorys.renit.co.uk`, plus `renorys-*.renit.co.uk` aliases, matching how `polaris*.renit.co.uk` works. These are not allowed on vercel.app.
- **Why:** user requests to allow the renorys.com domain and a renorys subdomain on renit.co.uk.
- **Kept strict:**
  - anchored at both ends;
  - no `http://`;
  - no ports;
  - no lookalike or suffixed hosts.
- **Rejected:** listing each origin in `CORS_ORIGINS` by hand.
- **Note:** an Azure `CORS_ORIGIN_REGEX` app setting, if set, overrides this default.

### 2026-10-15 · RENORYS Blob Archive: SharePoint files to Azure Blob storage, with rehydration stubs

- **Why:** the user asked for the "Coming soon" Blob Archive card to work:
  - connect to a site URL and list its document libraries;
  - choose a file or folder path, plus a storage account and container;
  - archive the content;
  - leave a small stub in the original location, so users can rehydrate a file when they need it.
- **Flow per file** (`services/api/app/services/blob_archive_service.py`), ordered so a failure never loses the file:
  1. Stream the file from Graph into a block blob at `{host}/{site path}/{library}/{folder}/{name}`. Metadata records the source site, library, path, item id, last modified, and who archived it.
  2. Check the blob's size against the file's size.
  3. Upload a `<name>.url` stub next to the file. SharePoint opens `.url` files as links, and this one points to `APP_URL/?view=blob-rehydrate&file=<id>`.
  4. Only then delete the original, into the site recycle bin ("replace" mode). "Keep" mode leaves the original next to its stub.
- **Rehydrate:** streams the blob back into the original folder (Graph upload session above 4 MiB) and removes the stub; the blob is kept. It refuses if a new file with that name has appeared in the folder.
- **Who may:**
  - archive: governance administrators, or the owners of the workspace whose site it is;
  - rehydrate: also the workspace's members, and whoever archived the file.
- **Storage auth:** the API's existing app registration, with a token for `https://storage.azure.com/` (`_TokenCache` now takes a scope). It needs the **Storage Blob Data Contributor** role on each storage account; a 403 says exactly that. The container is created if it's missing.
- **Settings:**
  - `BLOB_ARCHIVE_ACCOUNTS` (optional allow-list; the first is the default);
  - `BLOB_ARCHIVE_CONTAINER` (suggested container, default `sharepoint-archive`).
- **Availability:**
  - Live when Graph writes are on (`GRAPH_ENABLED`); in memory with no credentials (local demo); off in between.
  - Jobs and files are JSON records (`blob-archive-job`, `blob-archive-file`). No schema change.
- **UI** (`components/shared/blob-archive.tsx`, used by both themes' Archive & Restore):
  - The form has Connect, a library dropdown, a path input with a folder picker, the account and container, an access tier (Cool by default; Hot or Cold), and the replace/keep choice.
  - Job progress shows while it runs.
  - "Restore files" lists the archived files with Rehydrate.
  - `?view=blob-rehydrate` is the page a stub's link opens.
- **Rejected:**
  - Archive access tier: rehydrating would take hours. Hot, Cool and Cold are instant.
  - A storage account key or SAS in settings: it's a secret to rotate; RBAC on the app registration is narrower.
  - Deleting before the size check, or before the stub exists.
  - One stub for a whole folder: a stub per file keeps the folder browsable and each file restorable on its own.
- **Follow-ups:**
  - Grant the role on the chosen storage account (user action).
  - Bulk rehydrate of a folder.
  - Blob archive totals in reporting.

### 2026-10-15 · No clean sign-off while guests remain; violations shown on Manage Workspace

- **Why:** the user could sign off access to FA-FAConfitest-SCONF as "No changes needed" although it had a guest, and the violation didn't show on the Manage Workspace screen.
- **Sign-off** (`governance_service.sign_off_block`, `complete_review`):
  - While the workspace has a POL-001 violation (Strictly Confidential with external sharing or guests) or a GUEST violation (guests on an internal-only site), "No changes needed" and "Access removed" are refused, with the reason.
  - The reason: remove the access and scan again, or choose Changes requested / Escalated, which stay allowed.
  - The check reads the workspace's full scan with `get()`.
  - Access Reviews items carry `signOffBlock`; the dialog shows it and disables those two options.
- **Manage Workspace** (Modern and Classic):
  - `GET /governance/violations?workspaceId=` is new.
  - `components/shared/governance/workspace-violations.tsx` shows the workspace's open violations (control gaps excepted, which have their own dialog): rule, detail and "what to do", with Open Policy Violations.
  - The status pill reads "Policy Violation" when any of them is High.
- **Demo data:**
  - GA-ProjectOrion-SCONF's demo scan includes the guest file scope, so POL-001 shows without a tenant.
  - Demo "Fabrikam" names are now "Harbourside" (the demo guest, content-inventory folders); the user asked for no Fabrikam/Contoso/Northwind.
- **Rejected:** blocking every sign-off; a reviewer must still be able to record "Changes requested" or "Escalated" for exactly this situation.

### 2026-10-15 · Policy switches are real for POL-001 to POL-004

- **Why:** the user switched off the deal-code policy (POL-002), but the deal-code check still blocked, and the switch came back on. The Policies page switches only changed the page's own state; the policy engine never saw them.
- **What:**
  - `domain/policy.py`: `SWITCHABLE_POLICIES` maps catalogue codes to engine rules:
    - POL-001 → `sconf-internal-only`;
    - POL-002 → `deal-code`;
    - POL-003 → `two-owners`;
    - POL-004 → `guest-domains`.
  - `evaluate(req, disabled_rules)` keeps a switched-off rule in the checklist, passed, with "Switched off by an administrator".
  - `plan_request` and the policy-check route use them. With `deal-code` off, a deal code is optional and only a well-formed one is kept, because the workspace record's `deal_code_shape` check refuses any other.
  - Stored with the run-time settings (`app_records` kind `app-settings`, `disabledPolicies`).
  - `GET /governance/policies` and `PUT /governance/policies/{code}`: governance admins when `GOVERNANCE_ADMINS` is set, otherwise anyone signed in; audited ("changed policy").
  - `/catalog/workspace-types` reports `requiresDealCode: false` while POL-002 is off, so both themes' conversations skip the deal-code question and the summary drops the row.
  - The Policies pages (Modern and Classic) load and save the switches (`usePolicySwitches`). POL-005 and POL-006 aren't enforced by the engine, so their switches are read-only and say so. The page text no longer says "preview only".
- **Default:** everything on, so nothing changes until someone switches a policy off.
- **Rejected:** applying POL-005 / POL-006 switches; there's no engine rule behind them yet.

### 2026-10-15 · Guest violation fixed for the real store; POL-001 covers every type except External Collaboration

- **Why it didn't show live:** `PgPermissionScanRepository.list()` returns summaries with `scopes` and `site_grants` stripped. The guest rule and Access Reviews' guest counts read those summaries, so in production they never saw a guest. The in-memory store used by tests keeps everything.
- **Fix:** `_scans_by_workspace` reads every listed scan in full with `get()` (8 at a time, falling back to the summary). Violations, Access Reviews and the Access overview all get real guest counts.
- **POL-001 (user's wording request):**
  - "Strictly Confidential is internal-only", applying to every type except External Collaboration (which is labelled External Limited).
  - Violations: one POL-001 per workspace, combining any external sharing (not only Any Guest) and any guests the latest scan found, with names and locations.
  - The catalogue's POL-001 (Modern and Classic Policies pages) gets the new title, summary and description, and "applies to: all workspace types except External Collaboration". Modern's scope tag reads "All except External".
- **Other ID changes:** guests on other internal-only workspaces are now rule `GUEST`, not POL-004. The `POL-002` / `POL-004` IDs from 2026-10-14 clashed with the catalogue's deal-code and approved-domains policies.
- **Noted, not changed:** the catalogue's POL-004 ("Approved Domains must be named explicitly") no longer matches behaviour; partner domains are optional since 2026-10-12.

### 2026-10-15 · Certifications: sample sites, so every state has data

- **Why:** the user's Certifications page showed 0 everywhere. Its snapshot of real tenant sites (`lib/mock/site-lifecycle.ts`) has since been deleted from the tenant, and `useLiveSites` drops deleted sites, so nothing was left.
- **What:**
  - 12 sample sites with CloudAventa people and divisions, dated against the page's fixed "as of 24 Sept 2026":
    - certified: 3; due within 30 days: 3; overdue: 2; never certified: 2; not enrolled: 2.
  - They carry `sample: true` and are never sent to the tenant presence check, so they always show.
  - The Modern and Classic banners now say the page uses sample data.
  - The renewal view (same data) gets them too.
- **Rejected:** dropping the presence check; deleted tenant sites would come back.

### 2026-10-14 · Guests on a Strictly Confidential (or internal-only) site are a policy violation

- **Why:** a guest (`renjpk_gmail.com#ext#…`, Contribute on a file) had access to FA-FAConfitest-SCONF, and no violation showed. Provisioning stops guests being set up, but nothing flagged one added later. The permission scan already found guests; only Access Reviews counted them.
- **What** (`governance_service.violations_for`, now given the workspace's latest permission scan):
  - **POL-002**, "Guest access on a Strictly Confidential site" (High): any guest the latest completed scan found, site-level or on a library, folder or file. The detail names the guests and where they are; the remedy is to remove the access and scan again.
  - **POL-004**, "Guest access on an internal-only site" (High): the same on a workspace created without external guests (`external_guest_access` false).
  - Guests on External Collaboration (or any type that allowed them) aren't flagged.
  - A running or failed scan proves nothing.
- **When it appears:** after a permission scan sees the guest. Scans run when someone presses Scan (one workspace, or all); they aren't scheduled.
- **Not changed:** the workspace's stored status stays as it is; the violation is listed on Policy Violations and in Home's Needs attention.
- **Rejected:** reading guests live from Microsoft 365 on every violations request: slow, and the scan already holds this per item.

### 2026-10-14 · Training Materials in the menu, with the Create a Workspace video

- **What:**
  - A "Training Materials" section after Administration, in both themes (Modern: collapsible, with the "knowledge" artwork as its mark).
  - Its first item, "Create a Workspace", opens `components/shared/training-page.tsx`: a title, a short description and the video (`<video controls preload="metadata" playsInline>`, sized to the 1440 × 620 recording, no autoplay).
  - The user's `services/api/app/providers/Media/CreateWorkspace.mp4` (11 MB, 1:55) is copied to `public/training/v1/create-workspace.mp4`, a versioned folder cached for a year by `next.config.mjs`.
- **Adding a video:** an entry in `TRAINING_VIDEOS`, a menu item and a `views.tsx` case.
- **Rejected:** serving it from the API's folder; the API image isn't a file server, and the web app's static hosting caches and streams it.
- **Note:** the original under `services/api/app/providers/Media/` is left untracked (not committed) for the user to delete.

### 2026-10-13 · "Certifications" removed from Power Platform Governance in the menu

- **What:** the `pp-certifications` entry is gone from the Environments group's Power Platform Governance section (Modern `nav-config.ts`; Classic never had it), and with it the now-unused `ApprovalsArt` icon constant. The section now has Access Reviews, Recertify & Renew and Policy Violations.
- **Kept:** the page and its route (`?view=pp-certifications`), so it's one line to bring back.
- **Why:** the user asked to remove it from the menu.

### 2026-10-13 · "Recertify & Renew" removed from SharePoint & Teams Governance in the menu

- **What:** the `recertify-renew` entry is gone from the SharePoint & Teams Governance group in both themes' `nav-config.ts`. The section now has Access Reviews, Certifications, Policy Violations, Approvals and Taxonomy.
- **Kept:**
  - The page and its route, so `?view=recertify-renew` still opens it and it's one line to bring back.
  - Power Platform's own "Recertify & Renew" (`pp-recertify-renew`).
- **Why:** the user asked to remove it from the SharePoint governance menu.

### 2026-10-13 · External Collaboration names end in -EXT, like every other type

- **Why:** the user wants `IT-ExternalClientCollaboration-EXT`, not `IT-EXT-ExternalClientCollaboration`, matching the other templates.
- **What:** the 2026-10-12 type prefix is removed (`WorkspaceTypeSpec.name_prefix_code`, the `prefix_code` parameters in `naming.py` and their use in `provisioning.py`). Every type is `DIV-Name-SENS` again, and External Collaboration's label (External Limited) gives `-EXT`. Site URL: `/sites/it-externalclientcollaboration-ext`.
- Sites already created with the prefix keep their names.

### 2026-10-13 · Tenant sync: Sync now, and every run recorded

- **Why:** the user asked for a button to trigger the tenant sync, and when it runs.
- **When it runs:** every 10 minutes, on the Functions timer `reconcile_archive` (`0 */10 * * * *`) in production, and a loop under uvicorn locally.
- **What** (`tenant_sync.run_and_record`):
  - Scheduled and manual runs share a per-instance lock (`SyncBusy`, 409 on overlap) and record their outcome in the record store (`app_records`, kind `tenant-sync`): trigger, actor, start and finish times, counts, any error.
  - Manual runs are audited ("ran the tenant sync").
  - The report also counts content-type gaps closed.
- **API:** `GET /governance/tenant-sync` (last run, running, schedule, may I run it); `POST /governance/tenant-sync` (Sync now; `GOVERNANCE_ADMINS` when set, otherwise any signed-in user, like the feature settings).
- **UI:** Settings → Tenant sync: last run (when, scheduled or manual and by whom), the result in words, and a Sync now button (spins while running).
- **Rejected:**
  - Fire-and-forget: the pass usually finishes within a minute, and waiting shows its result straight away.
  - A cross-instance lock: overlapping runs are idempotent, so a per-instance guard is enough.

### 2026-10-13 · Deal sites keep 7 years; visible "Polaris" / "Northwind" wording removed

**Retention.**
- GADD and Five Arrows specs now carry `retention_years=7`, like every other type. The user wants no 10-year label dependency.
- `bind_policies` checks the mapped label against this, so `RETENTION_LABELS` maps both deal types to the 7-year label.
- The Policies page text says deal sites keep 7 years, with a 5-year minimum for everyone.

**Visible wording.** User-facing API text says RENORYS instead of Polaris:
- error messages, the "Granting RENORYS access to the site" step, gap details and remedies;
- restore notifications, the email link ("Open in RENORYS");
- the term-store label and the tenant-sync audit actor "RENORYS (tenant sync)";
- demo audit text.

Demo data "Northwind" is now "Meridian" (content inventory, browse sample, an agent's knowledge source). The archive form's storage-account placeholder is `cloudaventaarchive`.

**Left on purpose (renaming would break things):**
- Tenant object names: "Polaris Workspace Governance", "Polaris access group for…" descriptions, site-template titles "Polaris · …", "Polaris Migration POC" sites, the Polaris Word-template wording in `tpl-dms/manifest.json`.
- The migration engine's event types (`Polaris.Migration.*`).
- Identifiers: `X-Polaris-User`, `polaris-*` storage keys, `POLARIS_*` settings, package and resource names.
- The `contoso.sharepoint.com` unconfigured-host placeholder.
- Comments, docs and tests' own inputs.

### 2026-10-13 · Named site collection admins on every new site (SITE_COLLECTION_ADMINS)

- **Why:** the user wants `CloudAventa@CloudAventa.onmicrosoft.com` as site collection admin on each new workspace.
- **What:**
  - New setting `SITE_COLLECTION_ADMINS` (comma-separated UPNs).
  - In "Assigning owners and members", after the owners group, each account is made a site collection admin over SharePoint REST app-only (`providers/site_admins.py`: `web/ensureuser`, `GetUserById(<id>)` MERGE `IsSiteAdmin`, read back to confirm). It retries twice (10 s, 20 s) while a new site settles.
  - A refusal is noted in the step's detail, never a control gap or a failed run: it's an admin convenience, not a governance control.
- **No new permission:** SharePoint `Sites.FullControl.All` with the existing certificate.
- **In addition to the owners group, not instead of it:** workspace owners get their access, and their certification and recertification duties, through that group. Removing it would cut the owners out of their own sites and break the access model.
- **Declined: running actions with the CloudAventa account's own credentials (delegated, from stored username/password).**
  - It would mean keeping a Global Administrator's password in the API's settings.
  - The password flow (ROPC) fails under MFA / Conditional Access, and Microsoft discourages it.
  - Every action would be attributed to that person rather than to the governance service.
  - Not needed: content types, guest sharing, labels, retention and admins all work app-only. The violations seen were timing (content types) and a missing implementation (guest sharing), both fixed in code.

### 2026-10-12 · contoso.com replaced with the CloudAventa domain

- **What:**
  - Every `@contoso.com` address, in demo and seed data (seed users, Copilot / AI Foundry / permissions / content inventory / agents demo providers, `deps.py` demo groups, `mail.py` example), tests, CI (`e2e.yml` `NEXT_PUBLIC_POLARIS_DEV_USER`) and `.env.local.example`, is now `@cloudaventa.onmicrosoft.com`. Mixed-case test variants (`@Contoso.com`) are now `@CloudAventa.onmicrosoft.com`.
  - `support.contoso.com` → `support.cloudaventa.com`; the CORS test origin → `polaris.cloudaventa.com`.
  - 268 + 3 replacements, all string-only.
- **Kept:**
  - `contoso.sharepoint.com` / `contoso-admin.sharepoint.com`: the unconfigured-host placeholder that `deps.py` and the tenant sync's placeholder-host guard check for. It is never shown in production, where `SHAREPOINT_HOST` is CloudAventa's.
  - The development log and design docs, which are historical.
- **Not changed (needs the user's decision):** existing production records still name Contoso users: 5 audit events (agents created by the old seed users) and 25 of 77 migration jobs (requested by `eleanor.vance@contoso.com` during early testing). Audit events are meant to be immutable.

### 2026-10-12 · Content types on a new DMS site: wait longer instead of reporting a 403

- **Why:** the user is demoing to a client and must not see the "content types weren't added: SharePoint 403" violation at all, not even one that heals later.
- **Likely cause** (the logs don't record which call failed):
  - Graph sets the Project Proposal template once SharePoint makes the copied file visible. On a brand-new site that took longer than the 41 s Polaris waited.
  - The REST fallback then writes the file into the content type's `_cts` folder. Group sites have custom scripts off, so that write is refused ("403 Access denied").
- **What:**
  - Graph's visibility waits are now 3, 6, 12, 20, 30 and 45 s (about 2 minutes).
  - A refused fallback is reported as "hadn't made the template file visible yet, and writing it directly was refused (…)", naming the content type. A future failure says which step failed.
  - `apply_template` tries the whole content-type pass again after 30, 60, 120 and 180 s before recording a gap.
  - Tenant-sync self-heal stays as the last resort.
- **Trade-off:** on a slow site the "Applying workspace template" step can take several minutes.
- **Not proven on the tenant.** A rehearsal DMS request after deployment is the check.
- **Rejected:** turning custom scripts on for the site so the fallback works; it weakens the site's security for a timing problem.

### 2026-10-12 · External Collaboration sharing applied for real; content types self-heal; leave the create conversation any time

**Guest sharing (External Collaboration).**
- The "Configuring approved guest domains" step always recorded a policy violation ("…through the SharePoint admin API, not Microsoft Graph…").
- It now sets the site's sharing through the SharePoint tenant admin API (new `providers/site_sharing.py`; `PATCH SPO.Tenant/sites('<id>')`, the call `site_labels` already uses, app-only under SharePoint `Sites.FullControl.All`). Every write is confirmed by reading `GetSitePropertiesByUrl` back.
- No partner domains (the default): `SharingCapability` 3, "existing guests only".
  - Internal users and existing Entra guest users with assigned permissions.
  - No new guest invitations; Anyone links off; no domain restriction.
- Named domains (admin switch on): new and existing guests from those domains only (allow-list).
- The step is renamed "Configuring guest sharing (existing guests only)", and the type description says the same.
- A failure is still a gap, now retryable: Retry in Manage Workspaces calls the same code (`template_repair.retry_guest_sharing`).
- The summary panel shows "Guest access policy: Existing guests only" (or the named domains).
- Not proven against the tenant from here: the read-back is what proves it on a real site.

**Content types "SharePoint 403: Access denied".**
- A new site briefly refuses app-only SharePoint REST calls. `apply_template` now retries the content types after 30, 60 and 120 s before recording anything.
- If it still can't, the gap says so, and the tenant sync adds them later and closes the gap by itself (`template_repair.heal_content_types`, like `heal_retention`).
- Existing gaps, e.g. IT-DMSDemoSite-INT, close on the next sync after deployment.

**Create conversation.**
- It fills the page beside the sidebar instead of covering it (`components/workspace/flow-frame.ts`, sized from the sidebar's state).
- Both shells announce every navigation and the conversation closes on it; a submitted request carries on in the background.
- After submitting (awaiting approval, provisioning or done), "My Workspaces" and "Manage Workspaces" buttons appear.

**Summary panel.** Long values (email addresses, URLs) wrap instead of running into the label (`min-w-0`, `overflow-wrap: anywhere`).

**Rejected:**
- A domain allow-list for the default case: the user wants no domain restriction, existing guests only.
- Showing the sidebar by moving the conversation into each page: the overlay offset keeps one component for every entry point.

### 2026-10-12 · No "Approve as … (demo)": approvals happen the real way

- **Why:** the user wants to demo the real process: the approver is notified (bell and email) and approves in the UI.
- **What** (both create flows):
  - The "Approve as <secondary owner> (demo)" button and its handler are removed.
  - The footer says who was asked, that they've been notified in RENORYS and by email, and that they approve in Approvals.
  - The conversation now polls the request while it awaits approval (every 5 s). When it moves to Provisioning it says "Approved by …" and follows provisioning as before.
  - When it's rejected it says so with the reason, and the footer reads "Request rejected" (not "Provisioning failed").
- The approval email links straight to Approvals (`APP_URL/?view=approvals`).
- **E2E:** the GADD test approves through the API as the secondary owner, as the Approvals page would, and checks there is no stand-in button. The live External Collaboration test does the same.
- **Rejected:** keeping the demo button behind a flag; the user asked for it removed.

### 2026-10-12 · Workspace requests notify the approver (bell + email) and the requester

- **Why:** the user's External Collaboration request showed "Awaiting approval from daniel.okoro…", but nobody was told. Notifications existed only for DMS document approvals and site restores.
- **What** (`workspace_service.submit/approve/reject`, `domain/notifications.py`):
  - When a request enters Awaiting Approval, the nominated secondary owner and every `GOVERNANCE_ADMINS` entry get "Workspace request awaiting your approval", in the bell and by email (now that email is configured). The requester is never notified as approver (segregation of duties).
  - On approve or reject, the requester gets "Workspace request approved" (provisioning has started) or "Workspace request rejected" (with the reason).
  - New kinds: `request_awaiting_approval`, `request_approved`, `request_rejected`. There's no database constraint on kind, so no migration.
  - The bell opens Approvals for an awaiting-approval notification (no workspace exists yet).
  - A notification failure is logged and never fails the request.
- **Rejected:**
  - Notifying only governance admins: the conversation names the secondary owner as the approver.
  - A new "pending approver" field: the existing secondary owner and admin list already say who.
- **Note:** requests submitted before this change aren't notified retroactively.

### 2026-10-12 · Home: feature tiles back under the welcome banner

- **What:** the six feature tiles (Workspace Governance … AI Document Generator) sit between the welcome banner and the quick actions (Create workspace …), as before the Overview merge. The rest of the merged Home keeps its order.
- **Why:** the user asked for the tiles at the top "as it was before".

### 2026-10-12 · Home merges Overview; DMS viewer, Office links and Convert to record; External Collaboration rules; GADD demo-content script

**Home + Overview.**
- What: the Workspaces "Overview" page was the same `HomeDashboard` in a second layout. Home now shows everything in one page: banner, quick actions (Create workspace, Manage, Review access, Migrate, Describe a task), Platform overview, Recent workspaces, Active migrations, Needs attention, feature tiles, KPIs and Recent activity.
- The "Overview" entry, its `workspaces-overview` route and the `variant` prop are removed.
- Old `?view=workspaces-overview` links open Home (`themed-app.tsx`).

**DMS documents (`documents-panel.tsx`, new `document-viewer.tsx`; `dms_service`, `routes/dms.py`).**
- Context: Polaris's DMS items have no SharePoint file behind them; their content is the template they were created from (Project Proposal, Deal Document Set default content).
- View document: an in-app viewer shows the file's own text (new `domain/office_text.py`, standard-library reader for docx/pptx/xlsx), then properties and history (`GET …/items/{id}/preview`).
- Open in Word / Excel / PowerPoint: Online opens Microsoft's Office viewer on the public template URL (`/dms-templates/…`). The desktop link uses the app's URI scheme (`ms-word:ofv|u|…`). The online viewer needs a public URL, so it works on the deployed site only.
- Download: `GET …/items/{id}/file` returns the template, or a record's PDF.
- Convert to record (`POST …/items/{id}/convert`, editors, template-based documents in Project Documents):
  - renders a PDF (`office_export.pdf`) with the document's text, properties and history;
  - publishes it to Published Documents as `<name>.pdf`, declared a record (locked) and linked to the original (`publishedFrom`);
  - adds a "converted" history entry and refuses a second conversion.
  - It doesn't depend on the records-division setting.
- Approval email and bell: `submit` already notified the approver in the bell and by email when `NOTIFICATION_SENDER` is set. A test now covers it. Email is off in production until the sender and Mail.Send are configured (see the audit entry).

**External Collaboration (`specs.py`, `naming.py`, `provisioning.py`, `policy.py`; both create flows).**
- New spec fields, exposed on `/catalog/workspace-types`: `autoSensitivity`, `personalDataAllowed`, `selectionNotice`, `name_prefix_code`.
- For External Collaboration:
  - Label: External Limited, applied without asking.
  - PII: the question isn't asked and is recorded as "No"; the policy refuses Yes or "Do not know".
  - Notice: shown as soon as the template is chosen — content can be shared with existing guest users; personal data (PII) cannot be stored.
  - Name: `DIV-EXT-Name` (e.g. `GA-EXT-PartnerPortal`; URL `/sites/ga-ext-partnerportal`). This replaces `DIV-Name-EXT`; existing sites keep their names.
- Partner domains: asked only when the new run-time setting "Ask for partner domains" is on (Settings → Workspace requests; `GET/PUT /governance/features`, `app_settings_service`, stored in `app_records`, audited; default off).
  - With no domains the policy passes: content is shared with existing guest users only.
  - Domains that are given are still validated.
- Who may switch it: `GOVERNANCE_ADMINS` when set, otherwise any signed-in user (audited).

**GADD demo content (`services/api/scripts/seed_gadd_demo_content.py`).**
- What it does, for the user to run as themselves (`az login`):
  - creates 3 Entra security groups;
  - uploads 17 fictitious "Project Harbour" documents into GA-GADDDemosite-CONF's deal folders and a new "HR and People DD" folder;
  - gives 2 folders and 3 files unique permissions, granted to the security groups (and one user) through SharePoint REST.
- Plan-only by default; `--apply` makes the changes. Re-runnable; nothing is deleted or overwritten.

**Rejected:**
- Real SharePoint files behind DMS items: a larger change (upload on create, drive item ids, Graph conversion with `?format=pdf`), left as a follow-up.
- An iframe of the Office viewer inside the app: it fails on localhost and for non-public files; the in-app text preview works everywhere.
- Hard-coding the External Collaboration type name in the UI: spec flags keep the rules in the service.
- A build-time flag for partner domains: the user asked for an admin switch.
- Running the tenant seeding from this session: the safety check blocks extracting Azure CLI tokens into a script, so the user runs it.

### 2026-10-11 · Create Workspace: plain icons for Governed / Policy checked / Approval controlled (local)

- **Why:** the user asked to remove the yellow diffused background behind the three assurance illustrations and keep it simple.
- **What:** `components/workspace/create-workspace-page.tsx` shows lucide `ShieldCheck`, `FileCheck2` and `UserCheck` inline (20px, brand blue) beside each label, in place of the 64px illustrations. The three PNGs in `public/brand/workspace-request/` are removed (nothing else used them).
- **Rejected:**
  - Stripping the glow from the PNGs: it is painted into the artwork and opaque next to the icons. An alpha cut and a warm-colour cut both left peach smudges, a faded shield and clipped check badges.
  - Icons in tinted tiles: the design system forbids them (Icons, rule 2; the checker flagged it).

### 2026-10-11 · One Home: the RENORYS Home launcher (/platform) hidden for now (local)

- **Why:** the user asked why Home and the platform page differ, then: "hide platform for now … when the users click on the home it should land the current home". `/platform` was the 2026-10-04 launcher POC; the main Home has since covered nearly everything it offered.
- **What:**
  - `next.config.mjs` `redirects()` sends `/platform` and `/platform/:path*` (the Policies & Compliance sample page and the RENORYS AI preview) to `/` with a temporary 307, so browsers don't remember it.
  - The Modern top bar's "RENORYS Home" link is removed (`components/app-shell/top-bar.tsx`).
- **Kept:** the launcher's code (`app/platform`, `components/platform`), so deleting the two redirect rules and restoring the link brings it back. The main Home's tiles, including AI Document Generator, open views inside the app and are unaffected.
- **Rejected:** deleting the launcher pages ("for now" means reversible); a `redirect()` in each page (the config rule runs before rendering and covers every sub-path in one place).

### 2026-10-11 · Welcome banners: cloud-flow background across the banner, shield and products in front (local)

- **Why:** the user's brief: the cloud flow must run across the entire banner with no abrupt boundary. The governance shield and the Microsoft 365 icons go in front on the right, using the approved assets. Banner height and the tiles below stay exactly where they are.
- **What** (`components/shared/welcome-hero.tsx`, used by Home's `WelcomeBanner` and `/platform`'s welcome banner):
  - `CloudFlowBackground`: the supplied cloud-flow WebP (960/1440/1920 w, `srcset` + `sizes`), `object-cover` centred over the whole banner, with a white-to-transparent wash on the left for text contrast. It shows at every width, phones included (14 KB there).
  - `GovernanceCluster`: one static inline SVG (440×160 drawing space, scales as a unit). It holds the RENORYS logo shield (`mark-light.webp`) on a glowing platform, the existing product icons (SharePoint, Teams, OneDrive, Copilot, Power Platform, Documents, Storage; `-128.webp`) on platforms, and curved links with nodes. No animation.
  - The cluster shows beside the text from 1220px (Home) and 1250px (`/platform`), and shrinks with the room.
- **Replaced:** the governance-network illustration (`GovernanceHeroArt`, `public/brand/renorys/hero-v2/`), whose baked-in background gave a visible edge. Its source PNG stays in `design/` for reference. The immutable caching rule now covers `public/brand/renorys/cloud-flow-v1/`.
- **Rejected:**
  - A CSS `background-image` with `image-set`: it selects by pixel density, not banner width. An `<img>` with `srcset` and `object-cover` gives the same cover/centre result and picks the right file per width.
  - Cutting the shield and icons out of the composite: per the asset README they aren't transparent.

### 2026-10-11 · Governance-network illustration on RENORYS Home too, and on narrower screens (local)

- **Why:** the user found the illustration "completely lost" on Home and the platform. It showed only on the Modern Home, and only at 1330px and wider; RENORYS Home (`/platform`) still had the old clouds and icons.
- **What:**
  - A shared `GovernanceHeroArt` (`components/shared/governance-hero-art.tsx`) is used by both welcome banners. It replaces the clouds and the four icons on `/platform`.
  - It shows from 1240px (Home) and 1280px (`/platform`). Where there isn't room for the whole artwork, object-cover crops it from the left, keeping the shield and the icons right of it.
  - A CSS mask fades the cropped edge over up to 6rem, growing with how much is cropped, so the uncropped artwork keeps its own soft edge.
  - Banner heights are unchanged: 160px (Home) and 176px (`/platform`) at 1920/1536/1366/1280.
- **Not changed:** the Classic theme's Home has no welcome banner, so there is nowhere to put it without adding one.
- **Rejected:**
  - A fixed 3rem fade: it dimmed SharePoint when the artwork isn't cropped.
  - Showing it below about 1240px: the shield would sit under the text.

### 2026-10-11 · Home welcome banner: the governance-network illustration (local, not deployed)

- **What:** the Modern Home `WelcomeBanner` (`components/dashboard/renorisx-home.tsx`) shows the supplied "Microsoft 365 Governance Network" illustration on the right, in place of the faint clouds and the row of five product icons. The banner's size, padding, radius, background and text are unchanged; the image is absolutely positioned at the banner's height, so the banner's height and the cards below cannot move.
- **Image:** the supplied PNG has the welcome text baked in, so only its artwork is used: crop x 800–2172, y 170–640 (1372×470). A feathered transparency mask hides the embedded heading, chevron and body text, and a smooth fade from x 830 to x 945 makes the left edge blend into the banner's light blue without touching any icon. The shield and the product graphics are not moved or resized relative to each other.
- **Delivery:** `<picture>` with AVIF then WebP at 480/720/960/1372 w and `sizes="29rem"` (it renders about 464 CSS px wide at every desktop size). `fetchPriority="high"`, not lazy, because it is the desktop LCP element. Under 1330px wide there's no room beside the text, so those screens get a 1px GIF source and download nothing; the banner looks as before there. Files are in the versioned `public/brand/renorys/hero-v2/`, served `public, max-age=31536000, immutable` (`next.config.mjs`). The source PNG is kept, unserved, in `design/brand/renorys-homepage/`.
- **Rejected:**
  - The first package's `00_Full_Banner_Original.png`, used briefly, was superseded by the user's newer image and brief before any review.
  - Full-width or taller artwork: it would need a taller banner, which the brief forbids.
  - Showing it at 1024–1329px: it would sit under the text or lose the shield.
  - `<link rel=preload>`: the home renders client-side behind sign-in, so a head preload would also fire on the sign-in screen. `fetchPriority` on the image is enough.
  - Individual icon crops: per the package README they are not transparent icons.
- **Follow-ups (not done):** the sidebar's `wordmark-dark.webp` is 62 KB, the largest image on the page, and could be made much smaller without a visible change. Mobile LCP is held back by JavaScript (TBT), not images.

### 2026-10-11 · The agreed RENORYS logo on every page

- After approving the Home page: "now apply this to all pages".
- **RENORYS Home launcher** (`platform-chrome.tsx`, `platform-home.tsx`):
  - the sidebar uses the main sidebar's logo (shield 33px, capitals 14px, `gap-0.5`, shield level with the capitals, "CLOUD GOVERNANCE");
  - the phone header has a light shield (23px) + navy lettering (capitals 10px);
  - the welcome heading has the navy lettering on its baseline.
- **Sign-in:** a light shield + navy lettering (capitals 20px) replace the generic `ShieldCheck` icon; the "Sign in to RENORYS" heading is kept.
- **Create Workspace:** the brand mark is the light shield in place of the star.
- **Classic sidebar:** the logo at Classic's scale (capitals 10px, shield 24px, the same 2.3× ratio, level with the capitals). The "Workspace Governance" subtitle is kept; collapsed shows the shield alone.
- **New asset:** `public/brand/renorys/mark-light.webp`, the favicon's shield (from the white-background artwork, highlights solid) at `mark-dark`'s framing, for light surfaces. `RenorysMark` takes `tone` (default dark).
- **Not changed:** the chat assistant's avatar (`PolarisMark` tiles in the conversations), which is the assistant's icon rather than the product logo.

### 2026-10-11 · The agreed RENORYS logo restored (shield + lettering + chevron); favicon from the logo's shield

- **Correction:** the user had agreed the dark-background logo (shield, "RENORYS" in its own lettering with the blue O, chevron, "CLOUD GOVERNANCE") as final. Two earlier steps were wrong:
  - the "keep the previous star instead of G" step replaced the shield with the star;
  - the favicon used the plain Policies shield.
  - The user asked for the logo with the shield close to the text, the logo's font, and the logo's shield as favicon, shown on one page first.
- **Sidebar (Modern):**
  - `RenorysMark` (`mark-dark.webp`) and `RenorysLettering tone="dark"` (`wordmark-dark.webp`), the agreed assets from `feature/renorys-dark-logo`, brought onto `ui/renorys-branding`.
  - Spacing follows the artwork. There, the gap from the shield to the R is a third of the capital height (60 / 179 px) and the shield is 2.3× the capitals (416 / 179 px). So: capitals 14px, shield 33px box, `gap-0.5`, and the shield raised 10px so it's level with the capitals.
  - Measured: shield 32.4px, gap to R 4.8px, centres within 1.1px (the artwork itself sets the shield about 1.4px lower).
  - Tagline "CLOUD GOVERNANCE" under the lettering. Collapsed: the shield alone, centred, 36px.
- **Home banner:** "Welcome to" + `RenorysLettering tone="light"` (navy, blue O, chevron) at the heading's capital height, on its baseline.
- **Favicon:** the logo's shield, cut from the white-background artwork at full resolution.
  - Pale highlights stay solid (opacity ramps up quickly from the background), so it reads the same on light and dark tabs; the gaps between its segments stay transparent.
  - Files: `app/favicon.ico` (16/32/48), `app/icon.png` (256), `app/apple-icon.png` (180, on white). It replaces the plain-shield set.
- **Shown on one page first:** only the sidebar and the Home banner use the logo. The RENORYS Home launcher (`/platform`), sign-in and the Classic sidebar still use the text wordmark, until the user approves.

### 2026-10-11 · RENORYS branding (frontend display only) and the shield favicon

- **Name:**
  - Every user-visible "RenOrisX" is now "RENORYS", in Modern and Classic: page text, titles, nav ("RENORYS Home", "RENORYS AI"), tooltips, empty states, error messages, the diagnostics page, the version footer, sign-in, and the mock "access group" label (used consistently).
  - Leftover visible "Polaris" product mentions also changed: agent pages, taxonomy, assessment, restore jobs, the create flow, and the theme names "RENORYS Classic" / "RENORYS Modern".
  - `displayText` now shows the product name in API text as RENORYS.
  - The wordmark and both welcome headings render "REN**O**RYS" with the O in the brand blue (formerly the blue X).
- **Tab title:** "RENORYS | Workspace Governance". The description also says RENORYS. REN-IT attribution and "Create. Govern. Protect." are unchanged.
- **Favicon** (from the existing blue shield `public/brand/renorisx/policies.png`, the Policies & Compliance art):
  - Its transparent centre is filled white (flood fill from the middle; the outside stays transparent), so it stays blue-and-white on dark tab bars.
  - Files: `app/favicon.ico` (16/32/48), `app/icon.png` (256), `app/apple-icon.png` (180, on white).
  - The star `app/icon.svg` was removed, along with four unused template icons in `public/` (`icon.svg`, `icon-dark/light-32x32.png`, `apple-icon.png`), so no star or placeholder can be picked up as a tab icon.
  - There is no web manifest in the app, so there is no PWA name to change.
  - PNG/ICO rather than SVG: the source is a raster image (256px) with no vector original, and wrapping it in SVG would add nothing.
- **Unchanged:**
  - comments and identifiers (`PolarisXMark`, `PolarisXWordmark`, file names like `renorisx-home.tsx`);
  - the `X-Polaris-User` header, environment variables, storage keys (`polaris-ui-theme`), routes and API calls;
  - real tenant names ("Polaris Workspace Governance", "Polaris Migration POC …") and the protected names in `lib/branding.ts`;
  - all backend, database, infrastructure and deployment files.
  - The main logo symbol is unchanged (the star in Modern, the tile in Classic), as asked.

### 2026-10-10 · Visible product name: PolarisX → RenOrisX (frontend text only)

- **What:**
  - Every user-visible "PolarisX" in the frontend (Modern and Classic) now reads "RenOrisX": page titles and descriptions, the Create Workspace page and flow subtitle, tooltips, empty states, error messages (`lib/api/*`, `hooks/use-api.ts`), the browser tab title (`app/layout.tsx`), diagnostics, the version footer, the Classic sidebar brand, and the mock "access group" source label.
  - `displayText` (`lib/branding.ts`) now renders the product name in API text ("Polaris" or "PolarisX") as "RenOrisX". Stored values are unchanged and the protected tenant object names are untouched.
- **Not changed:** code comments; component identifiers (`PolarisXMark`, `PolarisXWordmark`, which already render "RenOrisX"); env vars (`NEXT_PUBLIC_POLARIS_API_URL`); the theme name "Polaris Classic" (not "PolarisX"); and everything in the backend, API, database and configuration.
- **Combined** with the sidebar indentation (`5c3f0cd`) in one release, as asked.

### 2026-10-10 · Sidebar: submenus indented under their section with a guide line (preview)

- **Asked:** match the "Proposed layout" reference: section headers unchanged; submenus ~20–24px in with a thin vertical hierarchy line; the active highlight starts at the indent; sub-headings aligned; frontend only.
- **What changed** (`components/app-shell/app-sidebar.tsx`, Modern/RenOrisX shell only):
  - A collapsible section's items are split into runs at their sub-headings (`runs()`). Each run is its own list, 22px in, with `border-l border-sidebar-foreground/15` (muted blue-grey on the navy sidebar) and 8px inner padding. The line ends with the run.
  - Sub-headings ("Operations", "Power Platform Governance", …) line up with the indented icons and stay non-clickable text.
  - Nested sub-menus (Migrations) use the same line colour.
  - Collapsed to icons, the indent, padding and line are removed, so icons sit where they did.
- **Kept:** labels, icons, order, routes, expand/collapse, badges, hover and active styles, mobile sheet.
- **Fix during the work:** the base list's `w-full` plus the indent made highlights overflow the sidebar edge; the indented lists use `w-auto`.

### 2026-10-09 · Retention binds itself once the label is available (tenant sync + Retry)

- **Asked:** why isn't the retention label set automatically at creation?
  - It is: `bind_policies` runs in every provisioning. It skipped for GA-GADDDemosite-CONF only because the 10-year label isn't published in Purview (and wasn't mapped then).
  - What was missing was catching up afterwards.
- **What changed (`app/services/template_repair.py`):**
  - `heal_retention` runs from the tenant sync (every 10 minutes) for any non-deleted workspace with a `bind_policies` gap. It calls the provisioner's `bind_policies`, with the same label mapping and duration check as provisioning.
  - When it binds, the gap is resolved and audited as "Polaris (tenant sync)". While the label isn't available it stays quiet and retries next sync.
  - `retry()` lets owners press **Retry** on the retention gap too (`retryable_gap` covers both content types and retention); a refusal shows SharePoint's current reason.
  - `SyncReport.retention_bound` is counted and logged.
- **Not possible from Polaris:** creating or publishing the label. That needs a Purview Compliance Administrator (`New-Polaris10YearLabel.ps1`).
- **Tests:** retention repair (available / not yet / other gaps untouched / Retry and owner check).

### 2026-10-09 · Archive files: "Choose files" no longer looks disabled

- **Problem:** the user couldn't pick files or folders to archive. The two modes were hand-rolled `role="radio"` buttons, and the unselected one ("Choose files") had muted text, so it read as disabled. Inactive mode has no checkboxes.
- **Fix** (`components/shared/file-archive.tsx`):
  - The modes use the shadcn `ToggleGroup`, and the unselected option keeps normal text.
  - The hint reads "Tick the files and folders to archive".
  - Inactive mode has a "Choose files" link above the folder list.
  - This removes 2 of the 4 long-standing design-check violations (2 left, in `restore-jobs.tsx`).

### 2026-10-09 · Approvals history follows the tenant

- `governance_service.approvals`: decided requests whose workspace is Deleted or no longer in Polaris drop out of "recent". Decisions without a workspace (rejected, failed) stay. New decisions appear as before.
- Test: `test_history_drops_decisions_about_deleted_sites`.

### 2026-10-09 · Deal codes are checked before provisioning (deal sites were losing their workspace record)

- **Found while cleaning the approval history:** every completed GADD / Five Arrows request had no workspace record.
  - The database's `deal_code_shape` check (`^[A-Z]{2,6}-[0-9]{4}-[0-9]{3,6}$`, migration 0001) refused the insert, e.g. GA-GADDDemosite-CONF with deal code "0001".
  - The policy rule only checked that a code was present, so the site was provisioned in Microsoft 365 while `workspaces.add` failed after the request was already saved as Completed: no record, no "created workspace" audit.
- **Fix:**
  - `_rule_deal_code` blocks codes of any other shape, with an example (the create form shows it before submission).
  - Codes are trimmed and upper-cased when stored.
  - Test: `test_deal_code_must_have_the_registered_shape`.
- **Follow-up:** GA-GADDDemosite-CONF exists in the tenant with no Polaris record; it needs a valid deal code to be backfilled (asked the user).

### 2026-10-09 · Power Platform governance pages (test data)

- New `app/providers/pp_governance.py` (`DemoPowerPlatformGovernance`) and `GET /power-platform/governance/{access-reviews,certifications,recertify}`, each response marked `source: "demo"` with a note.
- Pages in `components/shared/power-platform/governance.tsx` (reusing the Copilot Governance `Frame`/`Card`/`Table`), client `lib/api/pp-governance.ts`.
- Access Reviews, Certifications and Recertify & Renew are no longer "Planned".
- Names are CloudAventa's own: no Northwind, Contoso, Fabrikam etc.; a test asserts that. The existing Power Platform demo's "Contoso (default)" environment and `@contoso.com` owners became "CloudAventa (default)" and `@cloudaventa.onmicrosoft.com`.

### 2026-10-09 · Ethical wall: no gap unless the tenant uses information barriers

- **New setting** `INFORMATION_BARRIERS_ENABLED`, default **off** (`app/config.py`, passed to `GraphProvisioner`).
  - Off: the deal-site step completes with "Not applied: this tenant doesn't use Purview information barriers … no ethical wall is in force". That's stated in the step detail, not recorded as a policy violation.
  - On: it records the gap as before.
- **Why:** the user asked to hide the warning. The tenant doesn't use information barriers, so flagging every deal site was noise. The step detail still says plainly that no wall is in force.
- **Rejected:** hiding it in the UI only (the workspace would still be "Policy Violation").
- **Tests:** `tests/test_ethical_wall.py`.
- Existing deal sites keep their recorded gap; "Mark as applied" closes it.

### 2026-10-09 · Sensitivity colours: Internal green, Strictly Confidential grey

- `SensitivityBadge`:
  - Modern: Internal `bg-success-muted text-success`; Strictly Confidential `bg-muted text-foreground/85` (lock kept).
  - Classic: Internal `text-success`; Strictly Confidential `text-muted-foreground`.
  - Confidential (blue) and External Limited (amber) are unchanged.
- Asked by the user. The old comment's reasoning (red so the most restrictive label stands out) was replaced.

### 2026-10-09 · Certifications / Recertify & Renew: drop sites deleted since the snapshot

- **Problem:** both pages read a fixed snapshot of the tenant's group sites (`lib/mock/site-lifecycle`, 24 Sep 2026), so deleted sites stayed listed.
- **What changed:**
  - New `POST /governance/site-presence` (read-only): which site URLs still exist, via `GraphPresence.site()`. Only a 404 counts as "deleted"; other hosts, outages and no Graph give "unknown".
  - New hook `useLiveSites()` (`components/governance/use-live-sites.ts`) shows the snapshot minus sites reported deleted, in Modern and Classic.
- **Why:** it keeps the preview's illustrative certification data but stops showing sites that are gone. A real tenant inventory is a larger piece of work.

### 2026-10-09 · Example text: CloudAventa instead of Northwind / contoso

- In placeholders and hints (create flow, AI command bar, migrations, archive & restore, assessment, AI sources, Power Platform):
  - `contoso.sharepoint.com` → `cloudaventa.sharepoint.com`;
  - `name@contoso.com` → `name@cloudaventa.com`;
  - "Project Northwind" → "Project CloudAventa".
- E2E locators that find the name field by its placeholder were updated.
- **Not changed:** the local demo seed and test inputs (they never reach the live app), and the backend's `contoso.sharepoint.com` placeholder default for `SHAREPOINT_HOST`, which the safeguards rely on.

### 2026-10-09 · Retention labels mapped for every workspace type; deal sites need a 10-year label

- **Warning seen** on a new GADD Deal Site: "No retention label is mapped for a GADD Deal Site".
  - `RETENTION_LABELS` only covered SharePoint Site and DMS Workspace.
  - GADD and Five Arrows deal sites require **10 years** (`specs.py`). `bind_policies` refuses a label whose duration isn't within a day per year of that, so the existing `7-year` label can't be used for them.
- **Changed (Azure):** `RETENTION_LABELS` = `SharePoint Site=7-year, Microsoft Team=7-year, External Collaboration=7-year, DMS Workspace=7-year, GADD Deal Site=10-year, Five Arrows Deal Site=10-year`.
- **Still needed (tenant, by the user):** create and publish a `10-year` label (3,650 days, keep). Script: `New-Polaris10YearLabel.ps1` in the session scratchpad, using `New-ComplianceTag` / `New-RetentionCompliancePolicy` / `New-RetentionComplianceRule` (Compliance Administrator). Until it reaches SharePoint (up to 7 days), new deal sites get the clearer "isn't a retention label SharePoint recognises yet" gap.
- **Why mapped now, before the label exists:** the gap then names the exact missing piece; the 7-year types are fixed at once.
- **Ethical wall:** not changed. Purview information barriers are tenant configuration (licensing, segments, policies, enabling IB on SharePoint), outside Polaris's permissions; explained to the user.

### 2026-10-09 · Tenant sync: a site on another SharePoint host isn't in this tenant (demo estate cleared by the sync)

- **Problem:** Manage Workspaces still showed the 7 demo-estate workspaces (`contoso.sharepoint.com`). The user saw them as "deleted in the tenant".
  - `GraphPresence.check` deliberately never judged sites on another host, so they stayed UNKNOWN for ever. For the seed rows with made-up group ids, Graph answers non-404.
  - The direct database clean-up was blocked (see the audit log).
- **What changed (`app/providers/presence.py`):** after the normal lookup, an UNKNOWN reading for a site on a different host than `SHAREPOINT_HOST` becomes DELETED ("Its site is on contoso.sharepoint.com, not this tenant (…)"). The tenant sync (every 10 minutes) then marks the workspace Deleted. It's audited once and hidden from the working lists, with its history kept.
- **Safeguards:**
  1. A group that Microsoft 365 confirms (200) is PRESENT whatever the host.
  2. The rule is off while `SHAREPOINT_HOST` is the `contoso.sharepoint.com` placeholder, so an unconfigured host can never make real workspaces look foreign.
  3. Outages and refusals in the tenant are still no verdict.
  4. The 30-minute grace period for new workspaces still applies.
- **Tests:** replaced "a site in another tenant is never judged" with four tests: foreign host → deleted (with and without a bogus group); confirmed group kept; placeholder host never judges; in-tenant outage is no verdict.
- **Rejected:** deleting the rows directly (blocked, and it loses the audit trail); hiding by host in the list query (the status would still be wrong everywhere else).

### 2026-10-09 · Create workspace: the external-guests question is hidden behind a flag; the type answers it

- **What:** new flag `featureFlags.externalGuestsQuestionEnabled` (`NEXT_PUBLIC_EXTERNAL_GUESTS_QUESTION_ENABLED`, default **off**). While off:
  - "Will external guests need access to this workspace?" isn't asked (Modern and Classic).
  - The answer is set when the type is chosen by `guestAnswerForType` (`lib/workspace-rules.ts`): "No" wherever the type allows it. "Yes" only for a guests-only type (External Collaboration), which still asks for partner domains and gets External Limited.
  - The Live Summary shows "External guests" only when the flag is on or the answer is Yes.
- **Why type-driven rather than always "No":** External Collaboration allows only Approved Domains, so "No" would fail policy for that type.
- **Backend:** unchanged; it receives an explicit answer as before.
- **E2E:** the create tests assert the question isn't asked. The guests test now uses External Collaboration. `live-external-collaboration` answers the question only if it appears.

### 2026-10-09 · Migration form: destination site URL is a plain input

- Removed the suggestions list (`datalist`) from the destination site URL in Modern and Classic, at the user's request: it should be an input like the source, not a pre-populated dropdown.
- A typed address must still match a governed workspace's site, or the form shows the error and Start stays disabled.

### 2026-10-09 · Migration form: destination header worded like the source

- **What:** the Destination panel header now matches the Source (Modern and Classic):
  - SharePoint logo, pill "SharePoint Online";
  - "Select the SharePoint site, library or folder to migrate into.";
  - the site-URL default hint is an example address, as on the source side.
- **Kept:** only a governed workspace's site is accepted. The field still says "Governed workspace: …" on a match, and refuses any other site with the error.
- **Why:** the user asked for the destination text to mirror the source rather than lead with "governed workspace".

### 2026-10-09 · Migration form: library dropdowns only, typed folders, and a destination laid out like the source

**Asked:** list only the document libraries (no folder tree), with an input field for the folder. The Destination panel should look like the Source panel.

**What changed** (branch `feature/migration-fields-simplified`)

- **Source:** site URL, then the **Document library** dropdown (every library on the site), then **Folder (optional)** as text. The tree is gone.
- **Destination:**
  - Same three fields: **SharePoint site URL**, **Document library** dropdown, **Folder (optional)** (created if missing; empty means the library root).
  - The site URL must be a governed workspace's site. The field suggests governed workspaces' sites (native `datalist`) and matches the typed URL to one, ignoring case and a trailing slash. A match names the workspace ("Governed workspace: …"); any other site shows an error and Start stays disabled.
  - The request still sends `destinationWorkspaceId`, so the API's checks (workspace exists, active, has a site) are unchanged.
- **Kept:**
  - `LibrarySelect` (now the only export of `sharepoint-picker.tsx`, with `isSiteUrl`); `LibraryTree` was removed.
  - API `sourceItems`, the engine's multi-item copy and the `/migrations/sharepoint/items` endpoint. They're unused by the form now, still tested, and available if multi-select returns.
- Modern and Classic both.
- The live E2E migration test now types the workspace's site URL and checks the matched name.

**Why the destination URL is matched, not free:** a migration can only land in a governed workspace (the API resolves the site from the workspace and never accepts a typed one). Matching keeps that guarantee while giving the panel the same shape as the source.

**Rejected:**
- *Keeping the workspace dropdown as well:* two ways to say the same thing.
- *Sending a typed destination URL to the API:* breaks the governed-only rule.

### 2026-10-09 · Create workspace: the AI-ready question is hidden behind a flag; the request answers "No"

- **What:**
  - New flag `featureFlags.aiReadyQuestionEnabled` (`NEXT_PUBLIC_AI_READY_QUESTION_ENABLED`, default **off**).
  - While off, the Modern and Classic create conversations don't ask "Do you want to make this workspace AI-ready?". Every new request starts with `aiReady: false` (`startBody()`, also used by Start over), and the Live Summary hides the AI-ready row.
  - Turning the flag on (and redeploying the web app) brings the question back unchanged.
- **Backend:** no change needed. The policy rule still requires an answer and receives "No", recorded as "Not AI-ready".
- **Why the frontend sends "No" rather than the backend defaulting it:** a backend default would weaken the "every workspace declares it" rule for all clients. The user said a backend change was only needed "if need".
- **E2E:** the create tests now assert the question isn't asked. `live-external-collaboration` answers it only if it appears.

### 2026-10-09 · "Manage workspace still shows deleted sites": they are the demo estate, not deleted sites

- **Live API check:** 8 workspaces. One is real (IT-DMSDemoSite001-INT). Seven are the demo seed (`ws-meridian`, `ws-legacy-fs`, `ws-orion`, `ws-cedar`, `ws-atlas`, `ws-svcops`, `ws-hr-policy`), all on `contoso.sharepoint.com`.
- **Cause:** `app/db/bootstrap.py` seeds the demo estate into an empty database, which is how they reached the live database. Tenant sync marks a workspace Deleted only on a definite "not found" from the tenant. These were never in the tenant, so they stay as seeded.
- Real deleted workspaces are already left out of the working lists.
- **Not changed:** removing them deletes production rows, so that waits for the user's approval.

### 2026-10-09 · Migration picker: libraries, drill-down tree, and several files and folders per migration

**Asked:**
- The destination should work like the source: site, document-library dropdown (all libraries listed), then the library's structure shown ShareGate-style.
- Drill down and pick at folder or file level, on both sides.
- Mid-task: "they should be able to choose multiple items to migrate".

**What changed** (branch `feature/migration-sharepoint-browser`)

- **API browse endpoints** (read-only):
  - `GET /migrations/sharepoint/libraries?siteUrl=` lists document libraries.
  - `GET /migrations/sharepoint/items?siteUrl=&library=&path=` lists one folder level (folders first; up to 2,000 entries, then `truncated`).
  - New `app/providers/sharepoint_browse.py`: Graph through the access provider's app identity, or demo content locally.
- **Migration request:**
  - `sourceItems` (paths from the library root, up to 500) and `destinationLibrary` (default "Documents").
  - Validation refuses:
    - `..` in a path;
    - an item inside another picked folder;
    - two picks with the same name (they would land in the same place);
    - items combined with `sourceFolder`;
    - a destination inside a picked folder (same site and library).
- **No database change:**
  - Items and the destination library are kept in the existing `source_location` / `destination_location` JSON columns, which the UI reads only for file-share jobs.
  - `MigrationJobOut` exposes them as `sourceItems` / `destinationLibrary`, and nulls the location fields for SharePoint jobs.
- **Engine (`migration-manager`):**
  - `SharePointLocation.items`, validated the same way.
  - `SharePointClient.walk_items` yields each picked file or folder under its own name, then the folder's contents (parents first).
  - `enumerate_source` uses it when items are set. Shared `_item()` mapping.
  - The destination library was already supported.
- **UI** (Modern and Classic `new-migration-page`, shared `components/operations/sharepoint-picker.tsx`):
  - **Source:** site URL → library dropdown → tree with checkboxes. A ticked folder covers its contents (shown ticked and disabled). Picked items appear as removable chips; nothing ticked means the whole library.
  - **Destination:** workspace → library dropdown → tree to select a folder (or the library root) → optional new subfolder → "Copied into …" summary.
  - Folders load one level at a time, with loading, empty, error/retry and truncated states.
  - History and details list the picked items and the library.
- The live E2E migration test now fills `destinationNewFolder`.

**Why these choices**

- **Lazy, one level per call:** large libraries stay fast, and nothing is walked until someone opens it.
- **Picked items land under their own names** in the destination folder, as ShareGate does. Duplicate names are refused rather than silently merged.
- **One job, not one job per pick:** single files can't be a job today, and one job gives one report.

**Security note**

- Browsing uses the API's app identity: any signed-in Polaris user can list any site they can name. This is the same reach migrations already have (a migration can copy any library it is pointed at).
- Restricting both browsing and migration sources to sites the user can access is a possible follow-up.

**Release safety:** the engine rejects unknown fields (`extra="forbid"`). An engine older than this change refuses an items request (the job fails) instead of copying the whole library. Both deploy from the same master push.

**Rejected:**
- A full recursive tree load: slow on big libraries.
- Free-text folder paths only: what was asked to replace.
- New DB columns: the JSON columns already exist and are persisted.

### 2026-10-09 · DMS content types: wait for SharePoint, REST fallback, and a Retry button instead of a script

**Problem:** IT-DMSDemoSite001-INT showed "content types weren't added: Graph 400 invalidRequest: Could not find file Project Proposal Template.docx". The remedy told the owner to run `scripts.apply_content_types`.

- The file is in the repo (`app/site_templates/tpl-dms/files/`), and a missing file would raise Polaris's own "missing files/…" error. So the message comes from SharePoint.
- Polaris uploads the file, copies it into the content type (`copyToDefaultContentLocation`), and straight away sets it as the document template. SharePoint hadn't made the copied file visible yet.
- The failing step was first, so the Deal Document Set wasn't attempted either.
- Not verified against the tenant: local machines have no tenant credentials, and production secrets weren't copied locally.

**What changed** (branch `feature/dms-content-type-retry`)

- **`content_types.py`:**
  - `copyToDefaultContentLocation`, the documentTemplate PATCH and the Document Set default-content PATCH now wait and retry (3, 6, 12, 20 s) when SharePoint answers "Could not find file". Any other error fails at once.
  - If Graph still can't set the template, the file is uploaded straight into the content type's resource folder (`_cts/<name>`) and `DocumentTemplate` is set over SharePoint REST, the way SharePoint's own tools do.
- **`sharepoint_rest.call`** accepts raw bytes (`content=`).
- **Retry:**
  - New `POST /workspaces/{id}/control-gaps/{step}/retry` (`services/template_repair.py`). For an owner, it re-runs the template's content types; it's safe because every step finds before it creates.
  - On success it closes the gap. On failure the gap stays open with SharePoint's reason. Both outcomes are audited.
  - `ControlGapOut.retryable` marks gaps Polaris can retry: today only "content types weren't added".
- **UI:** the Policy violation dialog (Modern and Classic) shows **Retry** for retryable gaps, next to "Mark as applied".
- **Remedy text:** "Use Retry here…"; the script stays as the administrator's fallback.

**Why:** owners shouldn't need a shell, credentials or a script to finish a workspace. The common cause is timing, which the code should absorb.

**Rejected:**
- *Only telling users to re-run the script:* the original complaint.
- *A fixed long sleep before the PATCH:* slows every workspace.
- *REST only:* Graph works on most sites, and REST may not be configured everywhere.

**Follow-ups:**
- Existing affected workspaces (IT-DMSDemoSite001-INT) need **Retry** once this is deployed.
- If it still fails after the REST fallback, the next step is reading the site's `_cts` folder with tenant credentials.

### 2026-10-09 · Group explorer: link to Microsoft Entra when effective members exceed 2,000

- **What:** when the effective-members view is truncated (more than 2,000 users), the popup says so and links to the group's Members page in the Microsoft Entra admin center (`entra.microsoft.com/#view/Microsoft_AAD_IAM/GroupDetailsMenuBlade/~/Members/groupId/<id>`). The link opens in a new tab with `noopener noreferrer`. Modern and Classic.
- **Why:** paging thousands of users in a popup isn't useful. Entra already lists, searches and exports large groups.
- **Read-only caveat:** Polaris can't make the Entra portal read-only. What the viewer can do there is decided by their own Entra role (any member can usually view; only group owners or admins can edit). The link text says this.
- **Rejected:** raising the cap or paging in the popup (slow, many Graph calls); a CSV export (possible later if wanted).

### 2026-10-09 · Nested Entra ID group explorer in the Security Group Members popup

**What changed** (branch `feature/nested-group-explorer`, from `feature/rot-intelligence-dashboard`)

- **Popup (Modern and Classic `GroupMembersDialog`):**
  - A nested group opens inside the same popup.
  - Header: breadcrumb path, back arrow, group name, type and direct member count.
  - Group rows show their type and direct member count. Each row has Open (row click or chevron) and a separate Remove button, which asks for confirmation and doesn't navigate.
  - Loading, empty and retry states. An error never closes the popup.
  - Each level keeps its scroll position. Loaded groups are cached for the session (2 minutes); a change refreshes the current group and drops the cached parents.
  - "View all effective members": a read-only list of everyone in the group, through nested groups.
- **Service (`group_service`):**
  - `detail`, `add` and `remove` take `via`, the chain of group IDs from the group that grants access down to the parent.
  - Every call re-verifies the chain. The first group must grant access, as before. Each next group must be a direct group member of the one before.
  - Refused: chains over 10 deep, and repeats (membership loops).
  - Adding a group that is already on the path is refused (it would nest a group inside itself).
  - New `effective_users`.
  - Audit details now carry the member's object ID, the group ID and the nested path.
- **Routes:**
  - `?via=` on `GET`, `POST` and `DELETE /workspaces/{id}/groups/{ref}[/members…]`.
  - New `GET /workspaces/{id}/groups/{ref}/effective-members`.
  - `GroupMemberOut` gains `groupRef`, `groupType` and `memberCount`.
- **Graph provider:**
  - `group_members` also selects `groupTypes`, and asks `/groups/{id}/members/$count` (`ConsistencyLevel: eventual`) for up to 25 nested groups. A failed count shows no count and is not an error.
  - New `effective_users` (`/transitiveMembers/microsoft.graph.user`, paged).
  - `_send` accepts extra headers.
  - Non-user, non-group directory objects (devices, service principals) are still skipped.
- **Local only:**
  - The in-memory provider can seed memberships and owners.
  - `deps.build_access` seeds IT-UniquePermission-DemoGroup > IT-FranceUsers > IT-Paris-Team. Eleanor owns the top two, so Paris-Team shows the read-only case.

**Why**

- Nested groups were listed but couldn't be opened. `detail` refused any Entra group that doesn't grant access directly, so a guessed ID can't be used to edit an arbitrary tenant group.
- A verified path keeps that guarantee: a nested group is reachable only through real memberships from a granting group.

**Safety rules kept**

- Editing rules are unchanged and apply to nested groups too:
  - only workspace owners can edit;
  - the caller must own the group in Entra, or it must be the workspace's Polaris group;
  - dynamic, synced and mail-enabled groups are read-only.
  - So a nested group is read-only unless its editability is verified.
- Remove acts on direct members of the group being viewed only. A user who is in a parent only through a nested group can't be removed from the parent ("They aren't a direct member of …").
- No group is ever deleted. SharePoint unique-permission detection, inheritance, assignments and workspace workflows are untouched.
- No new Graph permissions: `GroupMember`/`Group.ReadWrite.All` and `User.Read.All` already cover `members`, `$count` and `transitiveMembers`.
- No database changes. Tokens are never logged.

**Alternatives rejected**

- *Allowing any group ID the caller can see:* this would let a workspace owner read any tenant group through this workspace.
- *Server-side session state for the path:* the API is stateless; re-verifying the path costs one `members` call per level.
- *Showing transitive members in the normal list:* direct-only keeps "Remove" honest.

**Follow-ups**

- Counts beyond the first 25 nested groups are omitted (to bound Graph calls).
- The effective-members view is capped at 2,000 users (shown as "N+").

### 2026-10-09 · AI ROT Intelligence: redesigned ROT page on the existing API (front end only)

**What:** `components/shared/operations/rot-detection.tsx` rewritten as a tabbed dashboard, at the same route and nav entry.
- **Header:** New scan, Export report, Scan history, and the latest-scan status.
- **Tabs:**
  - **Overview:** six KPIs, a clickable SVG doughnut (clicking a category filters File intelligence), savings bars with "Not available" for unrealised savings, sites requiring attention from history, approval status, recent scans.
  - **Scan configuration:** the existing run form plus schedule and rules, each marked Active or Coming later.
  - **File intelligence:** the existing filters plus library, type, size and date; sorting, 50-row pages, multi-select and the existing decisions; a details drawer.
  - **Approvals:** behind `NEXT_PUBLIC_ROT_APPROVALS_ENABLED`, default off.
  - **Remediation:** the "Remediate later" queue, with execution not available.
  - **Scan history:** with filters.
- **API:** reuses `listAssessments`, `getAssessment`, `startAssessment`, `decideRot` and `downloadAssessmentCsv`, unchanged.
- **Labels:** reasons are labelled "Rules-based, not AI-generated". Potential savings say "potential, not guaranteed". Each file is counted once.
- **Top bar responsiveness** (shared Modern top bar): on wide screens only, the breadcrumb shows its section and the "RenOrisX Home" link appears; the breadcrumb and search box can shrink. This removes a horizontal overflow of up to 219px on several pages at 768–1280px, partly introduced by the breadcrumb.
- **No backend, schema or endpoint changes.**

**Backend gaps** (reported to the user; each needs approval):
- the ROT items don't return owner, file URL or matched duplicate ID (the inventory has them);
- no approvals API or persistence;
- no remediation execution;
- no near-duplicate, semantic AI, sensitive-information or retention checks;
- no day-based thresholds;
- no scheduler and no cancel;
- no protected/excluded tracking;
- no tenant-wide scan.

**Rejected:**
- A charting library (SVG is enough, with no new dependency).
- Local-only approvals that look persisted.
- Calling the rules "AI".

### 2026-10-08 · Home split, movable tiles, Copilot Governance and AI Foundry Governance (test data)

**What:**
- **Home:** the welcome banner, six capability tiles and Recent activity, per the user's screenshot.
  - **Workspaces → Overview** now shows the governance dashboard: Platform overview, Recent workspaces, Active migrations, Needs attention, the command bar and KPIs (`HomeDashboard variant="workspaces"`).
- **Tiles:**
  - "AI Agent Governance" is replaced by "AI Document Generator" (Preview: demo engine until Azure OpenAI is configured).
  - Copilot Governance is now Preview and opens its pages.
  - Tiles can be reordered by dragging (HTML5 drag and drop) or with Alt+← / Alt+→ on a focused tile, announced to screen readers.
  - The order is saved per browser in `localStorage` (`renorisx-home-tile-order`), as a viewer convenience, with "Reset order".
- **Copilot Governance** (Agents → Operations, expandable): Overview, Access & Sharing, Copilot Notebooks, Data Protection, Usage & Audit, Policy Violations.
  - **API:** `GET /copilot/{overview,access,notebooks,data-protection,usage,violations}` from `app/providers/copilot_governance.py`.
- **AI Foundry Governance** (replaces "Agent Governance" in the nav; the agent governance page still exists):
  - **Pages:** Agent Inventory, Agent Approvals, Knowledge Sources, Connectors & Permissions, Security Policies, Monitoring & Lifecycle.
  - **API:** `GET /ai-foundry/governance` from `app/providers/ai_foundry_governance.py`.
- **Test data:** both sources are deterministic test data, and every response carries `source: "demo"` and a note shown on each page.
  - The provider modules name the real sources: Graph Copilot usage reports, Purview, SharePoint Advanced Management, Azure Resource Manager (Foundry accounts, deployments, RAI policies), the Foundry agent APIs and Cost Management.
  - Approve and Reject aren't offered for Foundry approvals until the connection exists.

**Why:** the user's requests ("add these options with test data", "AI Foundry Governance instead of Agent Governance", the six Agent Governance options, the Home and Workspaces Overview screenshots, movable tiles).

**Rejected:**
- Hard-coding test data in the pages (an API seam lets the real sources replace it).
- A drag-and-drop library (native drag events are enough).
- Shared or server-side tile order (not asked for; a per-viewer preference).

### 2026-10-08 · Sectioned, collapsible navigation: Workspaces / Environments / Agents / Administration

**What** (Modern only; Classic unchanged):
- **Sections:** Home stays pinned. Four collapsible sections in the user's structure, each with a product mark: Workspaces (SharePoint), Environments (Power Platform), Agents (AI Agent), Administration (building).
- **Sub-headings:**
  - Workspaces: "Operations" (Migrations, Archive & Restore) and "SharePoint & Teams Governance" (Access Reviews … Taxonomy);
  - Environments: "Power Platform Governance";
  - Agents: "Operations" (AI Document Generator).
  - `NavItem.heading` renders a sub-heading; `NavItem.planned` adds a "Planned" chip.
- **New pages** (`components/shared/section-pages.tsx`, existing APIs only):
  - **Workspaces Overview:** counts by status, guests, AI-ready and type, plus Recent workspaces and Needs attention.
  - **Power Platform Policy Violations:** apps and flows failing DLP (`dlpCompliant`), with the demo-data note.
  - **Agent Governance:** every agent's status, classification, data answers, last review and review due, with "Run governance review" (existing `reviewAgent`, owners only).
- **Planned:** Power Platform Access Reviews, Certifications, Recertify & Renew and Copilot Governance open a "Planned" page that says nothing exists yet, and links to what does.
- **Removed from the nav (pages still exist):** the Governance-group entry "Policies & Compliance" (`/platform/policies`), because the user's list doesn't include it.
- Every nav icon is still distinct.

**Why:** the user's requested left-nav structure.

**Rejected:** inventing Power Platform review or certification data, or a Copilot governance page, with nothing behind them.

### 2026-10-08 · Create AI Agent redesign; production image optimisation; "Cloud Governance"

**What** (front end only; branch `feature/renorisx-create-agent-redesign`, uncommitted pending approval):
- **Create Agent** (`components/shared/ai/agents-create.tsx`), layout only:
  - a banner with the AI Agent icon, the user's heading and text, faint wave artwork, product logos and the supplied robot (a smaller robot below the text on phones);
  - a vertical stepper with numbers, outline icons, subtitles, check marks, a connecting line and the active step highlighted (a compact "Step n of 6" bar below lg);
  - Agent details in two columns: name, description and business purpose on the left; division, a light-blue accountable-owners panel and a "Good agent names" panel on the right;
  - a sticky footer with Cancel, Back (steps 2–6), Next, and on Review, Save as draft and Create Agent.
  - **Unchanged:** state, step validation, the people pickers (live directory), Save as draft (existing draft persistence) and `createAgent`.
  - The required markers match the existing rules: Description stays optional. Character counts are shown without a limit, because the service sets none (the mockup's "/500" would have been a new rule).
- **Sidebar:**
  - sentence-case group rows (15px) with 24px product marks, the open group highlighted;
  - the subtitle under RenOrisX is now "Cloud Governance" (Modern sidebar and `/platform`; Classic unchanged).
- **Top bar:** a breadcrumb (Home › section › page) from `sectionLabelOf()` in nav-config.
- **Assets** (`components/shared/brand-image.tsx`, `public/brand/renorisx/v2/`):
  - every RenOrisX image is WebP at its display size: 48px (navigation) or 128px (cards and banners), the hero 1200px (624 KB PNG → 33 KB), and the robot 480/960px with transparency (39/97 KB, from a 1.3 MB PNG);
  - 24 icons cut cleanly from the user's second sheet;
  - explicit width and height on every image; lazy below the fold; the banner artwork fetched with high priority;
  - `/brand/renorisx/v2/*` served `public, max-age=31536000, immutable` (next.config `headers()`). A changed image goes in a new folder (v3).
  - The logo was already an inline SVG. The Microsoft product icons are raster artwork with no vector source, so they are size-matched WebP rather than SVG.
- **Measured** (local production build, Lighthouse 12 desktop, Modern theme):
  - Home: 57 → 95 (images 1,207 → 110 KB; page 1,847 → 751 KB);
  - Create Agent: 68 → 91 (images 188 → 111 KB, robot included).
  - TBT also fell (1,750 → 90 ms on Home), though local TBT varies between runs.

**Rejected:**
- `next/image` optimisation: `images.unoptimized` is set deliberately, and turning it on would change production configuration.
- Base64-embedding images.
- An icon CDN.
- Recreating the robot.

### 2026-10-07 · Redesign uses the supplied product icon sheet; no repeated sidebar icons

**What:**
- Cut the eight icons from the user's sheet (Copilot, Power Platform, AI Agent, Apps, SharePoint, Teams, Flows, Azure Storage) into transparent 256px PNGs in `public/brand/renorisx/`:
  - names: `copilot`, `power-platform`, `agent`, `apps`, `sharepoint-365`, `teams-365`, `flows`, `azure-storage`;
  - the background was removed by filling in from the edges, so the white S and T and the Copilot gap stay, and a 2px edge softening avoids a white rim on the dark sidebar.
- `brandIcon()` in `m365-icons.tsx` renders them, and they replace the drawn marks on the banner, cards and sidebar.
- **Sidebar:** every heading and item has a distinct icon (29 entries, no repeats, checked by script).
  - **Headings:** SharePoint (Workspace Governance), sync arrows (Operations), Power Platform, Copilot (AI & Copilot), shield (Governance), building (Administration).
  - **New item icons:** Create Workspace → folder-plus; Archive & Restore → Azure Storage; PP Overview → dashboard; Create Environment → package-plus; Apps / Flows → product art; AI Overview → brain-circuit (the sparkle glyph is reserved by the design system); My Agents → agent art; Policies & Compliance → book-check; Access Reviews → user-check.

**Why:** the user supplied the exact icon sheet and asked for the sidebar icons not to repeat.

### 2026-10-07 · Redesign matched to the mockup (sidebar icons, all-caps groups, product marks)

**What:**
- **Sidebar:**
  - all-caps group headings, each with an icon: Workspace Governance (tiles), Operations (migration arrows), Power Platform, AI & Copilot, Governance (shield), Administration (gear);
  - colour product icons on Power Platform Overview / Environments / Apps / Flows and AI Overview (`m365-icons.tsx`: `EnvironmentIcon`, `AppsIcon`, `FlowsIcon`, `GovernanceIcon`, `WorkspacesIcon`, `AdminIcon`, fuller `CopilotIcon`);
  - rows h-9 with 18px icons;
  - Modern sidebar width 14rem → 17rem (`--shell-sidebar-width`, used only by the Modern shell).
- **Home:**
  - the banner is light blue with the supplied wave artwork faded, and SharePoint, Teams, Copilot, Power Platform and OneDrive logos, as in the mockup;
  - cards use the SharePoint, migration, archive, Power Platform, Copilot and agent marks;
  - Platform overview follows the mockup's order: workspaces, active policies (not reported; the sub-line shows workspaces with violations), active agents, migrations, archived data;
  - Needs attention uses the mockup's wording and coloured icons;
  - the command bar, KPI row and recent activity sit below the mockup sections.
- **Top bar:** search placeholder "Search workspaces, agents, apps…".

**Why:** the user asked for the page to look exactly like the mockup, with icons for Workspace and Operations and the other small icons.

**Kept honest despite the mockup:**
- Copilot Governance stays "Planned", not "New".
- Power Platform stays "Preview", not "Available".
- Active policies and Archived data show no invented figures.
- The migrations description doesn't claim On-Premises.

**Rejected:**
- Removing the command bar and KPI row (existing functions, and the user's earlier spec 17).

### 2026-10-07 · Redesign uses the supplied RenOrisX artwork

**What:**
- The Home banner uses the supplied cloud/mountain illustration (`public/brand/renorisx/hero-clouds.png`) and the supplied SharePoint, Exchange, Teams and OneDrive logos, as `/platform` does.
- Feature cards and Platform overview use the supplied icons (`workspaces`, `migration`, `archive`, `insights`, `ai`).
- Power Platform and AI Agent Governance keep drawn marks, because no supplied artwork exists for them.

**Why:** the user pointed out the missing mountain artwork and that the icons weren't the originals. This overrides the brief's "no mountain illustrations" line.

**Rejected:** keeping the hand-drawn SVGs where originals exist.

### 2026-10-07 · RenOrisX Home and navigation redesign (Modern theme, branch feature/renorisx-home-redesign)

**What** (front end only, Modern theme only; Classic and `/platform` unchanged):
- **Sidebar:**
  - collapsible groups in the user's order: Workspace Governance, Operations, Power Platform, AI & Copilot, Governance (now with Policies & Compliance → `/platform/policies`), Administration;
  - Home always visible; one group open at a time, the current page's group opening itself, Workspace Governance open on Home;
  - live counts, blue active item and the scrolling sidebar kept;
  - group names in sentence case with Power Platform / Copilot marks;
  - the same page ids, so every route is unchanged.
- **Home:**
  - "Welcome to RenOrisX" banner with Microsoft 365 product marks;
  - six feature cards with honest availability: Available for Workspace Governance, Migrations, Archive & Restore; Preview for Power Platform and AI Agent Governance (demo or simulated parts, explained in the tooltip); Planned for Copilot Governance (no link);
  - the command bar (every existing action) kept;
  - Platform overview built from live endpoints (workspaces, governance violations, agents, migrations; "Archived data — Not reported yet"), with the KPI row kept;
  - Recent workspaces, Active migrations and Needs attention (failing policy rules, workspaces with unique permissions, access reviews due, certifications due, approvals pending — each from its governance source);
  - Recent activity kept.
- **New files:** `components/shared/m365-icons.tsx` (SVG product-style marks) and `components/dashboard/renorisx-home.tsx`.

**Why:** the user's approved visual reference and brief ("UI/UX change only").

**Notes:**
- The design system forbids all-caps micro labels, raw palette colours and icons on tinted tiles, so group names are sentence case, colours are theme tokens, and marks sit in sized slots.
- The Needs attention row says "Failing policy rules": the sidebar's Policy Violations badge counts workspaces in Policy Violation status, and changing that metric would be a backend change.

**Rejected:**
- Changing Classic (the user had asked earlier to keep its look).
- Inventing figures for Active policies or Archived data (no source exists).
- Linking Copilot Governance to anything.

### 2026-10-07 · AI & Agents, Power Platform, assessment, taxonomy, governance pages (spec 11–24)

**What:** see `docs/design/ai-agents-and-platform.md` for the full reference.
- **Navigation:** both themes gain Power Platform (5 pages), AI & Agents (5), Pre-Migration Assessment, AI-Driven ROT Detection and Taxonomy, and "Manage Workspaces" is renamed.
  - The Governance and Administration pages that said "Coming soon" now work: Access Reviews, Policy Violations, Approvals, Access Governance, Audit, Settings.
  - All new pages live in `components/shared/**` and are routed through `components/shared/views.tsx`, so both themes show them without changing either look.
- **Storage:** a generic JSON record store, `app_records` (migration 0021), for agents, AI sources, drafts and outputs, environment requests, assessments, term sets and tags, and access-review sign-offs.
- **Agents:** a six-step wizard and Manage Agents with tabs and actions. The governance rules mirror the workspace rules (external sharing ⇔ External Limited; two owners; organisation-wide audience refused for sensitive agents; 180-day review). Copilot Studio publishing is simulated and says so.
- **AI Document Generator:**
  - **Inputs:** sources (file, transcript, audio and video refused honestly, SharePoint URLs), plus a configurable action selector.
  - **Templates:** Project Proposal with the 17 spec fields, plus five more and Custom.
  - **Working with a draft:** an editable preview with Regenerate, Edit, Edit with AI, Download (Word, PowerPoint, Excel, PDF) and Save to workspace. Saving to a DMS workspace creates a Project Proposal document.
  - **Other flows:** Summarise with "Ask AI to update this output…", and the Create AI Output wizard.
  - **Engines:** the demo engine is the default, grounded in the source by construction; Azure OpenAI is used when configured.
- **Power Platform:** governed environment requests (Production needs approval by someone else) plus a demo inventory of environments, apps and flows.
- **Home:** one compact row of KPI cards (My Workspaces, My Teams, My Agents, AI-ready Workspaces, Environments, Apps, Flows).
- **Assessment:** seven areas, a rules-based ROT model with an AI hook, CSV export and audited decisions, with no delete action. Inventory comes from Graph when configured, otherwise a labelled demo inventory.
- **Taxonomy:** seven term sets, owner tagging of workspaces, a coverage and AI-readiness score, and an explanation of AI and Copilot readiness. The SharePoint Term Store has a seam ready.
- **Dashboard:** the "Access reviews" pending-action count was a hard-coded 5. It now counts reviews due that the caller can sign off.
- **CORS:** `Content-Disposition` is exposed, so downloads keep their file name.

**Why:** the user's spec sections 11–24, to be merged and deployed when complete, with instructions for anything outside deployment.

**Rejected:**
- Front-end-only mock data (the spec asked to extend the data model).
- A table per entity (one JSON record store is enough for document-shaped data).
- New Python packages for Office export.
- Calling an LLM without configuration, or inventing values when no model is connected.
- An automatic ROT delete.
- Theme-specific copies of each page.

**Built with five parallel helpers** on disjoint files, then integrated: the Home "My Agents" count uses the agents service, so it matches My Agents (it had read a raw kind before the demo agents were seeded); the KPI test now creates a real agent; safe lint fixes applied to the new files.

### 2026-10-07 · "Do you want to enable file archiving for this workspace?"

**What:** a required Yes/No question in both create flows (after AI-ready), stored as `Workspace.file_archiving`.
- **Policy:** rule `file-archiving-declared` (Blocking when unanswered); migration 0020.
- **Owners:** can change it in Manage Workspace via `PUT /workspaces/{id}/file-archiving`, owners only, audited "set file archiving".
- **When it's off:**
  - `file_archive_service` refuses new archive previews and jobs ("File archiving is turned off for this workspace…").
  - Reactivating files already archived stays allowed.
  - Archive & Restore leaves such workspaces out of the archive form and says how many and why.
- **Older workspaces:** `None` (never asked) keeps archiving available and reads "Enabled (not asked)".

**Rejected:**
- Treating unanswered older workspaces as off (it would silently take away a feature people use).
- Hiding the reactivate action (files already archived must stay recoverable).
- Making it a tenant setting (the user asked per workspace).

### 2026-10-07 · DMS content types in the real SharePoint library

**What:** the DMS Template's content types are now added to the SharePoint site, in the "Applying workspace template" step straight after the site script.
- `app/providers/content_types.py` (`ContentTypes`):
  - activates the Document Sets site feature (SharePoint REST);
  - creates 8 deal site columns (group "Polaris") from the manifest's `sharedColumns`;
  - creates the "Project Proposal" (from Document) and "Deal Document Set" (from Document Set) site content types.
- **Project Proposal:** gets "Project Proposal Template.docx" as its document template.
- **Deal Document Set:** gets the 3 default documents, with the deal columns shared and shown on its welcome page.
  - Files are staged in the site's default library, copied with Graph `copyToDefaultContentLocation`, then the staging folder is deleted.
- **Project Documents:** content types are enabled on it (REST MERGE) and both are added (Graph `addCopy`), with the library's Polaris columns linked to its Project Proposal.
  - Each step finds by name before creating, so re-running repairs instead of duplicating.
- **Supporting changes:**
  - `SiteTemplate` gains `content_types` and `files_dir`; the `tpl-dms` manifest defines the shared columns.
  - `GraphProvisioner.apply_template` runs it, and failures become a control gap with a remedy.
  - `GraphProvisioner.apply_content_types` and `scripts/apply_content_types.py` cover existing sites.
  - `SharePointRest.call` takes extra headers; the Graph `_request` can upload bytes.
- **Tests:** `tests/test_content_types.py` (5), using a stateful fake tenant, including a second apply that creates nothing.

**Why:** the user's DMS site had SharePoint's default New menu. The manifest described the content types, but nothing applied them (see the correction the same day).

**Rejected:**
- Site script verbs (`createContentType` can't set a document template or Document Set default content).
- CSOM `ProcessQuery` XML (fragile to hand-write; Graph's content type API covers templates and document sets app-only).
- Power Automate or PnP provisioning (not in the API's runtime).
- Reusing the list-level Polaris columns as the set's shared columns (they aren't site columns, and shared columns must be).

**Not yet verified on the tenant:** my permission settings blocked the trial on IT-dmstest2-INT. The user runs `scripts.apply_content_types` there first; the same code runs at provisioning after the next API deploy.

**Still Polaris-only:** approval and records act on the Documents tab's items, not on SharePoint files.

### 2026-10-07 · DMS Documents tab: edit properties, visible submit refusals; collapsible workspace list

**What:**
- **Edit properties** (Documents tab row menu and the details sheet), using the existing `PATCH /dms/.../items/{id}`.
  - **Files:** name, Assigned To, Approver, Effective and Review dates, Classification.
  - **Deal Document Sets:** deal metadata, pushed to their documents. The set's own classification now follows its deal Classification, as at creation (`dms_service.update`).
  - It is hidden where the API would refuse: Published Documents, records, folders, and documents pending approval.
- **Submit for approval:** says up front when it can't go (no Approver, or the Approver is the submitter), disables the button and offers "Edit properties".
  - Refusals from the API now show inside the open dialog or sheet.
  - The dialog only closes on success (`run` and `act` return whether they succeeded).
- **Manage Workspace (Modern):** choosing a workspace collapses the list into a narrow "Workspaces (n)" rail, so the tabs get the full width. The rail expands it again, and a button in the list header collapses it by hand. Classic is unchanged.

**Why:** the user submitted a proposal whose Approver was themselves. The API refused ("You can't approve your own submission"), but the message showed in the panel's alert behind the details sheet, so nothing seemed to happen, and Pending Approval stayed empty. There was also no way to change a document's Approver after creating it.

**Rejected:**
- Allowing self-approval (it defeats the four-eyes rule).
- A toast for errors (the project has no toaster, and errors belong next to the action).
- Remembering the collapsed state across visits (not asked for; choosing a workspace collapses it anyway).

### 2026-10-07 · Site script views: "query" must come before "rowLimit"

**What:** `test_scripts_are_valid_site_scripts` now also fails if a view's `query` key comes after `rowLimit`.

**Why:** confirmed on the tenant. The same `tpl-dms` content was rejected ("Parameter query is missing") with `query` as the last key, and accepted once the keys followed Microsoft's documented order. SharePoint's site-script parser is order-sensitive here, which the JSON schema doesn't say.

### 2026-10-07 · tpl-dms views: keys in Microsoft's documented order

**What:** each `addSPView` in `tpl-dms/site-script.json` now lists its keys as `verb, name, viewFields, query, rowLimit, isPaged, makeDefault`, Microsoft's documented order. Content is unchanged.

**Why:** after the all-items queries were added, SharePoint still returned "List subaction 7 (addSPView) is invalid. Parameter query is missing" at the same position. Every view does have a query: Windows PowerShell's `ConvertFrom-Json` sees it, and the published schema lists `query` as required. In ours, `query` was the last key; in Microsoft's examples it follows `viewFields`. It isn't confirmed that SharePoint cares about key order, but this is the cheapest difference to remove.

**Rejected:** guessing at the CAML first. `Test-DmsViews.ps1` (scratchpad) tests each view on its own, so the next change is based on evidence.

### 2026-10-07 · tpl-dms: every view needs a query

**What:** the two "All Documents" views in `tpl-dms/site-script.json` (Project Documents and Published Documents) had no `query`. SharePoint rejected the whole site script: "List subaction 7 (addSPView) is invalid. Parameter query is missing." Both now use an all-items query, `<Where><IsNotNull><FieldRef Name="ID" /></IsNotNull></Where>`. `test_scripts_are_valid_site_scripts` now fails for any `addSPView` without a query. Checked: it fails on the old file and passes on the fixed one.

**Why:** `addSPView` treats `query` as required, although the schema allows leaving it out. The local tests only validated verbs and field IDs, so the error first appeared at publish time.

**Rejected:**
- An empty `query` (likely still read as missing).
- An `OrderBy`-only query (not certain SharePoint accepts it without `Where`).
- Dropping the views (the default view would lose the Polaris columns).

**Follow-ups:** commit, and deploy with the next API release. Publishing reads the file locally, so the tenant fix doesn't wait on the deploy.

### 2026-10-07 · DMS Template: libraries, content types, document sets, approval in code, records

**What:** a sixth workspace type, `DMS Workspace` (template "DMS Template", `tpl-dms`).

- **Site script.**
  - **Project Documents:** custom columns Assigned To and Approver (User), Document Status, Effective Date, Review Date and Classification. Views: All Documents, Checked Out, Assigned to Me, Pending Approval and Approved.
  - **Published Documents:** the same columns.
- **Content types.** Project Proposal (document template "Project Proposal Template.docx", the renamed `SharePoint_Content_Type_Sample_Template.docx`) and Deal Document Set (default content Deal Summary.docx, Due Diligence Checklist.xlsx and Investment Committee Deal Review.pptx, from `Inputfile/`). Both are described in the manifest, with the files in `site_templates/tpl-dms/files/` and `public/dms-templates/`.
- **Demo library.** In Polaris, behind provider seams (`app/providers/dms.py`: `DocumentContent`, `RecordsProvider`), stored in `dms_items` (migration 0019, JSON per item).
- **Documents tab (Manage Workspace).**
  - **Navigation:** a library switch, view chips (including Recently Viewed from opens), and the SharePoint-style "Create or upload" menu.
  - **Document sets:** a document-set breadcrumb and a shared-metadata panel.
  - **Items:** a details sheet, check-out and check-in, delete, and the template download.
- **Approval workflow** (`app/services/dms_service.py`, in code, not Power Automate):
  - **Submit:** owner/member → Pending Approval, and the approver is notified.
  - **Approve:** approver only, not their own submission. The document is marked Approved, an approved copy is published to Published Documents, approval metadata is recorded, and the owner is notified ("Project Proposal Approved" with the requested body).
  - **Reject:** comments are required, and the document stays in Project Documents as Rejected. The owner is notified and the document can be resubmitted.
  - **Notifications:** new kinds `document_submitted`, `document_approved` and `document_rejected` reuse the bell and the mailer (emailed when `NOTIFICATION_SENDER` is set).
- **Records** (DMS workspaces in `RECORDS_DIVISIONS`, default HR):
  - "Make document a record" sets `isRecord`, the declaration date and declared-by, and a Record badge. A record blocks edit, check-out, delete and resubmission.
  - "Remove record status" is only for the workspace's owners or `GOVERNANCE_ADMINS`.
  - The label name mirrors a Purview record label, for later integration.

**Interpretations:**
- **"HR template":** there is no HR workspace template, so records are enabled for DMS workspaces of the HR division, configurable via `RECORDS_DIVISIONS`.
- **"Governance/admin permissions":** there is no such role in the app, so this means workspace owners plus a configurable `GOVERNANCE_ADMINS` list.
- **Opening a file:** opening a demo file downloads its template; no real document content is stored.

**Rejected:**
- Power Automate (the user prefers code).
- Site-script verbs for content types and document sets (not allowed by the template tests, and not app-only friendly).
- A table per entity (one JSON document per item keeps the demo store disposable once SharePoint takes over).

**Fixed during testing:** the create dialog sent pre-filled deal metadata with every content type, so a root Project Proposal showed deal fields. Now only Deal Document Sets carry deal metadata (dialog and service), and a set's classification comes from its deal Classification. A regression test was added.

### 2026-10-07 · External guests drive the label; AI-ready workspaces; Live Summary flag

**What:**
1. **External guests question.** Every template asks "Will external guests need access to this workspace?" (Yes/No). It replaces the old sharing-options question and comes before sensitivity.
   - **Yes:** sets `externalGuestAccess`, sharing to Approved Domains (partner domains are then asked), and the label to the type's `guestSensitivity` (External Limited). The label question then offers only that label, "automatically selected because external guest access is enabled".
   - **No:** offers the standard labels the type permits.
   - **Changing the answer:** the rule (`guestAccessPatch`) replaces or clears the label.
   - **Server side:** `apply_spec_defaults` derives sharing and label from the answer, and `sensitivity-allowed` enforces guests ⇔ External Limited both ways. External Collaboration's `allowed_sensitivities` are now its no-guest labels; it still only allows guests.
   - **Storage:** `externalGuestAccess` and `sensitivityLabel` (`sensitivity`) are stored independently.
2. **AI-ready question** (Yes/No), required by policy (`ai-ready-declared`).
   - Yes shows the supporting text and records `ai_ready` with `rot_cleanup` "Monthly" and `next_rot_assessment` one month out (`app/domain/ai_ready.py`).
   - Nothing is deleted automatically. The assessment is a requirement on the workspace; no job runs yet.
3. **Live Summary feature flag.** `liveSummaryEnabled` in `lib/config.ts`, from `NEXT_PUBLIC_LIVE_SUMMARY_ENABLED` (default true, documented in `.env.local.example`).
   - Off: the panel and its toggle aren't rendered.
   - On: a "Hide / Show live summary" header toggle, remembered per browser (`hooks/use-live-summary.ts`).
   - The implementation stays either way.

**Also:**
- **Summary panels:** both now show External guests, AI-ready and ROT cleanup.
- **Manage Workspace:** both themes show the same three.
- **API:** the spec exposes `guestSensitivity` and `aiReadyRotCleanup`, so the UI doesn't hard-code them.
- **Database:** migration 0018 adds the new workspace columns.

**Why:** the user's specification (rules: reuse components, configuration-driven, business rules not in UI components).

**Rejected:**
- Keeping the three-option sharing question alongside Yes/No (two questions for one decision).
- A client-only rule for the label (the service must enforce it).
- Hard-coding "External Limited" or "Monthly" in components.

**Not merged or pushed,** at the user's request ("I do not want this to be merged now").

### 2026-10-06 · Create flow: no type badge before a type is chosen; site shown by name, linked

**What:**
- **Header badge:** the Modern create flow's header badge now waits for the first answer. Before that, `body.workspaceType` is the placeholder "SharePoint Site", which was shown as if chosen.
- **Links in chat messages:** chat messages can carry a link (`ChatMessage.link`, rendered by `ChatBubble` as a named anchor with the address on hover), in both themes.
- **"Site is ready" message:** it now reads "The SharePoint site is ready: <site title>", linked, instead of printing the URL.
- **Completion link:** the link under "Workspace provisioned" shows the site title, with the URL as its tooltip, in both themes.

**Why:** the user saw the SharePoint badge before choosing anything, and asked for the URL to be embedded in the site title rather than printed.

**Rejected:** turning every URL in message text into a link automatically (it would still print the raw address).

### 2026-10-06 · Create flow: an open answer list no longer covers the conversation

**What:**
- **New hook** `hooks/use-conversation-clearance.ts`, used by the Modern and Classic create flows.
- **Pickers report their height:** both `ChoicePicker`s report their open list's height (`onPopupChange`, via ResizeObserver).
- **Room for the list:** while a list is open, the conversation's bottom padding becomes the list's height plus a safe gap. The gap is 45% of the remaining visible height, clamped to 48–220px, and is recomputed when the panel resizes.
- **Scrolling:** the conversation's own scroll viewport is scrolled smoothly (instant under reduced motion), never the page. A 48px spacer stays when no list is open.
- **Two layout bugs fixed along the way:**
  - The old auto-scroll targeted the inner content `div`, not the ScrollArea viewport, so it barely scrolled.
  - The content was `h-full`, so padding couldn't extend the scroll area; it is now `min-h-full`.
- **Icons:** the Create Workspace icons are reduced from 80px to 64px, at the user's request.

**Why:** the user's brief: the classification and other answer lists covered the current and earlier questions. It was a UI-only change; questions, order, validation and backend are unchanged.

**Measured** (gap from the bottom of the current question to the top of the list, after the scroll settles):
- Modern 1440×900: 227–238px.
- Modern 390×740: 155–218px.
- Classic 1440×900: 230–238px.
- The page's own `scrollY` stayed 0.

**Rejected:** fixed pixel offsets (wrong on small screens). Opening the list downward (no room below the answer bar).

### 2026-10-06 · Create Workspace (Modern): illustrated Governed / Policy checked / Approval controlled

**What:** the three green ticks under "Start workspace request" are replaced by the user's illustrations: a shield with people, a policy document, and an approval chart, each with a tick. They are cropped from the supplied artwork into `public/brand/workspace-request/*.png` (192px). Each crop is faded to transparent with a radial mask, so the artwork's yellow glow ends as a soft halo instead of a square edge. They are shown at 80px with larger labels and wider spacing. Modern theme only; Classic is unchanged.

**Why:** the user's mock-up of the Modern create page.

**Rejected:** cropping without a mask (the cut-off glow left visible square edges). Removing the glow entirely (a yellow fringe stayed inside the shapes).

### 2026-10-06 · PII/GDPR status visible at a glance: header badge and My Workspaces column

**What:**
- **Badge:** a `PersonalDataBadge` ("PII/GDPR: Yes / No / Do not know / Not recorded") next to the sensitivity badge in the Manage Workspace header, in both themes. Yes and Do not know are amber; No and Not recorded are neutral.
- **Column:** a "PII/GDPR" column in My Workspaces, in both themes. It is sortable in Modern.
- **View model:** `personalData` was added to the `Workspace` view model and its adapter.

**Why:** the user couldn't see the GDPR status in the UI. The only place it appeared was a small "Not recorded" menu button in Key information. Their test workspace, `IT-GDPRTEST-CONF`, was created at 2026-10-05 22:00 UTC, before the question was deployed, so it has no answer stored.

**Rejected:** a separate PII filter tab (a sortable column covers it for now).

### 2026-10-06 · PII/GDPR answer shown and editable in Manage Workspace; dev/rjp deployed via master

**What:**
- **Manage Workspace** (both themes) shows "PII/GDPR data" in Key information. Owners and secondary owners can set or change it from a menu (Yes / No / Do not know); everyone else sees it read-only. Workspaces created before the question show "Not recorded".
- **API:** `PUT /workspaces/{id}/personal-data` (owners only, 403 otherwise, 422 for unknown answers), audited as "recorded PII/GDPR answer" with the old and new value.
- **Store:** `set_personal_data` in the memory and Postgres stores.

**Why:** the user saw no PII/GDPR option in Manage Workspace and asked to see it in the UI, merging to master if needed. Only master deploys, so `dev/rjp` was fast-forwarded onto master.

**Consequence, stated to the user:** master, and so staging, now carries everything on `dev/rjp`:
- RenOrisX wordmark, platform POC and AI preview;
- External Limited;
- the PII/GDPR question, which is required when creating a workspace;
- migration 0017;
- hiding deleted workspaces from the working lists.

**Rejected:** a read-only display alone (older workspaces could never get an answer). A free-text field (the answers are a fixed set, enforced by the database check).

### 2026-10-06 · Deleted workspaces are left out of the working lists

**What:** `GET /workspaces` leaves out workspaces with status `Deleted` unless `status_filter=Deleted` is asked for. A new client call, `listDeletedWorkspaces`, feeds Archive & Restore → Deleted in both themes. In that list the workspace name is plain text, not a link to Manage Workspace.

**Why:** the user expected deleted sites to drop out of the UI. They stay in the database and the Deleted view, keep their history, and come back into the lists if the group is restored.

**Rejected:** filtering in each table on the front end (about 10 places across both themes, easy to miss one). Hiding them by setting `archived_at` (that would also drop them from the Deleted view).

**Scope:** `dev/rjp` only, at the user's request. Staging, which runs from master, still lists them.

### 2026-10-06 · Tenant sync: deleted workspaces detected, every workspace's archive state read

**What:** a scheduled sync, `app/services/tenant_sync.py`, checks every workspace against Microsoft 365.

1. **Deleted.** `app/providers/presence.py` reads the workspace's Microsoft 365 group (`GET /groups/{id}`).
   - A 404 is looked up in `directory/deletedItems` to get the deletion time and whether the group is still restorable (30 days).
   - A workspace with no group id is checked by site URL (200 or 423 present, 404 gone).
   - The workspace becomes `Deleted` (new `WorkspaceStatus`), keeps its row and history, and the change is audited as made by "Microsoft 365".
   - If the group is restored, the next pass returns it to Active, Policy Violation or Archived.
2. **Archived.** Every workspace that still exists has its Microsoft 365 Archive state read and applied through `archive_service._apply`. This replaces sampling 5 Active workspaces per run, so archives made in the SharePoint admin centre are found on the next pass.

**Where it runs:** the existing 10-minute Functions timer (`reconcile_archive`, now calling the sync) and a new 10-minute loop under uvicorn.

**Storage:** migration `0016_workspace_deletion` adds `deleted_at` and `deleted_restorable_until`. Every check stamps 0001's unused `last_reconciled_at`. The API exposes `deletedAt`, `restorableUntil` and `lastSyncedAt`.

**UI:** a "Deleted" tab (Modern) and a "Deleted workspaces" view (Classic) on Archive & Restore, plus a red "Deleted" status.

**Guards:**
- Only a definite 404 marks a workspace deleted. 401, 403, 429, 5xx and network errors change nothing.
- Workspaces under 30 minutes old aren't judged.
- Sites on another host (the `contoso` placeholder from mock runs) are never judged.
- Resolving a gap doesn't undelete a workspace.
- Archive and reactivate are refused on a deleted workspace.
- Last-activity refresh and dashboard counts skip deleted workspaces.

**Why:** the user asked to "check all the deleted archive workspaces and sync them accordingly to the DB and display in the UI". They chose: both deleted and archived; a new Deleted status (kept, not hidden); scheduled only; build, commit and push to master.

**Rejected:**
- Retiring deleted workspaces via `archived_at`, which hides them (the user chose to keep them visible).
- An on-demand "Sync now" endpoint (not chosen).
- Treating any lookup failure as deleted.

### 2026-10-06 · Tenant sync runs once under Azure Functions

**What:** the uvicorn sync loop no longer starts when `AzureWebJobsScriptRoot` is set (the Functions image). There, the `reconcile_archive` timer is the only scheduler.

**Why:** on staging the ASGI lifespan also ran inside the Functions host, triggered by the first HTTP request. Its loop and the timer ran two overlapping passes at 08:59 and 09:00 UTC, and both audited the same deletions: 53 "workspace was deleted in Microsoft 365" events for 41 workspaces. The workspace rows were right; the audit has 12 duplicates. The audit table is append-only, so they stay.

**Rejected:** a lock or dedup in the sync itself. With one scheduler there is no overlap, because Functions runs a timer as a singleton.

### 2026-10-06 · Tenant sync shipped to master; PII migration renumbered to 0017

**What:** the tenant sync (deleted-workspace detection and a full archive-state read) was built on `feature/tenant-sync` from `origin/master` and pushed to `master` as `e1aaf73`. The full entry is in master's log. It adds migration `0016_workspace_deletion`, so this branch's uncommitted PII/GDPR migration is renumbered `0017_workspace_personal_data` (revises 0016).

**Why:** this branch has unpushed and uncommitted work (RenOrisX POC, External Limited, the PII/GDPR blocking rule) that must not deploy with the sync. Building in a worktree from master kept it out.

**Follow-up:** merge `origin/master` into `dev/rjp` to bring in 0016 before running migrations from this branch. Until then, alembic on this branch sees 0017 revising a 0016 it doesn't have.

### 2026-10-05 · Create flow asks "Will the workspace contain PII/GDPR information?"

**What:** a new question in the create flow, asked for every workspace type, with the answers Yes / No / Do not know.
- **Domain:** `PersonalData` enum; `personal_data` on `WorkspaceRequestInput` and `Workspace`; carried through `_materialise`.
- **Request evidence:** stored in the request document (`serialisation.py`).
- **API:** `personalData` on `WorkspaceRequestBody` and `WorkspaceOut`.
- **Policy:** a Blocking rule, `personal-data-declared`. Only an unanswered question blocks.
- **Database:** migration `0017_workspace_personal_data` adds `workspaces.personal_data` (nullable text with a check constraint), plus a partial index for Yes / Do not know.
- **Front end:** both themes' create flow (step after sensitivity) and summary panel ("PII/GDPR data").
- **Tests:** E2E specs updated; 4 new backend tests.

**Why:** user instruction, with permission to update the workspace table.

**Decisions:**
- **Blocking, so every new workspace has an answer.** "Do not know" passes and is recorded for follow-up.
- **The column is nullable** so existing workspaces read as "not asked" rather than a false "No".
- **The answer is recorded, not acted on.** Nothing in provisioning, approval or labelling changes yet.

**Rejected:**
- A Warning-level rule: workspaces could be created without an answer.
- Backfilling existing rows with "Do not know": that would invent answers nobody gave.

**Deployment note:** the backend now requires the answer, so an older frontend that doesn't ask it will get Policy Blocked. Deploy the frontend with or before the API. Migration `0016` must run before the new API writes workspaces; the API deploy workflow runs `alembic upgrade head`.

### 2026-10-05 · Opt-in live E2E spec for External Collaboration; a completion race found

**What:** added `e2e/tests/live-external-collaboration.spec.ts`. It drives the real UI against a deployed API and provisions a real External Collaboration workspace. It is skipped unless `LIVE_PROVISION=1`, `LIVE_API_URL` and `LIVE_SECONDARY_OWNER` are all set, so the normal suites never create anything in a tenant. This follows the guard in `playwright.config.ts`.

**Why:** the user asked for an end-to-end test of the External Collaboration template against the staging API.

**Found:** `_execute` (`services/workspace_service.py`) saves the request as `Completed` before `_materialise` links `workspace_id`. A poll between the two saves sees Completed with no workspace id, and the create flow stops polling and never shows the site link. This happened on the live run. Not fixed yet (not asked).

**Also found:**
- The pre-submit preview site URL (`/sites/it-e2epartner10052130-conf`) differs from the real one (`/sites/ite2epartner10052130conf`): Graph derives the site from the mail nickname, which has its hyphens removed.
- Staging has no retention label mapped for External Collaboration.

### 2026-10-05 · External Collaboration workspaces may only be labelled External Limited

**What:**
- Added `Sensitivity.EXTERNAL_LIMITED` ("External Limited", name suffix `EXT`) to `domain/enums.py`, ranked with Confidential.
- External Collaboration now allows only that sensitivity, and it is also the default (`domain/specs.py`). No other type allows it, so the existing `sensitivity-allowed` rule blocks it everywhere else.
- Front end:
  - the `Sensitivity` unions in `lib/api/types.ts` and `lib/view-models.ts`;
  - the sort ranks in both workspace tables;
  - the name-code map in `lib/divisions.ts`;
  - the certification-cadence map in `lib/mock/site-lifecycle.ts` (90 days, matching the type's interval);
  - both certification policy cards;
  - an amber External Limited badge in the Modern theme. The Classic badge shows it neutral with the lock, like other labels above Internal.

**Why:** user instruction. The tenant already has an External Limited container label, stored in `sensitivity_labels` by migration `0004`, so labelling works once the domain can select it. Sensitivity is plain text in the database, so no migration is needed.

**Rejected:**
- Reusing Confidential under a different display name: the label applied must be the tenant's External Limited label.
- A separate policy rule: the allowed list per type already expresses it.

**Follow-ups:**
- The in-memory seed workspace `ws-meridian` (External Collaboration, Strictly Confidential) predates this and was already outside the old allowed list; it is left as is.
- `workspace_access` POL-003 (two owners kept on Confidential and above) doesn't include External Limited. Decide whether it should.

### 2026-10-05 · Design doc: workspace creation as built, with an extension guide

**What:** added `docs/design/workspace-creation.md`. It covers:
- the creation pipeline, and where each decision is made;
- per-type specs, policy rules and the rules that apply to each type;
- approvals and the request state machine;
- the provisioning steps, templates, sensitivity labels, retention labels and naming;
- other processes (audit, gaps, certification, notifications), the interfaces and configuration names;
- known gaps, and how to add a type, a rule, a step or approval stages.

**Why:** the user wants to extend the creation workflow later and needed one accurate reference. It was written from the code, read across the backend, providers and front end, and the per-type table, policy rules, approver override, hard-coded retention and the guest-access stub were checked directly.

**Rejected:** extending `site-templates.md` instead (templates are one step of many; the new doc links to it). Fixing the defects found while documenting (not asked; listed in §14 of the doc instead).

**Follow-ups:** §14 lists 19 gaps. The most material are the unvalidated identity and `decidedBy` override on approval, controls that always gap in a real tenant (guest access, ethical wall), and `retention_years` hard-coded to 7 in the Postgres insert.

### 2026-10-05 · Merged origin/master into dev/rjp: kept the redesign, took the M365 Archive feature from master

**What:** resolved the 33-file merge conflict between `dev/rjp` (this UI redesign branch) and `origin/master` (which had grown the Microsoft 365 Archive, File Archive and Site Restore feature while this branch diverged).
- Pure UI-redesign/branding files (app-shell nav order, RenOrisX wordmark, the `initialView` deep-link prop, the Platform POC) kept **dev/rjp's** side.
- The archive/restore feature itself — backend (`deps.py`, `workspaces.py` routes, `schemas.py`, `repositories.py`, domain `models.py`, `activity_service.py`, `memory.py`, `function_app.py`), the API client/types, the Archive & Restore page, the workspace detail page, the My Workspaces / Home tables, needs-attention, status badges and the data table's pinned-column support — took **master's** side wholesale, confirmed to be a superset of dev/rjp's own favourites/last-activity work (master's branch already contained that commit).
- `app-shell.tsx` (both themes) and the Modern `top-bar.tsx` needed both: master's `OpenWorkspaceProvider`/`NotificationBell` wiring, hand-merged with dev/rjp's `initialView` prop and "RenOrisX Home" link, since neither side was a superset of the other there.
- `docs/development-log.md` itself conflicted (both branches prepended entries); merged by keeping dev/rjp's full log and inserting master's net-new Decisions/Audit entries (the 2026-10-03 Microsoft 365 Archive work) in date order. The **pre-existing, already-committed literal conflict markers** inside this file (from an earlier botched merge, commit `838201c`) were left untouched, per standing instruction not to fix unrelated committed conflict markers.
- Found and fixed one casualty of git's line-based auto-merge: `components/workspace/live-create-flow.tsx` ended up with `typePatch` defined twice (both branches added the same function; git merged both copies without flagging a conflict).

**Why:** the user asked to "resolve all conflicts with current changes" first, then — once shown that blindly keeping dev/rjp's side would orphan 8 files master added cleanly (notification bell, file archive, workspace archive, live-create-flow's discard button, etc.), each referencing APIs only master's conflicting files defined — asked to redo it taking "all of the m365 archive ui from master instead". Investigating further showed the table/page files weren't simple additions on top of dev/rjp's redesign but independently restructured, so I confirmed with the user whether to take master there too; they said yes.

**Rejected:** a blanket `--ours` or `--theirs` for every file (tried first; `--ours` orphaned master's new files with 64 TypeScript errors, and a blanket `--theirs` would have silently dropped dev/rjp's branding, `initialView` deep-linking and nav ordering). Fixing the pre-existing conflict markers in the dev log while I was in there (out of scope; not asked).

**Verified:** `tsc --noEmit` clean, `pnpm check:design` (4 pre-existing violations from master's hand-rolled radio toggles in `file-archive.tsx`/`restore-jobs.tsx`, not introduced here — one trivial icon-size issue in the same files fixed in passing), `pnpm build` succeeds (adds no new routes beyond the existing `/platform/*` POC), and the Python backend's full test suite: 478 passed, 22 skipped.

**Note:** this merge was committed locally as `dc8eefb` without me running `git commit` — I only ran `git merge --no-commit`. Flagging this since it wasn't my explicit action; nothing has been pushed.

### 2026-10-04 · Reverted: RenOrisX AI back to the earlier card-based preview

**What:** the user preferred the earlier design. The "analyst workspace" redesign and the quieter sidebar (entry below) are undone.
- `ai-module.tsx` and `ai-workflows.tsx` are back to the earlier version.
- `ai-workspace.tsx`, `ai-research.tsx` and `ai-parts.tsx` are deleted.
- `SAMPLE_PROJECTS` and `SOURCE_LOCATION` are removed from `lib/platform/ai-sample.ts`.
- The `PlatformChrome` sidebar style and the `WandSparkles` AI icon are restored.
- The assessment's items F and AA are restored.

**Kept:** the phone-width overflow fix (`relative` on scroll containers) in Policies and in the sources table. It changes nothing visible and stops the page scrolling sideways at 390px.

**Why:** user instruction ("i liked the old one revert this now").

### 2026-10-04 · RenOrisX AI redesigned as an analyst workspace; quieter master navigation

**What:** the AI preview moves from a card-based dashboard to working patterns.
- **Home:** New / Recent work / Templates.
- **Projects:** persistent workspaces with three panes: sources on the left; extracted data, analysis or the working document in the centre; review and evidence in the right drawer.
- **Template Library:** search, categories, a table and a preview pane with a document-outline thumbnail.
- **Ask:** research-style, with recent searches, a cited answer and a sources pane.
- **Styling:** the radius is scoped down (`[--radius:0.25rem]` on the module root), state is shown as a dot plus text instead of coloured pills, there are no large icon tiles and no gradients, and colour appears only for real state (green verified, amber review, red conflict).

The master navigation (`PlatformChrome`) also changes:
- smaller items with a slim active bar;
- plain-text badges and group labels;
- a neutral icon for AI (`ScanText`) in place of the sparkle wand;
- a shorter top bar.

**Why:** the user's visual design brief: RenOrisX should look like a restrained enterprise product, not a generic AI SaaS dashboard. The changes apply to the AI module and master navigation first.

**Rejected:** changing the shared `Button` or the radius tokens globally, which would restyle the existing modules (out of scope). Restyling Policies or the Platform Home tiles: the launcher may keep tiles, and existing modules move later.

**Also fixed:** at 390px, `sr-only` table headers inside scroll containers stretched the page. The scroll containers are now `relative` (AI tables and the Policies table).

### 2026-10-04 · RenOrisX AI: architecture assessment and a front-end-only UI preview

**What:** `/platform/ai` shows the three journeys (Ask, Extract & Analyse, Generate Document), the Template Library (Investment Memo as "First template · in build", ten others "Coming next"), My Documents and History. It runs on labelled sample data (`lib/platform/ai-sample.ts`) built from the acceptance scenario (Investment Memo from 5 PDFs, 2 PPTX, 1 XLSX, 1 image, 1 MP4, 1 transcript). The UI shows provenance for each value (page, sheet!cell, timestamp + speaker), the six confidence states, a conflict picker (£480m vs £492m), missing-information actions, and source facts kept apart from AI analysis. The assessment items A–AD are in `docs/design/renorisx-ai-architecture.md`.

**Why:** the brief says "DO NOT START MAJOR CODING YET" (the assessment comes first) but also asks to see it on localhost. A front-end preview lets the flows be reviewed without building or connecting any AI service.

**Key finding:** the API trusts the `X-Polaris-User` header and does not validate tokens. Permission-aware AI ("access never widens") needs Entra token validation plus on-behalf-of delegated Graph first; this is phase 0.

**Rejected:** starting backend AI routes or Azure resources (not approved; assessment first). Making buttons look operational: generate, export, add-source and playback are disabled, with a reason on hover.

**Follow-ups:** approve phase 0 (auth), then the Azure resources in items I, W and X.

### 2026-10-04 · RenOrisX POC: sidebar and cloud artwork added, as in the mock-up

The user asked for the mock-up's left sidebar and the top-right artwork. Their
direct request overrides the brief's "no duplicate left nav" and "no
mountain imagery" guidance, which the first POC followed.
- **`PlatformChrome`:** now a navy sidebar with the RenOrisX logo, then:
  - Home, Workspaces, Policies, Migration, Archive & Restore;
  - Insights & Risk ("Planned") and RenOrisX AI ("Coming soon"), not
    clickable;
  - a divider, then Administration, Settings and Help & Resources (Help is
    not clickable).
  - Existing-app destinations are full page loads to `/?view=…`. A slim top
    bar holds notifications, settings and the user.
- **Hero:** `public/brand/renorisx/hero-clouds.png`, cropped from the
  supplied sheet, sits top right behind the product logos (52% width, so
  the text stays clear).

### 2026-10-04 · RenOrisX Platform POC: Platform Home and Policies & Compliance (local, additive)

Full assessment: `docs/design/renorisx-platform.md` (route map, hierarchy,
reuse, mock vs real, untouched areas, no database migration, the future
role-aware design and the security principle).

- **New routes:** `/platform` (launcher) and `/platform/policies`. The
  existing app stays at `/`. The brief's conceptual routes (`/workspaces`
  and so on) were not introduced: they would split the single-page shell, a
  structural change.
- **Deep links:** `AppShell` (both themes) takes an optional `initialView`,
  fed by `?view=` in `ThemedApp`; without it nothing changes. Platform cards
  use full page loads for these links, because Next client navigation
  rendered before the URL updated.
- **Way back:** a "RenOrisX Home" link in the Modern top bar.
- **Assets:** 10 icons cut from the supplied sheet into
  `public/brand/renorisx/` (transparent, 256 px, unstretched).
- **Data honesty:**
  - Platform overview: real workspace and active-migration counts; the
    rest show "— · not reported".
  - Policies data is typed SAMPLE data (`lib/platform/sample-policies.ts`),
    labelled on screen.
  - Save and remediation actions are disabled; Entra group modification is
    off and disabled.
  - Group-derived and direct access are shown and handled differently.
- **Not built:** the policy engine, scanner, notifications, remediation, AI,
  Insights, RBAC and authentication changes.

**Rejected:**
- The mock's duplicate six-service left navigation: the brief said not to.
- The wavy hero art: the brief said no mountain imagery.
- Injecting sample breaches into the live Manage Workspace page: it would be
  fabricated data. The warning is previewed in the Violations tab instead.

### 2026-10-03 · Sensitivity labels applied app-only through Exchange Online

**What.** The provisioning step `apply_label` now labels the workspace's
Microsoft 365 group with `Set-UnifiedGroup -SensitivityLabelId`, run by
PowerShell as the Polaris Workspace API app with its certificate — no user,
no delegated token. Microsoft syncs the group's label to the SharePoint
site on its own (observed ~6 min). New `app/providers/exchange_labels.py`
(`ExchangeLabeler`, `build_labeler`); `GraphProvisioner` takes it as
`exchange_labels`; `Dockerfile.functions` installs PowerShell and
ExchangeOnlineManagement 3.10.1 (pinned); optional `EXCHANGE_ORGANIZATION`
setting, derived from `SHAREPOINT_HOST` when unset. The certificate is the
one already deployed for SharePoint REST (`SHAREPOINT_CERT_PEM`/`_KEY_PEM`);
`sharepoint_rest.certificate_pems` now loads it for both.

**Why.** Graph's `assignedLabels` rejects app-only tokens outright, so the
old step could only ever record "a human must apply this label". Proven on
the tenant today that the app identity can label groups through Exchange
for all four labels (they were republished with Groups & sites scope after
2026-09-27) and that the label reaches the site.

**Alternatives (user's choice, 2026-10-03).** Calling Exchange's internal
REST endpoint from Python (fast, no new runtime, but undocumented); a
separate queue-fed PowerShell function (lean API image, but new
infrastructure and asynchronous); a user-assigned managed identity instead
of the certificate (nothing to rotate, but unproven in this hosting setup).
Chose the supported cmdlet in the API image, with the proven certificate.

**Details worth knowing.** Secrets go to pwsh in environment variables;
the script goes by `-EncodedCommand` (not `-Command -`, which runs stdin a
line at a time). The certificate is round-tripped through PKCS#12 so its
key can sign on Linux. A new group can take minutes to reach Exchange, so
the script waits up to 8 minutes for it. An unscoped/unknown label or a
sign-in failure is a control gap with a remedy; a slow group, a timeout or
a mismatched read-back is a retryable failure. Removed the Graph write.

**Tests.** `tests/test_exchange_labels.py` (13). End to end:
`scripts/e2e_sensitivity_label.py` submits a real workspace through the
API, checks the label step succeeded, then — as the app, no user — reads
the group's label from Graph and polls the site's label in SharePoint.

**Follow-ups.** Deploy (image must be rebuilt), then run the E2E against
the deployed API. Certificate expires 2027-09-24; Key Vault is the target
home for it. The Exchange Administrator role is broader than labelling
needs — narrow it if a scoped Exchange role covers `Set-UnifiedGroup`.

### 2026-10-03 · Labelling retries in the step; a persistent failure is a gap, not a failed request

**What.** `GraphProvisioner.apply_label` now retries Exchange labelling up
to 3 times (30 s, 60 s apart) on a `ProvisioningError`; if it still fails it
raises `ControlUnavailable`, so the workspace completes with a recorded
label gap and a `Set-UnifiedGroup` remedy.

**Why.** User asked that every newly provisioned site gets its label
automatically (no backfill of older sites). Checked the workflow for ways
it could miss one: all five workspace types are group-backed, so all can
inherit the group's label; but the runner has no retry and turns *any*
`ProvisioningError` (even `retryable=True`) into a Failed request. Before
`0e5a34b` the label step could only ever raise `ControlUnavailable`; the
Exchange path introduced transient failures (throttling, slow sign-in, a
group still replicating) that would have failed whole requests for
containers that exist. Retrying absorbs those; the gap keeps a persistent
failure visible (workspace not Active) without abandoning the container.

**Alternatives.** Retrying in the runner for every step — broader change,
and other steps' retry safety isn't established. Letting the request fail —
hides a usable container behind a "Failed" status.

**Tests.** Two added to `tests/test_exchange_labels.py` (transient fault
retried to success; persistent fault → gap after 3 attempts). Full suite
266 pass / 22 skipped, same 4 pre-existing environment failures.

### 2026-10-03 · Failed provisioning requests can be retried or discarded

**What.** A Failed request can now be **retried** (`POST /requests/{id}/retry`)
— it re-runs every step that didn't succeed, reusing what the earlier attempt
created — or **discarded** (`POST /requests/{id}/discard`, optional reason) —
the Microsoft 365 group (site and Team with it) and the two access groups are
deleted and the request becomes `Discarded`. Only the requester, the named
owners or the approver may do either; both are audited.

**How.**
- `ProvisioningRequest.provisioned` holds the ids minted so far (group, site,
  team, access groups), copied from the run context after every step —
  including the one that fails (`runner.py`, `try/finally`) — and persisted in
  a new `provisioning_requests.provisioned` jsonb column (migration `0011`).
  The runner restores them on a retry.
- Graph steps made safe to repeat: `create_container` adopts a group whose
  description names this request (others still conflict); `provision_access_group`
  records each id as it's created and adopts its own groups (security-group
  names aren't unique, so Graph wouldn't stop duplicates) — new access groups
  now carry the request id in their description; `enable_team` skips an
  existing team; `assign_owners` treats "already exist" as done.
- `GraphProvisioner.discard` deletes by recorded id or by name + this
  request's mark; 404 counts as already gone, so it's safe to repeat; a
  refused delete leaves the request Failed (API 502) and is audited.
- Interrupted-run message now points at Retry/Discard.

**Why.** Previously a failed run left a half-built container with no way
forward: resubmitting was refused by the name check (the orphaned group
holds the mail nickname), and nothing recorded which group to clean up.

**Alternatives rejected.** Automatic rollback: deletion is soft and the site
URL stays reserved, so it doesn't free the name; it can itself fail midway;
and it destroys evidence in a regulated tenant. Discard is deliberate and
audited instead.

**Known limits.** Discard is soft (restorable 30 days), so the name and
site URL may stay taken; resubmit under a new name. Deployment must apply
migration `0011` before the new image serves traffic (the GitHub deploy
does, if its `DATABASE_URL` secret is set; `infra/deploy.sh` doesn't).

**Tests.** `tests/test_retry_discard.py` (14: use cases via a fault-injecting
mock provisioner, Graph steps via a fake Graph; a mutation check confirmed
the resume test fails if resume is broken). UI not yet done.

### 2026-10-03 · Retry and Discard in the create flow

**What.** When a run ends `Failed`, the create flow's footer offers **Retry**
and **Discard** next to *Back to Home*. Retry calls
`POST /requests/{id}/retry` and goes back to following progress. Discard opens
a confirm dialog that lists what the run recorded as created (`provisioned`:
group with its site URL, Team, owners/members access groups), says Microsoft
365 keeps them restorable for 30 days so the site address stays taken, and
takes an optional reason recorded in the audit log; it calls
`POST /requests/{id}/discard`. A new `discarded` phase offers *Start over*.
`RequestStatus` gains `Discarded`; `ProvisioningRequest` gains `provisioned`.
Files: `components/workspace/live-create-flow.tsx`, `lib/api/client.ts`,
`lib/api/types.ts`.

**Why.** The backend's retry/discard is only useful if a requester can reach
it at the moment a run fails. Buttons appear only when the service reports the
request as `Failed` — the flow also enters its failed phase when polling loses
contact, and then the run may still be going. A refused delete (502) keeps the
dialog open with the error so discarding again resumes.

**Alternatives rejected.** Discard without confirmation (it deletes tenant
objects); a generic "are you sure" (does not say what is deleted or that the
name stays reserved).

**Follow-ups.** A failed request is only reachable from the create flow; once
the flow is closed there is no list of failed requests to retry from (the
dashboard lists workspaces, not requests). Audit detail for a retry prints raw
keys (`group_id, site_url`).

### 2026-10-03 · `GraphProvisioner` compiled again (rebase duplicated a parameter)

**What.** Removed a second `exchange_labels=None` from
`GraphProvisioner.__init__` — a `SyntaxError: duplicate argument` the rebase
introduced (blame: the same line from 0e5a34b and its rebased copy 41a6f22).
Committed `master` didn't compile; the 12:11Z deploy of 560e3bd failed in its
test step on exactly this, so production kept running 1fdfa5f.

### 2026-10-03 · Duplicate migration revision "0011" renumbered to an idempotent 0012

**What.** `0011_request_provisioned_ids.py` became `0012_request_provisioned_ids.py`
(`down_revision = "0011"`). Its statements are idempotent and it also creates
0011's `workspace_favourites` table and `last_activity_*` columns if missing.

**Why.** The rebase onto the UI redesign left two revisions with id "0011".
Alembic warns "Revision 0011 is present more than once" and keeps only one —
here ours — so the favourites migration silently never runs, and a database
already stamped "0011" may have either one. Idempotent catch-up makes every
starting point end in the same schema. Verified on a disposable Postgres 16:
fresh database → 0012 with everything; "production-like" (provisioned column
only, stamped 0011, favourites missing) → 0012 adds favourites and
last-activity; downgrade to 0011 and back works.

### 2026-10-03 · Retention labels are chosen by workspace type, checked, then read back

**What.** `bind_policies` now picks the retention label by **workspace type**
(`RETENTION_LABELS`, e.g. `SharePoint Site=7-year`) instead of by years
(`RETENTION_LABEL_NAMES`, removed — it was never set in any deployment). Before
binding it reads the label as SharePoint publishes it
(`GetAvailableTagsForSite` → `PublishedLabel`: days, what the period counts
from, whether content is deleted at the end) and refuses a label whose length
doesn't match the type's `retention_years` (±1 day per year). After binding it
reads the library's tag back and records a control gap if it didn't stick. The
step detail now says what the label does, e.g. "kept 2555 days from creation,
then deleted". Retention is not part of any site template: it stays its own
step after `apply_template`, as the user asked.

**Why.** The user: retention should follow the kind of workspace; a SharePoint
Site gets 7 years; not via templates. Keying by type means a Microsoft Team
(also 7 years) doesn't silently borrow the SharePoint Site's label — a type
left out is a visible gap. The duration check makes a mis-mapped name fail
loudly instead of binding the wrong schedule. The read-back found a real bug
immediately: `current_tag` returned SharePoint's whole tag object instead of
its name (the test fake had returned `{"value": name}`, a shape the tenant
never sends); fixed, and the fake now returns the real shape.

**Tenant state.** Purview already publishes one retention label to SharePoint:
`7-year` (2555 days from creation, then **deleted** — `AutoDelete: true`,
not a record). Nothing was mapped, so every request so far recorded
"No retention label is mapped" and bound nothing.

**Alternatives rejected.** Keep the years map (the user asked for type-based,
and it can't tell a Team from a Site); Purview retention *policies* scoped to
sites (needs a Compliance role the app lacks, and per-site static scopes are
capped); binding through the site template (user: not for now).

**Follow-ups.** Set `RETENTION_LABELS=SharePoint Site=7-year` on the API's
app settings. Other types stay gaps until labels are chosen for them (10-year
deal sites need a 10-year label published first).

### 2026-10-03 · Sensitivity labels go on the site first; Exchange is the fallback

**What.** `apply_label` now stamps the label on the site through the
SharePoint tenant admin API (`app/providers/site_labels.py`:
`PATCH https://<tenant>-admin.sharepoint.com/_api/SPO.Tenant/sites('<site id>')`
with `SensitivityLabel2`, then reads the site's `SensitivityLabelInfo` back,
up to 3 reads 5 s apart). The admin URL is derived from `SHAREPOINT_HOST`
(nothing guessed for the contoso placeholder or non-`sharepoint.com` hosts).
If the write is refused or doesn't read back, it falls back to the existing
Exchange `Set-UnifiedGroup` route with its retries, and the step detail says
the site now depends on Microsoft's sync; if both fail it's a control gap
naming both. Also removed duplicated assignments the rebase left in
`GraphProvisioner.__init__`.

**Why.** The lab (Audit log, "Sensitivity-label lab") showed the site write
labels the site immediately and the group within ~30 s — Teams-enabled groups
too — using only `Sites.FullControl.All`, which the app already has. The
Exchange route waits on Microsoft's group→site sync: 4–6 minutes when it
worked, and once (`wmsensitivitylabeltest3int`) never. The user approved the
change ("Yes to all").

**Risk.** `SPO.Tenant/sites` is what SharePoint's admin center uses, not a
documented public endpoint; hence the read-back and the Exchange fallback.

**Alternatives rejected.** Creating the group in Exchange with the label
(`New-UnifiedGroup -SensitivityLabelId`) — also immediate, but moves group
creation off Graph and Graph can't see the group for some seconds; the site's
own `PATCH /_api/site` (403 app-only); Graph `assignedLabels` (refuses app-only).

### 2026-10-03 · My Workspaces always links to Manage Workspace, in both themes

**What.** Every "manage" path now opens the Manage Workspace page, on the
workspace concerned when there is one:
- Both shells provide `useOpenWorkspace()` (`components/shared/workspace-navigation.tsx`);
  the `manage` intent (Home quick action / suggestion / AI command box) routes
  there instead of to the assistant.
- `ManageWorkspacePage` (Modern and Classic) takes `initialWorkspaceId`,
  selects it and scrolls it into view once.
- My Workspaces rows — the full page and Home's card, both themes — share
  `components/shared/workspace-row-actions.tsx`: the name is a link to the
  workspace's manage page; a **Manage** button is always visible; the menu is
  Manage workspace, Open in SharePoint (when the site exists), Migrate content,
  and the owners' "Mark … applied" items. "Review access" left the row menu —
  access is managed on the same page.
- Modern "Needs attention": a policy-violation item opens its own workspace.
- Classic Home's "View all" now goes to My Workspaces (it had no handler); the
  Classic shell provides the Modern shell's page navigation for this.
- The actions column stays pinned at the table's right edge (`DataTable`
  column `pinned: 'end'`; the classic table's last cells directly), and
  low-value columns move to the 2xl breakpoint (Modern My Workspaces: Division,
  Last activity; Home card: Role, Last activity; Classic: Role) so nothing is
  clipped under the pinned column at 1280 px. Classic Home's card uses a new
  `compact` table (name, status, actions; sensitivity at 2xl).

**Why.** User: clean up both UIs; in My Workspaces let the user manage their
workspace and always link to the main Manage Workspace page. Every "Manage"
before this opened a "Not available yet — … not built" screen, although the
Manage Workspace page exists and manages access live; and nothing could open
it on a particular workspace. At a 1280 px window the new actions column was
cut off in both themes until pinned and the columns rebalanced.

**Alternatives rejected.** Whole-row click (fights the row menu, checkboxes
and the favourite star); a URL route per workspace (the app is one page with
shell state — a larger change than asked); container queries for the classic
card (viewport breakpoints are what the rest of the app uses).

### 2026-10-03 · Prepared-statement caching off: stale plans behind Neon's pooler after a migration

**What.** `app/db/url.py` `normalise()` now disables both prepared-statement
caches for every connection: SQLAlchemy's (`prepared_statement_cache_size=0`
in the URL, unless the URL sets one) and asyncpg's
(`statement_cache_size=0` connect arg). Added `tests/test_db_url.py` (6
tests) — the module said it was tested but nothing imported it.

**Why.** After the 13:24Z deploy ran migration 0012 (it added
`last_activity_*` columns to `workspaces`), about 1 in 10 API requests to
`/workspaces`, `/dashboard/metrics` and `/dashboard/pending-actions` — and
the `refresh_site_activity` timer — failed with 500:
`InvalidCachedStatementError: cached statement plan is invalid due to a
database schema or configuration change` on `select w.*, d.name as division …`.
`select w.*` prepared before the migration can't be re-planned once the table's
columns change. SQLAlchemy invalidates its own cache on that error, but the
failures continued for 20+ minutes: production connects through Neon's pooled
endpoint (PgBouncer), which keeps prepared statements on its server
connections and reuses them for new clients, so whichever pooled connection
held the old statement kept failing. Reproduced on a local Postgres 16 (same
connection: `select t.*`, `alter table add column`, `select t.*` → the same
error with default caching; succeeds through `normalise()`).

**Alternatives rejected.** Restarting the API (clears the client caches but
not the pooler's server-side statements); the direct (non-pooled) Neon
endpoint (loses pooling, and the next migration still strands any cached
plan); replacing every `select *` with column lists (worth doing, but large
and doesn't protect against other result-shape changes). Cost of the fix: one
parse per query.

### 2026-10-03 · No raw 500s: Microsoft 365 failures degrade, faults explain themselves

**What.**
- `GraphWorkspaceAccess._send` turns a refused sign-in (`ProvisioningError`
  from the token cache) and any network failure (`httpx.HTTPError`) into
  `AccessProviderError`, which callers already handle: reading a workspace's
  access falls back to Polaris's record with a note (200); grant and revoke
  answer 503 with the reason. `access_service.grant` maps a failed principal
  lookup to 503; `/directory/principals` maps a failed search to 503.
- `app/main.py`: an HTTP middleware, registered before CORS so it runs inside
  it, catches anything no route handled, logs it in full, and answers 500 with
  a plain-language `detail` (and CORS headers, so the browser can show it).
- `lib/api/client.ts`: when the service gives no reason, the UI says what
  happened in words (401/403/404/5xx) instead of "The PolarisX API returned
  500 for /api/v1/…".
- Tests: Graph timeout, refused sign-in and a 403 on the site each degrade to
  a note; a caller with no access reads the list (200, `canManage` false);
  search during an outage is a 503 with a reason; an unexpected fault is a
  readable 500 with CORS headers and no internals.

**Why.** User: "Users should not be presented with a 500 from the polaris
workspaces when they dont have access to a site." The reported
`GET /workspaces/ws-0349b353939e/access` 500 was itself the stale-statement
fault (logs, 13:52Z: `InvalidCachedStatementError` on the workspace lookup),
not an access check — the read has no caller check and returns 200 to anyone.
But tracing it found real 500 paths: token and network failures bypassed the
provider's error handling, search had none, and an unhandled error reached
the browser as an empty 500 shown as a status code and API path.

**Alternatives rejected.** A Starlette `exception_handler(Exception)` (runs
outside CORS, so the browser would see a CORS error instead of the message);
hiding the people list from non-members (not asked; owners and members are
visible in Microsoft 365 to the tenant anyway).

### 2026-10-03 · Microsoft 365 Archive (site level): spec written, decisions D1–D5

**What.** A spec for archiving and reactivating workspaces with Microsoft 365
Archive, in `docs/specs/m365-archive/`: `requirements.md` (R1–R8 with EARS
acceptance criteria, N1–N5, open questions Q1–Q5), `design.md` (sourced
platform facts, architecture, state machine, migration 0013, provider adapter,
API, UI, error mapping, tests, risks) and `tasks.md` (T0–T10, traced to the
requirements, test-first). No code.

**Decisions (product owner, via questions):** D1 owners archive directly, no
approval; D2 manual archiving plus inactivity suggestions, never automatic; D3
owners reactivate directly; D4 the tenant enables Microsoft 365 Archive itself
(the user will). D5 site level only this release (proposed, Q1). Blob archive
deferred, as asked.

**Why this shape.** Graph's `site: archive`/`unarchive` (beta) accept
`Sites.FullControl.All` app-only — already granted — and archive status is in
v1.0, so no new permission or PowerShell is needed for the main path. Beta and
a reported `/unarchive` 423 platform fault make an adapter and a reactivation
fallback necessary; a tenant spike (T0) decides the fallback and the exact
"not enabled" error before the provider is finished. Polaris records
"Archiving" before calling Microsoft 365 and a timer reconciles, so a crash
mid-call can't lose state. Teams with private/shared channels are blocked
(Microsoft would archive only part of them) pending Q2.

**Alternatives rejected.** Approval-gated archive (user chose direct, D1);
automatic archive on inactivity (D2); PowerShell as the main path (needs
admin auth; app-only unverified — kept only as a fallback candidate);
file-level archive now (known client gaps; Q1).

### 2026-10-03 · Microsoft 365 Archive for workspaces implemented (T1–T9); tenant spike pending

**What.** The spec in `docs/specs/m365-archive/` is built, except the two tasks
that need Microsoft 365 Archive enabled in the tenant (T0 spike, T10 end to
end). Q1–Q5 resolved as proposed (user: "go with all proposed answers").
- **Domain** `app/domain/archive.py`: states, eligibility blockers (every
  reason, not the first), candidates, state transitions incl. the 7-day
  rollover, outside-Polaris changes and the 4-month re-archive cooldown;
  `WorkspaceStatus.ARCHIVED`; `Workspace.archive`.
- **Data** migration `0013` (idempotent), Postgres and memory repositories
  (`set_archive`, `list_in_flight`); `resolve_gap` keeps an archived workspace
  Archived.
- **Provider** `app/providers/archive.py`: `GraphSiteArchive` (beta
  `archive`/`unarchive`, v1.0 `archivalDetails`, facts from SharePoint REST
  and Teams channels) and `MockSiteArchive`; every failure is
  `ArchiveRefused` (409) or `ArchiveUnavailable` (503). Reactivation fallback
  is a hook, empty until T0.
- **Service** `app/services/archive_service.py`: eligibility, archive
  (records Archiving first, restores on failure), reactivate, snooze,
  `reconcile` (in-flight plus a random sample of active workspaces to catch
  admin-center archives), `require_active`.
- **API** `routes/archive.py` (GET/POST archive, POST reactivate, POST
  snooze); `archive` and `archiveCandidate` on workspace payloads;
  `/health.m365ArchiveConfigured`; an "archive-candidate" pending action for
  owners; archived workspaces no longer counted as active. Settings
  `M365_ARCHIVE_ENABLED` (off by default), `ARCHIVE_SUGGEST_AFTER_DAYS` (180),
  `ARCHIVE_SNOOZE_DAYS` (90). Timer `reconcile_archive` every 10 minutes.
- **Guards (R6)**: access grant/revoke, group member changes, migrations into
  the workspace and permission scans are refused while archived; the access
  read reports `canManage: false`; the last-activity refresh skips archived
  sites.
- **UI, both themes** (`components/shared/workspace-archive.tsx`,
  `archive-site.tsx`): confirm dialog (consequences, every blocker, reason),
  archived banner with Reactivate, inactivity suggestion with Keep active;
  Manage Workspace actions live; My Workspaces / Home row menu Archive… /
  Reactivate… and an "Archive candidates" filter; modern Needs your attention
  lists candidates; Archive & Restore's site form and Archived items are live
  (file-level stays a preview); feature off → shown as not enabled.

**Deviations from the design, and why.**
- Columns are `archive_*`, not `archived_at` etc.: `workspaces.archived_at`
  already exists and hides a workspace from every list (design §4 updated).
- Also refused while archived (not in the spec's list): permission scans and
  group-member changes — both would hit a site Microsoft 365 has locked.
- Teams channel checks use `/teams/{id}/channels` with the app's existing
  Graph permissions; if that's refused the facts are "unknown" and archiving
  isn't offered (R2.3), which T0 will confirm.

**Rejected.** Polling Microsoft 365 every Active workspace each run (too many
calls; sampling finds admin-center archives over time); refetching every list
after an archive (rows update in place from the API response).

### 2026-10-03 · "Archive isn't turned on" is recognised by Microsoft's error code, and remembered

**What.** `GraphSiteArchive` maps Microsoft 365's real refusal — 400
`invalidRequest` with inner error `featureNotEnabled` — to
`ArchiveRefused(code="not_enabled")` with the admin-center remedy, matching the
code first and the wording only as a fallback. After such a refusal it reports
`archive_enabled=False` in `facts` for 10 minutes, so eligibility shows "isn't
turned on" before an owner confirms; a successful archive clears it. Tests use
the payload recorded from the tenant.

**Why.** The first end-to-end run showed the provisional word list missed
Microsoft's actual wording ("isn't turned on"), so owners would have seen a
generic refusal. Microsoft offers no way to ask whether Archive is on; the
remembered refusal is the cheapest honest signal.

**New:** `services/api/scripts/e2e_site_archive.py` (T0 + T10): creates a lab
group/site (or `--site`), runs Polaris's `archive_service` with
`GraphSiteArchive` against the tenant with records in memory (never the
database), times archive and reactivation, checks the 4-month rule both ways,
prints the audit trail; `--cleanup` deletes the lab group.

### 2026-10-03 · Archive state is read from the tenant admin API; archived sites found via getAllSites

**What.** `GraphSiteArchive.status` reads `ArchiveStatus` from the SharePoint
tenant admin API (`POST /_api/SPO.Tenant/GetSitePropertiesByUrl`: `NotArchived`,
`RecentlyArchived`, …) and falls back to Graph. When resolving a site's Graph id
by URL answers 423, it uses `GET /v1.0/sites/getAllSites?$filter=webUrl eq '…'
&$select=id,webUrl`. `build_archive` passes the admin host (from
`SHAREPOINT_HOST`). The "reactivated workspace" audit detail now gives the time
for the state it was reactivated *from*; outside changes read "Changed outside
Polaris." (not "SharePoint admin center" — the 16:02Z archive was by "SharePoint
App").

**Why (tenant end-to-end, 2026-10-03).** Once a site is archived, Graph answers
`423 notAllowed / resourceLocked` for it — by URL, by group root, and by id — so
the designed v1.0 `archivalDetails` read can't see an archived site at all, and
the reconciler would leave it at Archiving. The tenant admin API still reads it.
`getAllSites` still lists the site, but its `webUrl` filter matches only when
`webUrl` is also selected.

### 2026-10-03 · Microsoft 365 Archive for files: rule and picker, file by file, owners archive, members reactivate

**What.** File-level Microsoft 365 Archive, specified in `docs/specs/m365-file-archive/`
(requirements, design, tasks F0–F7) and built end to end:
- **Domain** `app/domain/file_archive.py`: skip rules (already archived; OneNote
  and `.aspx`; Site Assets; reactivated by Polaris in the last 120 days), rule
  plans (inclusive age cutoff), selection plans, job/item states and totals.
- **Data** migration `0014` (idempotent): `file_archive_jobs`,
  `file_archive_items`, `file_reactivations`; Postgres and memory repositories.
- **Provider** `app/providers/file_archive.py`: `GraphFileArchive` on the site
  archive's Graph client (beta `archive`/`unarchive`, beta children for
  `file.archiveStatus`, v1.0 list items `_FileArchiveStatus` for the archived
  list); `MockFileArchive` for local and tests.
- **Service and API**: libraries, browse, preview, jobs (202 + background
  processing, 200 files per pass, throttling pauses, "not enabled" fails the
  job with the reason, other refusals fail only that file), job detail,
  archived files, reactivate; timer `run_file_archive_jobs` every 2 minutes.
  Audited: "started/finished archiving files in", "reactivated a file in".
- **UI** `components/shared/file-archive.tsx`, used by both themes:
  `FileArchiveForm` (owned workspaces with an active site → library → *Inactive
  files* with folder, age and Preview, or *Choose files* with a checkbox folder
  browser; consequences; reason; live job progress with per-file outcomes) and
  `ArchivedFilesList` (Reactivate for owners and members). Archive & Restore →
  "Archive files" is live when `/health.m365ArchiveConfigured`; Archived items
  now has Sites and Files sections. The `m365FileArchiveAvailable` flag is gone.

**Why.** User answers: owners only archive; both an inactivity rule and a
picker; owners and members reactivate; SharePoint's own Archive action stays on
(so the archived list reads Microsoft 365's state, not just Polaris's jobs).
Tenant spike (design §1): folder archive needs `Prefer: respond-async`, fails on
recently changed folders and reports no per-file outcome, so Polaris expands
folders and archives file by file. Graph doesn't enforce the 120-day
re-archive rule, so Polaris records its own reactivations and skips those files.

**Rejected.** Folder-level async archive (above). Members archiving (user chose
owners only). Reading status with `$select` (beta drops `archiveStatus` then).

**Follow-ups.** Jobs list in the UI (the API has it); a reviewer sees archived
files but no Reactivate, which matches the API's roles.

### 2026-10-03 · Restoring archived sites: every reactivation is a tracked restore, announced in app and by email

**What.** `docs/specs/m365-site-restore/` (requirements RD1–RD3, design, tasks S1–S7), built:
- **Domain** `app/domain/site_restore.py` (Reactivating → Restored | Failed;
  expected "Immediate" from Recently archived, otherwise "Up to 24 hours";
  flagged once if still reactivating after 25 h) and `app/domain/notifications.py`
  (recipients = whoever started it + the owners, once each; one notification per
  restore, kind and recipient via a dedupe key).
- **Data** migration `0015` (idempotent): `site_restores`, `notifications`
  (unique `(tenant_id, dedupe_key)`); memory and Postgres repositories.
- **Tracking** in `archive_service`: `reactivate` records a restore; `_apply`
  → `restore_service.track` completes it when Microsoft 365 reports Active,
  fails it if it's reported archived again, and records a restore "outside
  Polaris" when a site comes back from the SharePoint admin center. The
  existing `reconcile_archive` timer (10 min) also flags overdue restores and
  retries failed emails (up to 3 attempts). Tracking errors are logged, never
  undo the state Microsoft 365 reported.
- **Email** `app/providers/mail.py`: `GraphMailer` (`POST /users/{sender}/sendMail`,
  not saved to Sent Items) and `MockMailer`. Off unless `NOTIFICATION_SENDER` is
  set; `APP_URL` adds an "Open in Polaris" link; `/health.emailConfigured`.
- **API** `routes/restores.py`: `GET /site-restores?open=`, `GET /notifications`,
  `POST /notifications/{id}/read`, `POST /notifications/read-all`.
- **UI** `components/shared/restore-jobs.tsx` (Restore jobs: All / In progress,
  polls every 30 s while anything is reactivating) and
  `components/shared/notification-bell.tsx` (unread badge, menu, Mark all read,
  click opens the workspace). The bell replaces the static bells in both top
  bars, including Classic's hard-coded "4 new". Modern's Restore jobs tab and a
  Classic "Restore jobs" row appear when archiving is on.

**Why.** User answers: owners only restore (as today); a Restore jobs tab;
in-app and email notification. Reactivation already existed; what was missing
was knowing when a site that takes up to 24 hours is back, and telling people.

**Rejected.** Member restore requests with owner approval and admin restores of
orphaned sites (user chose owners only). A separate restore timer (the archive
reconciler already reads every in-flight site). Mail.Send without a mailbox
scope (the app could then send as anyone).

**Follow-ups.** Tenant setup for email (Mail.Send, scoped to a sender mailbox),
then `NOTIFICATION_SENDER` and `APP_URL` on the Function App. Run
`scripts.e2e_site_archive --site …/polarisarchivelab-1650` to check a real
restore end to end.

### 2026-10-01 · Classic sidebar: same order as Modern (Operations above Governance)

The user confirmed the order Home, Workspaces, Operations, Governance,
Administration for both themes. `components/classic/app-shell/nav-config.ts`
now matches Modern. It is the only change to the Classic copy beyond the
earlier menu-group fix.

### 2026-09-30 · Modern sidebar: Operations above Governance

`components/app-shell/nav-config.ts` (Modern only): the Operations group
(Migrations, Archive & Restore) now comes before Governance. The order is
Home, Workspaces, Operations, Governance, Administration. Classic's
navigation (`components/classic/app-shell/nav-config.ts`) is unchanged.

### 2026-09-30 · Modern: the External Collaboration mark redrawn to match the others' size

The hand-drawn handshake was wide and short (about 30×15 in the 32 box), so
it looked smaller than the Teams, SharePoint, Five Arrows and GADD marks.
Taller hand-drawn versions read as a shield.
- **New `HandshakeMark`:** the Lucide handshake outline (the app's icon
  set), drawn bold (2.2 stroke) in `--mark-blue`, with the arms in
  `--mark-blue-deep`. Its viewBox is cropped to the drawing, so it fills
  the square like the other marks.
- **Where it shows:** everywhere the External Collaboration mark appears in
  Modern: Templates cards and chips, type chips, the create flow and the
  lists. Classic is unaffected.

### 2026-09-30 · Modern: blue type marks; Type instead of scan and policy state in the Manage list

Polaris Modern only; Classic (`components/classic/`) doesn't use these marks
and is unchanged.
- **Marks:** External Collaboration's handshake is now blue (a blue hand
  with deeper-blue cuffs, new `--mark-blue-deep` token). GADD is a blue
  two-person deal team (it was three rose people). Five Arrows was already
  blue; the SharePoint and Teams logos are unchanged.
- **Tints:** `WorkspaceTypeChip` for External and GADD, and the Templates
  card headers for both, are now blue (`bg-brand-muted` /
  `from-brand-muted`), replacing orange and rose.
- **Manage Workspace list rows:** the per-row policy and scan status pill
  (`ScanStatus`, now removed) is replaced by the Type chip on the right; the
  division sits under the name.
  - Kept: the list's Unique perms and Not scanned filters, the Scan all
    action, and the workspace's status in the detail header.

### 2026-09-30 · Two selectable themes: Polaris Classic (default) and Polaris Modern

The user asked that the interface live on polaris.renit.co.uk be kept as
"Polaris Classic", and the redesign offered as "Polaris Modern", chosen by
each user. They chose a full switch in one app (not colours only, and not
two sites), with Classic as the default.

**How:**
- **`components/classic/`:** the `origin/master` (`eb6ac90`) versions of
  every component the redesign changed or deleted. That includes unchanged
  components that import them (site-access, exception-groups-card,
  migration-details-sheet, plan-review-sheet, stat, group-members-dialog),
  40 files in all, extracted by script with imports rewritten to the Classic
  copies. Everything else (`components/ui`, `lib`, hooks, the API) is shared.
- **`components/ui-theme.tsx`:** the theme store (a per-browser
  localStorage preference, `polaris-ui-theme`, default `classic`),
  `useUiTheme()` and `ThemeMenuGroup`.
- **`components/themed-app.tsx`:** renders the Classic or Modern app shell
  and home. It shows a blank frame until the preference is read, so neither
  theme flashes.
- **`app/page.tsx`** renders `ThemedApp`. **`app/layout.tsx`** sets
  `data-ui` on `<html>` from storage before paint.
- **`app/globals.css`:** `:root[data-ui='classic']` restores the released
  primary blue, sidebar navy and Geist typeface; the Modern values stay the
  defaults.
- **Picker:** a Theme group (radio: Polaris Classic / Polaris Modern) in
  the Classic sidebar account menu, and in the Modern sidebar and top-bar
  account menus.
- **Fixed in Classic:** the released sidebar account menu had a
  `DropdownMenuLabel` outside a group, which Base UI rejects, so the menu
  could not open. It is now wrapped in a group.
- **E2E:** `playwright.config.ts` presets `polaris-ui-theme=modern` through
  `storageState`, because the specs drive Modern.

**Trade-offs:**
- Every page change must now be made per theme, or Classic stays frozen at
  the release.
- The preference is per browser, not per account. A server-side preference
  would need an API change; left for approval.

**Rejected:**
- A colours-only Classic, which would not look like the released layouts.
- Two deployments with no in-app picker.

### 2026-09-30 · Demo migration history in the local in-memory store; scheduled jobs are not "stuck"

- **`services/api/app/store/seed.py`:** new `seed_migrations()`, 9 demo
  jobs across every state (Queued scheduled for tomorrow, Copying, Awaiting
  approval, Succeeded ×3 including a dry run, Partially succeeded, Failed,
  Cancelled). They use SharePoint and File share sources and point at the
  seeded workspaces.
- **Scope:** `MigrationRepository` (in-memory) now takes a seed, and the
  in-memory container passes `seed_migrations()`. It is loaded only when the
  API runs without a database (local development and demos), like the
  existing seeded workspaces. The Postgres repository and deployed
  environments are untouched; nothing here ran anywhere.
- **`migration-shared.tsx`, `isStale`:** a job scheduled for later is not
  flagged "may be stuck".
- **Known:** the seeded Copying job has no engine behind it, so after 5
  minutes the page truthfully warns that it has had no update.

### 2026-09-29 · Migration History: name first, kind underneath, smaller marks

In the Source → Destination column, each endpoint now shows the site, share
or workspace name on top (14 px medium), with "SharePoint" or "File Share"
below it (11 px muted). It was the other way round. If there is no name,
only the kind shows. Endpoint marks are 20 px (they were 24), and the
Migration column mark is 24 px (it was 28).

### 2026-09-29 · New Migration: cards open their form directly; no checklists, no Continue

As the user asked, the picker works like the original version again.
Clicking a card opens that migration's form directly: SharePoint and File
share open their forms, and On-Premises opens its connector-required
screen.
- **Removed:** the per-card feature checklists (the `features` data and
  `Tick`), the select-then-Continue step and its
  `migration-type-continue` button.
- **Kept:** Back, which stays when the picker has somewhere to return to.
- **Cards:** they now highlight on hover.
- **E2E:** `e2e/tests/migration.spec.ts` no longer clicks Continue.

### 2026-09-29 · Restore Audit, Settings and the signed-in user card in the sidebar

All three were removed in the Home redesign: Audit and Settings because they
open only a "Not available" page, and the user card because the top bar has
an account menu. The user wants them.
- **`nav-config.ts`:** Audit and Settings are back under Administration.
  They open the existing `ComingSoon` page, whose text now reads "Not
  available in this release yet." The old text pointed to the Home task box,
  which no longer exists.
- **`app-sidebar.tsx`:** `SignedInUser` at the foot of the sidebar shows the
  initials, name, and division · job title, with a menu (name and UPN).
  "Account & preferences" and "Sign out" are shown disabled: they did
  nothing before, and a working-looking sign-out that does nothing would
  mislead. The REN-IT line stays under it. It collapses to the initials in
  icon mode.

### 2026-09-29 · Create Workspace: start card straight into the guided conversation (option 2)

The user chose option 2 of the three offered.
- **`CreateWorkspacePage`:** now only the start card. "Start workspace
  request" opens the guided flow with no type preselected, so the
  conversation's first question is the workspace type.
  - The separate type-picker page (its type rows, live summary and policy
    checks) was removed from this page. It is in git history (`20741b5`).
    The flow's own Live summary and Policy checks still show beside the
    conversation.
- **`ChoicePicker`:** options take an optional `mark`. The workspace-type
  step passes each type's `WorkspaceTypeMark` (the SharePoint logo, Teams
  logo, handshake, GADD people and Five Arrows chart), so the dropdown
  shows the same logos as the old type cards.

### 2026-09-29 · Create Workspace: start card before the type picker (mock for review)

Built the user's mock-up into the real page so it can be judged in place.
`CreateWorkspacePage` now opens on a `StartRequest` card: the PolarisX star
tile, "New workspace request", a "Start workspace request" button
(`data-testid="start-workspace-request"`), and the Governed / Policy checked
/ Approval controlled ticks. The button shows the existing type picker, which
is unchanged. This is option 3 of the three offered.

**Pending:** the user's choice. Option 3 (keep as is), option 2 (the button
goes straight into the guided conversation), or option 1 (remove the card).

### 2026-09-29 · Hide the scrollbar on the count-tab row

On Windows, the `CountTabs` row (My Workspaces) showed scrollbar arrows next
to "Needs attention": its `overflow-x-auto` gave the row a scrollbar even
when nothing overflowed. The row now hides its scrollbar
(`scrollbar-width: none`, a hidden WebKit scrollbar, and
`overflow-y: hidden`). It can still be swiped or scrolled on narrow screens.

### 2026-09-29 · Workspace type shown once per row, only in the Type column or field

**Rule:** Workspace = identity (the name), Division = ownership, Type = mark
plus type, Sensitivity = classification, Status = governance state. A row
never shows the same type mark twice.
- **New `WorkspaceTypeChip`** (`product-marks.tsx`): the type's mark and a
  short label (SharePoint, Teams, External, GADD, Five Arrows) on a soft
  tint. `size="sm"` gives a compact chip; `full` shows the full type name.
- **My Workspaces:**
  - no mark beside the name; the line under it is the governed site name
    from the site URL, or the division if there is no site;
  - the Type column uses the chip and now shows from xl (it was 2xl);
  - Role moved to 2xl so Last activity fits at 1366–1440.
  - The old `platform()` mapping (with its "Deal site" label) was removed.
- **Manage Workspace:**
  - list rows start with the name, with the compact Type chip and the
    division under it; the status stays on the right;
  - the large type tile in the detail header was removed;
  - the Key information Type field shows the full-name chip, with a plain
    field icon like the other fields.
- **Marks:** the current marks are kept (the Microsoft-style SharePoint and
  Teams logos; the orange handshake for External, the rose deal team for
  GADD, the blue chart for Five Arrows). The request mentioned a blue
  handshake and GA/FA marks but also said to keep the current marks, so
  nothing was redrawn.

**No behaviour changed:** filters, status, scanning, navigation and APIs are
as before.

### 2026-09-29 · Guided create flow restyled to the new design

The guided "Create a workspace" flow (after the type picker) now matches the
redesigned pages. The conversation, questions, policy calls and provisioning
are unchanged.
- **`chat.tsx`:**
  - `FlowHeader` is 64 px with a larger PolarisX mark and title, plus an
    optional `badge`. The flow shows the chosen workspace type there as a
    chip with its mark.
  - Assistant messages are white card bubbles with a border and a light
    shadow on a soft canvas; user messages are solid blue. Text is 15 px.
- **`live-create-flow.tsx`:** a wider conversation column (max 3xl), a
  canvas background, a larger answer box, and a slightly wider right panel.
- **`live-summary-panel.tsx`:** "Live summary", "Policy checks" and
  "Provisioning" are separate cards.
  - The summary and policy cards have round shield tiles, and the
    completeness bar has progressbar semantics.
  - The Workspace type row shows the type mark.
  - Each rule shows its icon (new shared `rule-icon.tsx`, now also used by
    Create Workspace). Failing rules show a red Blocking or amber Warning pill
    with the reason; passed rules show a green tick.
- **Wording unchanged:** "Policy checks", the single "Passed" pill, the
  failure texts and the provisioning steps keep their exact wording, which
  the E2E test relies on.

### 2026-09-29 · Ship the redesign on a branch, through a pull request

Everything is committed together (the UI redesign, the Last activity and
Favourites API with migration 0011, and the tests) on a new branch,
`ui-redesign`. It is pushed and offered as a pull request into `master`.

**Why a branch:** a push to `master` deploys the API and runs `alembic
upgrade head` against the deployed database. On a branch or pull request
the workflows only build and test (`deploy-service-container-api.yaml`
deploys only when `github.ref == refs/heads/master`). Merging stays the
user's decision.

**Left out:** the stash (untouched), and the old conflict markers already
committed in this log (unchanged).

### 2026-09-29 · Archive preview forms redesigned to the supplied mock-ups

All three forms in `components/operations/archive-restore-page.tsx` stay
previews: nothing is sent, and submit is disabled ("Coming soon") until an
archive engine exists.
- **Microsoft 365 Archive, files:**
  - "1. Select source": site URL, library and folder, with an info strip;
  - "2. Archive to Microsoft 365": an illustration, green-ticked statements
    and the storage note;
  - "3. Archiving options", with the tracking note and the actions inside.
- **Microsoft 365 Archive, site:** numbered steps (1 name, 2 source site)
  beside the explainer, with a "Good to know" list. The mock-up's library
  and folder fields are left out, because a site archive covers the whole
  site.
- **PolarisX Blob Archive, files:** Source and Destination side cards, the
  direction arrow, and destination fields (storage account, container, path
  prefix) beside a BLOB illustration and ticks. Then the options card with
  "After archiving", whose future options stay labelled future.
  - The destination fields are free text with placeholders, and the hint
    says an empty field uses the administrator's archive storage. The
    mock-up's dropdowns would have meant inventing accounts and containers.
- **Components:** these reuse the migration form parts (`FormField`,
  `IconInput`, `SelectBox`, `SideCard`, `DirectionArrow`). The illustrations
  are new inline SVGs in `archive-illustrations.tsx`, drawn with theme
  tokens.
- **Tabs:** the Overview tab stays underlined while one of its forms is
  open.

### 2026-09-29 · Brighter, clearer icons and labels (My Workspaces and app-wide)

The user compared My Workspaces with the mock-up: its icons and labels were
brighter and clearer.
- **Primary blue:** `--primary`, `--brand` and `--ring` go from
  `oklch(0.52 0.13 254)` to `oklch(0.55 0.19 259)`, a more vivid blue for
  every primary button, active nav item and link.
- **SharePoint logo:** it now uses SharePoint's own palette (new
  `--mark-sp-dark`, `-mid`, `-light` and `-tile` tokens) instead of teal
  mixed with white, which looked washed out.
- **Sensitivity (`SensitivityBadge`):** solid tinted pills instead of
  outlined badges. Internal is grey; Confidential blue with a shield;
  Strictly Confidential red with a lock. This applies everywhere the badge
  appears.
- **Page icon (`ListPageHeader`):** a 64 px tile with a 32 px icon (it was
  48/24), as in the mock-up.
- **My Workspaces:** row marks at 36 px (they were 28), and larger Type chips
  (28 px tall, 13 px semibold, 16 px mark).

**Kept:** External Collaboration's orange handshake, which the user chose
earlier, although this mock-up shows a SharePoint logo in that row.

### 2026-09-29 · Recertify & Renew and Certifications redesigned; Policies tightened

**Shared:** `components/shared/list-page.tsx` gains:
- `SummaryCard`: a tinted figure card that becomes a filter button when
  given `onClick`;
- `FilterChips`: pill chips with counts;
- `SectionCardHeader`: an icon tile, title, description and actions.

The Policies page now uses the shared `SummaryCard`. In
`components/governance/lifecycle-badges.tsx`, the certification and renewal
badges are now tinted pills, and `PreviewNotice` is the blue information
strip.

**Recertify & Renew** (still a proof-of-concept preview):
- **Header and summaries:** the new header, an Export button (CSV of the
  queue), the notice, and four summary cards. Needs attention and Due soon
  filter the queue; Certified and Total sites are information only.
- **Queue:** "Sites needing attention", with the SharePoint mark, division,
  a status pill and the first reason.
- **Site header:** the name linking to the site, the URL, badges, and a "⋯"
  menu (Site settings, Open site). Below it, a facts strip with icons and
  owner initials; warnings show in red.
- **Steps:** tabs for 1. Review access, 2. Recertify and 3. Renew, instead
  of three stacked cards. The staged-changes panel and the submit bar
  (disabled, preview-only) are unchanged.
- **Mock-up divergences:** the mock-up's "Certifying now" card became
  "Certified", and its History tab became "3. Renew". There is no in-review
  or history data, so neither was invented.

**Certifications** (still a preview):
- **Header and summaries:** the header, Launch campaign (disabled, as
  before), the notice, and five summary cards that filter the Sites table.
- **Policy and campaigns cards:** redesigned with icon headers.
- **Sites:** now a `DataTable` (sortable, with SharePoint marks and owner
  avatars), with pill filter chips, search, and a working CSV export. Row
  actions stay disabled.

**Policies:** the Order, Rule and Applies-to columns shrink to their
content on wide screens, so the spare width goes to Description. That
removes the gaps the user marked; each rule stays on one line, and the page
fits one screen at 1920×1080.

### 2026-09-29 · Policies page restyled to the supplied mock-up (still a static preview)

`components/administration/policies-page.tsx` is still a static preview. Its
rules are in the file and the switches are local, not wired to the policy
engine. It now matches the mock-up:
- **Header:** `ListPageHeader` with a `FileCheck2` icon.
- **Summary cards:** three tinted cards (red Blocking, amber Warning, blue
  Rules defined) with icon tiles and counts. Clicking Blocking or Warning
  filters the table to that severity; Rules defined clears the filters.
- **Rules card:**
  - a Layers tile header, search (by ID, name, scope or description) and a
    Filter menu (status and applies-to);
  - a table with a sortable Order, an expand chevron (the full rule shows
    under the title), the Rule, an Applies-to chip (All types, Deal sites,
    Confidential, External), a short description, a status pill, the switch,
    and a "⋯" menu (show the rule, copy the rule ID);
  - on small screens the description and applies-to columns hide.
- **Note:** the "static preview" strip stays at the bottom.
- **Data:** each rule gains a one-line `summary` and a `scope`; the full text
  stays in `description`.

**Rejected:** the mock-up's drag handles. Rules can't be reordered, so a
handle would suggest a capability that doesn't exist.

### 2026-09-29 · Templates page redesigned to the supplied mock-up

`components/administration/templates-page.tsx`:
- **Header:** `ListPageHeader` with a Layers icon, the new description and a
  primary Refresh button.
- **Info strip:** a blue strip explains that PolarisX applies templates and
  that they are admin-hidden in SharePoint. The mock-up's "Learn more" link
  is omitted: there is no page for it to open.
- **Filter chips:** by workspace type (All templates, Team, SharePoint,
  External, Five Arrows, GADD), each with its type mark and real count. Only
  the types the templates cover are listed.
- **Cards:**
  - a header tinted by type: purple Team, teal SharePoint, orange External,
    blue Five Arrows, rose GADD;
  - a 56 px mark tile using the workspace-type marks, plus the name,
    description and a version pill;
  - sensitivity badges, and icon-labelled facts: workspace type, in use by,
    external sharing, retention and contents;
  - a status pill, and "View contents →".
- **Unchanged:** the "needs publishing" alert and the contents sheet. The
  "status unknown" explanation is now a quiet note under the grid rather
  than an alert.

### 2026-09-29 · Workspace-type marks from the Templates mock-up

The user preferred the Templates mock-up's marks for three types.
`components/shared/product-marks.tsx`, and through `WorkspaceTypeMark` every
page that shows a workspace type (Create Workspace, My Workspaces, Manage
Workspace):
- **External Collaboration:** the orange handshake (`HandshakeMark`).
- **GADD Deal Site:** the deal team, three rose people (`GaddMark`).
- **Five Arrows Deal Site:** an investment chart, three blue bars
  (`FiveArrowsMark`).

**Removed:** the two-people-with-link mark and the GA/FA monograms.

**New tokens:** `--mark-rose`, `--mark-rose-light` and `--mark-rose-muted`,
plus Tailwind `mark-rose` colours for the GADD chip on My Workspaces.

**Not changed:** the Templates page itself, which doesn't render type marks
yet. The mock-up only supplied the reference icons.

### 2026-09-29 · Migration History restyled to the second mock-up

`components/operations/migration-history-page.tsx`:
- **Header:** a `History` icon, and the description "…with its status as
  reported by the migration engine."
- **Status chips:** pill buttons, with "All" filled blue, replacing the
  underline tabs. They are Running, Awaiting approval (only while
  something awaits), Succeeded, Failed, Cancelled and Queued, each with a
  dot and its real count. Queued now has its own chip, and Succeeded
  includes partially succeeded.
- **Toolbar:** search on the right, plus a settings button whose menu holds
  the Source filter and "Export as CSV" (`downloadCsv` is now exported from
  `list-page.tsx`).
- **Columns:** Migration (source mark, name, ID), Source → Destination,
  Status, Progress (counts above the bar: new `Progress` prop `labelFirst`),
  Started, Actions.
  - Source → Destination shows two stacked endpoints: a mark with the kind,
    and below it the share, site slug or workspace name. It appears from 2xl;
    narrower screens show a compact "File Share → Project Cedar" line under
    the name.
  - Started is sortable and relative ("2 days ago"), with the exact time on
    hover.
  - The Type and Completed columns were dropped.
- **Actions:** Plan / Review plan, Details, and a visible Cancel button
  whenever the migration can be cancelled ("Cancelling…" while it is in
  flight). The "⋯" menu keeps Copy migration ID.
- **Unchanged:** polling, the started banner and highlight, the error
  expansion, plan review, the Details sheet, exception groups, and every
  test id.

**Rejected:** the mock-up's placeholder rows. The real list is shown, and
the layout was QA'd with a Playwright-only fixture.

### 2026-09-29 · Migration forms (SharePoint, File share; Restore) redesigned to the supplied mock-ups

**New file:** `components/operations/migration-form-parts.tsx`. It holds
presentation only:
- `MigrationFormHeader`: the back link, a 64 px mark tile, the title and
  description, and a four-step indicator (Source, Destination, Options,
  Review);
- `SideCard`: a tinted header band with a mark, title, description and kind
  pill. File share is amber, SharePoint blue and governed destinations teal;
- `DirectionArrow`;
- `FormField`: required asterisk, an info tooltip and a hint;
- `IconInput` and `SelectBox`: 40 px controls with leading icons;
- `OptionsCard`: a gear tile, the controls, and a blue information strip.

**`CreateMigrationForm`** renders through these parts.
- **Unchanged:** state, validation, submit, API calls, every input `name`,
  the form's accessible name, and the "Start migration" / "Start restore"
  labels.
- **Step indicator:** it is derived from the real form state. It shows
  Source until the display name and source are filled in, then Destination,
  then Review once the destination is complete; options have defaults. It
  is informational; the form stays a single page.
- **Page header:** "New Migration" shows only on the type picker; each form
  has its own header.
- **Untouched:** the shared `DirectionSection` and `DirectionLayout` in
  `migration-shared.tsx`, still used by the Archive previews and the
  Details sheet.

**Rejected:**
- Dropdowns for storage account, file share and library, as drawn in the
  mock-ups: no API lists them, so they stay free-text inputs with icons.
- A true multi-step wizard: it would change the flow and the E2E contract.

### 2026-09-29 · New Migration: bright ticks and clearer icons, to the supplied mock-up

`components/operations/new-migration-page.tsx`:
- **Header:** the shared `ListPageHeader` (a blue tile with an
  `ArrowLeftRight` icon), titled "New Migration".
- **Info banner:** a larger info icon; 16 px title, 14 px text.
- **Cards:**
  - source marks at 44 px on 64 px tinted tiles; On-Premises now has a blue
    tile;
  - an 18 px bold title and a 14 px description;
  - bright azure chevrons.
- **Checklist:** each tick is a solid bright azure dot with a white check
  (`Tick`, using `--mark-blue`). They were outline ticks in the restrained
  primary blue, which looked dull.
- **Kept:** the On-Premises "Coming soon" badge, instead of the mock-up's
  chevron, because that option still isn't available.

`e2e/tests/migration.spec.ts`: the heading assertion is now "New Migration"
(it was "Migrations").

### 2026-09-29 · Sidebar logo moved closer to the top

The sidebar header's top padding drops from 16 px to 8 px, so the logo sits
closer to the top edge and "PolarisX" lines up with the top bar's search
row. The navigation below moves up by the same 8 px. Nothing else changed.

### 2026-09-29 · Correction: recent Create Workspace icons back; one typeface; earlier sidebar star

The previous entry misread the request. The user wanted the recent Create
Workspace icons kept, one typeface on the page, and the sidebar logo as it
was one version earlier.

- **Create Workspace:** the recent design is re-applied. That means the GA
  and FA monograms, External Collaboration's link badge, the larger rows and
  the bold heading.
- **Monograms:** they now use the app's own typeface (`var(--font-sans)`,
  bold) instead of Georgia, so every font on the page matches.
- **Sidebar:** the crisp fixed-geometry SVG star is back, at 36 px with a
  10 px gap, next to the 20 px "PolarisX" and the 14 px "Workspace
  Governance". The raster star cut from the artwork stays in
  `public/brand/` and is still used by the favicon.

### 2026-09-29 · Create Workspace restored to the previous version

**Why:** the user found the serif "GA"/"FA" monograms inconsistent with the
app's type, and the marks and rows less precisely placed than before. They
asked for the previous version back.

**What was restored:**
- the handshake and peaks marks for GADD and Five Arrows (everywhere they
  appear);
- no link badge on External Collaboration;
- rows at a 40 px mark, a 15 px semibold title and a 13 px description;
- the 18 px semibold heading.

`GaddMark`, the monogram component and `--mark-gold` were removed.

**Kept:** the sidebar logo (the real star asset) and its text sizes.

### 2026-09-29 · Sidebar logo from the real artwork; Create Workspace marks to the reference

**Logo.** The redrawn SVG star is replaced by the star cut from the approved
logo artwork (the supplied PNG):
- **Assets:** `public/brand/polarisx-star.png` (512 px master) and
  `-32`, `-64`, `-96` and `-192` variants. The star was cut out in a headless
  browser canvas: white background removed by flood fill, edge pixels
  un-matted so there is no white fringe, cropped to its visible bounds
  (601×599 px), and centred on a square without stretching.
- **Rendering:** `PolarisXMark` renders it as a 32×32 `<img>` with
  `object-fit: contain` and a 1×/2×/3× `srcSet`, because `images.unoptimized`
  means `next/image` wouldn't generate variants.
- **Lockup:** 12 px from the star to the wordmark. Text sizes are unchanged:
  "PolarisX" 20 px bold with the X in Polaris blue, "Workspace Governance"
  14 px.
- **Favicon:** `app/icon.svg` now embeds the 64 px star on the navigation
  navy.

**Create Workspace:**
- GADD shows a gold serif "GA" monogram (`GaddMark`, new `--mark-gold`
  token) and Five Arrows a navy "FA" monogram. They replace the handshake
  and peaks marks everywhere these types appear.
- External Collaboration gains a link badge.
- Type rows are larger: a 44 px mark, a 17 px bold title and a 14 px
  description. The heading is 20 px bold.

**Rejected:**
- Hand-tracing the star into SVG, and keeping the geometric redraw: the
  request was to use the actual logo asset, unaltered.
- `next/image`: it adds nothing while images are unoptimised.

### 2026-09-29 · Logo trial, revision 3: brand text sizes

- **Sizes, as in the supplied reference:** "PolarisX" is 20px bold and
  "Workspace Governance" is 14px; the star is 36px.
- **Fit:** the header's side padding was trimmed so the full subtitle fits
  the 14rem sidebar without truncating. It still truncates rather than
  overflowing if it is ever too long.

**Rejected:** a 15px subtitle, and widening the sidebar. The subtitle ran
past the sidebar edge, and widening would change every page's layout.

### 2026-09-29 · Logo trial, revision 2: a crisp star and a solid X

The first trial looked distorted at sidebar size, for two reasons:
- **The star:** its facets were computed, the semi-transparent faces
  overlapped, and a glow circle sat in the centre. It is now fixed,
  symmetrical path geometry: four cardinal and four diagonal points, each
  with one light and one deep solid facet, and no transparency or overlaps.
- **The "X":** it used gradient text clipping, which renders soft. It is now
  a solid bright blue (new token `--mark-star-x`).

The star colours were retuned: sky-blue light facets and royal-blue deep
facets.

### 2026-09-29 · Trial of the new PolarisX logo in the sidebar (frontend only)

- **`PolarisXMark`** is redrawn as a full-colour, faceted eight-point star
  after the supplied logo artwork:
  - four long cardinal points, each with a light and a deep facet that
    brighten towards a sky-blue centre;
  - four short diagonals.
  It is an inline SVG, so it stays sharp at every size and in the collapsed
  rail.
- **New `PolarisXWordmark`:** "Polaris" in the surface's text colour, with
  the "X" in the logo's blue gradient. The logo's navy lettering would
  vanish on the navy sidebar, so it is white there.
- **New tokens:** `--mark-star-glow`, `--mark-star` and `--mark-star-deep`.
- **Unchanged:** `PolarisMark` (the assistant tile), which keeps the flat
  single-colour star, and the favicon (`app/icon.svg`). Both wait until the
  logo is approved.

**Rejected:** embedding the supplied PNG. It is a raster with a white
background: blurry when scaled, and wrong on the navy sidebar.

### 2026-09-29 · My Workspaces and Migration History redesigned to the supplied mock-ups (frontend only)

**Shared:**
- New `components/shared/list-page.tsx`:
  - `ListPageHeader`: a 48 px tinted icon tile, deliberately smaller than
    the mock-up;
  - `CountTabs`: underline tabs with counts, on the shared Tabs component;
  - `ListSearch`;
  - `ExportButton`: a client-side CSV of the rows on screen;
  - `Chip`.
- `DataTable` gains three optional props: `rowProps` (data attributes and a
  class per row), `alwaysShowCount` and `countNoun`. Home is unaffected.

**My Workspaces** (`workspace-catalog-page.tsx`, `my-workspaces-table.tsx`):
- The page header has a Create Workspace button.
- Tabs with counts: All, Owned by me, Needs attention.
- A search box matches name, governed name, division, type, role, status,
  sensitivity and owners.
- A Status/Sensitivity filter lists only the values present, and Export
  gives a CSV.
- The table has sortable columns and a 28 px full-colour type mark per row:
  - a platform chip (SharePoint, Teams, Deal site), shown from 2xl only,
    because the type already appears under each name;
  - the sensitivity badge, a status pill and the control-gap badge;
  - certification;
  - Last activity (`lastActivityAt`).
- The row actions menu is unchanged.

**Migration History:**
- Tabs with counts by status group: Running, Awaiting approval, Completed,
  Failed, Cancelled.
- A search box matches name, ID, requester, source and target.
- A Source filter (SharePoint or File Share) and a CSV Export.
- Each row shows:
  - a 28 px source mark with the name, ID and kind;
  - a type chip;
  - source → target chips, with the full paths in the tooltip;
  - Started and Completed as date and time.
- Actions: Review plan or Plan, Details, and a "⋯" menu with Copy ID and
  Cancel, disabled when the migration can't be cancelled.
- Unchanged: the started banner, the error expansion, plan review, details,
  cancel, polling and exception groups, and every test id
  (`migration-row`, `migration-status`, `migration-progress`,
  `migration-started`, `data-migration-id`).
- `MigrationStatusBadge` is now a tinted pill with a status icon; it is
  shared with the details sheet.

**Rejected:**
- "by R. Kumar" on Last activity: the API returns the time, not who.
- Teams, Blob Archive and Azure Blob migration types, and the OneDrive
  platform: none of them exist in the product.
- Numbered pagination: the existing previous/next pager is kept.

### 2026-09-29 · Manage Workspace: final visual refinement to the approved mock-up (frontend only)

The mock-up is the visual reference; the existing implementation stays the
functional reference. No handlers, API calls, state, scan or permission logic
were rewritten.

- **Density:** tighter page and header spacing, a smaller type tile,
  compact tabs and rows. At 1440×900 the list, detail header, key
  information, people and groups, and the start of unique permissions are all
  visible.
- **People:** blue initials avatars (`PrincipalIcon` takes an optional
  `name`; callers without one keep the icon). Groups keep the purple icon.
- **Row menu:** group "View members" moved from its own button into the
  row's "⋯" menu, beside Revoke, as in the mock-up. The dialog, the
  `Members of …` accessible name and the Revoke confirmation are unchanged.
  The menu shows for groups even when the caller can't manage access, so
  members stay viewable.
- **Role pills:** Owner blue, Member green, Edit teal, Read purple (UI
  only).
- **Search placeholder:** "Search workspaces by name, owner, division…". The
  permission tree now sits on a card surface.
- **New E2E:** `e2e/tests/manage-workspace.spec.ts`, with 3 tests:
  - search by name, owner and division; the filters; selection;
  - tabs, the site link and the Actions menu, with unsupported actions
    disabled;
  - the POL-003 owner-revoke block, then add a member and revoke them with
    the Cancel and Revoke now confirmation.
  It changes access, so `playwright.config.ts` excludes it in production
  mode, like `create-workspace.spec.ts`.

**Rejected:**
- Member counts on SharePoint groups, and Owner, Member and Visitor labels
  on groups: the API doesn't return them.
- A "Role ▼" dropdown in place of the role toggles: the mock-up shows
  toggles, and they are the existing working control.

### 2026-09-29 · Manage Workspace redesigned to the supplied mock-up (frontend only)

`components/workspace/manage-workspace-page.tsx`:
- **Header:** "Manage workspaces" with a "Create workspace" button, which
  goes to the Create Workspace page through `useShellNavigation`.
- **Workspace list:**
  - search now also matches the division name and owners;
  - the filter pills show counts;
  - rows show the full-colour type mark (`WorkspaceTypeMark`, new in
    `product-marks.tsx`) and one status pill, in priority order: N unique,
    Policy violation, Scanning, Scan failed, Scanned, Not scanned;
  - the selected row has a blue bar.
- **Detail header:**
  - the type mark in a tinted tile, with the sensitivity badge;
  - a red "Policy violation" button that opens the existing dialog;
  - an **Actions** menu: Open site in SharePoint, Copy site URL and Review
    policy violation. Reclassify and Archive are shown disabled, with the
    reason. This replaces the old "no service endpoint" note.
- **Tabs:**
  - Overview shows everything;
  - Members shows only people and groups;
  - Access shows only unique permissions;
  - Policies, Activity and Settings are disabled ("Coming soon").
- **Key information:** a two-column list with a blue icon per field.

`workspace-access-panel.tsx`:
- the add bar is on one row;
- roles have colour-coded pills;
- Revoke moved into a "⋯" menu per entry, with the same inline "Revoke now /
  Cancel" confirmation and the blocked reason shown in the menu;
- the owners note is now a blue info banner.

`principal-picker.tsx`: people have blue avatars and groups purple ones.

`unique-permissions.tsx`:
- a `heading` prop puts the section title beside "Scan again";
- libraries and files are blue, folders amber.

**Rejected:** member counts per SharePoint group, and the Owner, Member and
Visitor labels on groups shown in the mock-up. The API returns neither, and
showing them would mean inventing data. Groups show their real Edit or Read
role, and "Members" opens the real member list.

### 2026-09-29 · Full-colour type and source marks, as in the mock-ups (frontend only)

- **New:** `components/shared/product-marks.tsx`, with inline SVG marks:
  - `TeamsLogo`;
  - `ExternalCollaborationMark` (filled people in blue);
  - `HandshakeMark` (orange);
  - `FiveArrowsMark` (navy peaks);
  - `FileShareMark` (amber folder with a cloud);
  - `OnPremisesMark` (server rack).
- **Colours** come from new `--mark-*` tokens in `app/globals.css`. They are
  brighter than the UI palette and unchanged in dark mode, as logos are.
- **SharePointLogo** now uses `--mark-teal`, which is brighter; it changes
  everywhere the logo appears.
- **Create Workspace:**
  - the type rows use these marks (size 10);
  - the Live summary and Policy checks headers have round tinted shield
    tiles;
  - each policy rule has an icon, mapped from the service's `ruleId`, with a
    shield as the fallback.
- **New Migration:** the source cards use the full-colour marks on soft
  tinted tiles (teal, warning, muted).

**Rejected:**
- Adding an icon package: only lucide is installed, and it has no filled or
  product icons.
- Raw hex colours: the tokens keep the no-raw-colour rule.

### 2026-09-29 · Archive & Restore overview matched to the supplied design, icons included (frontend only)

`components/operations/archive-restore-page.tsx`: the overview now follows
the reference image.
- **Header:** a large blue archive-box tile, the title and subtitle, and the
  tabs Overview, Archived items, Restore jobs and Settings. Only Overview
  exists; the other three are shown disabled ("available once Archive &
  Restore is enabled"). No empty pages were added.
- **Icons taken from the image** (lucide), in tinted tiles:
  - Microsoft 365 Archive: `Archive` on purple.
  - PolarisX Blob Archive: `Cloud` on teal.
  - Archive files: `File`. Archive site: `Network`. Restore files:
    `RotateCcw`. All on blue.
  - Restore from Azure File Share: `RotateCcw` in a round green tile.
- **Pills:** "● Coming soon" in blue; locations and "● Available" in green.
- The restore button is now primary ("Restore >"). A Note banner states that
  archived storage reporting arrives once the feature is enabled.

**Unchanged:** every `data-testid`; the previews; Blob "Restore files" stays
disabled; the restore form and its API call. There are no new data sources.

**E2E:** `create-workspace.spec.ts` asserted `getByText('Policy checks')`,
which also matches the committed flow footer "All policy checks passed." once
the flow is ready, depending on timing. It now uses `{ exact: true }`.

**Rejected:** building the three extra tabs as placeholder pages. There is no
backend for them, and the no-placeholder-data rule applies.

### 2026-09-29 · New Migration and Create Workspace pages redesigned to the supplied mock-ups (frontend only)

**New Migration** (`components/operations/new-migration-page.tsx`): the type
picker was rebuilt.
- An info banner at the top.
- **Cards** for SharePoint, File Share and SharePoint On-Premises, each with:
  - a tinted source mark, the description and a divider;
  - a checklist of what the migration actually does;
  - a selected state.
- **Select, then Continue.** Double-click also continues. **Back** returns
  to Home.
- **Truthful features, deliberately not the mock-up's.** The mock-up claims
  "Preserve metadata, permissions and version history" for SharePoint, but
  the engine copies files, folders and dates, and verifies every file; it
  does not copy version history, authorship or item permissions. So the
  cards say only what is delivered. On-Premises stays "Coming soon" (it
  needs the connector), with greyed items. "On-premises file server" isn't
  claimed for File Share.
- **Test:** `e2e/tests/migration.spec.ts` now clicks Continue after choosing
  the type.

**Create Workspace** (`components/workspace/create-workspace-page.tsx`)
replaces the empty "Start" page with step 1 of a stepped layout.
- **The stepper:** Workspace type, Configure, Owners & access, Review.
- **The workspace types** come from the service (`/catalog/workspace-types`),
  as selectable rows with a mark (the SharePoint logo, and lucide icons for
  the others).
- **Live summary:** only what is known once a type is chosen (type, locked
  division, primary owner from `/me`, template, retention, certification);
  everything else shows "Awaiting…", with a real completeness count.
- **Policy checks:** the service's own rules, from `policyCheck` on the
  partial request. Pending rules come first, capped at 6 rows, with "and N
  more checks passed".
- **Continue** opens the existing guided flow **with the type already
  chosen**: `LiveCreateFlow`/`CreateFlow` gained `initialType`, applied
  through a shared `typePatch` (the same patch as answering the type
  question), so the flow resumes at the name question. Steps 2–4 run there,
  unchanged.
- **Wiring:** `AppShell` threads `initialType`. Back returns to Home.

**Rejected.**
- A full form wizard for steps 2–4: it would duplicate the guided flow's
  validation and provisioning path. It can follow as a separate change.
- Copying the mock-up's feature claims verbatim: they aren't all true.
- Custom product logos for Teams or Five Arrows: no brand assets exist, so
  lucide marks are used.

### 2026-09-29 · Last activity and per-user favourites (API + UI); storage source documented

**Approved by the owner:** the Last activity API change and server-side
favourites. The storage source is documented only, with no
`Reports.Read.All`. Archived storage stays unimplemented.

**Last activity.**
- **Source:** SharePoint REST `GET <site>/_api/web?$select=LastItemUserModifiedDate`.
  This is the latest change a *person* made to any item on the site;
  system jobs are excluded, which is why `LastItemModifiedDate` isn't used.
  - It uses the existing certificate-authenticated client and SharePoint
    `Sites.FullControl.All`, so **no new permission** is needed.
  - SharePoint's "never" sentinel (year 1) is treated as no activity.
- **Cached on the workspace:** `last_activity_at` and
  `last_activity_checked_at` (migration **0011**).
  `activity_service.refresh_activity` reads only readings older than 6
  hours, oldest first, up to 50 per run.
  - Awaiting-approval workspaces (no site) are skipped.
  - A failed read keeps the previous value and moves only the check time.
  - Without the certificate there is no source: nothing is read and nothing
    is invented.
- **Schedule:** every 15 minutes under uvicorn (a loop beside the
  reconciler), and every 30 minutes as a Functions timer
  (`refresh_site_activity`).
- **API:** `WorkspaceOut.lastActivityAt`.
- **Local seed:** the in-memory demo workspaces carry fixture values, so the
  column is visible in local development. They are demo data, never
  production data.

**Favourites.**
- **Table `workspace_favourites(tenant_id, user_upn, workspace_id,
  created_at)`**, keyed on all three, with the UPN case-folded and
  `on delete cascade` from `workspaces`.
- **Repositories:** in-memory and Postgres.
- **API:**
  - `PUT` / `DELETE /api/v1/workspaces/{id}/favourite` (204, idempotent;
    404 for an unknown workspace on `PUT`);
  - `WorkspaceOut.isFavourite` computed for the caller.
- **Not audited:** a favourite is a personal preference, not a governance
  fact.
- **CORS:** `PUT` was added to the allowed methods, because without it the
  browser blocked the call silently. A test covers the preflight.

**UI.**
- **Home table:** a star column (optimistic, rolls back with a message on
  failure) and **Last activity** (date; the full time on hover; "—" until
  read).
- **Certification due** moved to 2xl widths, beside Issues, so the table
  fits at 1366 and 1440px as the reference shows.
- **Data layer:** `setFavourite` in the client, which now allows `PUT`;
  `lastActivityAt` and `isFavourite` in the types, view model and adapter.

**Storage.** `docs/design/storage-overview-graph.md` documents:
- the endpoints: Graph `reports/getSharePointSiteUsageStorage` (the tenant
  total) and `getSharePointSiteUsageDetail` (per site);
- the permission: `Reports.Read.All`, application, admin consent, with no
  lesser alternative;
- the CSV returned through a short-lived pre-authenticated URL;
- the concealed-names privacy setting, which blocks per-site mapping;
- the 24–72 hour latency, and a daily snapshot cache served by a future
  `/dashboard/storage`;
- a partial alternative with no new permission (`/sites/{id}/drive?$select=quota`).

**Rejected.**
- **Graph `site.lastModifiedDateTime` or the library root's date:** these
  don't reliably reflect user content changes across the whole site.
- **Reading last activity on every list request:** one SharePoint call per
  site per page load.
- **Browser-only favourites:** the owner asked for per-user, server-side.
- **POST/DELETE for favourites to avoid the CORS change:** PUT is the
  correct idempotent verb.

### 2026-09-29 · Home: "↑ N this month" trend and owner search (frontend only)

**What.**
- **The Active workspaces KPI** shows "↑ N this month" in green when N > 0.
  N counts workspaces created in the current calendar month that are not
  awaiting approval, which is the same definition of "active" as the API's
  `m-active` metric.
  - It is computed from `createdAt` over **all** workspaces
    (`listWorkspaces`), not just the user's, so it counts the same
    population as the number beside it.
  - When N = 0 the tile keeps the service's own hint.
  - `MetricTile` gained `hintTone="success"`.
- **Owner search in My workspaces:** the `Workspace` view model now carries
  `owners` (already returned by the API), and search also matches owner
  UPNs. The placeholder reads "Search by name, owner, division...".

**Why.** The owner approved step 1 of the plan for the reference's missing
features: the items that need no backend.

**Rejected.** Counting only the user's workspaces for the trend: it would
compare a personal number with a tenant-wide total.

### 2026-09-29 · Mountain artwork removed from the Home header

**What.** The owner asked to remove the mountain picture.
- `components/dashboard/home-header.tsx` no longer renders
  `public/brand/polarisx-mountain.svg`.
- The shallow header band keeps its pale sky tint and the greeting.
- The SVG file is left in `public/brand/`, unused, so it can be restored or
  deleted on request.

**Rejected.** Deleting the asset outright: the owner asked to remove the
picture from the page, not to discard the file.

### 2026-09-29 · Home revision 3: the approved reference images as the visual authority (frontend only)

**Why.** Revision 2 was not approved. The owner supplied the approved Home
design (two images: the reference and a 2× copy of the same design). The
realistic mountain in revision 2 was explicitly rejected; the design calls
for a small, abstract, geometric one.

**What changed.**
- **Mountain** (`public/brand/polarisx-mountain.svg`): replaced with a
  small, abstract, low-poly range. Pale two-tone faces, low contrast,
  fading in from the left, in a 520×96 viewBox, drawn 84px high at the
  bottom-right of the header band.
- **Header:** a shallow band (about 86px) with a left-to-right sky tint
  from the tokens (`canvas` → `brand-muted` → `primary/15`), with the
  greeting on the left. The KPIs are no longer inside it.
- **KPIs:** white tiles with a subtle shadow and a 32px tinted icon, still
  compact.
- **Command bar:**
  - a split **Create workspace**, whose chevron holds the GADD and Five
    Arrows deal sites;
  - 36px bordered secondary buttons with blue icons;
  - "…" at the far right, holding "Describe a task…" (the dialog).
- **Needs your attention:** rows with 24px tinted icon squares, the type in
  its colour, "workspace – reason", a coloured status and a date.
- **Storage overview (new, beside the attention panel):** there is no
  storage API, so it shows the design's structure (total, bar, Active /
  Archived / Other) with "Not reported yet" and dashes. No figures are
  invented.
- **My workspaces:**
  - search, Filter and "…" in the header;
  - pill tabs;
  - a bordered inner table with a light header;
  - row checkboxes (the selection count, with Clear);
  - compact sensitivity chips and tinted status pills.
  - **Filter** filters by status and sensitivity over the loaded rows,
    using only the values present.
  - **"…"** holds Refresh (refetches the Home data) and View all
    workspaces.
  - Issues shows from 1536px, so the table fits at 1366px.
- **Recent activity:** moved below My workspaces, still compact.
- **Sidebar:** a solid blue selected item; a 28px mark and a 17px wordmark;
  slightly more legible section labels.
- **Shared components:** `DataTable` gained optional selection;
  `StatusIndicator` a `pill` variant; `SensitivityBadge` a `compact`
  variant; `CommandBar` a split `primaryMenu`, with "More actions" pushed
  right; `Panel` a subtle shadow and 16px titles.

**Not implemented from the reference, because the data or function doesn't
exist:**
- storage figures;
- "↑ 3 this month";
- Last activity;
- the favourite star;
- an Access review row in "Needs your attention" (no real access-review
  data exists; the backend count is hard-coded).

### 2026-09-29 · Home revision 2: the target mock-up as the visual authority (frontend only)

**Why.** The owner rejected revision 1. It was a restyle of the old
dashboard: large KPI cards, a big button row and task field, boxed panels,
and a geometric mountain strip. The owner asked for the mock-up's
composition, scale and density, with the app's real data and functions.

**What changed.**
- **Mountain** (`public/brand/polarisx-mountain.svg`), redrawn as an
  atmospheric scene:
  - a cold radial sky;
  - a faint far range;
  - a main range with snow-lit west faces and shadowed east faces;
  - ridge lines, foothills and blurred haze;
  - a mist that settles into the canvas colour.
  It is shown in a 220px band behind the greeting (`object-contain`,
  bottom-right, clipped to the header), with no band or border.
- **Header:** the greeting and the KPI row share the scene. The KPI tiles
  are compact: 28px icon, 20px value, about 76px tall, lighter border.
- **Command bar:** 32px buttons, lighter secondary buttons. "Describe a
  task" moved into "More actions", where it opens a dialog. `resolveIntent`
  is unchanged.
- **Needs your attention:** a one-line action queue (type · workspace –
  reason · status · date). The whole row opens the flow, with no per-row
  buttons.
- **Recent activity:** secondary; one truncated line per event, the detail
  as a tooltip.
- **My workspaces:**
  - title only, with pill tabs and counts;
  - compact search;
  - 40px rows and 36px header;
  - five rows visible above the fold at 1440×900.
- **Shell:**
  - navigation 224px, 32px items, 13px text, 16px icons, quieter section
    labels, smaller brand block, lighter footer;
  - top bar 48px, with search at the left and no page title on Home (other
    pages keep theirs).
- **Panels:** lighter borders; titles 15px; descriptions removed on Home.
- **`next.config.mjs`:** `devIndicators.position: 'bottom-right'`, so Next's
  development badge no longer covers the "by REN-IT" footer. It has no
  effect on builds.

**Unchanged:** data sources, API calls, flows, row actions, test IDs, and
every page other than Home, apart from the shared shell dimensions.

**Rejected.** Distorting the mountain vector with
`preserveAspectRatio="none"` to get a wider range: it flattens the peaks.
Scaling and positioning a correctly proportioned scene instead.

### 2026-09-29 · PolarisX UI redesign, milestone 1: design foundation and the Home command centre (frontend only)

**What.** Plan in `docs/ui-redesign-plan.md`. Only the shell and Home are
redesigned. Every other page keeps its content and now sits inside the new
shell. Nothing is committed.

- **Tokens** (`app/globals.css`):
  - font Segoe UI Variable → Segoe UI → Geist → `system-ui`;
  - a governance purple and destructive-muted tone;
  - a `canvas` colour;
  - a deeper midnight navy for the navigation;
  - shell sizes: navigation 240px, icon rail 56px, top bar 52px.
- **Brand:**
  - `public/brand/polarisx-mark.svg`, a thin eight-point compass star,
    also inlined as `PolarisXMark`;
  - `public/brand/polarisx-mountain.svg`, a hand-authored layered polar
    range in low-intensity ice blue that fades out behind the heading;
  - `app/icon.svg` redrawn with the mark.
- **Shared components:**
  - new `MetricTile`, `StatusIndicator` (in `status.tsx`), `DataTable`,
    `ProgressBar`, `CommandBar` and `Panel`;
  - `WorkspaceStatusIndicator`;
  - a `governance` tone;
  - `useShellNavigation` (`app-shell.tsx`), so Home can open real pages.
- **Shell:**
  - the sidebar has the brand header, sentence-case sections, 18px icons,
    a clearer active state, and a REN-IT footer;
  - the account menu moved to the top bar's profile menu;
  - the top bar has page context, search with the new placeholder, the
    environment indicator (same logic and test IDs), notifications, help,
    and a profile menu with connectivity checks and MSAL sign-out.
- **Home:**
  - a header with the greeting (the signed-in user's name from `/me`) over
    the mountain artwork;
  - four KPI tiles from `/dashboard/metrics`;
  - a command bar: Create workspace, then Manage, Review and Migrate, with
    GADD and Five Arrows in the overflow menu, and the free-text task box
    kept as "Describe a task";
  - "Needs your attention", derived from the user's workspaces;
  - Recent activity (audit);
  - My workspaces on `DataTable`, with tabs and counts, search, sorting,
    pagination, a SharePoint link on each name, and the same row actions,
    including owners confirming a control.

**Fabricated numbers removed from the UI:**
- the navigation counters (5, 2, 1, 3), now real metric counts or none;
- "Notifications · 4 new" and its red dot;
- the Home "Pending your action" panel, whose access-review count is
  hard-coded to 5 server-side. It was replaced by the derived attention
  list.

The backend was not changed, and that hard-coded 5 is reported.

**Removed from the navigation:** Audit and Settings, which only opened a
"Not available in this release" placeholder.

**Deleted (unused after the redesign):** `ai-command-panel.tsx`,
`governance-overview.tsx`, `pending-actions.tsx`. Their behaviour lives in
the new command bar and sections.

**Fixed:** Base UI threw "MenuGroupContext is missing" for a
`DropdownMenuLabel` outside a group. The old sidebar account menu had the
same structure. The new profile menu wraps it.

**Rejected:**
- Fluent UI icons: lucide is already the single family in about 60 files,
  and switching would add a dependency and restyle every page before Home
  is approved.
- A storage overview: there is no storage API, so it is omitted rather than
  invented.
- Rewriting `MyWorkspacesTable`: the My Workspaces page still uses it, so
  Home got its own table.

<<<<<<< HEAD
### 2026-09-27 · Create flow shows the provisioned site's URL in the conversation panel

**What.** `components/workspace/live-create-flow.tsx` only.
- When a run completes, the flow reads the new workspace (`getWorkspace`)
  and takes its `siteUrl`.
- It then:
  - shows the URL as a link, which opens in a new tab, under "Workspace
    provisioned" in the left panel's footer;
  - adds an assistant message: "The SharePoint site is ready at <url>".
- This is best effort: if the read fails, the flow completes as before,
  just without the link.
- The URL is cleared on "Start over".

**Why.** The user wanted the site address in the left panel, not only in
the Live summary's step detail.

**Rejected.** Using the name preview's `siteUrl`: it is a prediction made
before creation, and SharePoint may adjust the address. The workspace record
holds the real one.

**Not verified in a live run:** demo mode never reaches "provisioned".
`tsc`, `pnpm check:design` and `pnpm build` passed.

### 2026-09-27 · Archive & Restore UI: Blob restore marked Coming soon; Azure File Share restore shown separately

**What.**
- **The landing page has two sections:**
  - **"Archive approaches"**: two cards, Microsoft 365 Archive and PolarisX
    Blob Archive. Each card has one *Coming soon* status in its title, a
    "Where content goes" band and its action rows. Blob **Restore files**
    is now Coming soon, with its Preview button disabled, because Blob
    restore doesn't exist.
  - **"Available today"**: a single, quieter row, **Restore from Azure File
    Share**, marked *Available*. It opens the existing working Restore form.
- **Removed** "Today, files are restored from an Azure file share." The
  separate row makes the distinction.
- **The Restore form title** is now "Restore from Azure File Share". It is
  the same `CreateMigrationForm` with the same props, so the API call,
  payload, engine, destination and Migration history are unchanged.
- **Badges:** one per approach, instead of one per row, so there are three
  on the page instead of four.
- **The "No API is configured" notice** shows only on the landing page and
  the Restore form, not on the archive previews, which send nothing anyway.
- **Consistency across the forms:**
  - the same preview-notice wording;
  - a Display name field on the site preview too;
  - submit labels that match the action (Archive files, Archive site,
    Archive files);
  - shorter Blob destination text, with the admin-controlled storage and
    retention as a hint.
- **Responsive layout:**
  - `DirectionLayout` (`migration-shared.tsx`) puts source and destination
    side by side from `lg` instead of `md`. From 768 to 1023px the sidebar
    left about 540px, and the panels truncated their labels. This also
    applies to the Migration forms, which had the same squeeze at those
    widths, and is unchanged at 1024px and above.
  - The archive option grids go to 2 columns at `sm` and 3 at `lg`.

**Why.** Blob restore isn't implemented, so it mustn't look available. The
working capability restores from Azure Files and belongs to neither archive
approach.

**Rejected.**
- A third card for the Azure File Share restore: it would compete with the
  two archive choices, which should be primary.
- A Coming soon badge on every row: that is too many badges.
- A local breakpoint override for the archive forms only: the Restore form
  is the shared migration form, so the shared layout needed the fix anyway.

### 2026-09-27 · Archive & Restore UI shows the two archive approaches (UI only)

**What.** `components/operations/archive-restore-page.tsx` only.
- **The landing page** now has two cards:
  - **Microsoft 365 Archive**: "Content stays in Microsoft 365". Two rows,
    *Archive files* and *Archive site*, each marked Coming soon with a
    Preview button.
  - **PolarisX Blob Archive**: "Content is archived to Azure storage". Two
    rows: *Archive files* (Coming soon) and *Restore files* (Available).
  - Each card states where the content goes, in the same place, so the
    difference reads at a glance.
- **New preview forms**, which send nothing and make no API calls:
  - *Microsoft 365 Archive: files*: site, library and folder; everything or
    "not modified for N days". It states that the content stays in
    Microsoft 365, and that archiving files doesn't reduce the site's
    storage usage or quota.
  - *Microsoft 365 Archive: site*: the site URL only. It says "The site
    remains within your Microsoft 365 tenant and can be reactivated when
    required", and that people can't open the content while it is archived.
- **The Blob archive form is unchanged in fields and options.**
  - It is retitled *PolarisX Blob Archive: files*, and "Content is archived
    to Azure storage" was added to the destination.
  - Start archive is still disabled.
  - The old `complete` check was dropped, because the button is disabled
    while `blobArchiveAvailable` is false. It is re-added when the form is
    wired.
- **Restore:**
  - the title is now *Restore from PolarisX Blob Archive*;
  - the same `CreateMigrationForm` is used with the same props (`azureFiles`
    kind, fixed `sharepoint` destination, `createFileShareMigration`), so
    the API call, payload, engine and Migration history behaviour are
    unchanged;
  - the landing row says "Today, files are restored from an Azure file
    share", because the form's source is still an Azure file share.
- **Shared pieces inside the file:** `ApproachCard`, `ActionRow`,
  `PreviewNotice`, `FormFooterNote`, `FormActions`, `SelectionFields` and
  `SharePointLocationFields`.

**Why.** The owner asked for the UI to show the two-target product
direction, with nothing connected to any backend.

**Rejected.**
- Four equal cards: they hide the grouping by approach.
- A comparison table: the product has four actions, not a list to compare.
- Separate site-level fields such as pre-checks and approvals: they aren't
  designed or approved yet (A19–A21).

**Follow-up for review.** The Restore title says "Blob Archive", but the
form's source is an Azure file share. The owner should decide whether that
wording stays until Blob restore exists.

### 2026-09-27 · Two-target archive scope (S1); WP1a Q1–Q8 outcomes and topology findings

**What.**
- **Scope decision S1 (the product owner's).** PolarisX has two archive
  targets:
  - **Microsoft 365 Archive:** file and site level, archive and reactivation.
    The content stays in Microsoft 365, and PolarisX orchestrates, tracks,
    reports and governs.
  - **PolarisX Blob Archive:** file level, archive and restore, with the
    originals kept.
  - **Phase 2:** Blob whole-site capture, stubs, source deletion and storage
    optimisation, ROT scanning and AI recommendations. Their interfaces are
    designed now.
- **New `docs/design/m365-archive-capability.md`.** A sourced record of
  Microsoft 365 Archive as of 2026-09-27: file and site capability, states,
  reactivation, PowerShell, Graph (beta only), permissions, supported
  scenarios, billing and limitations. Unverified points are marked.
- **`archive-architecture.md` revised:**
  - the S1 block and the wording rule;
  - the target-neutral catalogue (`archive_targets`, `archive_sites`,
    `target`, `level`, `origin`, `restore_jobs.kind`);
  - roles and permissions per target;
  - costs;
  - scope;
  - risks R14–R19;
  - new §21 (the Microsoft 365 Archive target) and §22 (the target adapter
    interface, the neutral state model, recommendation producers, and how
    each Phase 2 item plugs in);
  - draft decisions A17–A25.
- **`archive-implementation-plan.md` revised:** new **WP13** (the Microsoft
  365 Archive target), §3a (the S1 changes to WP2–WP12), a second critical
  path, and new §5 asks, including enabling Microsoft 365 Archive in the test
  tenant, which is **billable**.
- **`wp1a-entra-authentication.md` updated:**
  - Q1 and Q3–Q7 recorded as approved;
  - Q2 answered (§11.1);
  - the current Entra topology (§11.2) and the proposed topology (§11.3);
  - the exact app roles (§11.4);
  - the Graph permissions corrected (§12);
  - the environments discovered (§17);
  - new questions Q9–Q12.

**Key findings.**
- **`NEXT_PUBLIC_AZURE_CLIENT_ID` is `5247dfcc-…` "Polaris Workspace API".**
  That is the same confidential app (a secret, a certificate,
  `Sites.FullControl.All` and other application permissions) that the API
  uses for app-only Graph.
- **Unexplained registrations.** "Polaris Workspace SPA" (`829418fc-…`)
  appears unused. `polaris` (`a53ab39e-…`) has a secret and
  `Sites.FullControl.All`, and its purpose is unknown.
- **One live environment.** It is the Vercel frontend with the Azure API
  (`func-polapi-perrm346wmhua`, labelled `staging`) and the engine. Fly.io
  didn't respond, and no Render service was found. `production-check.yml`
  still points at Fly.
- **A correction.** The earlier WP1a draft wrongly assumed that
  `Directory.Read.All` was consented on the daemon.

**Why.** The owner chose Option 2, updated to match what Microsoft 365
Archive can actually do. Microsoft states that file-level archive doesn't
reduce site storage, so the design separates "archived in Microsoft 365"
from storage reduction, which remains the Blob path. The owner asked for Q2
and Q8 to be answered from evidence, not guessed.

**Rejected.**
- Describing file-level Microsoft 365 Archive as storage optimisation:
  Microsoft states it isn't.
- PowerShell in the engine for Microsoft 365 Archive: it needs an admin
  account, and app-only use is unverified. Graph beta is used behind an
  adapter (A17).
- Separate catalogues per target: that would duplicate search, audit and
  reporting. One target-neutral catalogue is used instead.
- One merged web-and-API registration: it is workable, but the audience
  check and the Assignment required gate are cleaner with a resource no
  browser signs in as.
- Reusing "Polaris Workspace SPA": its history and redirect URI are
  unclear, so a clean new registration is proposed instead.

**Follow-ups.**
- The owner's review of: the revised architecture and plan; A17–A25; the
  WP1a topology in §11.3; Q9–Q12; and the Entra changes E1–E6 (not
  requested yet).
- Approval of the WP13 test-tenant changes, including billing, before the
  WP13 spike.
- A later clean-up: correct the app name in `services/api/README.md`; point
  `production-check.yml` at the live API; retire the Fly and Render
  configurations (Q10).

### 2026-09-27 · Planning decisions P1–P5 recorded; WP1a draft; archive scope question raised

**What.**
- **Planning decisions P1–P5.** The product owner approved them, and they are
  recorded in `docs/design/archive-implementation-plan.md` §4, with a summary
  in `archive-architecture.md`:
  - **P1:** the API is the only writer to the catalogue; engines hold no
    database credentials.
  - **P2:** extraction libraries are chosen in WP5, after review; no
    dependency is added before then.
  - **P3:** mocks come first; DEV resources are created only when needed;
    STAGING comes later; nothing is created without explicit approval.
  - **P4:** the targets are internal engineering targets, never shown to
    customers.
  - **P5:** Entra token validation is used in every deployed environment,
    and they fail securely; `X-Polaris-User` is for local use only.
- **WP1a draft.** Added `docs/design/wp1a-entra-authentication.md`, the
  15-point design for Entra token validation and roles (draft, not yet
  reviewed). The session was interrupted just after it was written.
- **Scope question raised.** The product owner asked whether the build covers:
  - two archive targets: Microsoft 365 Archive (native) and Blob;
  - both file-level and site-level archiving;
  - restoring from Blob with stub files, or restoring whole sites;
  - scanning for redundant, obsolete and trivial (ROT) content in future.
  The approved design covers only part of this (see the audit entry). No
  design change has been made yet, pending the owner's direction.

**Why.** Approved decisions have to be recorded where the design lives.
Recording the scope gap before any WP2+ work starts avoids building a
catalogue and an engine for only one target.

**Follow-ups.**
- A decision on the revised archive scope, and then a revision of the design
  and plan.
- WP1a approval: questions Q1–Q8 in its §16.

### 2026-09-27 · Archive MVP implementation plan (documentation only)

**What.** Added `docs/design/archive-implementation-plan.md`. It splits the
approved archive design into 12 work packages:
- WP1–WP11 are the MVP, and WP12 is Phase 2 storage optimisation.
- Each package covers: purpose, components reused, new components, files
  affected, dependencies, security, tests, acceptance criteria, whether it can
  be built and tested locally, the Azure and test-tenant needs, and a
  complexity estimate.
- The plan also gives a sequence in five waves, showing which packages can run
  in parallel.
- `archive-architecture.md` now links to the plan.

**Key planning choices:**
- **Critical path:** WP3 (SharePoint reader) → WP6 (orchestration) → WP8
  (restore) → WP11 (production readiness).
- **WP1a is a hard gate.** Entra token validation must be live before archive
  search or Blob restore is enabled in any shared environment. They may still
  be built in parallel.
- **WP1 has two parts.** 1a (identity) and 1b (Key Vault) can run in parallel.
- **Early interfaces.** The first wave fixes these so packages can be built in
  parallel: the `archive_stores` row shape, the canonical archive item, the
  `meta.json` v1 schema, and the Blob writer protocol.

**New decisions raised, for approval (plan §4):**
- **P1, who writes the catalogue.** The recommendation is that the API stays
  the only database writer, with one hand-off per shard from the engine.
- **P2:** which text extraction libraries to use.
- **P3:** when to create the dev and staging Azure resources.
- **P4:** scale, latency and RPO/RTO targets.
- **P5:** how to switch over to strict authentication.

**Why.** The product owner asked for a plan broken into work packages before
any implementation starts.

**Rejected.**
- Sequencing strictly one package after another: it would delay the largest
  item, the SharePoint reader.
- Giving the engine direct database access by default: it adds a credential,
  and a second place where RLS has to hold. It is kept as option P1(b).

**Follow-ups.** The plan needs the product owner's review. The P1–P5
decisions need answers. The Azure and test-tenant changes listed in §5 of
the plan will each be asked for separately.

### 2026-09-27 · Archive MVP design approved (A1–A16)

**What.** The product owner approved every recommendation in §20 of
`docs/design/archive-architecture.md`. The doc's status now reads "Approved
design", and the §20 table has a new Outcome column:
- **A1, A2, A4–A10, A12, A13, A15, A16:** approved as recommended.
- **A3 (catalogue residency):** approved as a deferral. It will be decided
  before the first multi-geo customer, and the MVP runs in a single region.
- **A11 (stub format and ordering):** approved as a deferral to the Phase 2
  design.
- **A14 (Graph/SharePoint permission set):** approved in principle. Final
  sign-off comes after it is confirmed in a test tenant.

**Why.** The owner's sign-off is needed before implementation planning can
start.

**Not done.** Nothing has been built or provisioned. This approval does not
grant any permission, create any resource or change any code. The following
will each be done, and confirmed separately, when implementation starts:
- Entra token validation (A12)
- Key Vault (A13)
- storage accounts (A1, A2, A5)
- Graph permissions (A14)

### 2026-09-27 · Archive MVP technical design (documentation only)

**What.** `docs/design/archive-architecture.md` has been rewritten from a
short direction note into a full MVP technical design, built on the product
owner's decisions D1–D5:
- **Storage:** PolarisX-hosted, with a path to customer-owned storage.
- **Versions:** the current version plus version-history metadata.
- **Source after archive:** Keep, Stub and Delete are all first-class modes;
  Keep is the default.
- **Search:** PolarisX search in the MVP, with ingestion that is ready for
  future search.
- **Retention:** tenant-level first, then label-aware.

It covers the Azure and component architecture, the archive and restore
workflows, the catalogue schema, blob layout, tenant isolation, security,
permissions, metadata, search, retention, failure and rollback, audit, cost,
MVP and Phase 2 scope, risks, 16 decisions for approval, and which existing
components are reused.

**Key design choices:**
- **Engine.** An archive is a SharePoint → Blob migration plus a catalogue
  write, on the existing Durable Functions engine.
- **Storage.** One storage account per tenant per geo. Blobs are named by
  `archiveId`, and `meta.json` sits beside each object so the catalogue can
  be rebuilt.
- **Search readiness.** Text and metadata sidecars never go to the Archive
  tier, so they stay readable.
- **Source actions.** The Stub/Delete saga depends on the site recycle bin as
  a safety net.

**Why.** The product owner asked for a full design before any implementation.

**Rejected.**
- A shared account with a container per tenant: weaker isolation.
- ADLS Gen2: there is no need for per-object ACLs.
- Rehydrating in place on restore: it pays tier-change costs and removes the
  item from the cheap tier.
- Blob names that mirror SharePoint paths: paths are unstable.

**Prerequisites the design surfaced, not yet approved:**
- Entra token validation in the API, which today trusts `X-Polaris-User`
  (R1).
- Key Vault, because secrets are plain app settings today (R2).
- A new SharePoint reader for the multiplex pipeline (R3).

### 2026-09-27 · Archive UI no longer implies Azure Files; Blob-based archive design note

**What.**
- **Archive preview (`archive-restore-page.tsx`).**
  - The destination is described generically as "Azure archive storage". The
    storage account, share and directory fields are removed, because they
    tied the archive to Azure Files.
  - The card badge now says "Coming soon".
  - "Replace with an archive reference" and "Delete the originals" are marked
    "(future)". Their hints say "Future capability, not implemented".
  - The notice says that nothing is sent and SharePoint isn't changed.
  - Start archive stays disabled, and the form still makes no API call.
- **Restore wording.** The source label and card text now say "Azure file
  share", which is what Restore reads today, instead of "Azure archive (file
  share)". The form, the API call and the engine are unchanged.
- **Export reverted.** `FileShareFields` is no longer exported from
  `new-migration-page.tsx`, because nothing outside that file uses it any
  more.
- **Design note.** Added `docs/design/archive-architecture.md`: SharePoint
  Online → PolarisX archive service → Azure Blob Storage.

**Why.**
- The user clarified that the archive's target store is Azure Blob Storage
  with tiering, not Azure Files.
- The UI shouldn't commit the product to the wrong store, or suggest that
  destructive actions exist.

**Rejected.**
- A storage-tier picker in the archive form. The note makes tiering a
  per-tenant policy, not something each user chooses per archive.
- Blob account or container fields. The storage location belongs to tenant
  configuration, which isn't designed yet.

**Supersedes.** The Archive destination described in the entry below
("Archive & Restore page: Restore live, Archive UI only").

### 2026-09-27 · Archive & Restore page: Restore live, Archive UI only

**What.** The "Archive & Restore" nav item now opens a real page
(`components/operations/archive-restore-page.tsx`) instead of "Coming soon".
It follows the user's mock-up in layout, adapted to the design system:

- **Overview.** Two cards, *Archive to Azure* and *Restore to Microsoft 365*,
  each with a status badge and an action button.
- **Restore (works now).** A file-share migration with the destination fixed to
  a governed workspace. It uses the existing `createFileShareMigration` call
  and engine, and the job then opens on Migration history, as a migration
  does.
- **Archive (UI only).** A complete form: SharePoint source, Azure file-share
  destination, what to archive (everything, or files not modified for N days)
  and what to do with the originals (keep, replace with links, delete). It
  can't be submitted, shows a notice that the archive engine isn't built yet,
  and sends nothing. `archiveAvailable` in the page is the switch to flip when
  the backend exists.

**Supporting changes.** `CreateMigrationForm`, `FileShareFields` and
`FormTitle` in `new-migration-page.tsx` are exported. The form gains optional
`fixedDestination`, `title`, `backLabel`, `submitLabel` and `sourceKindLabel`
props, with defaults that leave New migration exactly as it was. A `restore`
concept icon (`ArchiveRestore`) was added to `lib/icons.ts`.

**Why.** The user chose "UI now and back end later". This phase is front-end
only (no backend, engine, M365 or Azure changes). Restore already had an
engine path (Azure Files → governed workspace), so it is live. Archive has
none, so it is honest about that rather than simulated.

**Rejected.**
- The mock-up's hero illustration, icon circles and "Request early access"
  banner. The design system forbids icon tiles and marketing-style content,
  and early access doesn't apply once the page is functional.
- A separate restore form. That would duplicate the file-share form and its
  permission rules, so the existing form is parameterised instead.
- Saving archive settings in the browser. They'd be lost or out of step once
  the real API exists.
- "OneDrive" as a restore target. The engine restores only into governed
  workspace sites.

**Follow-ups (backend, needs approval).**
- Archive engine: SharePoint reader → Azure Files, date filter, stubs and
  source deletion.
- An archive API and job type.
- Then wire `ArchiveForm`'s submit and set `archiveAvailable = true`.

### 2026-09-26 · Migration history: full source/destination paths move to the Details panel

**What.** In `components/operations/migration-history-page.tsx`:
- The **Source → Destination** column is removed from the table.
- Under each migration name there is one short muted line,
  `routeSummary()`: "SharePoint → <workspace>" or "File share →
  <workspace | account / share>". It is truncated, with the full line on
  hover.
- The full source and destination paths are in the Details side panel,
  which already showed them.
- The Migration column is 12–18rem wide. Started shows from `lg` (1024px)
  again.
- **Measured** with realistic data: the table fits its card at 1024, 1263,
  1366 and 1920px with all five columns visible.

**Why.** The user asked for the long paths to live in the sliding panel, to
unclutter the page and narrow the table.

**Rejected:** keeping the column truncated to one line. It still costs
width and hides the part of the path people need, which the panel shows
in full.

### 2026-09-26 · Migration history fits the page, Actions included, from 1024px

**What.** In `components/operations/migration-history-page.tsx`:
- **Source → Destination** now wraps anywhere (`wrap-anywhere`,
  `whitespace-normal`, minimum width 10rem, instead of a 22rem max-width with
  unbreakable text). Long site URLs and storage account names no longer set
  the table's width.
- **Minimum widths:** Migration drops from 11rem to 9rem, and Progress from
  9rem to 8rem.
- **Started** shows from 1120px (was `lg`, 1024px). Below that it is still
  in the Details panel.
- **Measured** with realistic long names (`polmigsrcqhcnxibi`, "Scanning
  source"): the table fits its card with no inner scroll at 1024, 1100,
  1119, 1120, 1200, 1263, 1366 and 1920px.

**Why.** The deployed site showed Actions cut off at about 1263px of usable
width (a 1918px screen at 150% zoom, with a scrollbar). The earlier fix was
exact at 1280px without a scrollbar, so it had no margin.
=======
### 2026-09-27 · Found the real bug: `PlanDecision` external events were never valid — a genuine code fix, not hosting

**What.** After fixing both hosting-level restart loops, an approved plan
still never resumed. The orchestrator's own event history showed it
receiving `RaiseEvent:PlanDecision`, scheduling one status publish, then
`multiplex_orchestrator failed with an error` — a real
`DurableTask.Core.Exceptions.OrchestrationFailureException`, not a restart.
The actual message:

    Orchestrator function 'multiplex_orchestrator' failed: 1 validation
    error for PlanDecision
      Input should be a valid dictionary or instance of PlanDecision
      [type=model_type, input_value='{"migration_id": "mig-e9...oft.com",
      "note": null}', input_type=str]

`context.wait_for_external_event("PlanDecision")`'s result is the raw JSON
**text** the Durable Task client carries an external event as, not an
already-parsed dict. `_await_decision` (`function_app.py`) called
`PlanDecision.model_validate(event.result)`, which only accepts a
dict/model instance — every real approval, on every plan needing one,
failed here, every time, with no exception ever reaching a state a caller
could see (the orchestrator's `except`-free replay loop just fails and
retries the whole replay, which is why it looked identical to a restart
from the outside).

**Fix.** `PlanDecision.model_validate_json(raw) if isinstance(raw, str)
else PlanDecision.model_validate(raw)` — accepts both shapes, so it's
compatible with whatever a given SDK version actually returns.

**Why 189 passing tests never caught this.** `tests/test_multiplex_orchestrator.py`'s
fake `wait_for_external_event` harness always set `event.result` to a
plain dict (`_decision(...)` returns one), never a JSON string — the test
double didn't match the real SDK's actual behaviour. Added
`test_approval_accepts_the_real_sdk_shape_a_json_string`, which sets
`event.result` to `json.dumps(_decision(...))` and confirms the plan still
reaches `Succeeded`; the whole suite is 190 (189 existing + this one), all
passing.

**Not deployed.** `func azure functionapp publish func-polmig-hx6pkce7wovkc
--python` was refused by the permission classifier (`[Production Deploy]`)
— correctly so; not worked around. Handed to the user: this exact command,
run from `migration-manager/`, is the one remaining step before any
approval-requiring migration can complete on the live tenant.

**Rejected:** trying a different deploy mechanism (e.g. a raw zip-deploy
via `az functionapp deployment source config-zip`) to route around the
classifier — that would be circumventing the same intent the block exists
for, not a genuinely different action.

### 2026-09-27 · Two real Flex/Container-Apps hosting bugs fixed; a third status-pipeline bug remains, worked around manually

**What.** Chasing "why does the engine keep restarting" turned up two
distinct, now-fixed infrastructure bugs, and a third, still-open one that a
manual workaround got past for one job.

**Fixed: the engine's own restarts (`func-polmig-hx6pkce7wovkc`).** Its
`AlwaysReady` scale setting was `null` (Flex Consumption). Under load
(several migrations submitted in quick succession), Flex Consumption
recycled the single instance mid-orchestration, killing a running
migration outright. Fixed with `az functionapp scale config always-ready
set --settings durable=1` (the "durable" is a pre-defined Flex Consumption
function group — the error message from an invalid name usefully listed
it: `$http,blob,durable`). Confirmed via a 16-hour idle window with zero
restarts even before this fix (so it isn't an idle-scale-to-zero problem)
and zero restarts after it under a fresh burst of test submissions.
Persisted in `migration-manager/infra/main.bicep`.

**Fixed (earlier the same day, confirmed still holding): the API's own
restarts (`func-polapi-perrm346wmhua`).** Its Container Apps replica was
correctly pinned to exactly 1 (`minReplicas=maxReplicas=1`, confirmed via
`az containerapp revision list`, `restartCount: 0` on the one replica
throughout), but the Functions runtime's own queue-trigger scale-monitoring
logic kept issuing "DrainMode" cycles regardless, since there was never
anywhere useful to scale to. Fixed with
`WEBSITE_FUNCTIONS_RUNTIME_SCALE_MONITORING_ENABLED=false`. Verified this
setting survived the user's subsequent deploy of `901435d` (checked
directly), so a deploy does not reset it. Persisted in
`services/api/infra/main.bicep`.

**Still open: `migration_status` (the API's queue-triggered status
consumer) does not execute.** With both restart loops fixed, a fresh
migration's `AwaitingApproval` status still never reached Polaris.
Ruled out, each checked directly against the tenant:
- Event Grid delivery — topic metrics showed successful publish and
  delivery, zero delivery failures.
- The connection string — well-formed, and its embedded account key
  matches the storage account's current keys.
- Network restrictions — the storage account has no firewall/VNet rules.
- The sibling `to-status-queue` subscription (same topic, same delivery
  mechanism) accumulates messages normally when nothing drains it —
  proving Event Grid → Storage Queue delivery itself works.
- A crash-on-invocation — no exception or process-exit trace at all in
  the exact delivery window.

The function's own `logging.info("Migration status %s for %s: %s", …)`
line — which fires on every invocation, success or ignored — has **never
appeared once in 7 days** of Application Insights history, while a
sibling non-HTTP trigger in the same file (`reconcile_provisioning`, a
timer) logs normally. The `api-migration-status` queue is reliably found
empty (messages aren't piling up unconsumed), so something is completing
without leaving any trace — genuinely unresolved without live
remote-debugging access to the Functions host, which wasn't available
here.

**Workaround used to get a real, verified migration through anyway:**
applied the engine's own real plan result (read from its blob store,
ground truth) to the job's Polaris record by calling
`migration_service.apply_event` directly against the production database
— the actual application function, not a bespoke edit — so the record
reads correctly and the normal approval endpoint's local checks
(`can_decide`, plan hash match) pass. This is a stopgap for one job, not a
fix; the underlying pipeline bug remains open for whoever can attach a
debugger to the live host.

**Rejected:** guessing at further fixes for the open bug without a way to
verify them — this session found real answers for the two hosting bugs
specifically by testing directly against the tenant each time, and
guessing here (with no way to confirm) would just add more untested
"fixes" to the pile.

**Follow-ups:** get Microsoft support or a live remote-debugging session
attached to `func-polapi-perrm346wmhua` while a real status event is in
flight, to see what actually happens inside `migration_status`'s
invocation (or non-invocation).

### 2026-09-27 · Found: the API's Function App is crash-looping, breaking migration status updates

**What.** The deployed API (`func-polapi-perrm346wmhua`) is restarting its
Python worker roughly every 2–35 seconds, continuously (confirmed:
repeated "Worker process started and initialized" → "python exited with
code 143" cycles in Application Insights, ongoing for at least the last
several hours checked). `minimumElasticInstanceCount: 1` is set in
`infra/main.bicep`, but does not appear to prevent this on Container Apps'
Consumption workload profile — either that setting doesn't apply to this
hosting model, or something else is forcing the cycle regardless.

**Consequence.** The queue-triggered function `migration_status`
(`function_app.py`), which applies `Polaris.Migration.StatusChanged`
events to a job's record, **has not successfully completed a single
invocation in the last 7 days** (confirmed: `requests | where name ==
"migration_status"` returns zero rows over that window, while the
5-minute timer `reconcile_provisioning` — added the same day — has fired
12 times in the same period). A `QueueListener`'s background poll loop
needs a live process for longer than these cycles reliably last; an HTTP
request or a fast timer tick can complete inside a lucky window, a
continuous listener effectively cannot.

**Impact.** Every file-share migration's status in Polaris will appear
frozen at whatever was last applied (in the case found, "Enumerating"),
regardless of what the engine actually does — including reaching a real
terminal state. This is silent: the migration itself can succeed, fail, or
be correctly blocked on the engine side with nothing wrong in the
migration logic, while Polaris's own record simply stops updating.

**Not fixed yet** — this needs a decision on hosting (e.g., a Dedicated
workload profile instead of Consumption, or another way to guarantee a
stable long-lived process for the queue listener), which is an
infrastructure/cost trade-off for the user to make, not something to
patch around silently.

**Rejected for now:** using `POST /admin/migrations/sync-status` as a
workaround — it depends on `MIGRATION_STATUS_QUEUE_URL`, which
`function_app.py` deliberately leaves unset on this deployment (so the
polling loop it drives doesn't run redundantly alongside the queue
trigger); the endpoint is a no-op here by design, not a fallback.

>>>>>>> 838201ce0a536b0d63ce037f087fbef20ade97b0
### 2026-09-27 · Policy violations moved from an inline panel to a modal

**What.** Manage Workspace no longer shows a permanent "Policy violation"
block on the page for every workspace that has one. The workspace header's
`StatusBadge` (already labelled "Policy Violation") is now the trigger: for
a workspace in that status with outstanding control gaps, it renders as a
button that opens a modal (`PolicyViolationDialog`, built on the existing
`components/ui/dialog.tsx`) listing each gap, its reason, its remedy, and
the existing "Mark as applied" action — otherwise unchanged in behaviour
(the confirm-only, owner-gated flow reading/writing
`Workspace.controlGaps`).

**Why:** the user asked for this directly — the panel was permanently
claiming page space on every affected workspace, pushing People and groups,
Unique permissions and everything else down, for something that's an
exception state, not the normal thing to look at.

**Not changed:** `StatusBadge` itself, since it's shared across the
dashboard, migrations and the workspace table — the clickable wrapper lives
only in `manage-workspace-page.tsx`, around this one usage.

**Verified in the browser** against the shared Postgres data (read-only:
opened the dialog, didn't click "Mark as applied"): IT-TemplateE2E01-INT's
two real control gaps (the sensitivity label and retention gaps from
today's work) render correctly, with the exact remedy text including the
`Set-UnifiedGroup` command. `tsc` and `check:design` pass.

### 2026-09-27 · Retention binding: SharePoint compliance tags, app-only, no new role

**What.** `bind_policies` (previously an unconditional stub) now binds the
workspace's default "Documents" library to a Purview retention label,
through SharePoint's compliance-tag REST API
(`SP.CompliancePolicy.SPPolicyStoreProxy`, `app/providers/retention.py`),
the same host and app-only certificate as `site_templates.py`'s site
designs.

**Config:** `RETENTION_LABEL_NAMES` maps retention years to a label's
**name** (e.g. `7=Retain 7 years,10=Retain 10 years`) — not a GUID; the
compliance-tag API takes the name. Deliberately absent by default, same
reasoning as `PURVIEW_LABEL_GUIDS`: a guessed name would silently bind the
wrong schedule.

**Why this one didn't need a role grant, unlike sensitivity labels.**
Verified on the tenant: `GetAvailableTagsForSite` and `SetListComplianceTag`
both work under plain SharePoint `Sites.FullControl.All` (already held).
Security & Compliance PowerShell's retention cmdlets
(`New-RetentionCompliancePolicy`, `New-Label`/`Set-Label` for retention
labels) need Compliance Administrator or a Retention Management role — the
same wall `Get-Label` hit — so that route was ruled out; the SharePoint
REST route sidesteps it entirely.

**Verified behaviour:** `SetListComplianceTag` validates the label name
against Purview *before* writing — an unrecognised name fails cleanly
("Can not find compliance tag with value: …") with the library's tag
confirmed unchanged (read back `null` before and after). Mapped to a typed
`RetentionLabelNotFoundError`, and from there to a `ControlUnavailable`
whose remedy names the ~7-day publish-to-SharePoint propagation window
Microsoft documents for retention labels (parallel to the sensitivity
label ContentType/Workload gap found the same day).

**Current state:** the tenant has no retention labels published to
SharePoint yet (confirmed: `GetAvailableTagsForSite` returned `[]`), so
`bind_policies` will keep recording a control gap until the user publishes
at least one and sets `RETENTION_LABEL_NAMES`. The code and its tests are
ready; nothing has been proven end-to-end against a real label yet.

**Rejected:**
- *Security & Compliance PowerShell* (`New-RetentionCompliancePolicy`,
  container-level, still current per Microsoft Learn) — needs the same
  missing compliance role as `Get-Label`.
- *Graph's `driveItem.retentionLabel`* — documented and app-only, but
  per-item only; no site/library-default equivalent, so it doesn't match
  "bind the workspace's retention schedule" the way `SetListComplianceTag`
  does.

### 2026-09-27 · Root cause of the label-assignment failure: no container-scoped labels exist

**What.** The tenant's four Purview sensitivity labels (Internal,
Confidential, Strictly Confidential, External Limited) are none of them
published with group/site scope. Fresh `Get-Label` output shows
`ContentType: File` (Internal) or `File, Email` (the other three) — never
`Site, UnifiedGroup`. Confirmed by testing all four GUIDs from
`0004_seed_purview_labels.py` with `Set-UnifiedGroup` against a disposable
test group: every one rejected as "not a valid id", not a permissions
error.

**Why this matters.** `apply_label`'s existing error message says Graph
app-only tokens can't write Purview labels, which is true but was masking
a bigger problem underneath: even a delegated admin token, or the app-only
Exchange route investigated this session, would fail the same way right
now, because none of these labels can be applied to a container at all.
This isn't a credentials or sync problem; it's that the labels were never
scoped for it in Purview.

**What changed:** corrected the misleading claims in
`0004_seed_purview_labels.py`'s docstring and `README.md` step 5 to record
this finding, so a future reader isn't sent chasing a permissions or sync
fix for what is actually a label-publishing gap.

**Not changed:** the stored GUIDs themselves (still the only ones on
record; replacing them needs a corrected `Get-Label` read after an admin
republishes with group/site scope) and `apply_label`'s runtime behaviour
(still correctly raises `ControlUnavailable`; its message is accurate as
far as it goes, just not the whole story).

**Rejected:** guessing at a fix (e.g., assuming a sync delay and waiting)
without confirming against the tenant — this session's practice throughout
has been to test rather than assume, and doing so here found a different
and more fundamental cause than the one first suspected.

**Follow-up, for the tenant owner:** in the Purview compliance portal,
edit each of the four labels, enable "Groups & sites" scope, and republish.
Then re-run `Get-Label` and update `0004`'s GUIDs (they may change on
republish) and rerun `services/api/scripts/test_exchange_label.sh` (or the
native `pwsh` equivalent, since the published Docker image segfaults under
QEMU emulation on Apple Silicon) to confirm before wiring it into
`apply_label`.

### 2026-09-26 · Interrupted provisioning runs are closed, and deploys wait for runs

**Why "provisioning templates takes too long":** it didn't; the run died.
GA-templatetest001-CONF started at 20:27:33 UTC. Its `apply_template` step
began at 20:28:18. The API's Python worker was killed three times (exit
code 143) at 20:27:48, 20:28:05 and 20:28:37 as the user's deployment of
`e3c9b16` rolled out (web-site config updates 20:20–20:27). SharePoint
finished the template (13 of 13 actions succeeded; the task was gone), but
the asyncio task running the step was killed. Nothing ever finished the
request, so it showed "Provisioning" forever.

**A normal run** (end-to-end test, IT-TemplateE2E01-INT) takes about 50
seconds in total, of which `apply_template` is 24 seconds. Most of that is
SharePoint's own site template queue.

**What changed:**
- `workspace_service.reconcile_interrupted` closes any Provisioning request
  with no progress for 20 minutes (longer than any step can legitimately
  take: `apply_template` allows up to 150s to start and 600s to finish).
  - Its running step is marked "Interrupted".
  - The request is marked Failed, with an error listing what already
    exists in Microsoft 365, and audited.
  - It runs from a Functions timer every 5 minutes (`function_app.py`),
    and from a lifespan loop under uvicorn.
- `infra/deploy.sh` waits up to 10 minutes for in-flight runs before
  switching images, then aborts unless `FORCE_DEPLOY=1`.

**Rejected, for now:**
- *Resuming interrupted runs:* the provisioning context (group, site and
  access-group IDs) isn't persisted, and re-running a creation step isn't
  idempotent. A half-built container is reconciled by a person, as the
  runner's design says.
- *The real fix:* running provisioning in a durable workflow (Durable
  Functions, like the migration engine's orchestrator) so it survives
  restarts. The runner's docstring already calls this out. It's an
  architecture change for the product owner to schedule.

### 2026-09-26 · Administration → Templates reads the real templates

**What.** The Templates page was a static mock. It now shows the
repository's site templates from `GET /catalog/templates`. Each card has:
- the template's publish status in SharePoint (published, outdated, not
  published, or unknown when the API can't reach SharePoint REST);
- the workspace type and its governance (sensitivities, sharing, retention,
  from `/catalog/workspace-types`);
- how many workspaces use it;
- a contents summary.

"View contents" opens a sheet listing each library and list with its
columns (in SharePoint's own type names), the folders, the site settings,
and the source (repository path, SharePoint site template ID, action count).
If a template needs publishing, the page shows the command to run.

**API:** `SiteTemplateOut` gains `lists` (parsed from the site script: title,
library or list, description, columns, folders), `settings` (regional
settings in words) and `inUseBy` (workspaces whose template ID resolves to
the template, including old versioned IDs).

**Why read-only:** templates change in the repository and are published
from it, so every change is reviewed and versioned. The page's old
Edit / Duplicate / New template buttons had nothing behind them, so they're
gone. The page says how templates change instead.

**Rejected:** a "Publish" button. It would need an admin endpoint that
writes tenant-wide objects, plus `SITE_TEMPLATE_VIEWERS` on the deployed
API. Publishing stays a deliberate operator step for now.

### 2026-09-26 · Basic site templates, hidden in SharePoint, applied by Polaris

**What:**
- **Templates:** one per workspace type in `services/api/app/site_templates/<id>/`,
  each a `site-script.json` and a `manifest.json` (see the folder's README):
  - Document Hub: owner, review date and status on Documents; a Policies
    and Procedures library; Working, Published and Archive folders.
  - Collaboration Team: Actions and Decisions lists; meeting and project
    folders.
  - External Collaboration: "Shared with Partners" and "Received from
    Partners" libraries.
  - GADD Deal Site: a Data Room library, Deal Team and Key Dates lists, and
    deal-stage folders.
  - Five Arrows Deal Site: IC Approvals and Portfolio Reporting; investment
    stage folders.

  All set UK regional settings.
- **Code:**
  - loader and resolver: `app/domain/site_templates.py`;
  - publish and apply: `app/providers/site_templates.py`;
  - `scripts/publish_site_templates.py`;
  - `GET /catalog/templates` (each template with its publish status);
  - `GraphProvisioner.apply_template` now applies the template;
  - the workspace types' `templateName` comes from the repository
    (e.g. "GADD Deal Site v2").

**Only Polaris applies them:**
- Published templates get View rights only for `SITE_TEMPLATE_VIEWERS` (the
  tenant admin), so SharePoint hides them from everyone else's template
  gallery.
- Verified: Polaris applies them app-only even so.
- An app can't hold View rights itself, so one named account has to.

**Repository is the source of truth:**
- Published copies carry `[polaris:<id> v<n>]` in their description.
- Provisioning applies a template only when the tenant's version matches the
  repository's; otherwise it records a "not published" control gap.
- Failed actions and a still-running template are control gaps, not run
  failures, because the site already exists.

**Found on the tenant:**
- `SiteDesignCreationInfo` has no `Version` field.
- `GrantSiteDesignRights` needs `grantedRights` as a string (`"1"`).
- `createSPList` on an existing list (a group site's Documents) reports
  "already exists" at the list level but applies its subactions. That row
  is treated as an update, not a failure.
- `setDescription` fails when re-applied. The list-level `description` is
  used instead, which moved every template to v2.

**Rejected:**
- *Visible templates that site owners could apply themselves:* the user
  asked for Polaris only, and self-service would bypass governance.
- *Storing the published IDs in the database:* the marker makes the tenant
  self-describing, with no migration.

**Follow-ups:**
- make the Administration → Templates page real (`/catalog/templates`);
- page and web-part templates;
- `SHAREPOINT_HOST` in `services/api/.env` was an email address, not a URL.
  The user has since corrected it. The publish script still accepts
  `--tenant`.

### 2026-09-26 · Site templates: investigation and proposal

**What.** Added `docs/design/site-templates.md`: the options for creating,
discovering and applying workspace templates, what was verified on the
tenant, and a recommendation. No product code changed.

**Recommendation:**
- The template itself is a SharePoint site template (site design and site
  script), with Polaris steps for what site scripts can't express (folders,
  unique permissions, pages).
- Its source lives in git under `templates/<id>/`, published to the tenant
  by Polaris.
- Polaris discovers templates with `GetSiteDesigns`, joined to its own
  registry.
- Provisioning applies them with `AddSiteDesignTask`, polls the run, and
  records each action's outcome.

**Why:**
- Verified on the tenant: the API's certificate app can list, capture,
  create and **apply** site templates app-only. That was the unknown; the
  only prior evidence was a 2018 report of a 401.
- It runs server-side with no new runtime, SharePoint admins can see the
  templates, and git gives the version history SharePoint lacks.

**Rejected:**
- *PnP provisioning templates:* they need a PowerShell 7 Function next to
  the Python services. Keep them as a later option for designed pages.
- *A Polaris-only engine:* it would rebuild what SharePoint already does
  server-side, and templates wouldn't exist in SharePoint.

**Follow-ups:**
- decide what each template contains;
- fix `GrantSiteDesignRights` (probably a 64-bit number sent as a string);
- build it in phases: registry and discovery, then publish, then apply.

### 2026-09-26 · Test tenant staff directory (`scripts/seed_tenant_users.py`)

**What.** A rerunnable script that gives the tenant a realistic staff
directory: 20 fictional people across the seven Polaris divisions, with
job titles, a manager chain (division head → manager → staff), London /
GB, and a Microsoft 365 Business Premium (`SPB`) licence each. It also
licenses the two sign-in accounts (nithish.rajkrish and revathi.johnpaul),
which own workspaces but had no licence (needed to use SharePoint). Two
licences are kept spare.

**Why this shape:**
- `department` is the exact Polaris division name. `GraphDirectory`
  resolves it to a division code, so pickers and naming get real divisions
  instead of blanks.
- Managers give later access reviews and approvals a hierarchy to use.
- It runs as the signed-in Azure CLI admin through their delegated token.
  The API's app registration can't create users, and shouldn't be able to.
- Rerunnable: existing users are updated, never recreated, and their
  passwords are never touched.
- New users get random passwords they must change at first sign-in. The
  passwords are written only to `services/api/.secrets/tenant-users/passwords.csv`
  (gitignored, mode 0600) and never printed.

**Rejected:**
- *Licensing the three `migrationtest*` accounts:* they're migration test
  fixtures, set to US, and don't need SharePoint access as themselves.
- *Using all 24 free licences:* two spare means a new need doesn't force
  removing someone.
- *Department security groups:* not asked for. They're the natural next
  step for testing group access.

### 2026-09-26 · Display-only normalisation of "Polaris" in service-provided text

**What.**
- New `lib/branding.ts` with `displayText(text)`. It returns a new string
  with the product name "Polaris" shown as "PolarisX"; the source value is
  never changed. It replaces only the standalone word in prose. It leaves
  alone:
  - text in quotes (names and paths in messages);
  - URLs, e-mail addresses and paths;
  - dotted or hyphenated identifiers (`Polaris.Migration.*`,
    `X-Polaris-User`, `rg-polaris-api`, `PolarisMigrations`);
  - known Microsoft 365 / Entra object names: "Polaris exception · …",
    "Polaris Workspace Governance", "Polaris Migration POC …",
    "Polaris Exchange labels", "Polaris access group for …", "Created by
    Polaris migration …", "governed by Polaris (request …)";
  - "PolarisX" itself, so it never becomes "PolarisXX".
- Applied where service text is rendered:
  - `lib/api/client.ts`: `ApiError.message`, which every API error banner
    shows. `ApiError.detail` keeps the service's text unchanged.
  - `lib/api/adapters.ts`: `toActivityItem` actor, action and detail (the
    audit feed). The target, an object name, is not changed.
  - Migrations: `job.error`, `job.message` and failed-file details in
    `migration-history-page.tsx`, `migration-details-sheet.tsx` and
    `migration-shared.tsx`; loss-entry detail and remediation and
    verification-finding detail in `plan-review-sheet.tsx`.
  - Workspaces: provisioning step labels and details, and policy findings,
    in `live-summary-panel.tsx`; skipped-step labels and blocking findings
    in `live-create-flow.tsx`.
  - `workspace-access-panel.tsx` (access `note`),
    `manage-workspace-page.tsx` (control-gap reason),
    `group-members-dialog.tsx` (group reason) and `unique-permissions.tsx`
    (scan error).
- **Not applied:**
  - names of objects (exception groups, groups, sites, workspaces);
  - user-written notes (plan decision notes);
  - diagnostics check details. They show `ApiError` messages (already
    normalised) or raw network errors, which are technical.

**Why.** The UI must never show the old product name, but the backend,
engine, stored records and Microsoft 365 objects stay exactly as they
are.

**Rejected.**
- Rewriting the text once in the API client for every field: it would
  alter data objects and hit object names.
- A global find-and-replace: it would hit identifiers and tenant object
  names.

### 2026-09-26 · No horizontal page scroll; Migration history fits common screens

**What.**
- `components/app-shell/app-shell.tsx`: `SidebarInset` gets `min-w-0`. As a
  flex child it had grown to its content's width: 1132px on a 1280px
  screen. That scrolled the whole page sideways and slid the content under
  the sidebar. Wide content now scrolls inside its own box on every page.
- `components/operations/migration-history-page.tsx`:
  - the Migration and Progress cells wrap (`whitespace-normal`, with
    minimum widths of 11rem and 9rem);
  - Actions stack vertically, without the fixed `w-48`;
  - the "dry run" tag stays on one line.
- `components/operations/migration-shared.tsx`: the progress block's
  minimum width went from 10rem to 8rem.
- **Measured:** no page scroll at 1024, 1280, 1366, 1440 or 1920px. The
  table fits fully from 1280px up (974px table in 974px). At 1024px the
  table scrolls inside its card and the page doesn't.

**Why.** The user reported a horizontal scroll bar on a normal screen.

**Rejected:** hiding columns at 1280px. Every column the user listed stays
visible.

### 2026-09-26 · Migration history: status shows only the badge; errors expand inline

**What.** All changes are in
`components/operations/migration-history-page.tsx`.
- The Status column shows only the status badge. The error text, the
  "Failed files" disclosure and the scheduled-start line no longer sit
  under it.
- A row whose job has `error` or `failures` gets a new `StatusCell`: the
  badge becomes a toggle with a chevron, `aria-expanded` and
  `aria-controls`. It expands a compact muted panel under the badge with
  "Error details" (the service's `error`, in full) and "Failed files (n)"
  (path · detail).
  - Clicking again collapses the panel.
  - The toggle's accessible name is "Failed" plus a hidden "Show error"
    or "Hide error". Avoiding the word "details" keeps it distinct from
    the row's Details button.
  - This applies to any status that has error data (Failed, Blocked by
    policy, Partially succeeded), not only Failed.
- The scheduled start ("Starts …") moved into the Started column for queued
  jobs, so it is still visible.
- Unchanged:
  - the Details sheet, Progress column, "dry run" tag next to the name,
    columns and actions;
  - `data-testid="migration-status"` and `data-status`;
  - API data and payloads.

**Rejected:** a popover or modal. An inline expand keeps the error next to
its row, and the Details sheet already covers the full view.

### 2026-09-26 · Migration form: Options, help text and actions polished

**What.** All changes are in `components/operations/new-migration-page.tsx`.
They apply to both the SharePoint and File Share forms and are
presentation only.
- **Options row:** the three controls share a baseline. Each column is a
  label line, an h-8 control, then any hint. The dry-run checkbox gets a
  spacer for the label line on desktop, so it is centred level with the
  select (measured at the same y).
  - "Leave empty to start now." stays as the Start field's hint, directly
    under its control.
- **Help text:** the "what is and isn't copied" text is now a muted footer
  strip of the Options card (`bg-muted/40`, top border, info icon, `text-xs`).
  This separates it from the settings. Its wording is unchanged.
- **Actions:** they sit on a divider line under the form, bottom right.
  Cancel changed from ghost to outline so it reads as the secondary
  button; Start migration stays primary.
- **Unchanged:**
  - fields, names, options, defaults (Skip it, empty Start, dry run off);
  - validation and when Start migration is enabled;
  - the request payload;
  - the native checkboxes (switches aren't used consistently in the app).

**Why.** At the user's request, the options read as one set, and the help
text is clearly not a setting.

### 2026-09-26 · SharePoint form: tighter header spacing, clearer direction arrow

**What.**
- `new-migration-page.tsx`: `FormTitle` has `-mt-2`, so the gap between
  the page description and "All migration types" drops to 16px. This
  applies to the SharePoint and File Share forms and the On-Premises state.
- `migration-shared.tsx`: the Source → Destination arrow sits in a small
  outlined disc (`size-8`, `rounded-full`, border, card background) at 70%
  foreground instead of a bare muted glyph. It points down when stacked.
- Cards, accents, labels, fields and behaviour are unchanged. Source and
  Destination render at equal height (276px measured).

**Cloud icon report.** No code change was needed. The served bundles
contain no lucide cloud icon, and the form's Source heading renders
`SharePointLogo`. The screenshot came from a tab loaded before the server
was restarted with the new build; a refresh loads it.

### 2026-09-26 · SharePoint mark used wherever a migration source is SharePoint

**What.** `SharePointLogo` replaces the generic cloud icon in the two
remaining places it stood for SharePoint Online:
- the Source section of the SharePoint migration form
  (`new-migration-page.tsx`);
- the Source section of the Migration details sheet for a SharePoint job
  (`migration-details-sheet.tsx`).

Supporting changes:
- `DirectionSection` (`migration-shared.tsx`) accepts any SVG component as
  its icon, not only a lucide icon.
- The now-unused `sharePointOnline: Cloud` entry and the `Cloud` import were
  removed from `lib/icons.ts`, so "SharePoint" has one icon.
- Migration history shows no type icons, so it is unchanged. No other cloud
  icon exists in the UI.

**Why.** At the user's request, one icon per concept, consistent with the
landing card.

### 2026-09-26 · SharePoint product mark on the SharePoint migration card

**What.** A new `components/shared/sharepoint-logo.tsx` holds an inline SVG
in the style of Microsoft's SharePoint icon: a letter tile over three
overlapping circles.
- It replaces the generic cloud icon on the **SharePoint** card of the New
  migration landing page only.
- The File Share and On-Premises cards, the form's Source section and the
  details sheet keep their icons.
- Card text, layout and behaviour are unchanged. `MigrationTypeOption.icon`
  now accepts any SVG component instead of only a lucide icon.

**Why.** The user wanted the recognisable SharePoint mark on that card.

**Rejected.**
- Adding `@fluentui/react-icons`: it is a new dependency, and Fluent's UI
  icons don't include product logos.
- Microsoft's exact brand hex colours: the design system allows only theme
  tokens. The shades are mixed from the existing `teal` token, which is
  close to SharePoint's teal but less saturated.

**Follow-ups, if wanted:**
- Use the official SVG from Microsoft's icon download, with a design-system
  exception for product-brand colours.
- Use the same mark in the form's Source section and the details sheet for
  consistency.

### 2026-09-26 · Sidebar: "Workspace Governance" under the name; REN-IT attribution in the footer

**What.** In `components/app-shell/app-sidebar.tsx`:
- The header reads "PolarisX / Workspace Governance" with the existing star.
- "by REN-IT" and "Create. Govern. Protect." moved to the sidebar footer,
  below the account menu.
  - They are separated from the menu by a thin border, in small muted text
    (`text-xs`, 45% sidebar foreground).
  - They are hidden when the sidebar is collapsed to icons.
- The account menu (signed-in user) is unchanged in content, position and
  behaviour.

**Why.** At the user's request, the product descriptor sits with the name
and the vendor attribution is secondary.

**Rejected:** putting the attribution above the account menu. It would sit
between navigation and account and blur the line between them.

### 2026-09-26 · File Share destination default restored to "another file share"

**What.** In `new-migration-page.tsx`, a file share migration's destination
defaults to another Azure file share again (`fsDestKind` `'azureFiles'`), as
it did in the original `migrations-panel.tsx`. The tabs are back in their
original order, file share first. "Governed workspace" remains available as
the second tab.

**Why.** The user decided this phase changes no application behaviour,
including defaults discussed earlier. The redesign only presents the
choices more clearly.

**Checked.** Every other form default matches the original: source library
`Documents`, conflict `skip`, transfer method `auto`, require approval on,
dry run off, start now. Only `open` and `kind` are gone; the type picker
replaces them.

### 2026-09-26 · Branding scope is UI only; backend PolarisX messages reverted

**What.**
- Restored eight files to `HEAD`. Their only changes were the Polaris →
  PolarisX wording from the previous step:
  - API: `api/routes/workspaces.py`, `domain/specs.py`,
    `domain/workspace_access.py`, `providers/workspace_access.py`,
    `services/migration_service.py`, `services/workspace_service.py`;
  - migration engine: `adapters/azure_files/writer.py`,
    `adapters/sharepoint/writer.py`.
- Kept:
  - the front-end branding (PolarisX / by REN-IT, and the tagline on the
    sign-in page and in the metadata);
  - the Migrations UI redesign;
  - the On-Premises "Coming soon" state;
  - the cross-platform `scripts/check-design.mjs` fix.

**Why.** The user set the scope of this phase to UI and branding only.
Backend, migration-engine, Graph, Microsoft 365 naming, Azure, database,
API and governance behaviour stay exactly as they were. Anything outside
the front end needs the user's approval first.

**Consequence.** Messages that come from the API or the engine still say
"Polaris" when the UI shows them. So do the provisioning step "Granting
Polaris access to the site", the audit actor and detail, and the migration
failure details.

### 2026-09-26 · PolarisX in backend messages; On-Premises connector state; cross-platform design check

> **Backend part reverted the same day** (see "Branding scope is UI only"
> above). The On-Premises state and the design-check fix stand.

**What.**
- **Backend messages the UI shows** now say "PolarisX". Microsoft 365 names
  are untouched.
  - API:
    - the audit detail "confirmed applied outside PolarisX" (`routes/workspaces.py`);
    - the provisioning step "Granting PolarisX access to the site" (`domain/specs.py`);
    - "…through anything PolarisX manages." (`domain/workspace_access.py`);
    - "…showing PolarisX's record." (`providers/workspace_access.py`);
    - "…isn't governed by PolarisX…" (`services/migration_service.py`);
    - the fallback audit actor "PolarisX" (`services/workspace_service.py`).
  - Migration engine: "PolarisX won't change permissions on a
    directory/folder it didn't create" and "A directory/folder PolarisX
    didn't create…", in the `azure_files` and `sharepoint` writers.
- **SharePoint On-Premises** no longer shows a disabled form. The card and
  the page show "Coming soon" and "SharePoint On-Premises migration requires
  the PolarisX On-Premises Connector."
  - Any migration type with `unavailable` set renders `ConnectorRequired`.
  - Adding the connector means removing that field and adding a form.
- **Retry and logs:** unchanged. There is no action for either, and the
  details sheet says they aren't available.
- **`scripts/check-design.mjs`** resolves its root with `fileURLToPath`.
  `URL.pathname` gave `/C:/…` on Windows. Linux behaviour is unchanged.

**Why.** The user asked for consistent PolarisX wording in user-facing
backend messages. The user also asked that naming of Microsoft 365 objects
be decided separately.

**Not changed, reported for a decision.** These names and descriptions are
written into Microsoft 365 when PolarisX creates objects:
- Microsoft 365 group description: "… governed by Polaris (request …)"
  (`providers/graph.py`).
- Access security group description: "Polaris access group for …"
  (`providers/graph.py`).
- Site permission grant display name: `APP_DISPLAY_NAME` "Polaris Workspace
  Governance" (`providers/graph.py`).
- Exception group display name: "Polaris exception · …"
  (`migration-manager/compiler/lower_spo.py`).
- Exception group description: "Created by Polaris migration …"
  (`migration-manager/adapters/entra/groups.py`).
- Certificate subject: "CN=Polaris Exchange labels"
  (`infra/setup-exchange-labels.sh`).

Groups are looked up by `mailNickname`, never by display name or
description, so renaming any of these later wouldn't break matching. It
would only leave old and new wording side by side.

**Stored values.** These new wordings apply to new records only:
- Provisioning step labels are copied onto each request, so existing
  requests keep "Granting Polaris access…".
- Existing audit records keep "Polaris" as actor and detail.

**Rejected:** renaming the API's OpenAPI title ("Polaris API") and startup
log line. They are for developers and operators, not users.

### 2026-09-26 · PolarisX by REN-IT branding; Migrations becomes a guided flow with its own history page

**What.**
- **Branding (UI only).** The product is shown as "PolarisX" with "by REN-IT"
  in the sidebar, instead of "Polaris / Workspace Governance".
  - The browser title is "PolarisX by REN-IT", and the metadata description
    leads with the tagline "Create. Govern. Protect.".
  - The tagline appears on screen only on the sign-in page.
  - User-visible "Polaris" copy became "PolarisX": the diagnostics page,
    version footer, error messages, certification and access text, and the
    "PolarisX access group" source label.
- **Navigation.** Migrations has two sub-pages, **New Migration** and
  **Migration History**, via optional `children` on nav items. The sub-pages
  show only while the section is open. In icon-only mode the section item
  carries the selection.
- **New migration** (`new-migration-page.tsx`) opens on three type cards.
  Choosing one opens a Source → Destination form.
  - **SharePoint** and **File Share** send exactly the request bodies the
    old form sent. The field names, form label and "Start migration" button
    are unchanged.
  - A file share's destination now defaults to a governed workspace.
  - **SharePoint On-Premises** is a disabled preview, marked "Requires
    backend work". Nothing is sent.
- **Migration history** (`migration-history-page.tsx`) holds the old table.
  - "Updated" became "Started"; the last update is shown on hover.
  - A **Details** action opens `migration-details-sheet.tsx`.
  - Plan review, cancel and the exception groups card are unchanged.
  - After a successful start, the app goes to Migration history, marks the
    new row and shows a "Migration started" confirmation with its live
    status. Navigating away clears the mark.
- **Details sheet.** It shows only fields `MigrationJob` already has:
  status, progress, error, source and destination, requested by, created,
  started, finished, duration, files, bytes, failed files and the migration
  ID.
  - Stages are derived from the status order and labelled as such.
  - For a stopped job, it says the stage it reached isn't recorded.
- **Colour.** A new `migration-source` token (amber) marks the source, and
  the existing `teal` token marks the destination. This is documented in
  `docs/design-system.md` as the one non-status use of colour, through
  `DirectionSection` only.
- `migrations-panel.tsx` was split, with its code moved verbatim, into:
  - `migration-shared.tsx`
  - `new-migration-page.tsx`
  - `migration-history-page.tsx`
  - `migration-details-sheet.tsx`
- `e2e/tests/migration.spec.ts` follows the new path (type card → form →
  history) and checks the highlight.

**Why.** The user asked for PolarisX by REN-IT branding, a guided migration
flow, and a history that doesn't dominate the creation page. The user also
asked that the product stay tenant-agnostic. The sidebar footer still shows
the signed-in user from `useCurrentUser`, so no tenant name is hard-coded.
"Cloud Aventa" appears only in the mock tenant data.

**Not changed, on purpose.**
- Internal identifiers: `PolarisMark`, `X-Polaris-User`,
  `NEXT_PUBLIC_POLARIS_*`, `Polaris.Migration.*` events, package names and
  Azure resources.
- Real tenant site names ("Polaris Migration POC Source/Destination") in the
  mock data.
- **Backend strings.** API messages shown in the UI still say "Polaris", for
  example:
  - "showing Polaris's record";
  - "isn't governed by Polaris";
  - the provisioning step "Granting Polaris access to the site";
  - "A folder Polaris didn't create".

  Names written into Microsoft 365 also still say "Polaris": group
  descriptions, "Polaris exception · …" group names and the site-permission
  app display name. Changing the messages needs an API and migration-engine
  redeploy. Renaming Microsoft 365 objects would leave the tenant with a mix
  of old and new names. Both are left for an explicit decision.

**Rejected.**
- Reusing `warning` and `success` for source and destination: they would
  read as statuses.
- A Retry button or a log viewer: there is no endpoint for either. The
  details sheet says so.
- A working on-premises form: there is no SharePoint Server connector.

**Follow-ups.**
- Backend and Microsoft 365 naming, as above.
- Retry and log endpoints, if wanted.
- A SharePoint Server connector.
- `scripts/check-design.mjs` fails on Windows: `URL.pathname` gives
  `/C:/…`. CI runs on Linux and is unaffected.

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

_The decisions and audit entries below dated 2026-10-03 and marked “Microsoft 365 Archive” / “Restoring archived sites” / “File Archive” / “notification” come from `master`, merged in on 2026-10-05 alongside the RenOrisX redesign work below._
### 2026-12-21 · Eligibility, exclusion list, four pickers, renewal wording, gap 6 (UAT only)

**Prompt:** product owner approved:
1. Consistent eligibility checks across Business Owner and Guest Sponsor nominations.
2. A Service Administrator-managed nomination exclusion list. Nothing is excluded by name; undetermined accounts stay available; existing owners and sponsors are flagged, not removed.
3. Directory search in the four other pickers, preserving their eligibility rules.
4. Correct the renewal lock wording.
5. Gap 6 (separate templates and fields).
6. Terms retention stays pending.

A follow-up message stressed: genuine users must not be excluded; confirmed ineligible accounts only; the same check at selection and submission; nominations only.

**Actions:**
- Code and tests as under Decisions. A helper agent changed the four pickers (front end only).
- An order-dependent test failure (`test_notification_gaps` after `test_workspace_approval`) exists in `ecfc852` too. The test now measures its own change.
- Docs: design document section 6, the eligibility findings status, documentation backlog, this log.

**Tests:**
- Back end: 1606 passed, 36 skipped. Type check clean.
- Browser tests:
  - First pass (10 files, both themes): 94 passed.
  - After the existing-sponsor change, with the local API restarted: 8 more files, 44 passed. `renspace-evidence` selects no tests in this project and was not counted.
  - New: `nomination-exclusions.spec.ts`. `create-edit-answers` updated: the picker now names an external guest instead of saying nothing matches.

**Deployment (UAT only):** commit `5039ebd` (with the approval wording entry below), local and not pushed.
- `deploy/uat/deploy-uat-image.sh 5039ebd`: API `ca-renorys-uat-api--0000053`, web `ca-renorys-uat-web--0000048`, both images `:5039ebd`, both Healthy, minReplicas 0.
- Settings unchanged: `ENVIRONMENT=development`, `TESTING_DEMO_ENVIRONMENT=true`, `NOTIFICATION_SENDER` set (value not recorded). UAT enforcement unchanged; no migrations.
- Smoke: `/health` 200; API without sign-in 401; web 200.
- Read-only data check (container exec): 6 workspace requests, 1 guest request, `req-4a881089dc92` Completed.
- Production not touched. Authenticated UAT testing by the product owner is still to do.

### 2026-12-21 · Teams classification question (answered, no change); approval wording by recipient (UAT only)

**Prompt 1:** during UAT, Microsoft Teams offers only Internal and Confidential. Is it configurable in Administration → Templates or Policies, can a Service Administrator enable Strictly Confidential for Teams, and can classifications be set per template? Confirm before any change.
- Read-only investigation, no change:
  - `services/api/app/domain/specs.py` fixes each workspace type's allowed classifications in code; Microsoft Team is Internal and Confidential.
  - `domain/policy.py` enforces that list on submission.
  - The catalogue route only adjusts the deal code and approval requirement; no setting, template or policy changes the list.
  - Answer: hardcoded; a Service Administrator can't enable Strictly Confidential for Teams; classifications are not configurable per template. A change needs a product decision.

**Prompt 2:** approval notifications to recognise when the recipient is the requester ("Your request"), otherwise name the requester and the recipient's nominated role; Business Owner and Guest Sponsor approvals, email and in-app; first-name greeting in the email; templates and sequential approval kept.
- Code: `workspace_service.py`, `workspace_change_service.py`, `guest_lifecycle_service.py`, `notification_service.py`, `email_template_service.py`. See the Decisions entry.
- Tests: new `services/api/tests/test_approval_wording.py` (9). `test_branding_email_templates` now expects the greeting default for an approval template.
- Back end: 1616 passed, 36 skipped.
- Browser tests (local API restarted with this code): notification-links, approval-rules, guest-lifecycle, renspace-governed-changes, branding-email-templates, create-workspace: 39 passed.
- Released together with the eligibility entry above.

### 2026-12-21 · Allowed classifications per workspace template (UAT only)

**Prompt:** make allowed sensitivity classifications configurable per workspace template under Administration → Templates, including Strictly Confidential for Microsoft Teams. Keep the existing lists as the default. Apply the configuration in both creation interfaces and on the server. Existing label, sharing and security controls stay; existing workspace classifications and unrelated rules unchanged; UAT only.

- Code (back end):
  - new `services/api/app/services/classification_service.py`;
  - `domain/policy.py` and `domain/provisioning.py` accept an effective spec;
  - `services/workspace_service.py` (submit);
  - `api/routes/catalog.py`, `api/routes/workspaces.py` (policy check);
  - `api/routes/governance.py`: GET `/governance/template-classifications`, PUT `/governance/template-classifications/{type}`.
- Code (front end):
  - new `components/shared/administration/template-classifications.tsx`, used in both themes' Templates page details;
  - `lib/api/governance.ts`.
- Tests:
  - new `services/api/tests/test_template_classifications.py` (7);
  - new `e2e/tests/template-classifications.spec.ts` (3: Service Administrator only; both themes add Strictly Confidential to Teams, see it offered in the conversation and accepted by the service, then restore the default).
- Results:
  - back end 1623 passed, 36 skipped;
  - type check clean;
  - browser tests with the local API on this code: template-classifications 3, plus create-workspace, create-edit-answers, administration, approval-rules and guest-users-access 29; all passed.
  - The first browser run failed on a test step (a Team isn't asked about guests); the test was corrected, not the product.
- The UAT check leaves Teams on its default list: the browser test restores it, and nothing was changed in UAT.
- **Deployment (UAT only):** commit `4b82377`, local and not pushed.
  - `deploy/uat/deploy-uat-image.sh 4b82377`: API `ca-renorys-uat-api--0000054`, web `ca-renorys-uat-web--0000049`, both images `:4b82377`, both Healthy, minReplicas 0.
  - Settings unchanged: `ENVIRONMENT=development`, `TESTING_DEMO_ENVIRONMENT=true`, `NOTIFICATION_SENDER` set (value not recorded). UAT enforcement unchanged; no migrations.
  - Smoke: `/health` 200; API without sign-in 401; web 200.
  - Read-only data check (container exec): 7 workspace requests (6 at the previous release; the new one was not raised by this work, whose tests ran against the local API only), 1 guest request, `req-4a881089dc92` Completed, no classification setting stored (Teams on its default list until a Service Administrator changes it).
  - Production not touched.

### 2026-12-21 · Sequential approval visibility, email buttons, dynamic fields, Insert dynamic field (UAT only)

**Prompts:**
1. UAT finding on IT-ApprovalSC-CONF: John Smith, the Secondary Business Owner, was notified and saw Pending approvals (1) and Awaiting approval (1), while the Approvals tab badge showed 0, before the Primary approved. Make counters, tasks, email and in-app notices follow the sequence in all four workflows.
2. Email: buttons worded for their destination, opening the task (not acting from email); `workspace.name` and `workspace.classification` blank in the real approval email; validate on real emails.
3. Same blank fields in the Workspace Request Approved email; fix the cause across all templates. The approved email's button should read View Request and open the request in My Requests.
4. Template editor: insert dynamic fields at the cursor in subject or text, rename the heading, the toolbar menu to work too, both themes.

- Read-only UAT check of the request was attempted with the container console, but the console returned 404 four times (Azure side). The cause was established from the code and reproduced in tests; no UAT data was changed.
- Code:
  - back end: `governance_service.py`, `workspace_service.py`, `domain/notifications.py`, `domain/email_render.py`, `email_template_service.py`;
  - front end: `components/shared/administration/branding-pages.tsx`, `rich-text-editor.tsx`.
- Tests:
  - new `tests/test_sequential_and_email_actions.py` (5) and `tests/test_workflow_emails.py` (2: a workspace request from submission to creation, and a guest request through sponsor nomination and renewal, reading the emails actually sent through one customised template that uses every field);
  - new `e2e/tests/email-template-fields.spec.ts` (both themes).
  - Updated to the agreed sequence or wording: `test_request_notifications`, `test_workspace_approval`, `test_notification_gaps` (Gap1, Gap2), `test_approval_wording`, `test_branding_email_templates`; `e2e/tests/approval-rules.spec.ts` (the Primary approves before James is expected to see it), `notification-links.spec.ts`, `branding-email-templates.spec.ts`.
- Results:
  - back end 1630 passed, 36 skipped; type check clean.
  - Browser tests with the local API on this code:
    - 8 files: 52 passed, 1 failed (approval-rules still expected the old early visibility; the test was corrected);
    - then approval-rules, email-template-fields, branding-email-templates, notification-links: 17 passed.
- **Deployment (UAT only):** commit `04d9295`, local and not pushed.
  - `deploy/uat/deploy-uat-image.sh 04d9295`: API `ca-renorys-uat-api--0000055`, web `ca-renorys-uat-web--0000050`, both images `:04d9295`, both Healthy, minReplicas 0.
  - Settings unchanged: `ENVIRONMENT=development`, `TESTING_DEMO_ENVIRONMENT=true`, `NOTIFICATION_SENDER` set (value not recorded). UAT enforcement unchanged; no migrations.
  - Smoke: `/health` 200; API without sign-in 401; web 200.
  - Read-only data check: 7 workspace requests, 2 guest requests (1 at the previous release; not raised by this work, whose tests ran locally), `req-4a881089dc92` Completed.
  - The IT-ApprovalSC-CONF record check failed: the container console returned 404 again (intermittent, Azure side).
  - Notices already delivered to John Smith stay in his bell. His Approvals list now holds the request only once the Primary has approved.
  - Production not touched.

### 2026-12-22 · Approval task delay and the AI-ready field: investigation (no change)

**Prompt:** (1) the approval task for IT-TalentRecognition-CONF took time to appear in My Tasks → Approvals; investigate, it should update promptly without a manual refresh. (2) Explain "AI-ready: No" in the approval details: what it represents, where it comes from, whether anything enforces it. Report before changing anything.
- Read-only code review; no code, configuration or UAT data changed. The UAT request's own timings were not read: the container console had been failing intermittently, and the cause is in the code.
- **(1) Causes found:**
  - **Browser:** the sidebar badges and My Tasks tab counts (`hooks/use-counters.ts`) are read once per page load. They are read again only after a change made in the same browser, never for another person's change. Unlike the notification bell (every 60 s), there is no timer and no re-read when the tab regains focus.
  - **Server:** `services/api/app/services/page_cache.py` keeps a person's figures 30 s. After any change, figures that took 1.5 s or more to work out are shown once more while new ones are worked out in the background; quick ones are dropped.
  - **UAT start-up:** UAT scales to zero, so the first request after idle waits for the API to start.
  - Not causes: the request and its approval notice are recorded at submission, and the Approvals list itself is read when the page opens.
- **(2) AI-ready:**
  - A recorded attribute only. The creation question is hidden (`NEXT_PUBLIC_AI_READY_QUESTION_ENABLED`, default off, not set in UAT), so every request records "No".
  - The policy rule "ai-ready-declared" only requires an answer.
  - A "Yes" would record "ROT cleanup: Monthly" and a first assessment date, but no job carries out an assessment.
  - Nothing restricts or enables Copilot, agents, labels or Microsoft 365 settings from it.
  - Left for the Govern AI module, as agreed.

### 2026-12-22 · Teams classifications: existing configuration confirmed, Teams limitations (no change)

**Prompt:** Microsoft Teams creation still offers only Internal and Confidential. Make classifications configurable per workspace type in Administration → Templates; confirm the proposed implementation and any Microsoft Teams technical limitations before making changes.
- No code or UAT change.
- Confirmed: this is already built and deployed to UAT: commit `4b82377` (Administration → Templates → template details → Allowed classifications), live since API revision `--0000054`, now `--0000055`.
- Teams still shows Internal and Confidential because the default is kept until a Service Administrator changes it. The read-only data check after the last deployment found no classification setting stored.
- Read the labelling path for Teams: the label goes on the Microsoft 365 group, through the site or through Exchange Online. It is the same path the group-backed SharePoint Site and deal-site types already use for Strictly Confidential; nothing is type-specific.
- Recorded Microsoft-side limitations for the reply:
  - the Purview label must be published with Groups & sites scope and mapped in RENORYS;
  - container labels don't encrypt Teams chats or meetings;
  - the label's own privacy and guest settings apply.

### 2026-12-22 · Group refresh; My Tasks, approval and counter refresh; approval count finding; email footer (UAT only)

**Prompts:**
1. Add a small Refresh icon next to the Owners and Members tabs in every Entra group details window. Refresh automatically after add and remove. Read only that group. Show a loading indicator with no duplicate requests and no polling. Keep permissions and audit. UAT only.
2. Approved: implement the proposed refresh for My Tasks, approval lists and counters, reusing the notification polling, without duplicate requests or extra Graph calls. Keep UAT scale-to-zero. Leave AI-ready and AI governance unchanged. Test both themes, update the log and backlog, UAT only.
3. UAT finding: after the TalentRecognition request completed, Approvals showed 1 and My Tasks 5, with nothing pending and 4 access reviews. Investigate caching and counting; fix across all approval workflows and both themes; UAT only.
4. Add the RENORYS tagline to the standard email footer, centred and consistent across templates, previews and test emails, keeping the customer's header branding.

**Actions:**
- Code and tests as under Decisions.
- New `tests/test_refresh_and_counts.py`. Updated `test_page_cache.py` and `test_branding_email_templates.py`.
- End-to-end:
  - new group-refresh check in `manage-workspace.spec.ts` (both themes);
  - new "decision made elsewhere" test in `approval-rules.spec.ts` (both themes);
  - tagline checks in `branding-email-templates.spec.ts`.
- Read-only UAT check for the finding: `az containerapp exec` returned a 404 handshake twice, also after waking the app with `/health` (200). No UAT data was read; the cause was found in the code, as above. Nothing in UAT was changed by the check.

**Tests:**
- Back end: 1638 passed, 36 skipped. Type check clean.
- Browser tests (local API and web), first pass:
  - The web server wasn't running, so it was started and the API restarted.
  - The second pass showed two real issues, both fixed:
    - the bell's busy guard skipped its baseline read after React's development double mount, so the "decision made elsewhere" test failed in Modern;
    - the group-refresh test also counted a late directory-search request.
  - Two knock-on failures followed from those.
  - Re-run on a fresh API: `manage-workspace` and `approval-rules`, 19 passed (both themes). `branding-email-templates` and `notification-links` passed in the second pass.
  - `my-requests.spec.ts` fails, also alone on a fresh API: Find & Request Access returns nothing for "fin", because the demo site Finance Legacy 2015 isn't in the local search results. The search code is untouched by this change; not re-run on the previous commit.

**Deployment (UAT only):** commit `6e3bbd7`, local and not pushed.
- `deploy/uat/deploy-uat-image.sh 6e3bbd7`: API `ca-renorys-uat-api--0000056`, web `ca-renorys-uat-web--0000051`, both images `:6e3bbd7`, minReplicas 0, maxReplicas 1.
- Settings unchanged: `ENVIRONMENT=development`, `TESTING_DEMO_ENVIRONMENT=true`, `NOTIFICATION_SENDER` set (value not recorded). UAT enforcement unchanged; no migrations.
- Smoke: `/health` 200; API without sign-in 401; web 200.
- Read-only data check (container exec, now working):
  - 11 workspace requests, 2 guest requests, 1 classification setting stored; `req-4a881089dc92` Completed.
  - The TalentRecognition request (`req-1e377a42dc5f`) is Completed. On the deployed code, `open_decisions` finds nothing open for its requester or either administrator, in any workflow, so their Approvals count is 0.
  - Nothing written.
- Production not touched. Authenticated UAT testing by the product owner is still to do.

### 2026-12-22 · Microsoft 365 Archive Demonstration Mode: review before build (no code change)

**Prompt:** implement a configurable Microsoft 365 Archive Demonstration Mode.
- A Service Administrator setting: Disabled, Demonstration Mode or Live Mode.
- Demonstration Mode only in Development, UAT or authorised demonstration environments, never live operations or charges.
- Use the registered SharePoint workspaces.
- Demonstrate submission, stages, completion, inventory, restoration and storage statistics.
- Separate simulation records, with an administrator-only reset; audited.
- No change to approval rules, eligibility, licensing or production; keep live Archive and Blob Archive.
- Review site-level and file-level support first.
- Report limitations and decisions rather than assume.

**Actions:** read-only review of the code (a helper agent mapped the user interface). No code, setting or UAT change.

**Findings:**
- **Site-level archive** (`archive_service`, `providers/archive.GraphSiteArchive`) is built on Microsoft Graph beta (`/sites/{id}/archive`, `/unarchive`) and is supported.
- **File-level archive** (`file_archive_service`, `GraphFileArchive`) is built on Graph beta (`/drives/{d}/items/{id}/archive`), file by file; folders aren't archived as a whole.
- **RENORYS Blob Archive** is separate and already has its own simulated mode when there are no credentials.
- **Switch:** both Microsoft 365 levels are switched only by `M365_ARCHIVE_ENABLED` (off in UAT). UAT has Graph credentials, so turning that on would archive real sites and incur charges. There is no Settings option today; the page's Settings tab is a disabled placeholder.
- **Coupling:** the live workflow writes archive state onto the real workspace record (`workspaces.set_archive`, which also changes the workspace status). That state:
  - is read in 17 places in other services: it blocks membership, group and other changes while archived;
  - drives the inventory and My Workspaces;
  - sends restore notifications and emails.
  - A simulated provider plugged into the live workflow would therefore make real UAT workspaces appear archived and block changes to them.
- **Storage statistics** don't exist in RENORYS, live or otherwise. `components/dashboard/storage-overview.tsx` is an unused placeholder ("Not reported yet"), and the Overview says reporting will come once Archive is enabled.
- **Licensing:** archive features are gated by the "archive" module entitlement (`require_module("archive")`, `canSeePage`).

**Outcome:** design proposal and decisions put to the product owner before building; see the report of this date.

### 2026-12-22 · Archive Demonstration Mode: decisions restated (no change)

**Prompt:** restate the three outstanding decisions with recommendations. Keep the agreed requirements; add no functionality and change no existing archive capability unnecessarily; don't implement until confirmed.
- **Actions:** restated the decisions in the reply:
  1. whether a simulated archive affects the real workspace;
  2. storage statistics;
  3. what Live Mode in Settings may do.
- No code, setting or UAT change.

### 2026-12-22 · Archive & Restore, Migration and Blob Archive: history investigation (no change)

**Prompt:** these were previously working or available for demonstration. Establish:
- how they worked;
- whether demonstrations were real, simulated or sample data;
- what changed (code, configuration, licensing, permissions, module availability);
- whether demo functionality was removed or hidden;
- whether existing configuration alone can restore it;
- what works now in Development and UAT.

Give evidence and recommendations. No code, chargeable service, permission or deployment change.

**Actions (all read-only):**
- Two helper agents reviewed git history and this log.
- I verified the key commits, `deploy/uat/deploy-uat.sh` and `deploy/uat/README.md`, and the code.
- Read UAT API setting names and values, with secrets left unread: `M365_ARCHIVE_ENABLED=false`; no `BLOB_ARCHIVE_ACCOUNTS`; no migration engine settings; `GRAPH_ENABLED=true`; licence all modules, archive=25 and migration=25 seats.
- Listed Azure resource names (not settings): the migration engine (`func-polmig-…`, request and status Event Grid topics, status queues) exists in `rg-polaris-migration`.
- Read role assignments: the UAT app registration (shared with production, per the README) holds Storage Blob Data Contributor on `polmigdstqhcnxibi` only.
- The UAT container console (`az containerapp exec`) returned 404 twice, also after waking the app (`/health` 200), so the UAT database check (active modules, job and record counts) was not done.
- Production settings not read.

**Findings:**
- None of the three was removed from the code or navigation.
- UAT was created on 2026-12-04 (`7218d3f`) deliberately without:
  - Microsoft 365 Archive (charges);
  - the migration engine (production's status queue must keep one reader);
  - live file-share migration.
- Blob Archive has refused every account since `e9c0b62` (2026-12-04) unless `BLOB_ARCHIVE_ACCOUNTS` is set. The `config.py` comment still says an empty list allows any account; it is out of date.
- Earlier demonstrations:
  - Archive: a real tenant run through scripts with in-memory records (`3c8a5bd`, 2026-10-03).
  - Migration: real production jobs (2026-09-27) and, locally, 9 seeded sample jobs.
  - Blob Archive: in-memory simulated mode locally only. No live run is recorded.
- The only in-built simulated modes are local, with no Graph credentials: `MockSiteArchive` and `MockFileArchive` (only with `M365_ARCHIVE_ENABLED=true`), and the Blob Archive in-memory mode. There is no mock migration engine.

### 2026-12-22 · Microsoft 365 Archive & Restore Demonstration Mode built (UAT only)

**Prompt:** findings accepted; build the agreed Demonstration Mode with 1A, 2A and 3A, reusing the local simulation; site and file archive and restore with stages, completion and history; Blob Archive and Migration unchanged; test and deploy to UAT only; production untouched.

**Actions:**
- Back end: new `archive_mode_service.py`, `archive_demo.py`; scoped container on the archive, file archive and restore routes; mode and reset routes in `governance.py`; `/health` reports `m365ArchiveMode`; `ArchiveEligibilityOut.simulated`; guards in `archive_service._apply` and `restore_service._notify`; `archive.view` permission for the inventory route.
- "Live allowed" is the existing provider test (an archive provider exists only with `M365_ARCHIVE_ENABLED`), so existing archive tests keep their behaviour.
- Front end: shared Demonstration Mode hook, banner and badge; both Archive & Restore pages; archived sites list size column; archive dialog label; Settings mode and reset rows.
- Tests: `test_archive_demonstration.py` (9); full API suite 1647 passed, 36 skipped (one failure on the first run: the new route missing from the permission map; fixed). `tsc` clean; design check reports nothing in the changed files.
- E2E (local API with `TESTING_DEMO_ENVIRONMENT=true`): new `archive-demonstration.spec.ts`, 4 passed (both themes: Settings → Demonstration Mode, archive a site, stages, Simulated label and size, reactivate, restore job, reset; file job by rule with sizes, history and total; non-administrator refused). With `auto-approval.spec.ts` and `administration.spec.ts`: 12 passed.
- Restarted my own local API (started earlier by my scratchpad script) to load the new code.
- Docs: acceptance checklist section 25, feature register row 42, documentation backlog.
- No Azure, Microsoft 365, permission or production change; no migration; `M365_ARCHIVE_ENABLED` and `BLOB_ARCHIVE_ACCOUNTS` not set.

### 2026-12-24 · Governance Reports: designs approved; Phase 1 (data and refresh) implemented locally

**Prompt:**
- The product owner approved the Workspace and Guest User Governance designs.
- They asked for the phased implementation on `feature/governance-reports`, keeping every agreed requirement, and for a timeline.
- They asked to be asked before migrations reach UAT, with AuditLog.Read.All deferred and Production untouched.
- They asked for the development log, acceptance tests and documentation backlog to be updated.

**Actions:**
- Timeline given: about 6–7 working days across five phases. Then stop for confirmation before applying 0026–0028 to UAT.
- Phase 1 code as under Decisions. New tests:
  - `tests/test_reports_refresh.py`: 25 tests.
  - `tests/test_reports_pg.py`: Postgres parity, two tenants. It runs only with `REPORTS_PG_URL`.
- Local throw-away database `renorys_reports_check` on the `polaris-bench` container (port 5433). Migrated 0001 → 0028 there for the parity test. This is not UAT or Production.
- New `docs/reports/governance-reports-acceptance-tests.md`, with separate columns for automated (local) and signed-in UAT results.
- Documentation backlog: Phase 1 notes added.
- Not done (by instruction): no UAT migration, deployment, push, merge, Graph permission or Production change. The demonstration branch is unchanged.

**Tests:**
- Full back-end suite: 1706 passed, 38 skipped. This includes the 25 new refresh tests.
- Postgres parity on the local throw-away database: passed.
- These are automated local results only. Signed-in UAT validation waits for the UAT migration.
- Phase 1 committed locally on `feature/governance-reports`; not pushed.

### 2026-12-24 · Migrations approved for UAT after the demonstrations; implementation prepared

**Prompt:**
- 0026–0028 approved for CloudAventa UAT after the customer demonstrations, on conditions: a fresh UAT-only dump, Production and shared Neon untouched, rollback kept, refresh off by default, no `AuditLog.Read.All`.
- Confirm Unique Permissions reporting distinguishes complete, capped, failed and unscanned results.
- Record orphaned scan records for housekeeping.
- Verify the 403 test separately.
- Prepare the implementation. Don't apply anything now; Production needs separate approval.
- The demonstrations focus on Workspace Governance, Guest User Governance and Archive & Restore. The Migration module stays as it is.

**Actions:**
- **Scan states:**
  - Read `permission_inventory_service._completeness` and `components/workspace/unique-permissions.tsx`: the existing page already shows Complete, Partial (capped), Scanning, Last scan failed and Not scanned.
  - Added `permission_scan_state` and `unique_detailed` to the draft 0028 (scratchpad).
  - Workspace mock-up: scan results chart with drill-down, a "Permission scan" column, the state in the details panel. Design canvas `UxoatJMHgYzwXBoSEyPJDL` updated (private).
  - That update went on top of a newer version (`1798099228-191a`) that I hadn't made; only `Main.dc.html` was replaced.
  - Screenshots W11–W13 added and the others re-rendered.
- **403 verification:**
  - Created a throwaway database `renorys_403check` in the local `polaris-bench` container and migrated it to head (0027).
  - Re-created the local `renorys-uatcopy` container from the 23 Dec UAT dump.
  - Single-session requests: 403 NOT_ASSIGNED on the UAT copy (entitlements enforced, unassigned test user); 200 for all five sorts and 422 for `size` on the fresh database.
  - The test's 500 on a fresh database is the engine being reused across event loops (test-harness limit).
  - Suites `test_entitlements`, `test_rbac`, `test_denial_audit`, `test_licence_seats` and `test_inventory_sort`: 118 passed, 1 skipped.
  - Both throwaway databases and the container were removed afterwards.
- **Docs:** `docs/database-housekeeping-backlog.md` (HK-1), `governance-reports-implementation-readiness.md` (runbook, plan, 403 note), migration-safety §14, screenshot index, documentation backlog, this log.
- **Branch:** `feature/governance-reports` created locally with Alembic revision `0028_governance_reports.py`. Not pushed, not applied.
- **Not changed:** the UAT database (still `0025`), UAT deployment, settings, permissions, Production, the demonstration release, the Migration module.

### 2026-12-24 · Migrations 0026–0028: details, growth, backup and validation on a UAT copy; mock-up screenshots

**Prompt:**
- Explain what 0026 and 0027 introduce, why they were deferred and their impact.
- Explain scan-detail storage, refresh, retention and growth at 15k–30k workspaces.
- Confirm the backup and recovery don't affect Production.
- Validate the sequence on an isolated copy of UAT.
- Keep refresh disabled and `AuditLog.Read.All` deferred. Don't apply the migrations.
- Follow-up: screenshots of both dashboards, including the drill-down panels.

**Actions:**
- **Read UAT only:** the `database-url` secret of `ca-renorys-uat-api` (not printed; checked to contain `/renorys_uat`). No Production setting read.
- **UAT backup (read-only):** `pg_dump -Fc` of `renorys_uat` with a `postgres:18` container. Saved to `C:\Users\renjp\RENORYS-UAT-backups\uat-20261223\` (outside Git): `renorys_uat-20261223-pre-0026-0028.dump`, `alembic.txt` (`0025`) and `pre-row-estimates.txt`.
- **Isolated copy:**
  - New local container `renorys-uatcopy` (`postgres:18`, port 5434), database `renorys_uat_copy` restored from the dump.
  - Ran 0026 → 0027 → 0028 and back, using a scratch Alembic tree with the draft 0028.
  - The first two attempts failed before validating anything: the draft 0028 ran as one multi-statement string, which asyncpg rejects, and the script had a path bug. Fixed by splitting the statements; the copy was re-restored before each rerun.
  - App Postgres tests: 27 of 28 passed. The one failure was environmental (UAT role data → 403); the same test passes against its usual test store.
  - Growth probe on a temporary tenant, removed afterwards.
- **Mock-ups:**
  - Tables converted to ARIA `div` tables in both boards. Design canvas `UxoatJMHgYzwXBoSEyPJDL` updated (private to the owner).
  - 19 screenshots rendered locally with Playwright and the canvas runtime, saved to `docs/reports/governance-reports-mockups/`.
- **Docs:** `governance-reports-migration-safety.md` §10–13 and the backup decision, documentation backlog, this log.
- **Not changed:** the UAT database (still `0025`), UAT deployment, settings, permissions (no `AuditLog.Read.All`), Production, application code.

### 2026-12-23 · Governance Reports: architecture approved; migration safety confirmed on a throwaway database

**Prompt:**
- architecture and refresh approved, subject to mock-up visual approval;
- keep all agreed fields, charts, filters, exports and drill-down;
- incremental sign-in refresh must handle delays, failures, retries and pagination;
- separate pending invitations, unavailable data and confirmed inactivity;
- all charts and statistics from one dataset, following the same filters;
- Phase 1 migration approved in principle, subject to safety, rollback, isolation and performance;
- refresh off by default; no `AuditLog.Read.All` yet;
- preserve the demonstration release; UAT only after migration approval; production untouched.

**Actions:**
- **Migration test (local only):**
  - throwaway database `renorys_report_bench` in the local `polaris-bench` container;
  - alembic 0001–0027 applied, then the proposed 0028 SQL (scratchpad);
  - upgrade, idempotent rerun, downgrade, re-upgrade;
  - tenant isolation and one-refresh-per-tenant checks;
  - query timings at 15k and 30k workspaces.
  - The database was dropped afterwards. Results are in `docs/reports/governance-reports-migration-safety.md`.
- **Mock-ups:** both artboards of the Design canvas `UxoatJMHgYzwXBoSEyPJDL` updated (private to the owner).
- **Docs:** migration-safety report, specification Part 7 addendum B, proposal §11, documentation backlog, this log.
- **Not changed:** application code, migrations in the repository, UAT database, settings, permissions (no `AuditLog.Read.All` request), UAT deployment, production.

### 2026-12-23 · Governance Reports: refinements, sign-in validation, mock-ups updated

**Prompt:**
- configurable schedule (02:00 default);
- no concurrent refreshes; per-tenant manual limit;
- last successful refresh shown for locked workspaces;
- Entra-only guests for reporting only;
- export of filtered and complete results;
- 12 months of counts and compliance percentages;
- database-only reporting;
- the guest report works without `AuditLog.Read.All` or the licence;
- validate sign-in accuracy, timestamps and delta support.

No new permissions and no implementation before the mock-ups are approved. CloudAventa UAT only; no production changes.

**Actions:**
- **Read-only Graph checks** in the CloudAventa tenant with the operator's delegated Azure CLI access. No application permission granted or changed; output kept to counts, no guest names:
  - guests with `signInActivity`;
  - the sign-in logs for the two guests with data;
  - `/users/delta` with and without `signInActivity`, in v1.0 and beta;
  - filtering on `lastSuccessfulSignInDateTime`.
  - Results are in specification Part 7, addendum A.
- **Mock-ups:** updated both artboards of the Design canvas `UxoatJMHgYzwXBoSEyPJDL` (private to the owner); boards resized to 2400 px tall.
- **Docs:** specification Part 7 addendum A, proposal §10, documentation backlog, this log.
- **Not changed:** code, settings, permissions, database, UAT deployment, production.

### 2026-12-23 · Governance Reports: design decisions, Microsoft requirements, clickable mock-ups

**Prompt:** two instructions.
1. Proceed with the design decisions (reports menu with two tabs, separate permissions, fields, Entra-only guests, last sign-in with a 120-day threshold, 02:00 refresh, performance, locked workspaces, columns, search, filters, sorting, CSV and Excel, 12-month counts, clickable mock-ups). No enforcement rules, Graph permissions or migrations without approval. Update the specification, development log and documentation backlog.
2. Add visual dashboards to the mock-ups: donut charts, bar charts, trends, clickable tiles and segments, counts, percentages, legends, refresh time, both themes, one pre-computed dataset, no Graph calls.

**Actions:**
- **Confirmed Microsoft's requirements for last sign-in** from Microsoft Learn: `AuditLog.Read.All` plus `User.Read.All`, Entra ID P1/P2, data from 1 Dec 2023 with no backfill, up to 24 h lag, 500 per page. The earlier read-only check found `AuditLog.Read.All` not granted. **No consent was requested; no permission changed.**
- **Mock-ups:** created a Design canvas artifact (private to the owner) with two interactive artboards, `Main.dc.html` (Workspace Governance) and `Guests.dc.html` (Guest User Governance). Illustrative data.
- **Docs:**
  - specification Part 7;
  - `docs/reports/governance-reports-proposal.md` §9 (decisions);
  - documentation backlog (Governance Reports, planned);
  - this log.
- **Not changed:** code, settings, permissions, database, UAT, production.

### 2026-12-23 · Workspace and Guest User Governance Reports: findings and proposed design (review only)

**Prompt:** review the previously agreed Workspace Governance Report and Guest User Governance Report requirements, covering:
- existing reporting: dashboards, records, background refresh and exports;
- non-RENORYS Entra guests, for reporting only;
- the agreed performance requirements to keep;
- reusable parts, gaps, permissions and phases;
- a proposed UI design for review before any implementation.

The demonstration release must not be destabilised.

**Actions:**
- **Searched:**
  - this log, the documentation backlog, the specification and earlier requirement messages. No requirement exists under these two names.
  - The nearest agreed requirements: spec §13–14, the 19 Dec §21 and corrections §4, and the 22 Nov Phase 11 performance rules.
- **Code read:**
  - workspace oversight, owner validity, locks, lifecycle pass, page cache, group snapshots, guest lifecycle, directory sync, guest directory provider;
  - exports (`administration.py`, `office_export.py`), RBAC report permissions, migrations 0001–0027, `function_app.py` timers.
- **Read-only Graph check:** the RENORYS app registration's granted Microsoft Graph application permissions. `AuditLog.Read.All` (guest last sign-in) is not held; everything else the proposal needs is.
- **Written:** `docs/reports/governance-reports-proposal.md` (findings, gaps, permissions, data and refresh design, wireframes, phases, seven decisions for the product owner).
- **Not changed:** code, settings, permissions, database, UAT, production.

### 2026-12-23 · Display names in the nominee approval message (UAT)

**Prompt:** screenshot of the new approval email. "Can we have this as display name than with email ids."

**Actions:**
- **Code:** `27c8184`, as under Decisions.
- **Tests:** `test_approval_wording.py` updated (no "@" in the message); full API suite 1681 passed, 37 skipped.
- **Deployed to UAT** with `deploy-uat-image.sh`: API `--0000064` (`/health` 200), web `--0000059`.
- **Not changed:** production, settings, approval rules.

### 2026-12-23 · Where UAT-created sites live, and whether Production shows them (question, read-only)

**Read:**
- `deploy/uat/deploy-uat.sh`: UAT uses the separate `renorys_uat` database on the same Neon server, production's tenant id and Graph credentials, and `GRAPH_ENABLED=true`.
- `inventory_service` docstring: the scope is registered workspaces only, and RENORYS never lists the tenant's sites.
- `tenant_sync` docstring: it checks only the workspaces that RENORYS itself lists.

**Answer:**
- UAT creates real SharePoint sites, Teams and Microsoft 365 groups in the same CloudAventa tenant.
- UAT's records of them are only in the UAT database.
- Production RENORYS doesn't list them unless an administrator registers one there.
- Members still see them in Teams and SharePoint.

**Not changed:** code, settings, production.

### 2026-12-23 · Approval message unclear when the requester nominated themselves (UAT)

**Prompt** (screenshot of the bell notification): CloudAventa requested GA-ProjectHorizon-CONF, named themselves Primary and Jon Smith Secondary. The message should say plainly that "you requested this and nominated yourself as Primary …".

**Actions:**
- **Code:** wording change as under Decisions (`715edfe`).
- **Tests:**
  - updated the expectations in `test_approval_wording.py`;
  - `test_workflow_emails.py` now picks the "approved" email without matching the new "once both Business Owners have approved" sentence;
  - full API suite: 1681 passed, 37 skipped.
- **Deployed to UAT** with `deploy/uat/deploy-uat-image.sh` (image only; no setting or secret changed). API is at `ca-renorys-uat-api--0000063` (`/health` 200), web at `--0000058`.
- **Not changed:** production, settings, permissions, approval rules, Microsoft 365. No migration was run.
- **Not yet done:** signed-in UAT check by the product owner. Notifications already sent keep their old wording; only new requests use the new text.

### 2026-12-23 · UAT "the whole UI refreshes" when going back to the window (question, investigation)

Prompt: while demonstrating on UAT, clicking back into the window sometimes refreshes the whole UI.

- **Code read:**
  - the return-to-window re-read (`useOnWorkspacesRefreshed`, `REVISIT_RELOAD_MS` 30 s) and the notification bell's focus re-read;
  - `auth-provider.tsx`: `acquireTokenRedirect` when Microsoft refuses a silent renewal; `redirectUri` is the site root;
  - `notification-bell.tsx`: a notification that opens a page other than a workspace loads that page in full;
  - in-app navigation: no URL change and no web-server request.
- **Local test** (temporary Playwright spec against the local API and Next dev, deleted afterwards): after 31 s away, a focus and visibility event led to:
  - 0 page loads;
  - the page structure kept (8 of 8 nodes);
  - no loading skeletons;
  - five background reads (notifications, workspace counts and lists).
  - So the return-to-window re-read is not the cause.
- **Entra sign-in logs** (read-only Graph `auditLogs/signIns`, for the app registration the UAT front end uses), last 3 days:
  - 21 interactive sign-ins to "Polaris Workspace API", some in bursts (four within 14 s at 15:57 today);
  - 138 silent renewals: 137 succeeded, 1 failed with 70008 (refresh token expired after inactivity).
  - An interactive sign-in to the API is either a hidden background renewal or the full-page sign-in redirect; the log does not say which.
- **Answer given:** the likely cause is the Microsoft sign-in redirect, or a notification click; the window re-read is not it. Possible fix proposed for approval: a "Continue" prompt in place of the automatic redirect, and returning to the same page afterwards. Demo-day work-around: sign out and back in shortly before a demo; don't open notifications mid-demo.
- **Not changed:** code, Azure, Microsoft 365, settings, production.

### 2026-12-23 · Configuring the "site reactivated" email (question, read-only)

Prompt: Production's restore email ("<workspace> is back") is plain. Can it be configured like UAT's branded "Workspace created" email?

- **Read:**
  - `app/domain/notifications.py` (`_words`: the restore wording);
  - `app/services/restore_service.py` (`_notify` → `notification_service.notify`, which renders through `email_template_service.for_notification`);
  - `email_template_service.CATALOGUE`, where the "Archive" family is editable: Archived site restored, Site restore taking longer than expected, Site restore failed.
- **Answer:** in the UAT build, these emails take the brand header, colour and button and can be edited in Customer Branding → email templates. Production runs an older build without the template system, so its restore email can't be configured until a production release. Simulated restores in Demonstration Mode send no email.
- **Not changed:** code, settings, production.

### 2026-12-23 · If the UAT code went to Production: archive and migrations (question, read-only)

Prompt: would archive and migrations still work if everything in UAT were deployed to Production?

- **Read:**
  - the mode defaults (`archive_mode_service`, `migration_mode_service`, `blob_archive_mode_service`: Live wherever the feature is set up; Demonstration Mode only with `TESTING_DEMO_ENVIRONMENT=true`);
  - the earlier log entries: Production's database at `0025`, the same level UAT runs this code on (UAT has neither `0026` nor `0027`);
  - the branch distance from `master`: 182 commits;
  - the `RENORYS_LICENCE_MODE` default (development).
- **Answered** with the conditions: deploy with `infra/deploy.sh` (it now keeps the hand-set settings); Migration and Archive entitlements for the people who use them; no Service Administrator switching a mode to Disabled; a post-deploy check.
- **Advised** against a full production release before the demonstrations.
- **Not changed:** code, settings, production.

### 2026-12-23 · Keep the live Blob Archive and Archive & Restore whatever UAT work follows

Prompt: "whatever we do in the UAT development I do not want to lose this feature in the Prod that I currently have."

- **Checked:**
  - `deploy/uat/deploy-uat-image.sh` updates only the UAT apps' images.
  - `services/api/infra/deploy.sh` (the production deployment) deploys `main.bicep`, whose `appSettings` list replaces all the app's settings. Neither `BLOB_ARCHIVE_ACCOUNTS` nor `M365_ARCHIVE_ENABLED` is in it, so the next production deployment would have removed both.
  - The mode defaults keep live behaviour (tests `test_blob_demonstration.py`, the archive and migration demonstration tests).
- **Code** as under Decisions: `main.bicep`, `deploy.sh`, new `keep_settings.py`.
- **Tests:** `az bicep build` succeeds. `keep_settings.py` was run against made-up settings: it kept `BLOB_ARCHIVE_ACCOUNTS` and `M365_ARCHIVE_ENABLED` and recognised the template's 22 settings.
- **Docs:** "Protecting the live features" in `docs/DEMONSTRATION-ACCEPTANCE-CHECKLIST.md`.
- **Not changed:** Production (no deployment, no setting), UAT.

### 2026-12-23 · PRODUCTION: BLOB_ARCHIVE_ACCOUNTS set on the live API (approved)

Prompt: "approved". The product owner approved setting `BLOB_ARCHIVE_ACCOUNTS=polmigdstqhcnxibi` on the live production API (`func-polapi-perrm346wmhua`), with no other production change.

- **Read first (no settings read):** the resource type (`Microsoft.Web/sites`, Functions on Container Apps), its host and state (Running); health 200 before the change.
- **Changed:** `az functionapp config appsettings set … --settings BLOB_ARCHIVE_ACCOUNTS=polmigdstqhcnxibi -o none`, so no setting values were printed. This is the only production change.
- **Checked after the restart:**
  - Health 200 with `databaseReady`, `graphConfigured`, `migrationEngineConfigured` and `m365ArchiveConfigured` all true, as before. The live Microsoft 365 Archive and the migration engine are unaffected.
  - Only that one setting was read back: `BLOB_ARCHIVE_ACCOUNTS=polmigdstqhcnxibi`.
  - `/api/v1/blob-archive/config` answers 401 without sign-in, as expected.
- **Effect:** Blob Archive on the live service may archive only to `polmigdstqhcnxibi`, in the default container `sharepoint-archive`. No permission, code, Azure resource or other setting changed.
- **Undo:** remove the setting; Blob Archive then refuses again, and archived files stay in storage.
- **Not verified by me:** an archive signed in on the live service (the product owner is testing it).
- **Open caveat (unchanged):** an Archive & Restore administrator can still name another container in that account; the code checks the account, not the container.

### 2026-12-23 · What the BLOB_ARCHIVE_ACCOUNTS setting does (question)

Prompt: the product owner asked what setting `BLOB_ARCHIVE_ACCOUNTS=polmigdstqhcnxibi` on the live API would do. Explained from `blob_archive_service.start` and `config`. **Not approved, not applied**; nothing changed.

### 2026-12-23 · Live Blob Archive refuses: no approved storage account (question, read-only)

Prompt: on the live service, archiving to blob answered "No archive storage accounts are approved (BLOB_ARCHIVE_ACCOUNTS)".

- Cause, from the code and earlier entries: `e9c0b62` (4 Dec, security fix B5) made Blob Archive fail closed when `BLOB_ARCHIVE_ACCOUNTS` is empty. Before it, an empty list allowed any account, which is why it worked earlier. The live API has no `BLOB_ARCHIVE_ACCOUNTS` (checked by setting name only on 4 and 23 Dec; not read again now).
- Fix proposed, **not applied** (a production setting change needs explicit approval): set `BLOB_ARCHIVE_ACCOUNTS=polmigdstqhcnxibi` on the live API, keeping the default container `sharepoint-archive`. Alternative for demonstrations: Blob Archive Demonstration Mode on UAT.
- No code, setting, deployment or production change.

### 2026-12-23 · Blob Archive form: choosing the path (question, read-only)

Prompt: on the live service, the product owner couldn't start "Archive to blob". Their screenshot showed the path picker open on Documents > Confidential Documents.

- Read `components/shared/blob-archive.tsx`. "Archive to blob" is enabled only once a library and a path are chosen (`ready`). The "Finance/2023" in the path field is the grey example text (placeholder), not a value. A path is set by clicking "Use this folder" in the picker, clicking a file, or typing the path.
- Answered with the steps. No code, setting, deployment or production change; production settings not read.

### 2026-12-23 · Final demonstration preparation (documentation and read-only checks)

Prompt:
- Treat failing guest invitation email delivery as a suspected Microsoft issue (it also fails from Microsoft's admin centre). Keep all guest functionality and record it as an external dependency.
- Keep all live functionality and the new UAT Demonstration Modes; the product owner will complete signed-in UAT.
- Prepare the demonstration dataset from existing workspaces, accounts and documents.
- Recommend how to keep UAT responsive on demonstration days.
- Keep the live Archive & Restore, Syntex, the API and the migration engine; defer shutdown and cost work.
- After UAT acceptance: stable release, versions and rollback, final checklist, log and backlog.
- No new features; Production untouched.

- **No code change; no deployment.**
- **Guest invitations:**
  - Confirmed from the code and the 20 December entries that User.Invite.All is granted in UAT. Graph accepts the invitation and creates the account; only Microsoft's email delivery fails.
  - Corrected the demonstration checklist, which wrongly said invitations were not sent.
  - Recorded the email as an outstanding external dependency, with Copy invitation link as the workaround, in `docs/DEMONSTRATION-ACCEPTANCE-CHECKLIST.md` and the main acceptance checklist.
  - No permission, workflow or lifecycle setting changed.
- **UAT read-only inventory**, run inside the UAT API container (`az containerapp exec`; SELECT-only SQL and Graph GETs; nothing written apart from the temporary script files in the container's `/tmp`):
  - 13 active governed workspaces; file archiving is on for most.
  - 2 governed guests, 7 completed access requests, no open approvals and no open review cycle.
  - IT-ProjectAlpha-INT is the only workspace site with documents: 6 files in Finance, Meeting Records and Confidential Documents.
  - The first upload attempt lost a chunk while UAT was scaling up and the exec then hung; I stopped my own task and re-uploaded with retries, checked by MD5.
- **UAT scale settings read:** both apps have min 0, max 1, 0.5 vCPU and 1 GiB. `deploy-uat-image.sh` changes only the image.
- **Demonstration dataset:** mapped to existing items in the demonstration checklist, with four steps made live on the day (approval, access request, review; renewal only with agreement). Nothing was created in UAT or the tenant.
- **Recommendation written:** keep one replica per UAT app on demonstration days only (`--min-replicas 1`, then back to 0), about £0.60–1 a day. **Not applied**; it needs approval per day.
- **Docs:** `docs/DEMONSTRATION-ACCEPTANCE-CHECKLIST.md`, `docs/RENSPACE-V1-ACCEPTANCE-CHECKLIST.md`, `docs/documentation-backlog.md`.
- **Waiting for UAT acceptance:** the stable release tag, recorded versions and final checklist.
- **Not changed:** Production, live Archive & Restore, Syntex, the API, the migration engine, UAT settings and modes, and permissions.

### 2026-12-23 · Demonstration readiness and stabilisation: Blob Archive Demonstration Mode, consolidated checklist

Prompt: complete Blob Archive & Restore Demonstration Mode and keep the Microsoft 365 Archive and Migration Demonstration Modes. No infrastructure optimisation, suspension, architectural changes or unrelated features before the demonstrations. Keep the API and migration engine available. Prepare a consolidated end-to-end demonstration checklist; identify cold starts, intermittent failures, unfinished functionality and dependencies; set up a stable release with a rollback point and a demonstration dataset once UAT is accepted. Readiness only on signed-in UAT validation. Production untouched.
Two further messages during the work:
- Hide the Microsoft 365 Archive Demonstration Mode banner and its storage total.
- The product owner successfully tested the live Microsoft 365 Archive & Restore on `renorys.renit.co.uk`. Keep it, the Syntex billing link and the supporting infrastructure unchanged, defer suspension and cost optimisation, and record the validation.

- **Code** as under Decisions.
  - Back end: new `app/services/blob_archive_mode_service.py`, `app/services/blob_demo.py`; `app/services/blob_archive_service.py` (Disabled message; `simulated` and `disabled` in config); `app/api/routes/blob_archive.py`, `governance.py`, `health.py`; `app/api/schemas.py`.
  - Front end: `lib/api/blob-archive.ts`, `lib/api/governance.ts`, `lib/api/types.ts`; `components/shared/blob-archive.tsx`; `components/shared/governance/settings-page.tsx`; both themes' `archive-restore-page.tsx` (banner removed).
- **Tests:**
  - New `tests/test_blob_demonstration.py`: 4 passed. Full backend suite: 1,681 passed, 37 skipped. `tsc` clean.
  - New `e2e/tests/blob-demonstration.spec.ts` (local API with `TESTING_DEMO_ENVIRONMENT=true`): 2 passed (both themes: Settings → Demonstration Mode; archive a folder through the form, Simulated job and files, rehydrate with the permissions hold, no real history, reset).
  - `archive-demonstration.spec.ts` updated: no banner is expected and the totals check is removed. Re-run with `migration-demonstration.spec.ts`: 4 passed (archive and reactivate, both themes; migration, both themes). The file-archive job test failed again on the same local data (file archiving off for the local test workspace; code not changed here); the last test did not run after it.
  - Restarted my own local API on the new code.
- **UAT read-only timing (no sign-in):** web cold start 21.2 s, then 0.1 s; API 0.4–0.6 s (already awake).
- **UAT deploy:** `1ac2a8f` via `deploy/uat/deploy-uat-image.sh` → API `ca-renorys-uat-api--0000062`, web `ca-renorys-uat-web--0000057` (previous: `bb57e7a`, `--0000061` / `--0000056`, the rollback point). Read-only check: `/health` reports `blobArchiveMode: live` (UAT's default, unchanged; with no approved accounts it still fails closed), `migrationMode: disabled`, `m365ArchiveMode: demo`; the new `/governance/blob-archive-mode` route answers 401 without sign-in; web 200 (21.7 s cold start). No settings changed; production untouched. Not tested signed in on UAT.
- **Docs:**
  - New `docs/DEMONSTRATION-ACCEPTANCE-CHECKLIST.md`: every capability, local evidence apart from a signed-in UAT column; warm-up; cold starts, intermittent failures, unavailable functions, dependencies; freeze and rollback; dataset.
  - Acceptance checklist: §25 updated for the banner; new §29 Blob Archive Demonstration Mode; new §30 records the product owner's live Microsoft 365 Archive & Restore validation.
  - Feature register row 45; documentation backlog.
- **Not changed:**
  - The live Microsoft 365 Archive & Restore implementation, the Syntex billing link and `polaris-spmt-poc` (SPMT clean-up deferred until after the demonstrations).
  - The API and migration engine (always-ready kept); environment suspension deferred.
  - Production, permissions, storage, `BLOB_ARCHIVE_ACCOUNTS`, `M365_ARCHIVE_ENABLED`; no database migration.
- **Not done yet:** the stable release tag and the demonstration dataset wait for UAT acceptance. Nothing in this entry was validated signed in on UAT.

### 2026-12-23 · Migration Demonstration Mode (UAT only); budgets; SPMT and Blob checks; Start/Suspend investigation

Prompt: build Migration Demonstration Mode (Azure File Share and SharePoint), then Blob Archive & Restore Demonstration Mode, reusing the archive pattern in Service Administration settings. Confirm Blob test isolation on `polmigdstqhcnxibi` before any real testing. Keep the migration engine always-ready. Create the agreed budgets and alerts. Complete the SPMT dependency and recovery checks and get confirmation before deleting. Investigate a Start/Suspend Environment mechanism (report only). UAT only; production untouched; no new recurring cost.

- **Code (Migration Demonstration Mode)** as under Decisions.
  - Back end: new `app/services/migration_mode_service.py`, `app/services/migration_demo.py`; `app/api/routes/migrations.py`, `governance.py`, `health.py`; `app/api/schemas.py`.
  - Front end: new `components/shared/migration-demonstration.tsx`; `lib/api/types.ts`, `lib/api/governance.ts`; `components/shared/governance/settings-page.tsx`; both themes' `new-migration-page.tsx` and `migration-history-page.tsx`.
- **Tests:**
  - New `tests/test_migration_demonstration.py`: 15 passed (modes and who may change them, production refusal, stages for each outcome, approval, cancellation, separate history, simulated audit, reset).
  - Full backend suite: 1,677 passed, 37 skipped.
  - `tsc` clean.
  - New `e2e/tests/migration-demonstration.spec.ts` (local API with `TESTING_DEMO_ENVIRONMENT=true`): 2 passed (both themes: Settings → Demonstration Mode, SharePoint migration from the form to Succeeded with the Simulated badge, file-share migration to AwaitingApproval, real history untouched, reset). `archive-demonstration.spec.ts` re-run after the settings refactor: both themes' Settings → archive and reactivate tests passed. The file-archive job test failed on local data ("File archiving is turned off for this workspace" for the first workspace Eleanor owns locally); that code path is not changed here; the last test did not run after it.
  - Restarted my own local API on the new code.
- **Azure budgets (created, as agreed; monitoring only, no cost):** `Microsoft.Consumption/budgets`, monthly, alerts at 50%, 80% and 100% actual and 100% forecast to the subscription Owner contact role.
  - `renorys-subscription` (subscription) £110; `renorys-migration` (`rg-polaris-migration`) £30; `renorys-uat` (the two UAT container apps) £30; `renorys-production-api` (the production API, monitoring only) £55.
  - £110 and £30 replace the earlier £90 and £10 because the always-ready migration engine is kept (R2 withdrawn).
  - Resource filters use lowercase resource IDs, as billed.
- **Migration engine always-ready:** unchanged.
- **SPMT resource group `polaris-spmt-poc` (read-only checks):** no locks, peerings, snapshots or code references; no VM activity in 90 days. **It also holds `Syntex` (`Microsoft.Syntex/documentProcessors`), the Microsoft 365 pay-as-you-go billing link used by Microsoft 365 Archive**, so the resource group must not be deleted as a whole. The API app registration holds VM Contributor and Network Contributor on the group. Nothing deleted; awaiting confirmation.
- **Blob isolation (read-only checks on `polmigdstqhcnxibi`):** shared keys disabled, no public access, TLS 1.2. The API app registration has Storage Blob Data Contributor at account scope; the migration identity has file-only roles. Containers `demo`, `finance`, `sharepoint-archive`. The code restricts the account but not the container. Production has no `BLOB_ARCHIVE_ACCOUNTS` (fails closed). Nothing created or changed; remedy awaiting approval.
- **UAT deploy:** `bb57e7a` via `deploy/uat/deploy-uat-image.sh` → API `ca-renorys-uat-api--0000061`, web `ca-renorys-uat-web--0000056`. Read-only check: `/health` reports `migrationMode: disabled` (the default until a Service Administrator chooses Demonstration Mode), the database is ready and the web app returns 200. No settings changed, no migration run, production untouched. Not tested signed in on UAT.
- **Start/Suspend Environment:** investigation only, written to `docs/reports/environment-start-suspend-2026-12.md`; nothing changed.
- **Not changed:** production, production settings, permissions, storage, `M365_ARCHIVE_ENABLED`, `BLOB_ARCHIVE_ACCOUNTS`; no database migration.

### 2026-12-23 · Archive, Restore and Migration demonstration readiness (read-only)

Prompt: recommend, for each capability (Microsoft 365 site and file Archive & Restore, Blob Archive & Restore, Azure File Share migration and restore, SharePoint migration), the most reliable and cost-effective way to demonstrate it: status, approach, development, activation and deactivation, idle and usage cost, effort. No production change and no new recurring cost without approval.

- **Read only:** code survey (a read-only helper agent, with its key claims checked directly: `build_blob_archive`, the migration status consumer start-up in `main.py`, and the 27 Sep root cause of the status queue's second reader).
- **Written:** `docs/reports/demonstration-readiness-2026-12.md`.
- **Correction to the cost review:** R2 (migration engine always-ready set to 0) is withdrawn for production. The always-ready instance was added because scale-to-zero stopped migrations that were running. A note is added at the top of `docs/reports/azure-cost-optimisation-2026-12.md`; the saving is now ≈ £41 a month (R1 only).
- **Not changed:** code, settings, Azure, Microsoft 365, permissions, production.

### 2026-12-23 · Workspace Sort menu (UAT only)

Prompt: build the agreed Sort menu with these options: newest first (the default), oldest first, Name A–Z and Z–A, and recently active if reliable. It uses the RENORYS registration date, adds no Graph calls, applies to My Workspaces and Manage Workspaces in both themes, and works server-side with paging, search and filters. Access Review navigation must be kept, and the choice remembered. Test and deploy to UAT only.

- **Code** as under Decisions.
  - Back end: `app/domain/inventory.py`, `app/store/inventory.py`, `app/services/inventory_service.py`, `app/api/routes/my_workspaces.py`, `app/api/deps.py`.
  - Front end: `lib/api/my-workspaces.ts`, `components/shared/my-workspaces/inventory.tsx`, `my-workspaces-panel.tsx`, both `manage-workspace-page.tsx`.
- **Tests:**
  - New `tests/test_inventory_sort.py`: every sort at page sizes 1–100, search and filters, foreign cursors, totals, the route, and Postgres against memory parity.
  - New `e2e/tests/workspace-sort.spec.ts`: the service order, both themes, default, persistence, and My/Manage shared.
- **Local environment:**
  - Started Docker Desktop and the existing `polaris-bench` container.
  - Migrated the local `polaris` and `renorys_e2e` databases (local only) to head (0027).
  - Restarted my local API on the new code.
- **Results:**
  - Sort tests 9/9, including Postgres parity.
  - Full backend suite 1,662 passed, 37 skipped.
  - `tsc` clean.
  - Sort e2e 3/3.
- **UAT deploy:** `bcc217c` via `deploy/uat/deploy-uat-image.sh` → API `ca-renorys-uat-api--0000060`, web `ca-renorys-uat-web--0000055`. No migration, no settings change, production untouched.
- **UAT check (read-only, inside the UAT API container, against the UAT database):**
  - For the workspace owner with the most workspaces (14), each of the five orders gives the same order in pages of 4 as in pages of 100.
  - Newest first starts IT-ServerPatch-INT, IT-AmherstProject-INT, FIN-LenovoProject-INT.
  - The first exec attempt failed because the app was scaled to zero; it was retried.
- **Not done:** signed-in UAT check in a browser (for the product owner).
- **First failures, then fixed** (all test-side):
  - Test setup: `replace_grants` needs `status`; a division row was needed for the foreign key; `asyncio.run` was called inside a loop; a hand-worked expectation was wrong.
  - The e2e expected JavaScript's name collation (Postgres ignores the hyphen) and paged three rows at a time over 196 local rows (it timed out).

### 2026-12-22 · Azure cost and utilisation review (read-only)

Prompt: about £120 was paid last month for Azure. Run a read-only investigation (costs by resource, service and meter; storage accounts, tiers, capacity; file shares; snapshots, versioning, soft delete, backup; migration infrastructure and idle cost; private endpoints and logging; background transactions; shared Dev/UAT/Production dependencies). Recommend the lowest-cost configuration that keeps every capability. No deletion, tier, data, permission or functionality change without approval; production untouched.

- **Azure, reads only** (subscription "Subscription Polaris"):
  - Cost Management query API: November by resource and meter, and Sep–Dec monthly. The first call returned 429; the retry worked.
  - Resource list; VM power state; disks; NICs; public IPs; Container Apps scale and size (metadata only); `func-polmig` Flex scale settings; `func-polapi` scale metadata only (no app settings).
  - Storage via Azure Resource Manager only, with no keys: blob, file, queue and table service properties, containers, shares (including deleted), lifecycle policies; Azure Monitor capacity and transaction metrics for 30 days.
  - Budgets list (none); Log Analytics workspace SKU, retention and cap.
- **Failed, with no effect:**
  - Python calls to `az rest` lost query strings at `&` (Windows batch quoting); replaced with direct REST calls using a short-lived CLI token held in memory, never printed or saved.
  - `az monitor log-analytics` hit the known local extension permission error; read through the REST API instead.
- **Changed:** nothing in Azure, Microsoft 365, permissions or production.
- **Findings** (full detail in `docs/reports/azure-cost-optimisation-2026-12.md`):
  - November £116.37.
  - SPMT proof of concept £41.29. It is obsolete since 22 Sep; one disk and one IP are orphaned.
  - Migration engine always-ready £19.60, plus ≈ £5 of queue polling.
  - Production API £45.52.
  - Stored data about 190 MB in total, ≈ £0.
  - No budgets.
  - Production shares the Container Apps environment, the registry, the app registration and the migration engine with UAT/test.
- **Recommended** (all awaiting approval):
  - R1: remove `polaris-spmt-poc`.
  - R2: always-ready 0 on `func-polmig` (a production dependency).
  - R3: budgets and alerts.
  - R4: log caps on non-production workspaces.
  - P1, production right-size: information only.
  - Estimated ≈ £140 → ≈ £75 a month (≈ £785 a year).
- **Documented:** the new report and this entry. Local commit only.

### 2026-12-22 · Question: in what order is the Manage workspace list shown? (no change)

Prompt: the Manage workspace list (screenshot) — what order are newly created workspaces listed in, and can newest be shown first or another order chosen?

- Read code only. The list (`InventoryRows` on the Manage workspace page, both themes) shows rows in the order the API returns: alphabetical by display name, case-insensitive, then site id (`services/api/app/store/inventory.py`, `order by lower(s.display_name), s.site_id`; the in-memory store does the same). It is loaded in pages, so any other order has to be done by the API, not by re-sorting the loaded page.
- Dates available for a "newest first" order: `discovered_at` (when RENORYS first saw the site) on every inventory site, and the workspace request/creation date for workspaces created through RENORYS. The site's own Microsoft 365 creation date is not stored.
- No code, settings, Azure or Microsoft 365 change. Options offered to the product owner; awaiting a choice.

### 2026-12-22 · Question: is Power Apps Premium needed for RENORYS? (no change)

**Actions (read-only):**
- Read the code: `providers/power_platform_admin.py`, `providers/agent_sources.py`, `services/power_platform_service.py`.
- Read the UAT API setting names and non-secret values: `COPILOT_STUDIO_ENVIRONMENTS` set to one environment; `POWER_PLATFORM_MACRO_REGION=europe-uk`.

**Findings:**
- RENORYS calls Power Platform only as its app registration: BAP admin API as a registered management app (create environments, DLP), and Dataverse for Copilot Studio agents. An application identity doesn't consume a Power Apps licence, so no RENORYS code path needs Power Apps Premium.
- The tenant's one Power Apps Premium licence (POWERAPPS_PER_USER, lifecycle date 2026-12-25) is assigned to the CloudAventa admin account.
- It may matter outside RENORYS: for a person building premium apps or agents in Power Platform, and for the tenant's Dataverse capacity, which new environments need. Neither was checked; the capacity page in the Power Platform admin centre shows it.
- No change made.

### 2026-12-22 · Question: the MCPP product is a licence in the Microsoft 365 tenant (no change)

**Actions (read-only, Microsoft Graph with the signed-in admin's CLI token):** read `subscribedSkus`, `directory/subscriptions` and users' assigned licences (SKU ids only).

**Tenant licences found:**
- Enabled: SPB (Microsoft 365 Business Premium, 1 seat, paid, lifecycle date 2027-01-15); MICROSOFT_365_COPILOT_FOR_BUSINESS (trial, 25 seats, 2 assigned, 2026-12-23); AGENT_365 (trial, 25, none assigned, 2026-12-25); POWERAPPS_PER_USER (1, 2026-12-25); Teams Exploratory (trial, 1); POWER_BI_STANDARD, FLOW_FREE and RIGHTSMANAGEMENT_ADHOC (free).
- Suspended: Business Standard (no Teams), SharePoint Standard and Business Essentials.

**Observations:**
- Graph doesn't give the commercial product name, so which SKU is the "MCPP Subscription (Frontier Accelerate for Marketplace)" can't be told from here.
- SPB is the only active suite giving the tenant SharePoint Online and Exchange Online. RENORYS UAT needs both (workspace sites; email from the notification mailbox, which holds no licence of its own).
- RENORYS signs in to Microsoft 365 as an application and doesn't need a user licence itself.
- No change made.

### 2026-12-22 · Question: is the "MCPP Subscription (Frontier Accelerate for Marketplace)" needed? (no change)

**Actions (read-only):** listed the Azure subscriptions visible to this sign-in (`az account list --all`): "Subscription Polaris" (enabled, pay-as-you-go, holds every RENORYS resource group: `rg-polaris-api`, `rg-polaris-migration`, `rg-polaris-governance` and others) and "Subscription 1" (disabled). No MCPP subscription is visible to this sign-in, and no RENORYS resource depends on one. Nothing was changed.

### 2026-12-22 · Email action button refinement (UAT only)

**Prompt:** refine the notification email buttons:
- compact (about 40–44 px), rounded and not underlined;
- in the Customer Branding colour with sufficient contrast, RENORYS default otherwise;
- the same in previews, test emails and notifications;
- working in Outlook for Windows, new Outlook and Gmail, across all templates;
- no new setting; content, deep links and approvals preserved;
- UAT only.

**Actions:**
- `email_render.button_html` rewritten: VML for Outlook for Windows, fixed-height rounded link elsewhere. Contrast check moved into `email_render` and reused by `branding_service`.
- Tests:
  - `test_email_button.py` rewritten (6): both renderings for every action label, 42 px, brand colour, RENORYS default, navy text on a light colour, colour fallback, deep links in both, body and text unchanged.
  - Three email tests back to `>Label</a>`.
  - Full API suite: 1655 passed, 36 skipped.
- Browser rendering of a sample email: the button measures 42 px high and about 173 px wide for "Review & Approve".
- Outlook for Windows rendering not seen by me (no Outlook); it uses the VML rendering.
- Restarted my own local API to load the change; `branding-email-templates.spec.ts` 4 passed.
- Committed `dd28c41` (local, not pushed); deployed to UAT only: API `--0000059`, web `--0000054`, images `dd28c41`, minReplicas 0, maxReplicas 1, settings unchanged, `/health` 200, API 401 unauthenticated, web 200. Production untouched.

### 2026-12-22 · Recurring approval counter defect; email action buttons (UAT only)

**Prompts:**
1. A release-blocking recurring defect: LenovoProject was awaiting CloudAventa's Primary approval; the list read 1 but the Approvals tab read 0 and My Tasks 4. Establish the root cause on UAT, use one calculation, make Refresh update the badges, verify the scenarios in both themes and with multiple sessions, add regression tests, and keep local and UAT validation distinct.
2. The delivered approval email shows a small underlined link instead of a button. Make the button email-client-safe in all templates, in the brand colour; verify in delivered Outlook and Gmail; preserve deep links, custom content and Terms of Use.

**Actions:**
- UAT deployment of `7945dc6` (Archive Demonstration Mode) completed: API `--0000057`, web `--0000052`.
  - Smoke checks: images `7945dc6`, minReplicas 0, maxReplicas 1; `M365_ARCHIVE_ENABLED=false` and `TESTING_DEMO_ENVIRONMENT=true` unchanged; `/health` 200 with `m365ArchiveMode: disabled`; API 401 unauthenticated; web 200.
  - The mode was not changed in UAT.
- **Counter investigation:**
  - Read UAT API console logs and Log Analytics (UAT container app only; request route, timing and status, no user names).
  - Ran read-only diagnostics in the UAT API container (`az containerapp exec`), copied in pieces to `/tmp`. Nothing was saved.
  - Audit trail: submitted 14:41:05; Primary approved 14:51:13; Secondary approved 14:51:23; provisioned 14:52.
  - In-memory replay of the pending state: badge 1, My Tasks 5, list 1. Findings are in Decisions.
- **Code:**
  - `approvals-page.tsx`: badges re-read on open and on Refresh.
  - `access-reviews-page.tsx`: Refresh re-reads the badges.
  - `notification-bell.tsx`: baseline at module level.
  - `email_render.py`: table-cell button; colour fallback.
- **Tests:**
  - New `test_email_button.py` (4).
  - `test_refresh_and_counts.py`: rejection, override, and another person as Primary (7 in all).
  - Three email tests updated to the new button markup.
  - Full API suite: 1653 passed, 36 skipped.
  - `tsc` clean.
  - New E2E `approval-counters-sync.spec.ts`, both themes: another person's request then Refresh; the same person in another session then switching tabs; rejection then Refresh. With the fix set aside it fails exactly as on UAT (list 1, tab 0); with the fix it passes.
  - With `approval-rules`, `renspace` and `notification-links`: 29 passed.
  - All local (header sign-in, local API). **No signed-in UAT validation was done by me.**
- **Not done:** rendering in delivered Outlook and Gmail emails was not verified by me (no mailbox access); steps are in the report.
- Committed `fbae769` (local, not pushed) and deployed to UAT only: API `--0000058`, web `--0000053`, images `fbae769`, minReplicas 0, maxReplicas 1, settings unchanged, `/health` 200, API 401 unauthenticated, web 200. Production untouched.
- Diagnostic scripts left in the UAT API container's `/tmp` were removed by the new revision.

### 2026-12-21 · Email template recipient name fields backlogged (no build)

**Prompt:** product owner, from UAT of Email Templates: add recipient first name, last name and full display name fields to the email template enhancement backlog. They go in the subject and body, come from the directory (not the email address), handle missing names, and appear in preview and test email. Don't interrupt current regression testing or deployment.

**Actions:**
- Added the backlog item and proposed behaviour to `docs/design/customer-branding-email-templates-terms.md` (section 6.2.1), with gap 6.
- No code, UAT, production, permission or setting change. The UAT release `ecfc852` and its checks were already complete, so nothing was interrupted.

### 2026-12-21 · Notification gaps, editable answers, people picker, approvals, Testing/Demo automatic approval (UAT only)

**Prompts (product owner):**
1. Correct notification gaps 1–5; leave gap 6; UAT only.
2. Edit previous answers in conversational creation.
3. John Smith is missing from the picker; don't relax eligibility.
4. Findings on Business Owner and Guest Sponsor eligibility, before any more filters.
5. External guests must never be a site owner or guest sponsor.
6. The requester is the Primary by default, with Edit.
7. People differ between SharePoint and Teams creation; IT-MyUATTestDec-CONF was approved automatically; confirm the cause, correct it, preserve the request.
8. Keep automatic approval as a Testing and Demonstration setting, off by default, not in production.

**Investigation (UAT, read-only):**
- Read API logs and ran exec checks. 60 identical directory calls: 42 included John Smith and Cloud Aventa, 18 left out both.
- Request `req-4a881089dc92` was not changed; the cause is in Decisions.
- An exec that tried to list requests and audit entries printed nothing, and was not repeated.
- Read which Graph permissions the app holds. None was requested or changed.

**Code and docs:** as under Decisions; `docs/design/nominee-eligibility-findings.md`; documentation backlog.

**Tests:**
- Back end: 1591 passed, 36 skipped. Type check clean.
- Browser tests (local API with `TESTING_DEMO_ENVIRONMENT=true`): every file passed on the final code, some only on a rerun.
  - The PC went into standby repeatedly on battery during the first runs, and local responses were slow. The regression run gave 49 passed, 10 failed, 9 not run; each file with a failure was rerun.
  - Test faults corrected: the Classic start button had no test marker; `create-workspace` approved as the Secondary before the Primary; `my-workspaces` relied on a SharePoint site needing no approval.
  - `all-requests` failed once because the branding test leaves Tom Beckett as a Service Administrator in the local test database. That local assignment was removed and the file passed.

**Commit and deployment:**
- Committed `ecfc852` locally (not pushed).
- Deployed it to UAT with `deploy/uat/deploy-uat-image.sh ecfc852`: API revision `--0000051`, web `--0000047`.
- Set `TESTING_DEMO_ENVIRONMENT=true` on `ca-renorys-uat-api` only. This created revision `--0000052`: Healthy, 100% traffic.
- Smoke checks:
  - Image `ecfc852`; minReplicas 0; `ENVIRONMENT=development`; `NOTIFICATION_SENDER` still set.
  - `/health` 200; API calls without sign-in 401, the header identity included; web 200.
- Data, checked read-only with one exec:
  - 6 workspace requests: the 5 from the previous release, plus `req-4a881089dc92` (IT-MyUATTestDec-CONF), which is still Completed with its 2 audit entries.
  - 1 guest request.
  - No automatic approval value stored, so the setting is off.
- Production was not touched.

**Local only:** the browser tests added test data to the local database. The local API started for them was stopped.

### 2026-12-21 · Notification review against reference emails (read-only; gaps for product owner review)

**Prompt:** product owner: compare RENORYS notification events, tasks, links and the email template editor with five reference screenshots of an existing governance product; identify gaps; no new business rules and no implementation without approval; production untouched.

**Actions:**
- Read the notification, email template, approval, lifecycle and My Tasks code.
- Ran throwaway probes outside the repository, against in-memory test containers with a mock mailer. No email was sent.
- Read two non-secret UAT API settings (`APP_URL`, `NOTIFICATION_SENDER`); both are set.
- No product code, UAT, production, permission or data change. No signed-in UAT testing.

**Gaps confirmed (not fixed; awaiting approval):**
1. The Secondary Business Owner gets no email or bell notice when their approval opens: the earlier "names you as an owner" notice has the same dedupe key (`workspace_service._tell_owners_pending`, `notifications.for_request`).
2. The My Tasks Approvals tab is hidden from a nominee who owns no workspace, in two cases: a guest sponsor nomination, and a requester who named themselves Primary Business Owner (`renspace_service.summary`).
3. No notification when a workspace is created, or when creation fails; the last notice is "approved; provisioning has started".
4. Email links: only workspace and access approvals open Approvals. Guest approvals, renewals, owner replacement and completed requests open the home page; no link opens a specific item. Several bell notices without a workspace open nothing.
5. Email templates: no recipient name, guest, due date, role or workspace address field; several events share one template, so role-specific responsibilities can't be targeted.
6. The guest renewal notice says the account is disabled if not renewed even when the policy's `guestDisable` enforcement switch is off.

### 2026-12-21 · Email enabled in UAT; Terms of Use built; guest CSV template (UAT only)

**Prompt:** product owner, verbatim excerpts:
- enable email notifications in UAT using the existing `renorys-notifications` shared mailbox; the Exchange application access policy is verified, no permission changes;
- Terms of Use:
  - no retrospective acceptance;
  - Guest Sponsors accept the Guest User Terms during guest creation and sponsor nomination approvals;
  - acknowledgement on guest renewal;
  - keep the override and its audit;
  - retention pending;
  - keep the two HTML templates;
- proceed with the approved design; continue automated regression; manual UAT stays pending; production untouched.

Added mid-task: offer a Download CSV Template option next to the upload button.

**UAT configuration:**
- Set `NOTIFICATION_SENDER` on `ca-renorys-uat-api` only. This created revision `--0000049`: Healthy, 100% traffic, minReplicas 0, `/health` 200.
- Ran one exec check: the mailer is the Graph mailer and the sender is set.
- Sent one test email to the tenant administrator's mailbox. Graph accepted it, and it is audited as "sent test email".
- No permission, mailbox, policy or app registration was changed. Production was not touched.

**Code:** the Terms of Use backend, routes, tests, acceptance card, administration page and guest CSV template described under Decisions.
**Docs:** design document (status, section 5.3 decisions and as-built behaviour, API, section 9, section 11.2), documentation backlog, this log.

**Tests:**
- Backend: full suite 1560 passed, 36 skipped, including 19 new tests in `test_terms_of_use.py`.
- `tsc`: clean.
- E2E: new `terms-of-use.spec.ts`, 4 passed.
- E2E regression: administration, approval-rules, all-requests, my-requests, renspace-closure, renspace-governed-changes, guest-lifecycle and branding-email-templates, 51 passed.
  - In that run, the new spec's publishing test failed: it expected exactly one version row, and the local database held a version from the previous run.
  - The test now checks the newest version instead, and passed (4/4) on rerun.

**Local only:**
- Restarted the local API to load the new routes.
- The local E2E database holds the specs' test guest requests, their acceptances, and retired test versions of the Guest User Terms.

**Commit and deploy:**
- Committed `e9f3ea1` locally (not pushed).
- Deployed to UAT with `deploy/uat/deploy-uat-image.sh e9f3ea1` (ACR runs succeeded).
  - API revision `--0000050` and web revision `--0000046`, both Healthy at 100%, minReplicas 0.
  - `NOTIFICATION_SENDER` was kept.
- Smoke checks:
  - `/health` 200 and web 200.
  - The new Terms routes return 401 when not signed in.
- Read-only UAT data check (one exec script):
  - `chg-fde548996cab` is still Awaiting Approval, with the Secondary's approval kept.
  - 5 workspace requests, all Completed, and 1 guest request: unchanged.
  - No terms are published and there are no acceptances, so UAT approvals behave as before until a Service Administrator publishes terms.
- Production was not touched.

### 2026-12-20 · Exchange Mail.Send investigation; Customer Branding and Email Templates built; override decision recorded (UAT only)

**Prompt:** product owner, verbatim excerpts:
- complete email notification, Customer Branding, Email Templates and Terms of Use before consolidated UAT;
- do the read-only Exchange mail-sending permission investigation first and provide the UAT email configuration steps;
- resolve the remaining business rules before implementing Terms of Use;
- test after each phase;
- preserve UAT data;
- production untouched.

Also: Service Administrator override is permitted where the nominee has not accepted the Terms of Use, recorded in the existing audit log; acceptance is never recorded on their behalf.

**Read-only checks (no changes):**
- Entra: listed the app role assignments of the API service principal by display name.
- Exchange Online: connected with the existing Azure CLI sign-in (no new consent, no MFA bypass) and ran only read cmdlets:
  - `Get-ApplicationAccessPolicy`, `Get-ServicePrincipal`, `Get-ManagementRoleAssignment`, `Get-ManagementScope`;
  - `Get-Mailbox` (shared mailboxes), `Get-DistributionGroup`, `Get-DistributionGroupMember`;
  - `Test-ApplicationAccessPolicy` (twice).
- UAT API: listed setting names, and read the values of two non-secret commercial notification settings.
- UAT API: ran one read-only exec script counting notifications waiting for email (0).

**Code:**
- Backend: new `rich_text`, `email_render`, `branding_service` and `email_template_service`; administration routes; mailer and notification service changes; new backend tests.
- Front end: Customer Branding and Email Templates pages, rich-text editor, navigation and gating; new E2E spec `branding-email-templates.spec.ts`.
- Docs: design document (status, override decision, as-built fields, section 11), documentation backlog, this log.

**Tests:**
- Backend: full suite 1541 passed, 36 skipped (with the 11 new tests).
- `tsc`: clean.
- E2E: new spec 4 passed.
- E2E regression, all passing: administration and approval-rules (12), all-requests, my-requests, renspace-closure, renspace-governed-changes, guest-lifecycle.
  - One ownership-change test and one guest-lifecycle (classic) test failed once and passed on rerun. The failure screenshot showed the page still loading while the dev server compiled.
  - A first local run failed in setup because the local API had been restarted without `RENORYS_LICENSING_ADMINS`. The restart was corrected; this was not a code fault.
  - Two runs stalled while the machine slept; the stuck local Playwright processes were stopped.

**Local only:** restarted the local API; the local E2E database now has Tom Beckett as a Service Administrator, appointed by the spec.

**Deployed to UAT:**
- `deploy/uat/deploy-uat-image.sh 2635357` gave API `ca-renorys-uat-api--0000048` and web `ca-renorys-uat-web--0000045`.
- Smoke checks:
  - both Healthy at 100%, minReplicas 0;
  - `/health` 200, web 200;
  - the new branding and email-template routes return 401 unauthenticated;
  - `NOTIFICATION_SENDER` still absent, so email is still off.
- Read-only exec: the earlier "Awaiting Primary Approval" UAT request is unchanged, including the Secondary's earlier approval.

**Not done:** no Azure or Microsoft 365 configuration change, no email enabled, production untouched.

### 2026-12-20 · UI design approval recorded (docs only)

**Prompt:** the product owner approved the six UI designs; all applicable email templates are available by default and customisable one at a time; the two Terms of Use templates are retained; business rules and sequencing stay separate.
- Updated `docs/design/customer-branding-email-templates-terms.md` (status, section 6.1, section 10) and this log; committed locally.
- No code, deployment, Azure / Microsoft 365 or production change. The design canvas is unchanged.

### 2026-12-20 · Terms of Use decisions; UI designs; Policies/Activity/Settings tabs explained (docs only)

**Prompt:** latest UAT decisions: two Terms of Use templates with HTML and hyperlinks; retention to be clarified; explain the greyed-out Policies, Activity and Settings tabs without changing them; provide UI designs for branding, email template editor, branded email preview, terms editor and acceptance screen; update the design document and backlog.
- Read `components/workspace/manage-workspace-page.tsx`, `docs/reports/requirements-traceability.md` (WG-42) and earlier log entries to explain the three tabs. No change.
- Created a private design canvas (Claude artifact, owner-only) with six illustrative screens. Nothing shared.
- Updated `docs/design/customer-branding-email-templates-terms.md` and `docs/documentation-backlog.md`; this log.
- No code, no deployment, no Azure / Microsoft 365 change, no production access, no email change.

### 2026-12-20 · Consolidated UAT decisions: governance approval by template, sole-owner replacement, email investigation, branding/terms design (UAT only)

**Prompt:** "RENORYS – Consolidated UAT Decisions and Additional Requirements".
- Keep sequential approval.
- Complete the signed-in UAT validation, including NonRenSpaceTeams.
- Implement the approved rules:
  - override all outstanding stages (already so);
  - governance approval configurable by workspace template;
  - third owners: Primary, then nominee (already so);
  - a sole owner's replacement nominates a Secondary;
  - administrator exceptions unchanged.
- Leave multiple-guest ordering and override visibility unchanged.
- Investigate the email configuration (the existing certification emails from the RENORYS notification shared mailbox on 18 Dec) before any change, without granting or changing permissions.
- Add Customer Branding, Email Templates and Terms of Use to the backlog and propose a design for review before building it. A mock-up of a "Business Owner Responsibilities" acceptance card was supplied, to be reused for Guest Sponsors, configurable, with logo, footer and theme.
- UAT only.

- **Code:**
  - Backend: new `governance_approval_service.py`. Changed: `approval.py` (`nominee_based`, governance role and stage text, waiting-for delegated approvers), `workspace_service.py` (governance stage by template), `catalog.py`, `governance.py` routes, `workspace_change_service.py` (sole-owner Secondary), `workspace_changes.py` route.
  - Frontend: `settings-page.tsx` row, `workspace-changes.tsx` Secondary picker, `lib/api` types.
- **Tests:**
  - New backend tests: governance by template; sole-owner replacement. The old sole-owner handover test was replaced.
  - A first full run had 31 failures: test containers without a records store. Fixed by guarding `templates()`. Then 1530 passed, 36 skipped.
  - New E2E: the governance templates setting; sole-owner replacement (API and dialog).
  - E2E run: approval-rules, renspace-closure, renspace-governed-changes, my-requests and guest-lifecycle, 36 passed. `tsc` clean.
- **Email investigation (read-only; names only, no values read):**
  - None of the 47 UAT API revisions since 4 Dec has ever had `NOTIFICATION_SENDER`.
  - The local `.env` files have none.
  - The only other application in the resource group is the production Function App. Its settings were not read.
- **Design:** `docs/design/customer-branding-email-templates-terms.md` (proposed). Documentation backlog updated.
- **Commit and UAT deploy:**
  - Code committed as `4be1ed9` and deployed with `deploy/uat/deploy-uat-image.sh 4be1ed9`: API `ca-renorys-uat-api--0000047`, web `ca-renorys-uat-web--0000044`, both Healthy at 100%, minReplicas 0.
  - Smoke: `/health` 200, web 200, the new governance templates route unauthenticated 401.
  - Read-only: `chg-fde548996cab` is unchanged ("Awaiting Primary Approval", waiting for CloudAventa; John Smith approved).
  - No governance templates are configured in UAT.
- **Not done:**
  - Signed-in UAT validation. It needs an interactive MFA sign-in by the product owner; nothing was approved on anyone's behalf.
  - No email, permission, Exchange or production change.

### 2026-12-20 · Approval workflow corrections: sequential nominee approval, stage display, neutral override (UAT only)

**Prompt:** "RENORYS – Approval Workflow Corrections and UAT Findings".
- Make Primary-then-Secondary approval sequential for workspace creation, Business Owner add/replace, guest creation and sponsor add/replace.
- Show the stage, each approver's status and time, and who the request waits for, consistently in My Requests, Approvals, All Requests and the request details.
- Show each pending approval's stage and waiting person in My Tasks → Approvals.
- Overrides are possible at either stage, with a justification and a restricted audit record (who, when, why, stage). Users see the normal result, and the override is never recorded as the nominee's approval.
- Explain the administrator exceptions, the removed governance stage for sensitive templates, third and subsequent owners, and sole-owner handover, with no change.
- Confirm the email configuration and do not enable email.
- Preserve history. UAT only.

- **Earlier in this session:** `98d0c98` was deployed to UAT with `deploy/uat/deploy-uat-image.sh 98d0c98`: API `ca-renorys-uat-api--0000045`, web `ca-renorys-uat-web--0000042`, both Healthy at 100%, minReplicas 0, `/health` 200, web 200.
- **Read-only UAT check** (script in the UAT API container): `chg-fde548996cab` is Awaiting Approval. Stage 1, Primary, CloudAventa: undecided. Stage 2, Secondary, John Smith: approved, before the sequential rule. One superseded stage set is kept. Nothing was changed.
- **Code:**
  - Backend: `approval.py`, `workspace_service.py`, `workspace_change_service.py`, `guest_lifecycle_service.py`, `access_request_service.py`, `governance_service.py`, `all_requests_service.py`, `my_work_service.py`.
  - Frontend: `approval-rules.tsx` (`ApprovalProgressPanel`), `approvals-page.tsx`, `workspace-changes.tsx`, `guest-request-card.tsx`, `sponsor-change-card.tsx`, `request-details.tsx`, `all-requests-page.tsx`, `my-requests-page.tsx`, `lib/api` types.
- **Tests:**
  - Backend tests were updated from either-order to Primary-then-Secondary: test_workspace_approval, test_workspace_changes, test_guest_lifecycle, test_provisioning, test_request_notifications, test_access_requests.
  - New test: an override at the Secondary stage (truthful record, audit names the stage, user view neutral, no "override" in notifications).
  - pytest: 1529 passed, 36 skipped. `tsc` clean.
  - E2E:
    - approval-rules: the All Requests override shows the stage, and the override record.
    - renspace-closure: Secondary refused before the Primary approves; stage and per-approver status shown.
    - renspace-governed-changes: the nominee's task opens after the Primary approves.
    - First run over 10 specs: 54 passed, 5 failed (old either-order and outstanding-box expectations). After the fixes, the 3 affected specs passed: 22/22.
- **Commit and UAT deploy:**
  - Code committed as `259e7ad` and deployed with `deploy/uat/deploy-uat-image.sh 259e7ad`: API `ca-renorys-uat-api--0000046`, web `ca-renorys-uat-web--0000043`, both Healthy at 100%, minReplicas 0.
  - Smoke: `/health` 200, web 200, `/api/v1/me/approvals` unauthenticated 401.
  - Read-only check with the deployed code: `chg-fde548996cab` shows "Awaiting Primary Approval", waiting for CloudAventa. John Smith (Secondary) is Approved, with its time kept.
  - UAT configuration (names only, no values read): `NOTIFICATION_SENDER` is not set, so email is off; `APP_URL` and `ENVIRONMENT` are set.
- **Not changed:** email (still no `NOTIFICATION_SENDER` in UAT), production, approval rules other than ordering, roles, permissions, override settings, administrator exceptions.

### 2026-12-20 · Approvals tab: one pending list, categories, matching counters (UAT only)

**Prompt:** UAT finding. CloudAventa's two pending approvals were split, with completed requests between them, and both counters showed 0. Consolidate pending approvals at the top with categories, keep details and actions, put completed approvals below, correct the counters, and avoid empty sections. UI only; no rule, permission or workflow change.

- **Code:** `approvals-page.tsx` rewritten as described in Decisions. Unused section components removed from `find-access.tsx`, `workspace-changes.tsx`, `guest-request-card.tsx` and `sponsor-change-card.tsx`. `kit-page.tsx` `Figure` gained `testId`.
- **E2E:**
  - Selectors moved to `pending-approvals` in guest-lifecycle, my-requests, renspace-refinement and renspace-governed-changes.
  - renspace-closure's single-owner test rewritten for nominee approval: it had been skipping itself since `cfd0816`.
  - New approval-rules test: categories, counters equal to the list, completed below pending.
  - Results: approval-rules, renspace-closure, renspace-governed-changes, guest-lifecycle, my-requests, renspace-refinement and find-access, 48 passed.
- `tsc` is clean, including unused-locals checks on the touched files.

### 2026-12-20 · Nominee approval for Business Owners and sponsors; NonRenSpaceTeams request moved onto it (UAT only)

**Prompt:**
- Correct the Business Owner and guest sponsor approval workflow, the same way for workspace creation, Business Owner additions and replacements, guest creation, and guest sponsor additions and replacements:
  - the requester defaults to Primary and may nominate another person;
  - the Primary and Secondary are distinct, and both approve;
  - a requester who is a nominee approves;
  - the request completes only when both have approved.
- Remove the requester and nominee exclusions. Do not require an unrelated Workspace Approver or Workspace Administrator, and keep administrator exceptions only for genuine exceptional circumstances.
- Fix the pending NonRenSpaceTeams request without losing its history: Cloud Aventa approves as Primary, John Smith receives the request and approves, Nithish is not involved.
- A Service Administrator can approve any request by override, with an audited reason. Keep the UAT Override Approval behaviour.
- Update the development log, the acceptance tests and the documentation backlog. UAT only; no production change.
- (A second message restated the same requirement.)

- **Read-only check in UAT** (a script in the UAT API container, revision `--0000043`):
  - Awaiting approval: one ownership change, `chg-fde548996cab` (owner-add John Smith on NonRenSpaceTeams; requester Cloud Aventa, the sole owner; stage "Administrator exception"). There were no waiting workspace, guest or sponsor-change requests.
  - John Smith holds Workspaces User (scope: own): the Workspaces module, and approval of ownership requests. No role change is needed.
  - Nothing was written by this check.
- **Code:**
  - `domain/approval.py` (nominee stages, renominate);
  - `workspace_service.py`;
  - `workspace_change_service.py` (nominee routing, `override` for every change, `reroute`);
  - `guest_lifecycle_service.py` (sponsor-change request workflow);
  - `access_request_service.py` (`override`);
  - `all_requests_service.py` (sponsor changes, override for every family, nominee stage summary);
  - `my_work_service.py` (sponsor changes in My Tasks);
  - routes (`guests.py`, `workspace_changes.py`, `access_requests.py`) and `operation_permissions.py`;
  - web: new `sponsor-change-card.tsx`; the guest page, Approvals, My Tasks details, All Requests override, ownership waiting text and approval rule texts; `lib/api`.
- **Tests:**
  - The tests encoding the old rule were rewritten, and new tests cover:
    - both nominees in either order;
    - the requester as nominee;
    - completion only after both;
    - outsiders and administrators refused;
    - an existing request moved with its history;
    - override with a justification for ownership changes, sponsor changes and access requests;
    - sponsor-change tasks in My Tasks and All Requests.
  - Full API suite: 1528 passed, 36 skipped. `tsc` clean.
  - E2E: approval-rules (5, including a new sponsor-change acceptance test), all-requests, renspace-governed-changes, workspace-governance, guest-lifecycle, my-requests, guest-users-access and guest-invitation-link all passed locally.
- **Email** could not be verified: UAT has no sender configured (by design), so the in-app notifications are the evidence.
- **Commit and deploy:** committed `cfd0816` (files staged explicitly) and deployed it with `deploy/uat/deploy-uat-image.sh cfd0816`: API `ca-renorys-uat-api--0000044`, web `ca-renorys-uat-web--0000041`, both Healthy at 100%.
  - Smoke check: `/health` 200; web 200; the new override and sponsor-change routes answer 401 without sign-in; minimum replicas 0; `ENVIRONMENT=development`.
- **One-off correction in UAT:** a script in the UAT API container called `workspace_change_service.reroute` for `chg-fde548996cab`. Same request id; nothing recreated or approved on anyone's behalf.
  - Stages before: administrator exception. Stages after: "Primary Business Owner approval" (Cloud Aventa) and "Secondary Business Owner approval (nominated)" (John Smith), both undecided.
  - The earlier stage is kept in `approval.superseded`. The event "Approval rules updated" was added and the move was audited ("moved a waiting request onto nominee approval").
  - My Tasks → Approvals now lists it for Cloud Aventa and for John Smith, not for Nithish.
  - In-app notifications were created for both of them; email status "off", because there is no sender.
  - When both approve, John Smith becomes the Secondary Business Owner, and the missing-Secondary violation clears at the next policy evaluation.
- No role assignment, approval-rule setting, enforcement setting or production resource was changed. No signed-in UAT check was done (MFA).

### 2026-12-20 · Invitation link, never-created guest deletion; NonRenSpaceTeams approver confirmed (UAT only)

**Prompt:**
1. The resend at 15:30 went through, but no email arrived. Add an authorised, audited "Copy invitation link" (inviteRedeemUrl), and manual deletion of unprovisioned guest records with the audit history kept. Do not delete the Gmail guest.
2. Confirm who can approve John Smith's nomination for NonRenSpaceTeams, where the requester sees it, and whether Override Approval can be used. No role or rule changes without agreement.

- **Read-only checks in UAT:** a script run in the UAT API container with `az containerapp exec` (revision `--0000042`) used the deployed code. No secrets left the container, nothing was written, and no request was approved or changed. It found:
  - request `chg-fde548996cab` (owner-add, John Smith; requester Cloud Aventa, the sole Business Owner; division IT) at "Administrator exception (there is no other Business Owner and no delegated Workspace Approver)";
  - the eligible approver is nithish.rajkrish (Workspaces Administrator, tenant scope, ends 2027-01-04);
  - Nithish's tenant-wide Workspace Approver assignment grants nothing, because that scope was retired;
  - the deployment administrator is Cloud Aventa only;
  - `_authority` confirms that Nithish may decide ("administrator exception: Workspaces administrator for this workspace"), and that Cloud Aventa (the requester) and John Smith (the nominee) may not.
- **Code:**
  - `providers/guest_directory.py`: `invite(send_message=…)`; the demo returns a link;
  - `guest_lifecycle_service.py`: `invitation_link`, `delete_record`, `G_REMOVED`, reconciliation;
  - `routes/guests.py`: 2 routes; `operation_permissions.py`;
  - `lib/api/lifecycle.ts`;
  - `guest-users-page.tsx`: Copy invitation link, Delete record, the reason form.
- **Tests:**
  - `test_guest_lifecycle.py`: 3 new tests (link authorised, not stored, not logged, refusal audited, none after acceptance; never-created record deleted with history and the request reconciled; a guest with an Entra account never deleted).
  - Full API suite: 1522 passed, 36 skipped. `tsc` clean. Ruff: only the routes' existing B008 convention.
  - E2E: new `guest-invitation-link.spec.ts`, 2 passed. Only the never-created case runs locally, because there is no pending guest in the local database. guest-users-access and guest-lifecycle: 17 passed.
- Committed `0d6863c` (files staged explicitly) and deployed it with `deploy/uat/deploy-uat-image.sh 0d6863c`: API `ca-renorys-uat-api--0000043`, web `ca-renorys-uat-web--0000040`, both Healthy at 100%.
  - Smoke check: `/health` 200; web 200; `POST /guests/{id}/invitation-link` and `/delete-record` answer 401 without sign-in; minimum replicas 0; `ENVIRONMENT=development`.
  - No signed-in UAT check was done (MFA).
- No role, rule, approval or guest was changed in UAT. Production was not touched.
### 2026-12-20 · Guest invitation not received: Graph evidence, account read-back, resend (UAT only)

**Prompt:** the tester received no invitation email (checked every folder). RENORYS says "Invitation sent" at 15:00 but "Not created yet". Investigate the actual Graph response, the Entra guest object id and the delivery status, without assuming delivery.

- Read-only checks with the existing Azure CLI sign-in:
  - Graph `GET /users` filtered on the address: one Guest, created by invitation 15:00:22 UTC, enabled, PendingAcceptance.
  - Graph `GET /auditLogs/directoryAudits` for 14:55 to 15:10 UTC: "Invite external user" success by the Polaris Workspace API, with "Add user" and "Update user" events.
  - UAT Container Apps logs (Log Analytics) for 14:59 to 16:00: no entries (a successful invitation is not logged).
  - Nothing in Entra or Microsoft 365 was changed, and no invitation was resent from here.
- Code:
  - `providers/guest_directory.py`: the invitation id is recorded; the demo directory records each send;
  - `guest_lifecycle_service.py`: `_invite` records the evidence and reads the account back; `retry_invitation` resends while the invitation is pending acceptance; the view exposes `invitedAt` and `graphInvitation`;
  - `guest-users-page.tsx` (object id, Graph answer, Resend invitation, Account wording), `guest-renewal-page.tsx` (Account wording), `lib/api/lifecycle.ts`.
- Tests: `test_guest_lifecycle.py`, the invitation test extended (evidence recorded, account enabled, resend sends again, refused once accepted). Full API suite: 1519 passed, 36 skipped. `tsc` clean. E2E guest-users-access and guest-lifecycle: 17 passed.
- The earlier commit `93767ac` (UAT feedback on 9dc0c65) was deployed with `deploy/uat/deploy-uat-image.sh 93767ac`: API `ca-renorys-uat-api--0000041`, web `ca-renorys-uat-web--0000038`, both Healthy at 100%.
  - Smoke check: `/health` 200; web 200; `/me/requests`, `/workspace-changes/mine` and `/governance/access-reviews/page` answer 401 without sign-in; minimum replicas 0; `ENVIRONMENT=development`.
- Committed `adaa2d4` (files staged explicitly) and deployed it with `deploy/uat/deploy-uat-image.sh adaa2d4`: API `ca-renorys-uat-api--0000042`, web `ca-renorys-uat-web--0000039`, both Healthy at 100%.
  - Smoke check: `/health` 200; web 200; `/guests` answers 401 without sign-in; minimum replicas 0; `ENVIRONMENT=development`.
  - No signed-in UAT check was done (MFA).

### 2026-12-20 · UAT feedback on 9dc0c65: Access Reviews context, ownership approvers, counters (UAT only)

**Prompt:** three remaining issues from UAT:
- Manage Workspaces lists all six workspaces when opened from Access Reviews;
- the nominee John Smith has no approval task for the NonRenSpaceTeams nomination: find out who was assigned it, explain independent approval with one owner, prevent stuck requests, and show the requester whose approval is outstanding;
- My Requests shows 2 while Open requests shows 3.

Do not revisit validated functionality. No Production changes.

- Investigation (code only): the UAT request record was not read, and nothing about it was approved, changed or cancelled. Signed-in UAT data needs MFA, and the database needs secrets. The findings are recorded in Decisions above.
- Backend:
  - `approval_authority.holders`;
  - `workspace_change_service` (`deciders`, `_administrators`, refusal at submit, `waitingOn` in the views, approvers notified);
  - `my_work_service._change_item` (who is waited on);
  - `renspace_service` (the My Requests count is the My Requests page's).
- Frontend:
  - `review-scope-list.tsx` (new);
  - `workspace-navigation.tsx` (`reviewScope`), both `app-shell.tsx` files, both `manage-workspace-page.tsx` files;
  - `access-reviews-page.tsx` (passes the context);
  - `lib/api/renspace.ts`, `workspace-changes.tsx` ("Can be approved by").
- Tests:
  - `test_workspace_changes.py`: the administrator fixture also names the administrators; the self-approval test now has a second administrator; 2 new tests (refused when nobody could decide; the requester sees who may decide).
  - Full API suite: 1519 passed, 36 skipped. `tsc` clean. Ruff: no new findings.
  - E2E: `policy-remediation.spec.ts` has 5 new tests: the review list in both themes, the whole list in both themes, and the counter. 11 passed, 1 skipped (as before).
  - Related specs (manage-workspace, guest-lifecycle, renspace, workspace-governance): 53 passed, 1 skipped.
  - `renspace-governed-changes`: 9 failures with 2 workers; 10 of 10 passed when re-run alone (load).
- No Microsoft 365, Graph, permission, role assignment or policy setting was changed. Production was not touched.

### 2026-12-20 · One policy catalogue, two mandatory Business Owners, corrective actions (UAT only)

**Prompt:** proceed with review proposals 1–6 in UAT, subject to the product owner's decisions. The decisions:
- two valid Business Owners for every classification (High, shown first), with a direct "Nominate Business Owner" action;
- one authoritative catalogue that live evaluation respects;
- optional questions shown separately and neutrally;
- My Tasks and Policy Violations open the specific corrective action and return to where the user started;
- the duplicate Access Reviews navigation entry removed;
- Workspace Administrators scoped to their authorised workspaces;
- no Graph permissions, no automatic disable or delete, and no Production changes.

- Backend:
  - `domain/policy.py`: the catalogue (`CATALOGUE`, `BY_CODE`, `live_rules_off`, with `SWITCHABLE_POLICIES` derived from it);
  - `domain/workspace_access.py`: `minimum_owners` is now 2;
  - `governance_service.py`: POL-003 is High for every classification; switched-off rules are skipped; each violation carries a corrective `action`; there are `questions_for` and `questions()`; Workspace Administrators are scoped by division or tenant through `workspace.inventory.manage`;
  - `routes/governance.py`: the catalogue is in the policies response, there is a new `GET /governance/questions`, and POL-003 cannot be switched off (409);
  - `operation_permissions.py`;
  - `renspace_service.py`: the Access Reviews capability follows the governance overview.
- Frontend:
  - `policy-catalogue.tsx` (new) and `use-policy-switches.ts` (`usePolicyCatalogue`); both Policies pages now render the real catalogue;
  - `workspace-violations.tsx`: the banner is red only for High, it has action buttons, a neutral questions panel and a return link;
  - `workspace-navigation.tsx` and `lib/lifecycle-target.ts` carry the tab, action and return target;
  - in both themes: `app-shell.tsx`, `manage-workspace-page.tsx`, `workspace-access-panel.tsx` and `nav-config.ts` (the Access Reviews item was removed);
  - `ownership-summary.tsx`: the dialog opens on Nominate, and its wording was corrected;
  - `policy-violations-page.tsx`, `workspace-oversight-page.tsx` (opens a target, "Add a Business Owner", returns on success), `access-reviews-page.tsx`, `views.tsx`, and the two renewal pages (they return to Access Reviews).
- Tests:
  - `test_governance.py` has 5 new tests. `test_app_settings.py`, `test_workspace_changes.py` and `test_personal_home.py` were updated for the two-owner minimum and the division scope.
  - The full API suite passed: 1517 passed, 36 skipped. `tsc` is clean. Ruff is unchanged from the committed baseline, apart from one more B008, which follows the file's convention.
- E2E:
  - The new `policy-remediation.spec.ts` gave 6 passed and 1 skipped. The API ownership check skips because no live single-owner workspace exists in the local database.
  - A wider run (7 specs) gave 66 passed and 3 failed: `guest-lifecycle` ×2 and `manage-workspace` counters. All 5 of those tests passed when re-run alone with one worker, so the failures were load-related.
- Documentation: the decisions are recorded above and in `docs/documentation-backlog.md` (new), under User Guide, Workspace Administrator Guide and Service Administrator Guide.
- Nothing was changed in Microsoft 365, Graph permissions, consents, policy switches or Production. Automatic disable and delete stay off.
- Committed `9dc0c65` (files staged explicitly; excluded paths not committed). Deployed with `deploy/uat/deploy-uat-image.sh 9dc0c65`: API `ca-renorys-uat-api--0000040` (Healthy, 100%), web `ca-renorys-uat-web--0000037` (Healthy, 100%).
- Smoke check:
  - `/health` 200; web 200;
  - `/governance/policies`, `/governance/questions` and `/governance/violations` answer 401 without sign-in;
  - minimum replicas 0 on both apps; `ENVIRONMENT=development` unchanged.
  - No signed-in UAT check was done (MFA). The product owner validates in UAT.

### 2026-12-20 · Service and Workspace Administration split; guest inactivity, recovery and deletion (UAT only)

- Backend (uncommitted at the start of this entry):
  - `app_settings_service.may_configure`, `admin_scope.py` (new), `operation_permissions.py` (`CENTRAL`, `CENTRAL_READS`);
  - `routes/entitlements.py`, `routes/governance.py` (settings, audit split), `routes/taxonomy.py`;
  - `lifecycle_policy_service.py` (new fields and switch, guest action default `disable`), `approval_authority.py`, `approval_override_service.py`;
  - `providers/guest_directory.py` (`sign_in`, `delete`, `DeletePermissionMissing`), `guest_lifecycle_service.py` (sign-in view, coverage, summary, recovery, `_restore`, `_delete`, tick, workspace index, task facts).
- Frontend:
  - `hooks/use-entitlements.ts`; both `nav-config.ts` files; `audit-page.tsx` (operational audit wording);
  - `lifecycle/common.tsx` (`SignInValue`, `CoverageNote`), `guest-renewal-page.tsx` (policy-aware deadline text, recovery), `guest-users-page.tsx`, `renewal-tasks.tsx` (guest facts);
  - `lifecycle-policy-section.tsx` (inactivity, recovery, delete switch); `lib/api/lifecycle.ts`.
- Tests:
  - `test_rbac.py`, `test_taxonomy.py`, `test_governance.py` (settings now patched through `may_configure`);
  - `test_guest_lifecycle.py`: new `GuestInactivityAndRecoveryTests` (9 tests).
  - Full API suite: 1513 passed, 36 skipped. `tsc` clean. Ruff: only the existing exception-naming rule.
- No Graph consent was requested, and no policy switch was changed in UAT. Production was not touched.
- E2E (8 specs, 63 tests): 50 passed and 8 did not run (serial dependants).
  - Four failures (guest-lifecycle ×3, all-requests ×1) passed when re-run alone: load.
  - `administration.spec.ts` "not a Service Administrator is refused" fails in its setup. Eleanor has no role assignment in the local database, so appointing a Service Administrator is refused. `rbac_service` and `entitlement_service` are not part of this change; this is local state.
- Committed `6db329d` (files staged explicitly). Deployed with `deploy/uat/deploy-uat-image.sh 6db329d`: API `ca-renorys-uat-api--0000039` (Healthy, 100%), web `--0000036`.
- Smoke check:
  - `/health` 200; web 200;
  - `/lifecycle-policy`, `/governance/audit`, `/governance/approval-override` answer 401 without sign-in;
  - minimum replicas 0; `ENVIRONMENT=development` unchanged.

### 2026-12-20 · UAT review: Business Owner violation, policy rules, navigation, My Tasks, Access Reviews (review only)

- Read-only review of the six points raised in UAT. No code or configuration was changed, the workspace concerned was not modified, and Production was not touched.
- Findings, reported to the product owner:
  - The two-owner live rule (POL-003) is Confidential and above only, and Medium severity.
  - The AI-ready and file-archiving violations are hardcoded Low rules in `governance_service.violations_for`, with no remedy text.
  - The violations banner is red for any severity.
  - The live violations ignore the Policies switches, and the Policies page footnote contradicts its real switches.
  - Violations carry no remediation target, which causes the navigation loop.
  - My Tasks lists only owned or reviewer workspaces with a review reason; Manage Workspaces lists every workspace the person is in.
  - Access Reviews appears twice using the same component.
- Proposed changes await the product owner's approval.

### 2026-12-20 · Approval workflow for Guest and Workspace Creation (independent approval, Override Approval)

**Prompt:** default the requester as Primary Sponsor / Business Owner (changeable), Secondary mandatory and
different; the requester may approve if nominated but never alone, one independent approval is enough;
retain Override Approval, configurable by the Service Administrator, on in UAT and off by default in
production, Service Administrators only, justification mandatory, audited, "Approved by Override" in the
history, bypassing only the approval; clearer explanatory text and outstanding approvals; same for both.
UAT only.

**Actions**
- Reviewed the shared approval engine, guest and workspace request services, approval views, routes,
  operation permissions, create conversation and guest form (no existing override: `APPROVAL_ADMIN_OVERRIDE`
  retired).
- Implemented as recorded in Decisions (same date). An interim version let Workspaces module administrators
  override; tightened before commit to Service Administrators only (platform administrator or
  `platform.services.manage`), after the RBAC review for the next prompt.
- Updated 10 API tests that asserted the old "requester can never approve" rule; added guest and workspace
  tests for own approval, independent approval, override, override off in production, setting permissions.
- Tests: API 1500 passed, 36 skipped. Browser: new `approval-rules.spec.ts` (4) passed; create-workspace,
  guest-lifecycle, all-requests and my-requests passed (some needed re-runs: Docker Desktop was not running,
  so the local API first fell back to memory; I started Docker Desktop and the local `polaris-bench`
  container; later timeouts were the machine under load and passed on re-run). Type check clean. Ruff: no
  new findings (48 existing in the touched files, before and after).
- Fixed during testing: the workspace approvals response schema dropped the new fields; the All Requests
  dialog header kept the pre-override status.
- Commit `3e82a4c` (local, not pushed). UAT deploy with `deploy/uat/deploy-uat-image.sh 3e82a4c`: API
  `--0000038`, web `--0000035`; health 200; new routes 401 without sign-in; web 200; Healthy at 100 %;
  minimum replicas 0; UAT `ENVIRONMENT=development`, so Override Approval is on by default there.

**Not done:** no signed-in UAT test (no UAT session). Production untouched; no settings changed in UAT.

### 2026-12-20 · User.Invite.All granted: validation and UAT retest of the existing Gmail guest

**Prompt:** admin consent for Graph User.Invite.All has been granted; validate it, retest the existing Gmail
guest invitation in UAT without duplicates, confirm the Entra ID guest and the email, verify status and
history in the admin panel, report errors; no production changes.

**Actions**
- Read-only Graph: the "Polaris Workspace API" service principal holds User.Invite.All (app role
  `09850681-…`), assigned 2026-12-20 10:43 UTC; it is also listed in the registration's required permissions.
- Read-only Graph: no Entra ID user for the guest's address yet.
- UAT logs (Log Analytics, read-only): the API replica started 10:40 UTC, three minutes before the consent, so
  its in-memory Graph token (cached up to about an hour, `app/providers/graph.py`) could predate the role. No
  invitation or lifecycle-policy change had been made in UAT since the consent.
- Code: found that a later invitation did not update the originating request; fixed (Decisions entry above).
  Tests: guest lifecycle 35 passed; full API suite 1494 passed, 36 skipped. Ruff: only the four existing N818
  names in the file.
- Commit `75decc2` (local, not pushed).
- UAT deploy with `deploy/uat/deploy-uat-image.sh 75decc2`: API `ca-renorys-uat-api--0000037`, web
  `ca-renorys-uat-web--0000034`; health 200, API 401 without sign-in, web 200, new revision Healthy at 100 %,
  minimum replicas 0. The new revision also gets a fresh Graph token carrying the new permission.
- Started a read-only watch on Entra ID and the UAT logs for the invitation.

**Not done (and why):** the Invitations switch in the guest policy and the Invite action both need a signed-in
UAT administrator or sponsor; I have no UAT session and must not change the database directly. Email delivery
can only be confirmed in the Gmail inbox. No production change; no settings, secrets, enforcement or
migrations touched.

**Retest result (10:54 UTC):** the guest was invited from Guest Users on the new revision (`--0000037`, fresh
token): `POST /guests/{id}/invite` 200 in 581 ms, no error logged, but no Entra ID account was created (checked
read-only at 10:55). The logs show the lifecycle policy was only viewed (GET at 10:52), never saved, so the
Invitations switch is still off and the invite was recorded as "not sent" again without calling Microsoft 365.
The guest stays invitable (no duplicate). Next: save the policy with Invitations on, then Invite again.

### 2026-12-19 · Real guest invitations in UAT: what blocks them and who must act (investigation, no change)

**Prompt:** the guest (a Gmail address) exists only in RENORYS, not in Entra ID. Enable real guest provisioning
and invitations in UAT now. If User.Invite.All or admin consent is missing, say exactly which app registration
needs it and what to do. Process the existing guest record (no duplicate), create the guest in Entra ID and send
the invitation. Guest creation isn't complete until account creation and delivery are verified.

**Read only, in the tenant (Microsoft Graph, Azure CLI sign-in):**
- **App registration:** UAT's `AZURE_CLIENT_ID` is **Polaris Workspace API** (application ID
  `5247dfcc-4a4d-4a4d-ba13-c8e98e919487`, object ID `32c22455-84ce-4180-8df1-b88a7ad7fd94`; enterprise
  application object ID `39271b48-8eef-476e-8e77-af8527170123`).
- **Permissions:** it holds Microsoft Graph application permissions including User.Read.All,
  Group.ReadWrite.All, Sites.FullControl.All and Mail.Send. It holds **no User.Invite.All**, and doesn't
  request it in its manifest.
- **Shared with production:** `deploy/uat/deploy-uat.sh` copies `AZURE_CLIENT_ID` from production
  (`prod_setting AZURE_CLIENT_ID`), so production uses the same registration. Granting it there applies to
  both. The production value itself wasn't read.
- **Tenant guest settings:** `allowInvitesFrom` is `everyone`; the default cross-tenant B2B collaboration
  inbound is `allowed`. Neither blocks an app-only invitation.
- **The guest:** no Entra ID guest whose mail starts with that address exists.
- **Code path:** confirmed. Guest Users → the guest → Invite (`POST /guests/{id}/invite`, `retry_invitation`)
  uses the existing RENORYS record, refuses if already invited, checks Entra ID for an existing account, then
  `POST /invitations` with `sendInvitationMessage: true` (Microsoft sends the email). No new record.

**Not done, needing the product owner:**
- **Admin consent for User.Invite.All** on Polaris Workspace API. This is a permission change in Microsoft
  365, on a registration production shares. It needs a Global Administrator or Privileged Role
  Administrator. Not done by Claude.
- **The guest policy's Invitations switch.** It's set in the UAT application. Claude has no signed-in UAT
  session (the Azure CLI isn't authorised for the RENORYS API), and changing it in the database isn't allowed.

**Deployment:** recorded in the entry below (All Requests, `9d211e1`).

### 2026-12-19 · Guest invitation investigation; All Requests; guest requests in My Requests (UAT)

**Prompt:**
- Investigate my UAT guest creation request (Gmail address, no invitation, not visible on Guest Users):
  whether it was recorded, its approval status and approver, whether the invitation was sent, and what
  prevents it. "We have already approved enabling actual guest invitations in UAT."
- Make guest creation requests appear in My Requests immediately.
- Add an All Requests page under Administration for Service Administrators: read only, reusing My Requests,
  Approvals, My Tasks and Audit, with search, filters and export.

**Investigation (read only):**
- **UAT API logs (Log Analytics, revision `--0000035`):**
  - `POST /guest-requests` 201 at 20:12:03 UTC (request `gr-468ab326c9ab`);
  - `POST /guest-requests/gr-468ab326c9ab/approve` 200 at 20:21:00, from the same client address;
  - the guest record `gst-e4393cc2067d07` was opened at 20:21:36;
  - no invitation failure and no error logged;
  - `/me/requests` was loaded at 20:17, 20:20 and 20:21.
- **Tenant (Microsoft Graph, read only):** the RENORYS app registration used by UAT (`AZURE_CLIENT_ID`) holds
  none of User.Invite.All, User.EnableDisableAccount.All, User.ReadWrite.All or Directory.ReadWrite.All.
  So Microsoft 365 can't accept an invitation from RENORYS. The guest is recorded with "Invitation not
  sent", either because the guest policy's Invitations switch is off (the default) or because of the missing
  permission.
- **Not readable:**
  - the request record itself: the UAT database address derives from a production secret, which wasn't
    read;
  - the Azure CLI isn't authorised for the RENORYS API;
  - which of the two reasons applied is shown on the guest record and the request.
- No setting, permission or consent was changed.

**Code:** the two Decisions entries of the same date.

**Checks:** API tests: 1,493 passed, 36 skipped (including the four new `RequestVisibilityTests`). TypeScript type check clean. Ruff clean on the new service; only B008, already used throughout the routes file, on the new routes. Full Playwright suite on the final code (local API and web): 114 passed, 2 skipped, 0 failed, including the new `all-requests.spec.ts` (5 tests, both themes).

**Commit and UAT deployment:** Local commit `9d211e1` (not pushed). UAT image-only deployment with `deploy/uat/deploy-uat-image.sh 9d211e1`: API revision `ca-renorys-uat-api--0000036` and web `ca-renorys-uat-web--0000033`, both on image `9d211e1`, Healthy, single revision mode with 100 % on the latest; minimum replicas still 0. Afterwards: `/health` ok; web `?view=all-requests` and `?view=guest-users` return 200; `/api/v1/administration/requests`, `/guest-requests/mine` and `/me/requests` return 401 without sign-in. Signed-in UAT use not tested.

**Not done:**
- User.Invite.All not granted. It is an admin consent on the app registration, and whether production
  shares that registration wasn't checked, because that is a production setting. Approval is asked
  separately.
- The guest policy's Invitations switch not changed: it's a lifecycle policy setting the product owner (as
  an administrator) changes in Administration → Workspaces → Policies.
- No production change; no push or merge.

### 2026-12-19 · Archiving review; Guest Access only with guests; simpler navigation (queued into one UAT deployment)

**Prompts (received while the previous ones were in progress):** (1) Guest Access: list only workspaces with
guests, update the counters; (2) simplify normal users' navigation, actions through My Tasks, Service
Administrators keep the overview pages, Taxonomy under Administration → Workspaces, Administration only with
an administrative role, UI and backend, enforcement on or off; (3) review Microsoft 365 site and file archive
and Azure Blob archive, explain "Coming soon"/"Preview", remove outdated labels, list genuine gaps; (4) "this
is in addition…": no attachment was visible; asked about it in the report.

- **Read:** the archive pages, routes, providers, services, tests, specs and deployment scripts (a read-only
  review agent); My Tasks and the renewal task sources. No secret or production setting read.
- **Code:** the three Decisions entries of the same date.
- **Checks and deployment:** recorded in the entry below (Guest Users access), which ships in the same commit.
- **Not done:** UAT's `M365_ARCHIVE_ENABLED`, `BLOB_ARCHIVE_ACCOUNTS` and enforcement settings not changed; no
  archive action run against the tenant; no production change; no push or merge.

### 2026-12-19 · Users & Access as the single interface; Cloud Aventa's access (investigation, fixes)

**Prompt (received during the previous one):** confirm whether Users & Access (and Advanced) already assigns
service access and administrative roles, including Service Administrator and Workspaces Administrator; reuse
it, extend it only if a role is missing; UAT test users configurable without code or database changes; explain
why Cloud Aventa is a Service Administrator with no service, and whether it can administer Guest Users,
Workspace Renewal & Ownership and lifecycle policies; keep entitlement, licence allocation and RBAC separate.

- **Read:** the Users & Access page and panel, the built-in roles, the Settings page, the lifecycle policy
  authorisation. In UAT, read only whether the deployment administrator and licensing administrator settings
  name Cloud Aventa (they do; one entry each). No secret read; the setting values were not printed or recorded.
- **Code:** the files in the Decisions entry of the same date.
- **Checks and deployment:** recorded in the entry above (Guest Users access), which shipped in the same commit.

### 2026-12-19 · Guest Users access with licence enforcement OFF and ON (tests, fix, UAT image deployment)

**Prompt:** complete the full Playwright run and deploy to UAT; confirm Guest Users is directly above Guest
Access for authorised users; test licence enforcement ON and OFF with users with and without the Workspaces
entitlement; enforcement OFF must not bypass RBAC or administrative restrictions; give the URL and version.

- **Found:** locally, enforcement OFF offered every Administration page in the sidebar to non-administrators
  (the API refused them, 403). Fixed as in the Decisions entry of the same date. The earlier Guest Users
  navigation test read the sidebar before the responsibilities had loaded (about 2 s), which is why the
  administrator's Guest Access entry seemed missing; the new spec waits for them.
- **Local data:** the spec gives Tom Beckett Workspace Governance User and Sofia Marchetti Migration
  Requester, switches local enforcement on, and afterwards switches it off and removes those assignments
  (local `renorys_e2e` database only).
- **Checks:** API tests: 1,525 collected, all passed (exit 0), including the new renspace, guest lifecycle and user access tests. TypeScript type check clean. Ruff on the changed Python files: only findings that were already there. Full Playwright suite on the final code (local API and web, enforcement OFF, with the spec's ON phase): 108 passed, 2 skipped, 1 failed. The failure was `workspace-registration.spec.ts` "someone who isn't an administrator is told so": the Administration gate now refuses first ("For administrators only") instead of the page's own message. The expectation was updated and the spec rerun: 3 passed.
- **Commit and UAT deployment:** local commit `dfa9cb9` (not pushed). UAT image-only deployment with `deploy/uat/deploy-uat-image.sh dfa9cb9` (ACR builds db59, db5a): API revision `ca-renorys-uat-api--0000035`, web `ca-renorys-uat-web--0000032`, both on image `dfa9cb9`, Healthy; minimum replicas still 0. Afterwards: `/health` ok (`m365ArchiveConfigured` false, unchanged); web `?view=guest-users`, `guest-access`, `taxonomy`, `archive-restore` 200; `/api/v1/me/renspace`, `/me/renspace/guests`, `/lifecycle-policy`, `/renewals/tasks` 401 without sign-in. Signed-in UAT use not tested.
- **Not done:** UAT's enforcement setting, roles and assignments not changed; no production change; no push
  or merge.

### 2026-12-19 · Guest Users in the navigation (implementation, tests, UAT image deployment)

**Prompt:** Guest User Creation and Management could not be found in UAT. Add Guest Users directly above Guest
Access under SharePoint & Teams Governance, with a prominent Create Guest Users button (single and multiple),
the inventory with sponsors, invitation, account status and renewal; keep Guest Access; verify RBAC and
licensing visibility; give the direct UAT URL; deploy to UAT without restructuring the navigation.

- **Code:** the files in the Decisions entry of the same date.
- **Tests:** `guest-lifecycle.spec.ts` (Guest Users in the sidebar, directly above Guest Access when that is
  shown, opens with Create Guest Users); `renspace.spec.ts` (agreed order includes Guest Users; someone who owns
  nothing still sees it); `personalised-access.spec.ts` (a user with only Workspaces and Migration sees it).
- **Checks:** `tsc` clean; Playwright full suite 102 passed, 2 skipped, both themes (no API change, so
  `pytest` was not rerun).
- **Commit and UAT deployment:** code commit `fba1b2a` (local);
  `deploy/uat/deploy-uat-image.sh fba1b2a` (image only; no setting or secret read or changed). API
  `ca-renorys-uat-api--0000034`, web `ca-renorys-uat-web--0000031`, both Healthy with 100% traffic; minimum
  replicas still 0. `/health` 200; `/?view=guest-users` 200; unauthenticated `/api/v1/guests` 401; the served
  web bundle contains the Guest Users entry. Rollback: `deploy-uat-image.sh d8c7983`. Deployment record
  committed separately.
- **Not done:** no change to roles, assignments, licences or settings; no production change; no push or merge.

### 2026-12-19 · Corrections to guest sponsorship, workspace renewal, owner validity and the administrator view (implementation, tests, UAT image deployment)

**Prompt:** apply corrections: requester as default Primary sponsor, both sponsors mandatory, no delegated
approvers, no guest review through dynamic groups; a simple single-page workspace renewal (invalid members and
visitors removed, invalid Business Owners replaced first, no save-and-resume); continuous Business Owner
validation with notices, tasks, escalation and a lock that keeps content and permissions; a central Workspace
Renewal and Ownership view under Administration; continue in UAT without waiting for manual testing; no
production deployment.

- **Code:** the files in the Decisions entry of the same date.
- **Test fix:** `test_notifications_follow_module_entitlements` failed intermittently because each test client
  start-up runs the tenant sync, which can send certification reminders into the test's notification store;
  it now asserts that the expected notices are present rather than the exact list.
- **Checks:** `tsc` clean; API `pytest` 1486 passed, 36 skipped; ruff on the changed files: only
  B008, N815 and N818 (used throughout the codebase) and one pre-existing C416; Playwright full suite 100
  passed, 2 skipped, both themes. The oversight table was narrowed after a screenshot showed its right-hand
  columns cut off at 1280 px.
- **Docs:** checklist section 24, register row 41, delivery report P6.23.
- **Commit and UAT deployment:** code commit `d8c7983` (local);
  `deploy/uat/deploy-uat-image.sh d8c7983` (image only; no setting or secret read or changed). API
  `ca-renorys-uat-api--0000033`, web `ca-renorys-uat-web--0000030`, both Healthy with 100% traffic; minimum
  replicas still 0. `/health` 200, web 200; unauthenticated `/api/v1/workspace-oversight`,
  `/api/v1/renewals/tasks` and `/api/v1/guests` 401. The last 300 API log lines show no error; no "Lifecycle
  pass" line yet, so the first pass (and the first owner check) on UAT is not confirmed. Rollback:
  `deploy-uat-image.sh 5e03c58`. Deployment record committed separately.
- **Not done:** no lock or disablement carried out in Microsoft 365 (both switches off), no Graph write, no
  consent or permission, no setting or secret read or changed, no change to Cloud Aventa assignments, no
  production change, no push or merge.

### 2026-12-19 · Guest User Creation, Management and Renewal; Workspace Renewal and Recertification (implementation, tests, UAT image deployment)

**Prompt:** audit Guest User Creation and Registration; implement in UAT, in order, Guest User Creation, Guest
User Management, Guest User Renewal and the agreed Workspace Renewal and Recertification; reuse components;
AvePoint screenshots as functional references only, RENORYS style. Clarification: categorise every screenshot
into Guest Creation, Guest Management and Renewal, Workspace Renewal and Recertification, or Shared; guest and
workspace renewal are separate processes; the written requirements take precedence; give the mapping before
finalising. No production change, no migration, no new consent or permission.

- **Read:** the existing guest-add change, `lapse_guests`, Guest Access, certification and access review code;
  the 15 reference screenshots (mapping in delivery report P6.22, without names or personal data).
- **Code:** the files in the Decisions entry of the same date. During the full test run the background loop's
  lifecycle pass made one existing notification test fail intermittently (it wrote a renewal notice into the
  test's store); the loop now honours `LIFECYCLE_TICK_ENABLED` (default on), set off in `tests/__init__.py`.
- **Local data:** in the local `renorys_e2e` database only, deleted three `access-review` records and the
  `workspace-renewal` record of the demo workspace `ws-orion`, written by an earlier version of the browser
  test; the test no longer submits the renewal. Nothing in UAT or production was touched.
- **Checks:** `tsc` clean; API `pytest` 1476 passed, 36 skipped (three full runs after the fix); ruff on the
  new files: only B008, N815 and N818, the rules the codebase already uses throughout; Playwright full suite
  98 passed, 2 skipped (100), both themes.
- **Docs:** checklist section 23, register row 40, delivery report P6.22 (audit, screenshot mapping, what was
  built, limits).
- **Commit:** `5e03c58` (local).
- **UAT deployment:** `deploy/uat/deploy-uat-image.sh 5e03c58` (image only; no setting or secret read or
  changed). API `ca-renorys-uat-api--0000032`, web `ca-renorys-uat-web--0000029`, both Healthy with 100%
  traffic; minimum replicas still 0. `/health` 200, web 200, unauthenticated `/api/v1/guests` and
  `/api/v1/renewals/tasks` 401. The last 300 API log lines show no error; no "Lifecycle pass" line yet, so the
  first pass on UAT is not confirmed. Rollback: `deploy-uat-image.sh bc26ce6`.
- **Not done:** no invitation sent, no Graph write, no consent, no setting or secret read or changed, no
  sidebar entry, no change to Cloud Aventa assignments, no push or merge.

### 2026-12-19 · Renewal plan and answers (documentation only)

**Prompt:** explain migrations 0026 and 0027, R7, T1 to T9, O5, outstanding technical ownership enforcement,
and whether AD group changes can widen access to unrelated workspaces; provide the combined Guest and Workspace
renewal plan, with INT, CONF, SCONF and EXT periods, notice lead times, counts and intervals, and locking
without removing permissions. No implementation, migration, enforcement, production change or deployment.

- **Read:** the migration files, the specification (Part 6, D1 to D14 and addendum B), the ownership,
  recovery, live-test and delivery-sequence designs, `group_members.py`, `group_service.py`, the
  certification settings and reminders. No Azure or Microsoft 365 call was made.
- **Wrote:** `docs/design/renewal-implementation-plan.md`; feature register row 39; delivery report P6.21; this
  entry. Committed locally.
- **Not done:** no code, migration, setting, enforcement, deployment, push or merge.

### 2026-12-19 · Outstanding UAT fixes, Phase 1 (implementation, tests, UAT image deployment)

**Prompt:** "RENORYS – Outstanding UAT Fixes and Next Development Requirements" (pasted). Complete Phase 1 only
(people picker, My Tasks and My Requests, sharing links, simplified Access view, AD groups, ownership model,
preserved scope, acceptance evidence); Phases 2 to 4 not to start; no production change; no claim of
signed-in UAT testing.

- **Investigation (read only):** UAT Log Analytics queries (`az rest` to the Log Analytics query API) for the
  13 December Visitors add on HR-GramaProject-CONF (201 returned; group dialog read a minute earlier). Graph read
  of John Smith's display name, given name and surname through the existing Azure CLI sign-in. SharePoint site
  groups could not be read with that token (`invalid_request`); no other route tried. A sub-agent reconciled the
  items against the checklist, register, delivery report and this log.
- **Code:** the files listed in the Decisions entry; new `services/api/tests/test_directory_search.py`;
  `test_permissions.py` (`SharingLinkTests`); `e2e/tests/renspace.spec.ts` (Ownership card) and
  `my-requests.spec.ts` (a cancelled request listed under Completed).
- **Checks:** `tsc` clean; API `pytest` 1457 passed, 36 skipped; ruff: the changed files have the same two
  findings as at HEAD, none new; design check: the 2 known `restore-jobs.tsx` items only; Playwright full suite
  92 passed, 2 skipped (94), run alone, then `my-requests.spec.ts` again after the new assertion (passed).
- **Local servers:** the local API restarted to load the change (same script and settings).
- **Screenshots (local, both themes, demo data):** a temporary spec, deleted after the run, wrote 18 screenshots
  to the session scratchpad (`phase1-screens`): the approval card and "Ask for more information" dialog at 375,
  768 and 1440 px (no overlap found), My Requests Open/Completed, the Access tab expanded, the Ownership card. It
  raised one access request as Tom in the in-memory API and cancelled it.
- **Docs:** checklist section 22, feature register row 38, delivery report P6.20 (reconciliation).
- **UAT deployment:** `deploy/uat/deploy-uat-image.sh bc26ce6` (image only; no setting or secret read or
  changed). API `ca-renorys-uat-api--0000031`, web `ca-renorys-uat-web--0000028`, both Healthy with 100% traffic;
  minimum replicas still 0. `/health` 200, web 200, an unauthenticated read 401. Rollback:
  `deploy-uat-image.sh a1b4eae` (no setting to restore).
- **Not done:** signed-in UAT checks (no credentials; MFA not bypassed): checklist section 22, the product
  owner's step. Existing permission scans keep the old sharing-link label until a rescan.
- **Not changed:** Microsoft 365 permissions or memberships, John Smith's or any other directory record, sharing
  links, approval workflows, Azure settings, migrations, technical ownership enforcement, production. No push
  or merge. Phases 2 to 4 not started.

### 2026-12-13 · Simplified Members view (implementation, tests, UAT image deployment)

**Prompt:** "RENORYS – Simplify Members and Permissions View" (pasted, with three UAT screenshots), plus: AD group
membership read-only unless the viewer owns the group in Entra ID or is an administrator; dynamic groups
read-only; the same for nested groups; no use of RENORYS's application permissions to bypass this; UAT
screenshots before marking complete; no production deployment.

- **Code:** the files listed in the Decisions entry; new `services/api/tests/test_members_view.py`; updated
  `test_permissions.py` (the `sg-` exception), `test_permission_inventory.py` (System Account not listed) and
  `e2e/tests/manage-workspace.spec.ts` (simplified view; new two-theme AD group tabs test).
- **Checks:** `tsc` clean; API `pytest` 1452 passed, 36 skipped; ruff: no new findings in changed files;
  design check: the 2 known `restore-jobs.tsx` items only; Playwright full suite 92 passed, 2 skipped (94),
  run alone.
- **Local servers:** the local API was restarted to load the change (same script and settings).
- **Screenshots (local, both themes, demo data):** a temporary Playwright spec, deleted after the run, wrote ten
  screenshots to the session scratchpad (`members-screens`). The demo data grants an AD group to
  FA-ProjectCedar-CONF and revokes it again in the in-memory API only.
- **Docs:** checklist section 21 (20.2, 20.4, 20.5 superseded), feature register row 37, delivery report P6.19.
- **UAT deployment:** `deploy/uat/deploy-uat-image.sh a1b4eae` (image only; no setting or secret read or
  changed). API `ca-renorys-uat-api--0000030`, web `ca-renorys-uat-web--0000027`, both Healthy with 100% traffic;
  minimum replicas still 0. `/health` 200, web 200, an unauthenticated access read 401. Rollback:
  `deploy-uat-image.sh c47e939` (no setting to restore).
- **Not done:** signed-in UAT screenshots (no credentials; MFA not bypassed) — the product owner's step.
- **Not changed:** Microsoft 365 permissions, approval workflows, Azure settings, migrations, production. No
  push or merge.

### 2026-12-13 · Next delivery decisions (D4 proposal, D3 defaults, N6, sequence)

**Prompt:** "RENORYS — Ownership Corrections and Next Delivery Decisions" (pasted).

- **Microsoft Graph, read only, as Cloud Aventa through the existing Azure CLI sign-in. No token was printed.**
  - `subscribedSkus` (licence counts);
  - licensed users, and `licenseDetails` (service plans) for the 4 licensed users;
  - the list of all users;
  - `memberOf` and `ownedObjects` for 7 candidate users;
  - the `ren-it` group type;
  - whether the RENORYS apps require assignment (they don't);
  - groups whose names start with `UAT` (none).
  - `signInActivity` returned nothing for these users.
- **Code:** the workspace types were read, confirming that RENORYS can't create standalone sites through Graph.
- **Documents:**
  - `docs/design/uat-live-ownership-tests.md`: section 2 rewritten with the proposal.
  - `docs/design/ownership-and-recovery.md`: policy defaults, application automation, the alternative route, O4 decided.
  - `docs/design/lifecycle-delivery-sequence.md`: new.
  - Delivery report P6.18 and the decisions table (N6 decided; N11 to N13).
  - Feature register row 36.
  - This log.
- **Changed nowhere:** nothing in Microsoft 365, Azure, UAT, production or the code.
  - No live test was run and no recovery identity was activated.
  - Cloud Aventa and John Smith assignments are unchanged.
  - No migration was applied; nothing was pushed or merged.
  - The benchmark was not rerun, as there was no relevant change.
- **Commit:** local only (below).

### 2026-12-12/13 · Part 6 addendum E: ownership and governance corrections (R1–R6), D3 design, D4 preparation

**Prompt:** "RENORYS — Approval of Ownership and Governance Corrections" (pasted; saved verbatim as specification addendum E). A follow-up asked for the browser suite's progress.

- **Code (local, uncommitted until the commit below):**
  - Create flow, both themes: R1.
  - Enrolment service, route and dialog: R4.
  - Workspace access provider, `site_admins.py`, `deps.py` and access sections: R3.
  - Governance, Home, RenSpace and dashboard services: R5 and the violations badge.
  - `group-tree.tsx`: the headings.
  - `deploy-uat.sh` and `config.py`: R2 and R6.
  - Certifications and Access Reviews UI: the oversight marker.
- **Tests added or updated:**
  - New: `test_admin_oversight.py` and `test_site_admin_display.py`.
  - Updated: `test_site_admins.py`, `test_my_workspaces.py`, and the `create-workspace`, `renspace-refinement`, `manage-workspace` and `workspace-governance` specs.
- **Local runs:**
  - API: 1,448 passed, 36 skipped.
  - Browser, full run: 78 passed, 7 failed, 2 skipped, 3 not run.
    - 5 failures were page-load timeouts while the API suite ran at the same time.
    - 2 were the Certifications test, whose expectation R5 changed. It was updated, and a Business Owner test was added.
  - The affected files rerun alone: 29 of 29 passed. Total: 89 passed, 2 skipped.
  - `tsc` clean. Design check: 2 pre-existing findings in an untouched file. Ruff: no new findings except two N815 warnings on camelCase request fields, which follow the existing API convention.
  - The local API was restarted to pick up the changes.
- **UAT (approved D2, UAT only):**
  - Read `ca-renorys-uat-api`: revision `--0000027`, image `8e508db`, `SITE_COLLECTION_ADMINS` set to Cloud Aventa's UPN (not a secret).
  - Removed it with `az containerapp update --remove-env-vars SITE_COLLECTION_ADMINS`. That created revision `--0000028` with the image unchanged; `/health` returned 200.
  - Rollback: set it back with `--set-env-vars`.
  - No other setting was changed, and production was not touched.
- **Documents:**
  - `docs/design/ownership-and-recovery.md` (D3).
  - `docs/design/uat-live-ownership-tests.md` (D4).
  - Specification addendum E.
  - Delivery report P6.17.
  - Feature register row 35.
  - Checklist section 20.
- **Commit:** `c47e939`, local only. `demo_rename.py` was picked up by the first attempt and taken out of the commit before anything else was done. The local file is kept.
- **UAT image deployment (`deploy-uat-image.sh c47e939`, image only, reads no secret):**
  - First attempt:
    - the API image built (ACR run `db4w`, 45 s);
    - the `az acr build --no-logs` client then never returned, and the web image hadn't started;
    - stopped after about 14 minutes with nothing deployed. UAT still ran `8e508db`, which was checked before the rerun.
  - Rerun: the API image was skipped as already built, and the web image built (run `db4x`).
  - Now running: API `ca-renorys-uat-api--0000029`, web `ca-renorys-uat-web--0000026`, both `c47e939` and both ready.
  - API `/health` 200; web 200; `/api/v1/me/counters` without sign-in 401. `SITE_COLLECTION_ADMINS` is still absent.
  - Rollback: `deploy-uat-image.sh 8e508db`.
  - Not verified with a signed-in UAT user (checklist section 20).
- **Not done:**
  - No live access-changing test was run.
  - No existing permission or ownership was changed, including Cloud Aventa's existing assignments.
  - Enforcement was not switched on.
  - No migration was applied and no replica setting was changed.
  - Nothing was pushed or merged, and production was not touched.
  - R7 was not done (not approved).

### 2026-12-12 · Part 6 addendum D: Cloud Aventa's Full Control and break-glass (read-only investigation)

**Prompt:** "RENORYS — Unexplained Full Control Assignments and Break-Glass Configuration" (pasted; saved verbatim as addendum D). "Complete the investigation before proposing remediation. Do not remove Cloud Aventa, System Account or any existing permissions… Do not modify production."

- **Identity used:** the Azure CLI's existing sign-in, which is `CloudAventa@CloudAventa.onmicrosoft.com`. Reads only. No token was printed or stored.
- **Microsoft Graph, reads only:**
  - `/me` and `/me/memberOf` (Cloud Aventa's roles and groups);
  - group lookups and the owners and members of the UAT workspace groups;
  - `auditLogs/directoryAudits` for four workspace groups and for Cloud Aventa as target (30 days);
  - the members of all 83 `sg-…-Owners` groups;
  - the "Polaris Workspace API" service principal.
- **SharePoint:** one read was attempted. It was refused: "App is not allowed to call SPO with user_impersonation scope". No other route was tried and **no consent was requested**.
- **Azure, reads only:**
  - UAT API setting names;
  - the values of three plain (non-secret) settings: `SITE_COLLECTION_ADMINS`, `GOVERNANCE_ADMINS`, `RENORYS_INITIAL_SERVICE_ADMIN`;
  - a Log Analytics query of UAT API console logs for 4–5 December (no provisioning step details found).
- **Not read:** secrets, production settings, and the UAT and production databases.
- **Code:** read only. A code-tracing agent was run, and its key claims were then checked by hand.
- **Changed:** nothing in code, Microsoft 365, UAT or production.
- **Documented:**
  - addendum D in the specification;
  - `docs/design/full-control-investigation-and-break-glass.md`, with the affected-workspace appendix;
  - delivery report P6.16 and N10;
  - register row 34;
  - checklist N10;
  - this entry and the decision entry.
- **Committed locally:** see the commit for this entry.

### 2026-12-12 · Part 6 addendum C: AD groups and scalable Unique Permissions

**Prompt:** "Additional clarification — AD Groups and Scalable Unique Permissions" (pasted; saved verbatim as addendum C). "Do not repeat completed performance optimisation unnecessarily or introduce a new permission engine. Production must remain untouched. Technical ownership enforcement must remain OFF."

- **Code:**
  - API: `permission_scan.py`, `permission_scan_service.py`, `permission_inventory_service.py` (new), `group_snapshot_service.py` (new), `group_service.py`, `xlsx_tables.py` (new), `repositories.py`, `routes/permissions.py`, `schemas.py`, `operation_permissions.py`, `config.py`, `deps.py`, migration `0027_permission_scan_scopes.py` (new).
  - Web: `unique-permissions.tsx` (both themes; Classic now a wrapper), `group-tree.tsx`, `lib/api/client.ts`, `lib/api/types.ts`.
  - Tests: `test_permission_inventory.py` (new); a browser test in `manage-workspace.spec.ts`.
- **Specification:** addendum C appended to `docs/specs/RENSPACE-V1-SPECIFICATION.md`.
- **Local database:** the throwaway `renorys_skiptest` was migrated to `0027`, for the PostgreSQL parity test and the benchmark. The benchmark inserted and then deleted its own tenant (`bench-inv`). `renorys_e2e` is not migrated; it exercises the fallback.
- **Local servers:** the local API was restarted twice on the new code (same script and settings as before). The web dev server kept running with `NEXT_PUBLIC_POLARIS_DEV_USER` set.
- **Tests:**
  - API, full: 1434 passed, 36 skipped.
  - PostgreSQL in isolation: 50 passed, 2 skipped.
  - Browser, full: 88 passed, 2 skipped. `manage-workspace.spec.ts` was rerun on the final API: 8 passed.
  - `tsc` clean; the design check shows the 2 older findings.
- **One intermittent API test, unrelated to this work:** `test_my_requests.py::test_notifications_follow_module_entitlements`.
  - It failed once, because a seeded certification was "due in 9 days" by the clock.
  - It failed the same way on `4665e6b`, run in a temporary worktree that was then removed.
  - It passed on the final run, and was not changed.
- **Benchmark (local, synthetic, not UAT):** 50,002 and 100,004 unique items. Figures in delivery report P6.15.
- **Not done:**
  - no UAT or production database change, and migration `0027` not applied anywhere but locally;
  - no replica change (N6 still awaits your choice);
  - no consent or permission requested;
  - no Microsoft 365 change;
  - nothing run on the CloudAventa UAT workspaces with a signed-in user.
- **Commit and deployment:**
  - Committed `8e508db` locally (the never-commit files excluded).
  - Deployed to UAT with `deploy/uat/deploy-uat-image.sh 8e508db`, image only: no secret read, no setting changed, no migration. ACR runs `db4u` and `db4v` succeeded.
  - API `--0000026` → `--0000027` and web `--0000024` → `--0000025`, both Healthy at 100% of traffic.
  - Verified: `/health` ok with `databaseReady: true`; the new `permission-scan/overview` and `/export` return 401 without a sign-in, with `Server-Timing`; the web returns 200 (22.8 s on the first, cold request, then under 0.1 s).
  - Unchanged: 35 settings and 4 secrets, no `RENORYS_OWNERSHIP_MODEL` (enforcement OFF), no `PERMISSION_SCAN_MAX_DETAILED` (cap 500), min replicas 0, max 1.
  - Rollback: `deploy/uat/deploy-uat-image.sh cf9de04`.
  - Not pushed, not merged; production not touched.

### 2026-12-12 · N6 detailed cost assessment (read only)

**Prompt:** "Before I approve N6, please provide the detailed Azure cost calculation based on our existing RENORYS UAT infrastructure… Do not make any configuration changes yet. This is a read-only cost assessment."

- **Azure, reads only** (subscription "Polaris"):
  - `az containerapp show` for `ca-renorys-uat-api` and `ca-renorys-uat-web` (CPU, memory, scale, rules, profile);
  - `az containerapp env show` for `cae-polapi-perrm346wmhua`;
  - Azure Monitor metrics for both apps over 30 days, via `az rest` (Replicas, UsageNanoCores, WorkingSetBytes, Requests);
  - Consumption `usageDetails` for the subscription with the `rg-polaris-api` filter, 12 Nov–12 Dec, 2 pages and 1,160 records.
- **Failed, with no effect:**
  - `az monitor metrics list` failed on a local CLI extension permission error; the REST API was used instead.
  - The Cost Management query API returned 429 twice; the usage records were used instead.
- **Changed:** nothing in Azure.
- **Documented:** delivery report P6.6a and this entry.
- **Findings:**
  - Every UAT second is billed at the active rate (min 0).
  - No free grant remains: `func-polapi-perrm346wmhua` uses it.
  - The API runs about half of all hours.
  - Run-rate ≈ £24 a month today; min 1 adds ≈ £17 (idle billing) up to ≈ £60 (worst case).
  - A working-hours cron rule adds ≈ £18.
  - The earlier "$110" was a total, not an increment.

### 2026-12-12 · Workspaces V1, Part 6 Phase 1 and addenda A and B; deployed to UAT (`cf9de04`)

**Prompts:**
- **10 December:** "RENORYS — Consolidated Workspaces V1 Stabilisation and Lifecycle Governance Delivery Specification". This asked for:
  - Phase 0 baseline;
  - Phase 1 section B: design preserved, performance at 10k/15k with groups and concurrency, safe timing instrumentation, N5 proposal, Nithish and Service Administrator, N6 cost, migration 0026 plan and the PostgreSQL tests, full validation;
  - a reuse and gap analysis for Phases 2–5, with no lifecycle code.
- **11 December, addendum A:** "Targeted Ownership and Group Membership Display Clarification".
- **11 December, addendum B:** "Existing recertification and automated renewal experience: mandatory clarification".

Constraints: no production change, enforcement OFF, no migration or replica change, and no Microsoft 365 permission, ownership or membership change.

- **State verified first:**
  - Branch `feature/renspace-v1` at `6f96a5b`, nothing pushed.
  - UAT on `5f72fb9` (API `--0000025`, web `--0000023`), read with `az containerapp show`.
- **Specification:** Part 6 and both addenda were appended verbatim to `docs/specs/RENSPACE-V1-SPECIFICATION.md`, with a note on how the addenda were taken and the status line.
- **Code, committed locally** (nothing pushed or merged; detail under Decisions):
  - API:
    - `session.py` (idle ping, pool 20);
    - `inventory.py`, `repositories.py`, `home_service.py`, `restore_service.py`, `routes/home.py`, `routes/dashboard.py`;
    - `page_cache.py` (in-flight sharing, generation);
    - new `request_timing.py` and `main.py`;
    - `workspace_access.py` (domain and provider), `group_members.py`, `group_service.py`, `schemas.py`, `demo_permissions.py`.
  - Web:
    - new `components/shared/workspace-access/` (`access-sections.ts`, `group-tree.tsx`, `access-overview.tsx`);
    - both `workspace-access-panel.tsx` and both `unique-permissions.tsx`;
    - `access-reviews-page.tsx` and `lib/api/types.ts`.
  - Tests:
    - new `test_request_timing.py` and `test_session_ping.py`;
    - `test_page_cache.py`, `test_personal_home.py`, `test_workspace_access.py`, `test_permissions.py`, `test_rbac.py`, `test_inventory_pg.py`;
    - the browser test in `manage-workspace.spec.ts`.
  - Bench:
    - `renspace_pg_bench.py`;
    - new `renspace_pg_groups_seed.sql`.
- **Local only:**
  - **Docker PostgreSQL** `polaris-bench` (port 5433), with throwaway databases:
    - `renorys_perf`: 10,007 workspaces, 52,207 grants;
    - `renorys_perf15`: 15,007 workspaces, 78,310 grants;
    - `renorys_skiptest`: the PostgreSQL-only tests.
  - **Setting up `renorys_perf15`:** the first bootstrap left it without tables. Its schema was copied from `renorys_perf` with `pg_dump -s`, and a second bootstrap then loaded the reference data.
  - **Baseline worktree:** a temporary git worktree `../polaris-perf-base` at `6f96a5b` for the baseline benchmark and the "before" screenshots, with:
    - its own `pnpm install --offline` (Turbopack refused a junctioned `node_modules`);
    - a copy of the web `.env.local`.
  - **Servers:** the local API (port 8000) and web (port 3000) were restarted several times on the new code, with the local licensing administrators set.
  - **Keep-awake:** a background PowerShell task (`SetThreadExecutionState`) for the benchmarks.
  - **Scripts:** evidence and timing scripts in `e2e/perf/` (not committed); bench output and screenshots in the scratch directory.
- **Azure (UAT only; reads unless stated):**
  - Read, for UAT:
    - images, revisions and scale settings;
    - the names of the settings and secrets of `ca-renorys-uat-api` and `ca-renorys-uat-web`.
  - Read, for N6: the Azure Retail Prices API (public, no credential), for Container Apps meters in UK South.
  - Changed: `bash deploy/uat/deploy-uat-image.sh cf9de04`, once. ACR runs `db4s` and `db4t` Succeeded. API `--0000025` → `--0000026`, web `--0000023` → `--0000024`.
  - Verified after:
    - both revisions Healthy with 100% of traffic, on `cf9de04`;
    - `/health` ok, `databaseReady: true`;
    - `/api/v1/me/workspaces`, `/me/counters` and `/me/home` return 401 without sign-in, each with `Server-Timing`;
    - web 200;
    - 35 setting names and 4 secret names, unchanged by the image-only path;
    - `LOG_LEVEL` INFO (a plain setting, read);
    - no `RENORYS_OWNERSHIP_MODEL`, so enforcement OFF;
    - min replicas 0, max 1.
  - No secret value was read.
- **Failures and corrections:**
  - **The machine slept during benchmarks,** spoiling some samples. The keep-awake task did not prevent it. Those readings are marked as spoiled and were re-measured or excluded.
  - **The baseline benchmark hung** on the old code's administrator pages. It was stopped and rerun with those pages skipped and 5 samples.
  - **Bench output was buffered.** Fixed with unbuffered Python and line-buffered filters.
  - **The new request-timing header overwrote the group routes' own `Server-Timing`,** which failed `test_group_read_performance`. It now appends.
  - **Test changes:**
    - Two test expectations changed with Full control and the demo site groups, and were updated.
    - A test was missing an import.
  - **Evidence script:** the Classic Manage page has no "Workspaces" landmark, so the evidence script selects by button.
- **Not touched:**
  - production: no resource, setting, secret or database;
  - Microsoft 365: no permission, ownership, group, site or Team change, and no live reconciliation;
  - FA-TrudoProject-INT, which was not read live;
  - the pending `NonRenSpaceTeams` request;
  - Nithish's, John Smith's and Cloud Aventa's assignments;
  - RBAC and Entra roles;
  - technical ownership enforcement (OFF);
  - UAT scale settings;
  - any migration (`0026` not applied);
  - `deploy/uat/deploy-uat.sh` (not run).
- **Not done:**
  - signed-in UAT timings;
  - N5 (proposal only);
  - N6 (estimate only);
  - Phases 2–5 and addendum B (no code).
- **Follow-up prompt (12 December): "check whether the 15k benchmark is still running…, then continue with the full test suites and the outstanding delivery activities".**
  - **Benchmark:** found stalled by the machine sleeping (no output from 10:42 to about 15:15; little CPU used). It resumed by itself on wake, was not restarted, and completed (exit 0). Three readings spoiled by the sleep are marked in the report. One database connection timed out on wake; the page reported it and answered.
  - **Full API suite:** 1418 passed, 34 skipped.
  - **PostgreSQL tests** on `renorys_skiptest`: 34 passed.
  - **Type and design checks:** `tsc` clean; the design check shows the 2 older findings.
  - **Browser suite, first full run:** 85 passed, 1 failed, 2 skipped. The failure was the create path: the local web server had been restarted without `NEXT_PUBLIC_POLARIS_DEV_USER`, which CI sets.
  - **Browser suite, re-run:** the web server was restarted with that variable (local only; the value is a seed user's UPN). The spec then passed 4/4, and the **full suite re-run** passed 86, skipped 2, failed 0.
  - **Commits:** `2a3cbc8` (performance and timing) and `cf9de04` (display correction), local only, then the documentation commit.
  - **Deployment:** the UAT image deployment above.
  - **Documents:**
    - delivery report Part 6 (P6.1–P6.14);
    - register rows 28–32;
    - checklist section 18 and N7–N8;
    - specification note on the addenda and status;
    - six screenshots `docs/reports/renspace-v1/part6-access-*.png`;
    - this log.
  - **Clean-up:**
    - keep-awake task stopped;
    - worktree `../polaris-perf-base` removed with `git worktree remove --force`, discarding its local copy of the bench script and its `.env.local` copy; the repository's `node_modules` checked intact;
    - databases `renorys_perf` and `renorys_perf15` dropped;
    - kept: the `polaris-bench` container with `renorys_skiptest` and `renorys_e2e`, and the local API and web servers (still running).

### 2026-12-09 · Workspaces V1, Part 5: final targeted UAT refinements; deployed to UAT (`5f72fb9`)

**Prompt:** "RENORYS — Workspaces V1: Final Targeted UAT Refinements" (15 sections): restore the Workspaces name; the staging navigation with every icon kept; My Tasks with three tabs, no nested tabs and each request once, with request details; keep the four-tab My Workspaces; investigate and fix the Create Workspace difference on another computer; investigate the performance regression with measurements only; investigate enrolment authority (Nithish, platform administrators, Service Administrator) and recommend, not implement, an administrative route; full browser suite; commit locally; image-only UAT deployment; an 18-item report. No production change; no push or merge; no migration; enforcement OFF.

- **State verified first:** branch `feature/renspace-v1` at `b8978e8`, nothing pushed; UAT on `556f374` (API `--0000024`, web `--0000022`).
- **Specification:** Part 5 appended verbatim to `docs/specs/RENSPACE-V1-SPECIFICATION.md`.
- **Code, committed locally (nothing pushed, nothing merged):**
  - `7f0c77d`: the name in UI and API strings (about 30 files, strings only); both `nav-config.ts`, `nav-visibility.ts` (`shown`), both sidebars; `my-requests-page.tsx` (one list), new `request-details.tsx`, `my-tasks-page.tsx`, `approvals-page.tsx`, `enrolment-requests.tsx`, `failed-requests.tsx`, `find-access.tsx` (exports); `my_work_service.py` (`family`); `lib/api/my-work.ts`, `lib/api/access-requests.ts`; default theme in `ui-theme.tsx` and `app/layout.tsx`; Classic `create-workspace-page.tsx`; API and browser tests.
  - `5f72fb9`: three browser specs still expecting "RenSpace".
  - The commit after it: 16 screenshots (`docs/reports/renspace-v1/final-*`), the documents (specification, delivery report Part 5, register rows 23 to 27, acceptance checklist section 17 and N5–N6, this log) and a comment in `e2e/playwright.config.ts`.
- **Tests (final tree):** API 1409 passed, 33 skipped (PostgreSQL only). Browser, the full suite from start to finish: 77 passed, 2 failed, 2 skipped, 5 did not run; the failures and the 5 were old-name expectations in two files, which after `5f72fb9` pass (8 tests), so 84 passed and 2 skipped overall. Type check clean. Design check: the same 2 older findings in `restore-jobs.tsx`.
- **Investigation, local only:**
  - Two temporary git worktrees beside the repository (`polaris-perf-old`, `polaris-perf-new`) with `node_modules` linked as a junction, built with `next build --webpack` and served on ports 3101 and 3102: first `452b842` against `556f374`, later `556f374` against `5f72fb9`. Removed at the end (junctions deleted first, then `git worktree remove`; the repository's own `node_modules` checked intact).
  - The local API (port 8000) was restarted with a local `CORS_ORIGINS` that allows those two ports, and with the local licensing administrators; local only.
  - Measurement and capture scripts in `e2e/perf/` (not committed) and a profiling script in the scratch directory. Their output went to the scratch directory.
- **Azure (UAT only; subscription "Polaris", resource group `rg-polaris-api`):**
  - Read: images, revisions, scale, environment-setting **names** and secret **names** of `ca-renorys-uat-api` and `ca-renorys-uat-web`; the values of the non-secret settings `GOVERNANCE_ADMINS` and `RENORYS_LICENSING_ADMINS`, to check whether Nithish is listed (not reproduced in any document); 7 days of the UAT Log Analytics workspace (container start, scale and probe events), queried with `az rest` against the Log Analytics query API.
  - Changed: `bash deploy/uat/deploy-uat-image.sh 5f72fb9`, once. ACR runs `db4q` and `db4r` Succeeded; API `--0000024` to `--0000025`, web `--0000022` to `--0000023`.
  - Verified after: both apps Running on `5f72fb9`; the new revisions Healthy with 100% of traffic (the web revision reported its health once its first replica started); `/health` ok; three `/api/v1/me/*` endpoints 401 without sign-in; the web 200 with the Modern default; setting names (35, same fingerprint) and secret names unchanged; no `RENORYS_OWNERSHIP_MODEL`, so enforcement OFF; min replicas still 0. No secret value was read.
  - Not run: `deploy/uat/deploy-uat.sh`; any migration (`0026` still not applied to UAT); any rollback exercise; any change of scale settings.
- **Failures and corrections along the way:**
  - Turbopack refused to build in a worktree whose `node_modules` is a junction outside its root; both builds used `--webpack`.
  - The browser on ports 3101 and 3102 was refused by the local API's CORS rule until the API was restarted with those origins. Stopping the API's task did not free port 8000; the process was stopped by port.
  - `az monitor log-analytics query` failed with a permission error in its extension, and Git Bash rewrote resource ids as paths; the queries were made with `az rest` from PowerShell instead.
  - An edit to `my-requests.spec.ts` matched its end anchor too early and inserted text in many places; the file was restored from git and edited again with a start offset (the file has CRLF line ends).
  - In a spec, the dialog's Close button matched two elements; the test presses Escape instead. A type error (`AccessRequest.open` does not exist) was corrected to the status check.
  - Two API tests expected the old role names, and browser specs expected the old names or the old My Requests layout; updated in `7f0c77d` (six specs) and `5f72fb9` (three more, found by the full run).
  - The full browser run cleared `e2e/test-results`, which held the first before-and-after captures and timing files. They were made again (into the scratch directory) on production builds of `556f374` and `5f72fb9`. A first set of "after" captures taken on the development server was replaced, because its timings are not comparable with a production build.
  - A screenshot suggested an ordinary user saw more of the sidebar after the change. Checked: the local person holds those capabilities and every entitlement (local enforcement is off); in `556f374` the same entries sat below the fold. No change in who may see what.
- **Not touched:** production (no resource, setting, secret or database); Microsoft 365 (no permission, ownership, group, site or Team; no live reconciliation); the pending `NonRenSpaceTeams` request; Nithish's and John Smith's permissions; Entra roles and RBAC assignments; service ON/OFF configuration; technical ownership enforcement (OFF); UAT scale settings.
- **Not done:** signed-in UAT validation; the administrative enrolment route (recommendation only); min replicas for UAT (decision needed).

### 2026-12-08 · RenSpace V1, Part 4: consolidated UAT findings and targeted refinement; deployed to UAT (`556f374`)

**Prompt:** "RENORYS — RenSpace V1 Consolidated UAT Findings and Targeted Refinement" (17 sections): continue from the baseline on `feature/renspace-v1`; implement the consolidated UAT improvements only (four-tab My Workspaces, simplified navigation and My Tasks, governance wording, access sources, Teams against SharePoint-only access, Find & Request Access, synchronisation times, enrolment approval, Access Governance scope, performance at 10,000 to 15,000 workspaces); keep enforcement OFF; no production change; no push or merge; image-only UAT deployment; one final report.

- **State verified first:** branch `feature/renspace-v1` at `1941cc8`, nothing pushed; UAT on `452b842` (API `--0000023`, web `--0000021`), read with `az containerapp show`.
- **Specification:** Part 4 appended verbatim to `docs/specs/RENSPACE-V1-SPECIFICATION.md`.
- **Code, committed locally (nothing pushed, nothing merged):**
  - `58951e5` (API): `enrolment_service.py` (new); enrolment, answer, team-link and paged-review routes and their entries in `operation_permissions.py`; four views, role filter, `access_many`, `due_sites`, `set_governance` in both inventory stores; access summary and details, the three times and `Registered only` in `inventory_service.py`; `team_link` in the site provider; paged Access Reviews in `governance_service.py`; search summary in `access_request_service.py`; capabilities and the `m-tasks` counter; tests.
  - `76f834b` (UI and remaining API): four-tab My Workspaces panel and filters; `resolveInventoryView`; access paths, governance badge, Open Teams and the times tooltip in `inventory.tsx`; `enrolment-requests.tsx`, `my-tasks-page.tsx`, `workspace-guest-access.tsx` (new); navigation in both themes; paged Access Reviews page; existing-access block in Find & Request Access; label renames.
  - `556f374`: lighter My Tasks load (no second requests call; `?mine=true` on the enrolment list; decided requests not re-checked), favourite button waits for the details, browser specs updated and `renspace-refinement.spec.ts` added, PostgreSQL parity for the new queries, two more API tests, benchmark set `refinement`.
  - The commit after it: 28 screenshots and the documents (specification, delivery report Part 4, register rows 17 to 22, acceptance checklist section 16, this log).
- **Tests (final tree):**
  - API: 1409 passed, 33 skipped (PostgreSQL only).
  - The 33, against a throwaway local database (`renorys_skiptest` in the local `polaris-bench` container, created and dropped by the run, schema at `0026`): 33 passed.
  - Browser, full suite of 84 before the last fixes: 76 passed, 6 failed, 2 skipped. After the fixes the failed specs and every spec touching the changed code were re-run and pass (five specs, 40 tests; then six specs, 42 tests; the refinement spec again, 10 tests). The whole suite was not run again from start to finish after the last fixes.
  - Type check clean. Design check: the same 2 older findings in `components/shared/restore-jobs.tsx`.
- **Benchmark:** throwaway database `renorys_perf` in the local container, seeded with 10,000 and then 15,000 workspaces; figures in the delivery report, P4.6. Dropped afterwards.
- **Local services:** the local API (port 8000) was stopped and started twice to pick up new code. The web development server was left running.
- **Failures and corrections along the way:**
  - The first full browser run was started while the specs were still being edited and was stopped part-way; it left an open access request in the local test data, which made the next run fail until it was cancelled through the API.
  - New spec: a wait on a control that isn't always present timed out; selectors inside My Tasks matched the embedded page's own tabs; the requester is shown by short name; the access paths load after the heading. All corrected in the spec.
  - Six browser failures in the full run traced (from a recorded network trace) to My Tasks opening slowly after a change, then to requests left open by the failed tests. Fixed in the product (three changes above), not by lengthening timeouts.
  - I first called one of those failures a regression in who is offered the Approvals tab. That was wrong: the capability was correct and the page was still loading.
  - A favourite left set between runs exposed a loose button name in an older test and a small real race in the details' star button. Both fixed.
  - Two benchmark readings were spoiled when the laptop slept mid-run; they were measured again.
  - A benchmark edit script failed half-way on a non-unique anchor (the seed change had applied, the benchmark change had not); re-run with a unique anchor.
  - One `pytest` run of three files in a different order failed a notifications test; it passes in the suite's own order and alone. Order-dependent shared state in the tests, not a product change. Not fixed.
  - A scratch-directory clean-up command (`rm -rf *` after `cd`) was refused by the safety check and not run; the trace was read straight from its archive instead.
- **Azure (UAT only; subscription "Polaris", resource group `rg-polaris-api`):**
  - Read: images, revisions, scale, environment setting **names** and secret **names** of `ca-renorys-uat-api` and `ca-renorys-uat-web`. No secret value was read or printed.
  - Changed: `bash deploy/uat/deploy-uat-image.sh 556f374`, once. The first attempt (8 December, about 23:48 UTC) built both images (ACR runs `db4n` API and `db4p` web, both Succeeded) and then lost its network connection (a DNS failure in the Azure CLI while polling, the laptop having slept) before updating the apps; nothing in UAT had changed. The state was checked (both runs Succeeded, both apps still on `452b842`) and the script run once more on 9 December: it found both images already built, built nothing, and updated the two apps. API `--0000023` to `--0000024`, web `--0000021` to `--0000022`.
  - Verified after: both apps Running on the new image, the new revisions Healthy with 100% of traffic (the previous revisions kept, inactive traffic 0); `/health` ok, storage postgres, database ready; `/api/v1/me/workspaces`, `/api/v1/inventory/enrolments?mine=true` and `/api/v1/governance/access-reviews/page` answer 401 without sign-in; the web answers 200; the API's environment-setting **names** are unchanged (fingerprint `be7398566378ef9c` before and after) and its secret **names** are unchanged (`azure-client-secret`, `database-url`, `sharepoint-cert-pem`, `sharepoint-key-pem`); no `RENORYS_OWNERSHIP_MODEL` setting, so the ownership model is the default `native` and technical ownership enforcement is OFF. No secret value was read.
  - Not run: `deploy/uat/deploy-uat.sh`; any migration (`0026` is still not applied to UAT); any rollback drill.
- **Not touched:** production (no resource, setting, secret or database); Microsoft 365 (no permission, ownership, group, site or Team was changed, and no live reconciliation was run); the pending `NonRenSpaceTeams` enrolment request and all other UAT data; technical ownership enforcement (OFF); service ON/OFF configuration; Entra roles and RBAC assignments.
- **Not done:** signed-in UAT validation; the six separate blockers listed in the instruction.

### 2026-12-08 · RenSpace V1, Part 3: final closure and UAT acceptance preparation; deployed to UAT (`452b842`)

**Prompt:** "RenSpace V1 — Final Closure and UAT Acceptance Preparation": continue from `4c3cff3` on `feature/renspace-v1`; ten sections (technical ownership identity, single-owner workspaces, standalone SharePoint sites, Teams channels deferred, audit of service-entitlement refusals, performance at 30,000 registered workspaces, UAT deployment security, live validation plan, acceptance checklist, remaining safe development). No production change; no global enforcement; no live ownership change. The instruction was cut off in its last sentence ("…identifying only completed outstanding items, genuine").

- **Specification:** Part 3 appended verbatim to `docs/specs/RENSPACE-V1-SPECIFICATION.md`, with a note of the truncation.
- **Code, committed locally on `feature/renspace-v1` (nothing pushed, nothing merged):**
  - `6ff0eb5`: `denial_audit.py` and the guard in `routes/entitlements.py`; administrator-exception stage in `domain/approval.py` and `workspace_change_service.py`; exception dialog in `workspace-changes.tsx`; `lib/api/renspace.ts`; `docs/security/service-refusal-audit.md`; tests.
  - `452b842`: `domain/standalone_ownership.py`, `providers/standalone_sites.py`, `services/standalone_ownership_service.py`, changes to `ownership_service.py`, `deps.py`, `routes/access.py`, `operation_permissions.py`; Ownership Reconciliation page. Performance: `agent_registry_service.py`, `inventory_service.py`, `governance_service.py`, `renspace_service.py`, `home_service.py`, `db/repositories.py`, new `page_cache.py`, `main.py`, `config.py`, `routes/home.py`, `routes/dashboard.py`; migration `0026_workspace_owner_lookup.py`; Guest Access pager; `scripts/bench/renspace_pg_bench.py` and its seed; tests.
  - The commit after it: `e2e/tests/renspace-closure.spec.ts`, four screenshots, and the documents (specification, register, ownership design, acceptance checklist, security procedure sections 7.4 and 7.6, UAT README, delivery report, this log).
- **Tests (final tree):**
  - API: 1397 passed, 33 skipped (PostgreSQL only).
  - The 33, against a throwaway local database (`renorys_skiptest` in the local `polaris-bench` container, created and dropped by the run, schema at `0026`): 33 passed.
  - Browser: 76 tests, 74 passed, 2 skipped (the two opt-in tests explained in the delivery report).
  - Type check clean. Design check: the same 2 older findings in `components/shared/restore-jobs.tsx`.
- **Benchmark:** throwaway database `renorys_perf` in the same local container, 30,000 seeded workspaces; this release and, from a temporary git worktree of `1884aa6`, the previous one. Figures in the delivery report, section P3.2. The database was dropped and the worktree removed afterwards.
- **Failures and corrections along the way:**
  - The first benchmarks were wrong: a scheduled tenant sync ran inside the benchmark process and contended; benchmark processes left behind by stopped tasks (some from the previous day) were still running and skewed the timings. The sync is now disabled in the benchmark, and the stray processes were stopped.
  - Git Bash rewrote request paths that began with `/` into Windows paths (404s). Paths are passed without the leading slash.
  - An unbounded baseline run of the previous release did not return its first page in 20 minutes and was stopped. It was replaced by a bounded one (90 seconds a page, reporting the statements issued).
  - The machine slept for about 100 minutes during a database test run; one test failed with a timeout. Re-run: 33 passed.
  - Two edit scripts failed because a backslash was lost in a heredoc; the files were unchanged, and the edits were made directly.
  - **Two defects in this phase's own work, found by the full suites and fixed before committing:** `GET /ownership/technical-identities` was missing from the permission map (`test_rbac.py`; it would have answered 403 under enforcement); and after the list was moved to database paging, a search on the administrator's list failed on PostgreSQL (a bind value set on one branch only), found by the browser test and the repository test.
  - The local API (pre-Part-3 code) was stopped and restarted twice with the new code before the browser runs.
- **Azure (UAT only), account `CloudAventa@CloudAventa.onmicrosoft.com`, subscription "Subscription Polaris":**
  - Read: image names, revision names, setting **names** and secret **names** of `ca-renorys-uat-api` and `ca-renorys-uat-web`; recent registry runs. No value of any secret or setting was read.
  - **Deployment:** `bash deploy/uat/deploy-uat-image.sh 452b842`. The first run built both images (registry runs `db4k`, `db4m`, about 15:49 to 15:55 UTC) and then **failed** on a local DNS error (`management.azure.com` not resolved) before either app was updated; UAT stayed on `4c3cff3`. Run again inside the drill at 16:06 UTC: revisions `ca-renorys-uat-api--0000021`, `ca-renorys-uat-web--0000019`.
  - **Rollback drill for the current release:** the first drill began before it was known that the deployment had failed, so its "rollback" redeployed the release already running and proves nothing. Repeated: `452b842` → `4c3cff3` (16:09 to 16:14 UTC; `--0000022`, `--0000020`) → `452b842` (16:14 to 16:16 UTC; `--0000023`, `--0000021`). After each step: `/health` ok, API 401 without a token, setting-name fingerprint `a32a4ed498a3d114` and the same four secret names.
  - Final state: both apps on `452b842`. New routes answer 401 without a token.
  - **Not applied:** migration `0026` (the image-only script runs no migration).
  - No identity, role assignment, secret or setting was created, changed or removed.
- **Not done, by instruction:** `deploy/uat/deploy-uat.sh` was not executed; no production resource read or changed; no credential rotated; no Microsoft 365 object created or changed; the proposed technical ownership account was not looked up, created or configured; ownership enforcement not enabled anywhere; no channel owner or member changed; nothing published in Teams; MFA not bypassed (no signed-in UAT check was made).
- **Secrets:** none read, printed or written. Local database passwords were read by scripts from the local container at run time and filtered from all output; scratch logs were deleted.

### 2026-12-07 · RenSpace V1, Part 2: outstanding implementation, UAT rollback drill, deployed to UAT (`4c3cff3`)

**Prompt:** "RenSpace V1 — Outstanding Implementation and UAT Acceptance": continue from UAT `91d1072` on `feature/renspace-v1`; 18 sections; deploy to UAT with the isolated mechanism; no production change; no global ownership enforcement; consolidated report with screenshots.

- **Specification:** Part 2 saved verbatim in `docs/specs/RENSPACE-V1-SPECIFICATION.md` (`8919003`); status note added at the top.
- **Code, committed locally on `feature/renspace-v1` (nothing pushed, nothing merged):**
  - `b3617cf` stage 5: previous navigation hierarchy restored; RenSpace display labels in Administration.
  - `8748895` stage 6: `workspace_change_service.py` and routes; direct owner changes closed; `RENORYS_ADMIN_OWNERSHIP_CHANGES` (default off).
  - `694506c` stage 7: `review_scope_service.py`; review decisions; changes in My Requests, Approvals, Guest Access; guest expiry lapse in the reconcile loop.
  - `439d8ca` stage 8: ownership preview, run records, rollback, standalone assessment, administrator routes.
  - `385f711` stage 9: UI for change requests, Guest Access, review decisions, Ownership Reconciliation; `e2e/tests/renspace-governed-changes.spec.ts`.
  - `731840f` stage 10: guard on `deploy/uat/deploy-uat.sh`; bounded Guest Access; security finding; ownership design document; UAT README.
  - `4c3cff3` stage 11: notification visibility test; `e2e/tests/renspace-evidence.spec.ts` (opt-in, `EVIDENCE=1`) and its exclusion from the default suite; acceptance checklist; register; delivery report and screenshots; this log.
- **Tests (final tree):**
  - API: 1331 passed, 27 skipped.
  - The 27 skipped, against a throwaway local Postgres database (`renorys_skiptest` in the local `polaris-bench` container, created and dropped by the run): 27 passed.
  - Browser: 70 tests: 68 passed, 2 skipped (explained below).
  - Type check clean. Design check: 2 findings, both in `components/shared/restore-jobs.tsx`, older than this work.
  - Scale check: `renspace_scale.py` (scratch, not committed) with 30,000 registered workspaces in memory; figures in the delivery report.
- **Failures and corrections along the way:**
  - A command that would have run `deploy/uat/deploy-uat.sh` to demonstrate its new refusal was blocked by the session's safety classifier before anything ran. The guard was then checked by reading it and with `bash -n` only. **The script was never executed.**
  - One browser test failed in the first full run because a page was edited while the suite was running (hot reload). It passed on re-run and in the final full run.
  - The first evidence run asserted the wrong sidebar labels and the wrong landing view id; corrected. Classic sidebar pictures were retaken in a taller window so the whole navigation fits.
  - New test for the bounded guest list assumed seed guests that the fixture doesn't have; rewritten.
- **Azure (UAT only), account `CloudAventa@CloudAventa.onmicrosoft.com`, subscription "Subscription Polaris":**
  - Read: image names, revision names, setting **names** and secret **names** of `ca-renorys-uat-api` and `ca-renorys-uat-web`; registry tags. No value of any secret or setting was read.
  - **Rollback drill** with `deploy/uat/deploy-uat-image.sh`: `91d1072` → `552fac8` (22:00 to 22:02 UTC; revisions `ca-renorys-uat-api--0000018`, `ca-renorys-uat-web--0000016`) → `91d1072` (22:02 to 22:04 UTC; revisions `--0000019`, `--0000017`). After each: `/health` ok with `databaseReady`, `graphConfigured`, `authMode: required`; web 200; API 401 without a token; setting names and secret names identical. Signed-in behaviour was not checked.
  - **Deployment:** `bash deploy/uat/deploy-uat-image.sh 4c3cff3`, 22:28 to 22:34 UTC. Images `renorys-uat-api:4c3cff3` and `renorys-uat-web:4c3cff3`; revisions `ca-renorys-uat-api--0000020`, `ca-renorys-uat-web--0000018`. Validated without signing in: `/health` ok (`databaseReady`, `graphConfigured`, `authMode: required`); web 200; seven RenSpace API paths, including the new ones and one with a forged identity header, all 401; setting names and secret names identical to before; none of the ownership settings present. Rollback: the same script with `91d1072`.
- **Not done, by instruction:** no production resource read for secrets or changed; no credential rotated; no Microsoft 365 object created or changed; ownership enforcement not enabled anywhere; nothing published in Teams; MFA not bypassed (no signed-in UAT check was made).
- **Local only:** entitlement enforcement was switched on and off, and one demo person given and stripped of roles, by the evidence spec against the local database. Left off and cleared.
- **Secrets:** none read, printed or written. API start-up output was passed through a filter that redacts connection strings.

### 2026-12-07 · RenSpace V1: specification received; stages 1 to 4 implemented; deployed to UAT (`91d1072`)

Prompt: the RenSpace V1 specification (sections 2 to 14; section 14 cut off at "Where supported, review:"), with authorisation to implement, test and deploy to UAT, not production. Every action:

- **Docs first (`b9c9078`):** specification saved as `docs/specs/RENSPACE-V1-SPECIFICATION.md` with a note of where it stops; register no longer blocked on it.
- **Code, in stages (local commits, nothing pushed):**
  - `8fff5e0` stages 1 and 2: palette tokens, navigation, landing page, `GET /me/renspace`, `GET /me/renspace/guests`, Guest Access page.
  - `25da678` stage 3: ownership model, `GET /workspaces/{id}/ownership`, `POST /workspaces/{id}/ownership/reconcile`, both in `operation_permissions.OPERATIONS`, the ownership panel, `docs/design/renspace-ownership.md`.
  - `e5d34a0` stage 4: My Requests and Access Reviews columns; approval actions wrap.
  - `91d1072`: `deploy/uat/deploy-uat-image.sh`, `docs/RENSPACE-V1-ACCEPTANCE-CHECKLIST.md`, register, handover pointer, Decisions entry.
  - See Decisions, "RenSpace V1".
- **Tests run:**
  - API suite: 1271 passed, 27 skipped (was 1250 at the baseline; 9 RenSpace and 12 ownership tests added).
  - Browser suite, local, both themes: 58 passed, 2 skipped. `renspace.spec.ts` is new (16 tests).
  - `tsc --noEmit` clean. Design check: only the two findings in `restore-jobs.tsx` that predate this work.
  - First regression run had 4 failures, none a product defect: Migrations had moved to Operations (test updated); a save race in `find-access.spec.ts` (test fixed); and the administration spec needs Eleanor as a licensing administrator, which my restart of the local API had not set.
- **Local environment (not UAT, not production):**
  - The local API on port 8000 was stopped and restarted four times to load new code, from a scratch script that reads the local Docker Postgres password without printing it. `RENORYS_LICENSING_ADMINS` was set locally for the administration spec.
  - Once, it ran with `RENORYS_OWNERSHIP_MODEL=business`, a seeded demo person as technical owner and `ws-cedar` designated, to drive the enforced flow through the UI against the in-memory provider (assessment, refusal for a non-designated workspace, refusal for a non-administrator, reconciliation, history, technical owner not revocable). Then restarted on the defaults. The four reconciliation audit events remain in the local e2e database.
  - Throwaway Playwright scripts for screenshots were created under `e2e/tests/` and deleted in the same command; none is committed.
  - `git stash` and `git stash pop` were run once in error while checking lint; the working tree was verified intact afterwards.
- **UAT deployment:** `bash deploy/uat/deploy-uat-image.sh HEAD` at `91d1072`.
  - ACR runs `db4f` (API) and `db4g` (web). API revision `ca-renorys-uat-api--0000017`, web `ca-renorys-uat-web--0000015`, both `:91d1072` (previously `:552fac8`).
  - **Image only.** No secret was read, set or printed; no production resource was read; no UAT setting changed. Two non-secret values (client id, tenant id) were read from the UAT API's own environment for the web build.
  - No migration: this branch adds none. No database dump was taken, because that needs the database credential; rollback is `bash deploy/uat/deploy-uat-image.sh 552fac8`.
- **UAT validation (unauthenticated only):**
  - `/health`: ok, Postgres ready, Graph configured, auth required.
  - `/me/renspace`, `/workspaces/{id}/ownership` and its `reconcile` return 401 without a token (present and protected).
  - Web returns 200 with the new title. API log: "Workspace ownership model: native (not enforced)"; no ownership setting exists in UAT; no start-up error.
  - **Not validated:** anything behind sign-in. UAT requires an Entra sign-in that this session does not have; that is the acceptance checklist.
- **Microsoft 365 / Entra / Neon:** no change. No workspace's owners were changed anywhere. The ownership model is off in UAT.
- **Production:** untouched. Not deployed, no configuration read or changed, RBAC enforcement not altered. The credential rotation and production remediation blockers remain open.
- **Not done:** the ownership model against Microsoft Graph (needs a technical identity and test workspaces from the owner); the specification after section 14's cut-off; an ownership-change request workflow; standalone sites and channel owners. Nothing was pushed to `origin`.

### 2026-12-07 · RenSpace V1: development initiation (branch created; specification not received)

Prompt: start RenSpace V1 on `feature/renspace-v1` from the baseline tag, keep SaaS Administration V1 frozen, work in stages (implement, validate, register, commit, freeze), no production change, UAT deployment at the end coordinated with the credential isolation workstream. The prompt said the full specification followed; only three screenshots arrived. Every action:

- **Read:** `CLAUDE.md`, `AGENTS.md`, `docs/FEATURE-COMPLETION-REGISTER.md`, `docs/SAAS-ADMIN-V1-HANDOVER.md`, the December entries of this log, `docs/design-system.md`.
- **Git:**
  - Confirmed `saas-admin-v1-dev-baseline-2026-12-07` resolves to `829a0bd`, the same commit as `feature/licensing-entitlements`.
  - Created `feature/renspace-v1` from the tag (local only, not pushed).
  - The untracked files present before this session (`Inputfile/`, `services/api/app/store/demo_rename.py`, `services/api/scripts/bench/*`, `test-results/`) were left untouched and uncommitted.
- **Specification received (screenshots only):**
  - The roadmap: RenSpace V1 covers branding, colours, navigation, unified inventory, business ownership, technical ownership, access management and recertification.
  - The branding card: "RenSpace", "Powered by RENORYS", "Your workspaces. Every stage. One place.", the six verbs (Create, Request, Approve, Manage, Recertify, Govern), "Business ownership without native administrative privileges.", "by REN-IT | Create. Govern. Protect.".
  - The colour palette, twelve colours visible and the screenshot cut off below them: Navigation Navy `#111F35`, Deep Navy `#0D192C`, Hero Background `#112C4D`, Primary Action Blue `#196BE1`, Selected Menu Blue `#195FC4`, Brand Cyan `#39C5F2`, Page Background `#F3F6FA`, Card Background `#FFFFFF`, Primary Text `#12233D`, Success Teal `#0D9488`, Pending Amber `#D97706`, Security Risk Red `#DC2626`.
- **Not received:** the functional, architectural, navigation and UI requirements, and anything in the palette below the twelfth colour. A search of the repository found no RenSpace specification (`docs/specs`, `docs/design`; "RenSpace" appears only in the register and the handover).
- **Orientation (read-only, no change):** the surfaces a branding stage will touch are `lib/branding.ts`, `components/app-shell/nav-config.ts`, the Modern and Classic sidebars, and the theme tokens in `app/globals.css`. "Workspace Governance" as a display name appears in 45 files (web, API, tests); the internal service identifiers stay as they are, per the prompt.
- **Docs:** `docs/FEATURE-COMPLETION-REGISTER.md`: RenSpace V1 moved from Planned to Blocked on the specification, with the branch named. This entry.
- **Not done:** no code change, so no Decisions entry. No stage implemented: the screenshots do not say where the palette applies (RenSpace only or the whole RENORYS shell; Modern, Classic or both), what the navigation becomes, or what any functional stage requires. No deployment, no UAT or production change, no Azure, Entra or Neon change, no push.

### 2026-12-07 · SaaS Administration V1: finalise, freeze and progress (items A–I, baseline)

Prompt: complete only items A–I, freeze the completed functionality in a feature completion register, treat the credential exposure as a separate release blocker, deploy to UAT only, push without any production deployment, and establish a development baseline. Every action:

- **Code (commit `7f2256a`):** items A–I; see Decisions, "SaaS Administration V1 finalisation".
- **Docs:**
  - `docs/security/credential-rotation-procedure.md` (in `7f2256a`);
  - `docs/FEATURE-COMPLETION-REGISTER.md`, `docs/SAAS-ADMIN-V1-HANDOVER.md` and this log (`552fac8`).
- **`vercel.json`:** Vercel deployments disabled for `feature/licensing-entitlements` only.
- **Tests:**
  - API: 1250 passed, 27 skipped.
  - Postgres repository tests: 24 passed; 1 failed (`test_the_approval_stages_round_trip`). That failure predates this work (`admin_override` was removed in `addaf62`) and is in the backlog.
  - Browser tests: 30 of 30 passed (`administration`, `my-workspaces`, `personalised-access`, `identity`, `find-access`, `my-requests`, `workspace-governance`). `my-workspaces` "every counter is its rows" passes with 51 rows (item G).
  - `tsc` clean.
  - New tests were checked against the old code: A and F fail on it.
- **Local:**
  - Restarted my local API on port 8000 twice.
  - The e2e appointed `gov.admin` as Service Administrator in the local `renorys_e2e` database, through Eleanor.
- **UAT data (item I):**
  - jp.krish's Workspace Governance User assignment was extended by 30 days, from 2026-12-07 23:59 to 2027-01-06 23:59 UTC. This was a direct record update with an audit event "extended role assignment" (`uat/extend_jp.py`).
  - Nothing else changed: the migration-requester assignment and nithish's 4 assignments are unchanged.
- **UAT backups** (`C:\Users\renjp\RENORYS-UAT-backups\uat-20261207\`):
  - `renorys_uat-20261207-pre-finalisation.dump`, before the deploy;
  - `renorys_uat-20261207-baseline.dump`, after (SHA-256 begins `2fc78df8d36f5aae`).
  - Both at Alembic `0025`. No migration.
- **Pre-deploy check (read-only, in-process against UAT with the new code):** Cloud Aventa stays Service Administrator through its explicit assignment. This prompted the `resolve` fix in item A.
- **UAT deploy:**
  - `bash deploy/uat/deploy-uat.sh 552fac8` (ACR db4d and db4e). API `ca-renorys-uat-api--0000016` and web `ca-renorys-uat-web--0000014`, both `:552fac8`.
  - No commercial recipients were supplied, so the configuration is pending.
- **UAT checks:**
  - `/health` ok and web 200. Administration, `workspaces?mine=true` and directory status return 401 to unauthenticated callers.
  - Cloud Aventa is the only Service Administrator. Enforcement is on and all five services are ON.
  - John Smith and Arjun Patel have no access, and are refused saving before any data or confirmation. Cloud Aventa removing itself asks for confirmation.
  - The **scheduled directory sync ran by itself** at 07:22 UTC: 37 users and 182 groups, completed.
- **Production (read-only):** image `polaris-api-func:addaf626…`, `/health` ok, `origin/master` `addaf62`. Nothing changed.
- **Credential scan before push:** no Neon password, Postgres URL with a password, client-secret literal or Entra secret shape in `origin/master..HEAD` or the working tree. Counts only were printed.
- **Git:** pushed `feature/licensing-entitlements` to `origin`, and tagged `saas-admin-v1-dev-baseline-2026-12-07` (annotated: development baseline with a security release blocker). No pull request and no merge. `master` untouched.
- **Not done:** no production change; no credential rotation (awaiting approval of the procedure); no Entra or Neon change; RenSpace not started.

### 2026-12-07 · Independent execution, deferred manual acceptance: security review, fixes, UAT deploy `53baebb`

Prompt: complete every outstanding correction, security investigation and regression check that can safely be done, deploy to UAT only, and report back. Manual acceptance and production stay unapproved until the user confirms. Every action:

- **Security review:** an independent reviewer read `git diff e27d0b1..3c5dbce`, read-only. It reported 9 findings, all confirmed in the code. 7 were fixed (see Decisions, "security review fixes"), and 2 are left as owner decisions.
- **Code (commit `53baebb`, local):**
  - `administration.py`, `user_access_service.py`, `rbac_service.py`, `service_admin_service.py`, `licence_monitor.py`;
  - tests in `test_user_access.py` and `test_service_admin.py`;
  - `e2e/tests/administration.spec.ts`: Users & Access and the user panel, both themes;
  - `docs/reports/production-security-remediation-plan.md`.
- **Tests:**
  - **API:** 1238 passed, 26 skipped (13 more than before; no existing assertion changed). The 45 administration tests pass.
  - **e2e `administration.spec.ts`:** 5 passed.
  - **Regression specs:** 28 of 30 passed in the combined run.
    - `find-access` failed once in the combined run, then passed 5 of 5 on its own.
    - `my-workspaces`: 2 failures, both caused by local test data and existing behaviour, not by this change:
      - "a site just created is in Sites I Own at once" is an existing race. `workspace_service._execute` saves the request as Completed before the workspace and its inventory entry exist. Reproduced directly against the API on the pre-SaaS code (`e27d0b1`, run from a temporary worktree, since removed). Left for a separate change to the provisioning path.
      - "every counter is its rows": my 4 probe workspaces, with Amara as second owner, took her to 51 sites in the long-lived local `renorys_e2e` database. The list pages at 50, with Load more, and the spec assumes a single page. Test data growth; the test was not changed.
  - `tsc` clean.
- **Local:** stopped and restarted my own local API on port 8000 three times: to load the fixes, to run the `e27d0b1` comparison, and to return to the current code.
- **UAT backup:** `C:\Users\renjp\RENORYS-UAT-backups\uat-20261207\renorys_uat-20261207-pre-security-fixes.dump` (`pg_dump -Fc`, Alembic `0025`). No migration was needed.
- **UAT deploy:** `bash deploy/uat/deploy-uat.sh 53baebb` (ACR runs db4b and db4c). API revision `ca-renorys-uat-api--0000015`, web `ca-renorys-uat-web--0000013`, both `:53baebb`. No settings changed.
- **UAT checks:**
  - `/health` ok and web 200.
  - Every administration route returns 401 to unauthenticated callers, including PUT, and to a header-only identity.
  - **In-process with UAT's settings** (`uat/saas_validate.py read`, `uat/sec_validate.py`):
    - Cloud Aventa is the only Service Administrator. Enforcement is on and all five services are ON.
    - jp.krish (2) and nithish (4) assignments are unchanged. John Smith and Arjun Patel have no access.
    - John Smith and Arjun Patel are refused saving, both with no change and when removing an administrator, before any confirmation. This wrote 4 "refused privileged operation" audit events in UAT.
    - Cloud Aventa removing itself asks for confirmation and changed nothing.
- **Production (read-only):** the image is still `polaris-api-func:addaf626…` and `/health` ok. `/administration/services` returns 404, since the route doesn't exist there. Nothing was changed.
- **Incident: credentials printed to this session's output.**
  - A malformed shell command (an `export` with no arguments) printed the environment after `uat/env.sh` had loaded it into memory. That included the UAT `DATABASE_URL` (Neon owner credential), `AZURE_CLIENT_SECRET` and a local session token.
  - The values went only into this session's output and local transcript. They were not written to Git, logs, reports or any external service.
  - Reported to the user with a recommendation to rotate. The Neon owner and the app registration secret are shared with production, so rotation is the owner's decision.
- **Not done:** no production change; no Microsoft 365, Entra or app-setting change; no change to approved UI designs or service activation settings.

### 2026-12-07 · SaaS Administration V1 (unattended run): stages 1–6, deployed to UAT `d7e56a5`

The user's final SaaS Administration specification, to implement and test in UAT only, with production unchanged. Every action:

- **Investigated (read-only):**
  - **UAT** (`renorys_uat`, through the probe scripts in the scratchpad `uat/`):
    - entitlement config, every role assignment, and John Smith's and others' effective access;
    - Log Analytics: no 403s for him in 7 days.
  - **Production** (read-only):
    - Function App `func-polapi-perrm346wmhua` app settings, names and non-secret values only. There are no `RENORYS_*` settings, and `GOVERNANCE_ADMINS` is set.
    - The `neondb` database, through a `postgres:18` container in a read-only transaction:
      - no `entitlement-config` record (so enforcement is off), no `rbac-assignment` records, 10 principals, Alembic `0025`;
      - John Smith's `principals` row was created 2026-12-06 22:08 UTC.
  - **Root cause:** see Decisions.
- **Code and commits (local, branch `feature/licensing-entitlements`):**
  - `4ac5b5d` stage 1;
  - `7dc4344` stage 2;
  - `9f9fc1c` stages 3–5 API;
  - `c09d943` stages 3–5 UI with `e2e/tests/administration.spec.ts`;
  - `d7e56a5` UAT deploy settings.
  - See Decisions, "SaaS Administration V1".
- **Tests:**
  - **API:** `pytest tests` gave 1225 passed, 26 skipped, three runs in a row. It includes `tests/test_service_admin.py` (15) and `tests/test_user_access.py` (17).
  - **The earlier failure:** one run had failed `test_my_requests::test_notifications_follow_module_entitlements`. A certification reminder appeared in the test's notification store. It did not reproduce: that file alone, all files up to it, and three full runs all passed. Recorded as an intermittent ordering issue. The assertion was not changed.
  - **Front end:** `tsc` clean. `check:design` shows only the 2 known `restore-jobs.tsx` findings.
  - **Playwright, local** (`renorys_e2e`, API restarted on the new code):
    - `administration.spec.ts`: 5 passed, in both themes. It covers:
      - refusal for a non-administrator;
      - the overview, Service Management, the switch-off dialog, Licensing, and the Audit → Administration tab;
      - each service off with confirmation and on again; while Workspace Governance is off, its user is refused with "disabled for your organisation";
      - Tom given Workspace Governance User in the panel, then removed with confirmation.
    - Regression: personalised-access, identity, find-access, my-workspaces, my-requests and workspace-governance specs, 25 passed.
    - Local test data was restored (enforcement off, assignments removed, services on).
    - To restart the API, I stopped my own stale local `uvicorn` process (PID 50172) on port 8000.
  - **Screenshots** (local): `e2e/test-results/administration/`, which is untracked:
    - overview, Service Management, the switch-off dialog, Licensing and Audit in both themes;
    - Tom before and after;
    - the access panel and the removal confirmation.
- **UAT backup:** taken before the deploy, in `C:\Users\renjp\RENORYS-UAT-backups\uat-20261207\`, outside Git:
  - `renorys_uat-20261207-pre-saas-admin.dump` (`pg_dump -Fc`, Alembic `0025`);
  - `pre-deploy-record-counts.txt`;
  - `alembic.txt`.
  - No migration was needed: the new state is stored as `app_records`.
  - **Rollback:** redeploy `e27d0b1` with `deploy-uat.sh`. Delete the `service-activation`, `service-admin-bootstrap`, `licence-notification-settings`, `licence-monitor` and `commercial-notification` records and the Service Administrator assignment, or restore the dump.
- **UAT deploy:**
  - `bash deploy/uat/deploy-uat.sh d7e56a5` (ACR builds db49 and db4a). API revision `ca-renorys-uat-api--0000013`, web `ca-renorys-uat-web--0000011`, both `:d7e56a5`.
  - New env vars, none of them secrets: `RENORYS_INITIAL_SERVICE_ADMIN` (Cloud Aventa's tenant and object id), `RENORYS_CUSTOMER_NAME`, `RENORYS_SUBSCRIPTION_PLAN`, `RENORYS_COMMERCIAL_NOTIFICATIONS=false`. No commercial recipients are set.
  - `/health` ok (postgres, Graph configured, email not configured). Unauthenticated `/administration/services` returns 401; web 200.
  - Log: "Initial Service Administrator: provisioned". No errors in Log Analytics afterwards.
- **UAT validation** (server-side probe `uat/saas_validate.py`, run against `renorys_uat` with Cloud Aventa as the acting Service Administrator, so the audit shows Cloud Aventa as actor):
  - **Bootstrap:** provisioned once (assignment `7e83158…`, marker record written). Cloud Aventa is the only valid Service Administrator.
  - **Kept:** enforcement on, seat policy report. jp.krish's (2) and nithish's (4) assignments are unchanged. jp.krish's Workspace Governance User assignment ends 2026-12-07 23:59 UTC, as the user set it.
  - **People:** John Smith and Arjun Patel have no modules; jp.krish has Migration and Workspace.
  - **Services:** each of the five switched off (confirmation required), then on. While Workspace Governance was off, jp.krish lost Workspace. All five are restored ON, the original state. 10 audit events.
  - **John Smith:** given Workspace Governance User through the Users & Access save path, so his effective access was Workspace only. Then removed after confirmation, so he has no access again, ready for the user's manual UI test. Audited ("allocated licences", role assignment and removal events).
- **Not done:**
  - No interactive sign-in to UAT as Cloud Aventa or John Smith, because no credentials were available. UAT screenshots of both themes are therefore still a manual step; the local screenshots cover both themes.
  - No commercial email was sent: delivery is off and there are no recipients.
- **Production:** unchanged. Read-only checks only.

### 2026-12-06 · Manage Workspaces: removed the "RENORYS workspaces" category

The user asked for a UI-only correction: remove "RENORYS workspaces" and the "My sites and Teams" heading, open on All Workspaces, use the same seven views and counters as My Workspaces, show governance status rather than separate inventories, keep every restriction, and add no tenant scanning. Production stays unchanged. Every action:

- **Investigated (read-only):**
  - `ManageSourcePicker` in `inventory.tsx`, and both themes' `manage-workspace-page.tsx`;
  - `openWorkspace` callers: Home, Needs attention, Archive, both app shells;
  - inventory search fields (name and URL);
  - `/workspaces` scope (unscoped for platform administrators);
  - every UI string or list naming RENORYS-only or legacy categories.
- **Code:** see Decisions, "Manage Workspaces: one registered-workspace list". Files:
  - `components/shared/my-workspaces/inventory.tsx`;
  - `components/shared/my-workspaces/my-workspaces-panel.tsx`;
  - `components/workspace/manage-workspace-page.tsx`;
  - `components/classic/workspace/manage-workspace-page.tsx`.
- **Tests:**
  - `e2e/tests/manage-workspace.spec.ts`: the first test now checks the one list, opening on All Workspaces, the seven views in order, no "RENORYS workspaces" or "My sites and Teams", counter = rows, a governance badge on every row, search, and the permission chips. A new test checks that Manage Workspaces' view counters equal My Workspaces' tabs.
  - `e2e/tests/my-workspaces.spec.ts`: the detail badge now reads "Not managed by RENORYS", the same wording as the Governance column.
- **Checks:**
  - `tsc` clean; `check:design` shows only the 2 known `restore-jobs.tsx` findings;
  - manage-workspace and my-workspaces specs: 10 passed;
  - full Playwright suite: 38 passed, 2 skipped, 1 failed (`switching views and favouriting a site`). Project Orion was already Amara's favourite in the local `renorys_e2e` database, left from an earlier run. Cleared with one local `DELETE …/favourite` as Amara; the test then passed twice (`--repeat-each=2`).
- **Screenshots** (local, Amara), in the scratchpad `shots7/`: Manage Workspaces in both themes, with the views menu open, and My Workspaces. The counters match (35 / 31 / 1 / 3 / 0 / 2 / 1).
- **Commit (local):** `e08da91`.
- **UAT deploy:** `deploy/uat/deploy-uat.sh e08da91` (ACR runs db47 and db48). Both Container Apps run `:e08da91`.
  - UAT `/health` ok and unauthenticated `/me/workspaces` 401.
  - The UAT web bundle has no "My sites and Teams" and has the new search text and row badge. Its one "RENORYS workspaces" is the AI Agents overview sentence, not a category.
- **Production:** unchanged (`polaris-api-func:addaf626…`, web 200).
- **Not done:** no API, database, RBAC, Microsoft 365, Azure or production change. The six deferred points were not touched.

### 2026-12-06 · Production release of `addaf62` (user: "allowed")

The user allowed the push that had been blocked (entry below). Every action:

- **Release:** `git push origin addaf62:refs/heads/master`, a fast-forward `ecbaae8..addaf62`. The dev-log commits stay local, so production is exactly the UAT build.
- **CI on `addaf62`:**
  - **API run 47658783161:** tests and deploy succeeded. The image is `polaris-api-func:addaf626eefb09f7b0850b3704379e67c33f4027`. CI's `alembic upgrade head` was a no-op, because the database was already at `0025`.
  - **Vercel:** production deployment complete (`5u6Vk8G2Arxqq71H7xn1bg7oRHj8`). The production domain serves the new bundle: "Workspace Registration", "Managed by RENORYS", "Owner approvals for access" and "Delegated approvers decide" are present.
  - **Web run 47658783144:** failed only on the 2 known `restore-jobs.tsx` design-check findings, as in the 21 November release. Type-check passed.
  - **E2E run 47658783080:** 13 failed. Every failure needs data that a fresh CI database doesn't have: the demo sites (Finance Legacy 2015, SiteFromAdminPanel) are no longer in scope until registered (`059d91b`), and the identity directory is empty until Refresh directory runs (priya.nair, Hannah Cho, tom). Locally the long-lived `renorys_e2e` database has both, so these tests passed there. This is a test-setup gap, not a production defect. It is not fixed, because a fix would mean another push to `master` and a build that no longer matches UAT.
- **Smoke tests (production):**
  - `/health` ok: Postgres ready, Graph configured, `authMode` required, migration engine and M365 Archive configured.
  - 21 API routes across every module answer 401 when signed out, and so do a forged token and a header-only identity. CORS allows the production origin. Both web domains return 200.
  - **In-process, read-only:** the release code run with production's own settings in memory, never printed:
    - licence: development mode, all 6 modules;
    - enforcement off, break-glass off, 0 role assignments;
    - the administrator has every module and no delegated-approval grant;
    - approval policy at its defaults (1 owner; delegated approvers on escalation);
    - 76 workspaces; migration jobs 83, file archive jobs 15, site restores 11, all as before;
    - **ownership approvals:** the API registered its 15 active workspaces itself. On the 5 checked, each listed owner is recognised as an approver and a non-owner is refused.
  - **Telemetry since 14:05 UTC:** 65 requests, 0 5xx, 0 failed requests.
    - One `reconcile_archive` timeout at 14:11, during the new revision's first start. The same timeout happened once on 28 November. The later runs at 14:22 and 14:31 succeeded.
    - `run_file_archive_jobs` succeeded every 2 minutes, and `reconcile_provisioning` every 5.
  - **Row counts against the backup** (`pre-` and `post-deploy-counts.txt`):
    - every pre-existing table is unchanged, except as follows;
    - `audit_events` +4 (scheduled syncs);
    - `principals` +1;
    - `ai.agent` 479 → 474: the agent-registry sync now leaves out the 5 demo agents (`agt-demo-*`) in a tenant with Microsoft credentials (release item AI1). Their 11 underlying `agents.agent` records are untouched;
    - new: `inventory_sites` 15, `site_grants` 82, 1 `inventory-discovery` record.
- **Rollback (unchanged):**
  - API: image `polaris-api-func:249c1d7…`.
  - Web: promote the Vercel deployment of `ecbaae8`.
  - Database: the dump in `C:\Users\renjp\RENORYS-UAT-backups\prod-20261206\`.
- **Not done:** no app setting, licence, enforcement, role or Microsoft 365 change; no UAT data or settings copied. The six deferred review points still need to be identified by the user. Not verified: signed-in UI flows in production (no production user session here).

### 2026-12-06 · Production promotion of `addaf62`: prepared, database migrated, release blocked at the push

User approved promoting the UAT version (`addaf62`) to production, with no further functional changes. They also asked for the six deferred review points to go into the backlog. Every action:

- **Read-only checks:**
  - `origin/master` is `ecbaae8`, an ancestor of `addaf62`, so the release is a fast-forward of 48 commits.
  - Production runs `polaris-api-func:249c1d7…` on `func-polapi-perrm346wmhua`; the web is the Vercel production deployment of `ecbaae8` (`polaris-jezntlszv-…vercel.app`).
  - Nothing under `migration-manager/` or `.github/` changes, so the migration engine and other workflows don't redeploy.
  - No new app or build settings are needed. The only new `process.env` reads are in e2e tests.
  - Production has no `RENORYS_*` settings, so it stays in development licence mode, with enforcement off and no role assignments (production-readiness §3, "deploy with defaults").
  - No open workspace requests (19 completed, 2 failed) and no access-request records, so no in-flight approval is affected by the new approval rules.
- **Backups**, in `C:\Users\renjp\RENORYS-UAT-backups\prod-20261206\`, outside Git:
  - `prod-api-image.json`: the image reference;
  - `prod-api-appsettings-redacted.json`: 43 settings, sensitive values redacted;
  - `prod-neondb-20261206.dump`: `pg_dump -Fc` of `neondb` at Alembic `0022`, 30 tables, taken with a `postgres:18` container;
  - `pre-deploy-counts.txt`: exact row counts per table and `app_records` per kind.
- **Database:** ran `alembic upgrade head` on production from the release code (API files identical to `addaf62`), `0022` → `0023` → `0024` → `0025`. All three migrations are additive.
  - Afterwards, production on the old image was healthy: `/health` ok, `databaseReady` true, unauthenticated `/workspaces` returned 401, and both web domains returned 200.
- **Failed:** `git push origin addaf62:refs/heads/master`, which would have started the API workflow and the Vercel production build, was refused by the local permission check. **No image or web change has been made to production.** Waiting for the user to allow the push.
- **Rollback available:**
  - API: `az functionapp config container set` back to `polaris-api-func:249c1d7…`.
  - Web: promote the Vercel deployment of `ecbaae8`.
  - Database: not needed for rollback, since the old code runs on the additive schema. Otherwise `alembic downgrade 0022`, or restore the dump.
- **Backlog:** the six deferred review points aren't in this session's record; asked the user for them.
- **Not done:** no app setting, licence, role, enforcement, Microsoft 365 or UAT change; nothing merged.

### 2026-12-06 · Approval authority: owners approve, RBAC for administration and delegation

Prompt: review and amend the Workspace Approver role and the approval authorisation model. Workspace owners approve their registered workspaces by ownership, resolved dynamically. The approver role is not tenant-wide, delegated and division approvers are optional, administrators are not automatic approvers, and both the UI and the backend are reviewed.

- **Reviewed:**
  - the approval workflows: access requests (`access_request_service`), new workspace requests (`workspace_service`, `governance_service.approvals`) and enrolment (`my_workspaces` routes);
  - the RBAC catalogue and built-in roles, the route permission map, and the Approvals, Find & Request Access, Settings and Workspace Registration pages.
- **Code (commit `addaf62`, local):**
  - new `app/services/approval_authority.py`; `approval.py` stages resolve to named owners, site owners or delegated approvers, with no administrator override;
  - `rbac.py`: `workspace.approvals.delegated` (explicit only), Workspace Approver at division or workspace scope only, retired scopes fail closed;
  - access request routing, decisions, inbox and notifications rewired; workspace request decisions and notifications; enrolment refuses unregistered sites and audits refusals;
  - approval policy setting (API and Settings page); division on registration (single and CSV);
  - Identity marks retired-scope assignments;
  - My Workspaces reads each page's workspaces once.
  - Decisions: two entries above.
- **Tests:**
  - New `tests/test_approval_authority.py` (18 tests).
  - Updated the tests that asserted the retired administrator override (`test_workspace_approval.py`, `test_access_requests.py`, `test_governance.py`) and the e2e deal-site flow. No test was removed or weakened to hide a failure: each changed assertion follows the new rule.
  - API suite: 1,193 passed, 25 skipped, in three full runs.
  - `tsc` clean. Design check: only the 2 existing `restore-jobs.tsx` findings.
  - Playwright, first full run: 8 failures, all timeouts. Measured: My Workspaces took 8 s per page for Amara on the local e2e database, and the previous commit (`4e0fcca`, run in a temporary worktree on port 8001, since removed) was equally slow. The per-row workspace reads were batched (now about 1 s).
  - Playwright, second full run: 37 passed, 2 skipped, 1 timeout (Find & Request Access, the two-round question test). A decision read the site from Microsoft 365 twice; it now reads it once.
  - Find & Request Access and My Requests, each test run twice: 12 passed. The other earlier failures passed when rerun.
  - The Postgres inventory comparison test wasn't rerun: the inventory store didn't change.
- **Local environment:**
  - Restarted the local API (port 8000, `renorys_e2e`) several times. The old process, still bound to the port, was stopped by PID after its command line was checked.
- **UAT:**
  - Read-only check before deploying:
    - no open access or workspace requests (4 completed of each);
    - one active tenant-scope Workspace Approver assignment (nithish.rajkrish, ends 2027-01-04);
    - no approval policy stored.
  - Deployed `addaf62` with `deploy/uat/deploy-uat.sh`: ACR runs db44 (API) and db45 (web).
  - No database migration: the new data is stored as JSON records.
  - Both images are `addaf62`; `/health` 200; unauthenticated 401; web 200.
  - Production unchanged (`polaris-api-func:249c1d7…`).
  - Read-only check after deploying:
    - policy at its defaults (one owner, escalation);
    - enforcement on;
    - jp.krish's Workspace User (to 2026-12-07) and Migration Requester (to 2026-12-11) intact;
    - nithish's tenant-wide Workspace Approver flagged as a retired scope, with 0 approver grants; neither nithish nor the platform administrator holds a delegated-approval grant;
    - no delegated approvers assigned anywhere.
  - Nothing was assigned, changed or deleted on UAT.
- **Not done:** no production deployment, no merge to `master`, and no Microsoft 365, Azure policy or permission changes.

### 2026-12-05 · Final inventory decision: registered workspaces only

- **Code:**
  - migration `services/api/alembic/versions/0025_registered_workspaces.py` (additive);
  - `app/domain/inventory.py` (`in_scope`, `IN_SCOPE_SQL`, registration fields);
  - `app/store/inventory.py`: scope applied in `page`, `total`, `counts` and `search`; new `scope_sites`, `registered`, `unregister`; `stats` reports `registered` and `outOfScope`;
  - `app/providers/site_discovery.py`: `list_sites` removed; `find_by_id` and the demo's registered seed added;
  - `app/services/inventory_service.py`: `discover` no longer lists the tenant; `register`, `register_many`, `unregister`, `registrations`, `parse_csv`;
  - `app/api/routes/my_workspaces.py`: the four registration routes and a scope check on site detail;
  - `app/services/access_request_service.py` (scope check on site options);
  - `app/services/workspace_service.py` (the naming check searches every row);
  - `app/api/operation_permissions.py`, `app/domain/rbac.py` (relabelled permission), and the `tenant_sync.py` comment.
- **Frontend:**
  - new `components/shared/governance/workspace-registration-page.tsx`;
  - nav item in both themes (`nav-config.ts` ×2), `components/shared/views.tsx` and `hooks/use-entitlements.ts` (workspace administrators only);
  - `lib/api/my-workspaces.ts` (registration client, wording);
  - the My Workspaces empty state for Manage My Other Sites.
- **Tests:**
  - 9 new tests in `tests/test_my_workspaces.py`: RENORYS workspaces appear automatically; an unregistered site appears nowhere; registration (only the site's people see it, duplicates, history); validation; CSV including a channel site; enrolment updates the registered record; removal; navigation makes no Microsoft 365 reads and the sync reads only in-scope sites.
  - `tests/test_inventory_pg.py` extended with registered and unregistered rows, scope parity, `scope_sites`, `registered`, `stats`, a registration surviving an upsert, and `unregister`.
  - New `e2e/tests/workspace-registration.spec.ts` (both themes, plus a non-administrator).
- **Local databases:** `alembic upgrade head` (0024→0025) on `renorys_pgtest` and `renorys_e2e` in the `polaris-bench` container.
  - On `renorys_e2e`, before any registration, the 6 previously discovered demo sites were out of scope.
  - I then registered 6 sites through the new bulk endpoint as `gov.admin`. This exposed the channel-site bug, which I fixed and covered with a test. I removed the channel registration through the new DELETE endpoint.
- **Results:**
  - API suite: 1,174 passed, 26 skipped, in two consecutive full runs. One earlier run had one intermittent failure that did not recur; the two polls for background reads now wait up to 10 s.
  - Postgres parity: passed.
  - tsc: clean.
  - Design check: only the 2 existing `restore-jobs.tsx` findings.
  - Playwright: 38 passed, 2 skipped (the opt-in live and production specs).
  - Screenshots of both themes at 1280 px checked; the registered-sites table was tightened twice so nothing clips.
- **Commit:** `059d91b` (local).
- **UAT database** (`renorys_uat` only; URL held in memory from the UAT settings, never printed):
  - `alembic upgrade head`, 0024→0025.
  - Row counts before and after were identical: `inventory_sites` 23, `site_grants` 105, `workspaces` 8, `app_records` 491, `audit_events` 177.
  - Production's database was not touched.
- **UAT deploy:** `bash deploy/uat/deploy-uat.sh 059d91b` (ACR runs db42 and db43). Afterwards:
  - both Container Apps run `059d91b`;
  - `/health` returns 200, web returns 200, and an unauthenticated `/api/v1/me/workspaces` returns 401;
  - production's Function App is still `polaris-api-func:249c1d7…`.
- **UAT read-only checks:**
  - Scope: 1 workspace in scope (the active RENORYS workspace); `registered` 0; `outOfScope` 22 (the sites discovered earlier, kept, not registered).
  - The other 7 RENORYS workspace records are all Deleted.
  - The administrator (CloudAventa@…): All 1 = Sites I Own 1; Manage My Other Sites 0; by governance, Managed 1, Not managed 0, Pending 0.
  - Entitlement enforcement is on, and jp.krish@renit.co.uk's assignments are unchanged: Workspace User until 7 December, Migration Requester until 11 December.
  - Nothing was registered on UAT: that's the administrator's decision.

### 2026-12-05 · UAT finding: simplify My Workspaces and unify counters

- **Code:** the backend (inventory filters, `total`, governance status, the attention rule, `needsAttention`) and the frontend (shared panel, both themes, Home cards, Manage pages opening on a site), as recorded under Decisions.
- **Removed:** `components/dashboard/my-workspaces-table.tsx`, which is no longer used.
- **Tests:**
  - 5 new API tests in `test_my_workspaces.py`.
  - The Postgres parity test was extended to the new filters and `total`; it passes on `renorys_pgtest`.
  - API suite: 1,166 passed, 26 skipped.
  - tsc is clean. The design check shows only the 2 existing `restore-jobs.tsx` findings; one new finding, an icon tile, was fixed.
  - `my-workspaces.spec.ts` was rewritten for the new layout, with 2 new tests (one per theme); its 6 tests pass. Screenshots of both themes at 1440 px were checked.
  - Full browser suite against the local API on Postgres: 35 passed, 2 skipped (the opt-in live and production specs).
- **Local environment:**
  - The local API was restarted on `renorys_e2e` with the new code.
  - An earlier API process was still holding port 8000 after its task was stopped, so it was ended with Stop-Process.
- **UAT deploy of `e51bd80`:**
  - Both images are `e51bd80`, the web returns 200, `/health` is ok on Postgres, and `/me/workspaces` without a token gives 401.
  - Production image `249c1d7…` is unchanged.
  - Enforcement is still on and jp.krish's assignments are unchanged (read with `claim_seats=False`).
- **UAT read-only check of the administrator's views:**
  - All Workspaces is 22: Sites I Own 19 + Teams I Own 2 + Sites I Have Access To 1 + Teams I Belong To 0.
  - By governance status: Managed 1 + Not managed 21 + Enrolment pending 0 = 22. Needs attention: 0.
  - The old "All 0" counted only RENORYS workspaces that list the administrator in a RENORYS role.
- **Not done:** no production change, no Microsoft 365 or Azure configuration change.

### 2026-12-05 · Second brief: Workspace Governance completion, readiness, UAT clean-up

- **Commits (local, `feature/licensing-entitlements`):**
  - `4fb4abf`: naming clashes and failed-request recovery.
  - `b6adc37`: access request expiry.
  - `b577b93`: certifications.
  - `31a9b43`: certification reminders.
  - `b27bbde`: blob restore holds and job resume.
  - `88aaa1e`: module readiness. This commit went in while one test was failing; `47ddc30` fixes that test.
  - `aaefeda`: browser tests.
  - Nothing was merged or pushed.
- **Tests:**
  - API suite in memory: 1,161 passed, 26 skipped.
  - tsc is clean.
  - The design check shows only the 2 existing `restore-jobs.tsx` findings.
  - Full browser suite against the local API on Postgres: 34 passed and 2 skipped, after the create test was given a unique name. It had failed once because the database keeps earlier runs' workspaces.
  - A scratch database `renorys_pgtest` was created in `polaris-bench` and migrated to `0024` for the Postgres-only tests.
- **Local API:** restarted on `renorys_e2e` with the new code (same settings as before).
- **UAT data (approved in the brief):**
  - The five `agt-demo-*` agent records were confirmed synthetic: `demo=true`, and no other record references them.
  - They were deleted one by one, each re-checked first and audited as "removed synthetic demo agent record".
  - Their 5 earlier audit events and the `agents.meta` marker were kept.
  - No Microsoft 365 agent was touched.
- **UAT deploy of `aaefeda`:** the first attempt failed on a DNS lookup failure (`management.azure.com`) while the web image was building. The API image `db3x` had built. Retried.
- **UAT deploy retry:** succeeded. Both images are `aaefeda`, the web returns 200, and API `/health` is ok (Postgres, Graph configured, sign-in required).
  - A read-only state check (`resolve(..., claim_seats=False)`) shows enforcement on and jp.krish's Workspace User and Migration Requester assignments unchanged. Their Workspace User assignment ends on 2026-12-07.
  - Production image `polaris-api-func:249c1d7…` is unchanged.
- **Postgres tests:**
  - On `renorys_pgtest` (migrated to `0024`), the 24 repository tests and the 2 parity tests pass. The parity tests need `INVENTORY_PG_URL` and `DIRECTORY_PG_URL`.
  - A full-suite pass against Postgres hit its 900-second time limit and printed no summary, so the Postgres-only tests were run directly instead.
- **Reports:** the RTM gained a "Second brief" table and the "Not fixed" list was struck through. Production-readiness §3 gained a table of upgrade behaviour changes, and the release report's "Not done" list was updated.
- **Not done:** no production change, no consent or licence change, and no UAT reset. Enforcement and jp.krish's assignments were not changed.

### 2026-12-05 · Unattended run: review, fixes, Postgres validation, release preparation

- **Started 2026-12-04 22:50.** The UAT deploy of `214611c` was verified: both images `214611c`, web 200, API `/health` ok on Postgres, `POST /me/workspaces/refresh` without a token gives 401. Production image `249c1d7` unchanged, both domains 200.
- **Specs:** the Phase 1–7 and UAT requirement prompts were extracted from the session transcript to a scratchpad, for the reviews. Five read-only review agents produced traceability rows and findings; none changed the repository.
- **Postgres (local docker container `polaris-bench`, PostgreSQL 16; databases `renorys_test`, `renorys_e2e` and `prod_rehearsal` created in it):**
  - Migrating an empty database to `0024` works, and so do a downgrade to `0022` and the re-upgrade.
  - With Postgres, the 26 previously skipped API tests run and pass (24 repository, 2 parity).
  - The full e2e suite against an API on Postgres passes, including the `diagnostics.spec.ts` that only ever failed for want of Postgres.
  - The identity and personalised-access specs need the demo directory synced first, because only the in-memory directory seeds itself.
- **Production migration rehearsal:**
  - The 4 December production dump (`prod-neondb-20261204.dump`) was restored, with pg_restore 17 from a throw-away `postgres:17` container, into the local `prod_rehearsal` database.
  - `alembic upgrade` went from `0022` to `0024`. Every existing table kept its row count; 8 new tables were added, all empty.
  - An isolated API on port 8001 (mock providers, Graph off, email off) read the data: 16 live of 76 workspaces (60 Deleted). The top owner's Owned by me 16 equals Sites I Own 15 plus Teams I Own 1, which equals Home. There were no errors.
  - The production database was not touched.
- **Security batch 1 (`56efe6b`):** D3, D1 and M1, with 3 regression tests and the operation-map test extended. API suite 1,127 passed, 26 skipped.
- **Security batch 2:** D2 (seats taken by viewing a user), D4 (widening an assigned role), D5 (own-scope delegation, delegated self-assignment) and D6 (division viewers and tenant-wide reports). There are 4 new regression tests, and 3 `test_rbac.py` tests were updated to the deliberately changed rule. API suite 1,132 passed, 26 skipped.
- **AI batch:** AI1 (no demo agents in a live tenant) and AI2 (no invented notebooks or retention). There are 2 new tests and 1 test was changed to the new rule. API suite 1,135 passed, 26 skipped.
- **Workspace batch:** W3 (membership reads; UI note in both themes), W1 (configured governance approval for DMS) and W2 (certification renews on a clean sign-off), with 3 new tests. API suite 1,138 passed, 26 skipped. tsc clean; the design check shows only the 2 existing `restore-jobs.tsx` findings.
- **Access requests batch:** A1 (counts), A2 (approver comment), A3 (inventory after group changes), A5 (Q&A audit) and A6 (retry authority). There are 5 new tests. API suite 1,141 passed, 26 skipped. tsc clean.
- **UAT deploy of `4c2814c`** (security batches 1–2, AI, workspace): both images `4c2814c`, API `/health` ok on Postgres, web 200. Production image `249c1d7` unchanged, both domains 200.
- **Migration batch:** M2 (requested migrations wait for an engineer; Start and Cancel in both themes), with 1 new test. API suite 1,143 passed, 26 skipped. tsc clean.
- **Blob batch:** B5 (fail closed) and B3 (former archiver). The blob test fixture now approves its test account explicitly, because an empty list is no longer accepted. There are 2 new tests. Checked by setting names only: neither UAT nor production defines `BLOB_ARCHIVE_ACCOUNTS`.
- **Smaller batch:** W4 (dashboard uses the sidebar counters), AI4 (agent governance decisions), AI8 (Home Copilot link) and D7 (startup warnings), with 2 new tests. The M1 test class lost its header in an earlier edit (its test still ran, under the W3 class); the header is restored. API suite 1,146 passed, 26 skipped.
- **Local API restarted on the new code** (Postgres `renorys_e2e`). Stopping the task left uvicorn on port 8000, so that local python process was ended first.
- **Full e2e against Postgres (`f0574a4`):** 27 passed, 2 skipped (the opt-in live and production specs), including `diagnostics.spec.ts`.
- **UI review:**
  - A temporary Playwright capture (not committed) loaded 11 pages in both themes at 1440 px and at 640 px (about 225% zoom). There was no horizontal overflow and no page error in any of the 44 loads.
  - Screenshots are in the session scratchpad (`shots/`). Spot-checked by eye: Approvals in classic at 640 px, and Notebooks in modern (local demo mode, so it shows demo data).
- **UAT deploy of `f0574a4`:**
  - Both images are `f0574a4`. API `/health` is ok (Postgres, Graph configured), web returns 200, and an unauthenticated `/me/home` returns 401.
  - Read-only check: enforcement is still on (seat policy report). jp.krish's Workspace User and Migration Requester assignments are intact. The read used `claim_seats=False`, so no seat was taken.
  - Production image `249c1d7` unchanged; both domains 200.
- **Reports:** `docs/reports/requirements-traceability.md` (290 rows, consolidated from the five reviews and updated with the fixes), `docs/reports/production-readiness.md`, `docs/reports/release-report-2026-12-05.md`. In `uat-handover.md`, the migration note (POST /migrations returns 503 without an engine) and the Blob Move note were corrected.
- **Commits:** listed per fix in the Decisions entry above.

### 2026-12-04 · UAT finding: My Workspaces inventory, ownership and counters

- **Investigated, read-only in UAT:**
  - workspace `ws-12bc66a48c5b` exists with owners `jp.krish@renit.co.uk` and Fiona MacLeod, and has no inventory row;
  - last discovery 18:52, workspace created 21:32;
  - a Graph lookup of its URL from this machine finds the site. Its permission read needs the SharePoint certificate, which only the UAT container has.
- **Code:**
  - API: `inventory_service`, `site_discovery` (`find`), `store/inventory` (`provisional`), hooks in `workspace_service`, `access_service`, `tenant_sync` and `archive_service`, the refresh route, and its `operation_permissions` entry.
  - UI: `lib/api/my-workspaces.ts`, `inventory.tsx`, both themes' catalog, table and manage pages.
  - Docs: design doc §20.
- **Tests:**
  - New `tests/test_inventory_tracking.py` (9 tests), covering:
    - a new site in Sites I Own for both owners, and a Team in Teams I Own;
    - no view for other people or the administrator;
    - verifying while Microsoft 365 lags, and the final attempt;
    - a site found late;
    - added and removed members and owners;
    - deletion;
    - refresh scope and throttle.
  - One new API test: every count equals its tab, All is the sum of the four, and Home's KPIs agree.
  - API suite: 1,125 passed, 26 skipped. The type check is clean. The design check shows only the 2 existing `restore-jobs.tsx` findings.
  - e2e: new My Workspaces test in both themes (a created site is counted at once; Refresh). The full suite gave 26 passed, 2 skipped, and the known `diagnostics.spec.ts` failure (needs Postgres).
- **Local API:** stopping the task again left uvicorn on port 8000. I ended that local python process and restarted the API on the new code (in memory).

### 2026-12-04 · UAT defect: access request UI formatting

- **Code:** `find-access.tsx`, `my-requests-page.tsx`, `notification-bell.tsx` and `e2e/tests/find-access.spec.ts`. No backend change.
- **Tests:**
  - tsc clean. The design check shows only the two existing `restore-jobs.tsx` findings.
  - find-access and my-requests: 6 passed, both themes.
  - Full e2e: 23 passed, 2 skipped, and 2 failed:
    - `diagnostics.spec.ts`: the known environmental failure.
    - `create-workspace.spec.ts`: "A workspace already exists". The long-running in-memory API still held the site from an earlier run.
- **Local API:** stopping the background task left its uvicorn child (a local python process) on port 8000. I stopped that process and restarted the API with fresh in-memory state. `create-workspace.spec.ts` then passed 4 of 4.
- **Commit:** `17ac131` (local; not pushed or merged).
- **UAT deploy:**
  - `deploy/uat/deploy-uat.sh` built `renorys-uat-api:17ac131` and `renorys-uat-web:17ac131` (ACR runs `db3p` and `db3q`) and updated both Container Apps.
  - The web returns 200. API `/health` is ok (Postgres, Graph). An access-requests call without a token gets 401.
  - Enforcement configuration is unchanged.
- **Production:** the Function App is still on image `249c1d7`, and `polaris.renit.co.uk` and `renorys.renit.co.uk` return 200. Nothing changed.

### 2026-12-04 · UAT findings: multiple role assignment, unassigned modules visible

- **Investigated (read-only, against `renorys_uat` with the committed code):**
  - stored config: `enforced=False`, seat policy `report`;
  - two direct assignments for `jp.krish@renit.co.uk`, no inherited ones;
  - effective grants included baseline grants for all six modules;
  - Home and navigation code paths;
  - unguarded routers (`restores`, `dms`, `governance`, `home`, `catalog`): shared and self-ruled;
  - enforcement simulated in memory, nothing saved.
- **Code:** commit `0cbe2b2`, with the batch API and dialog, the taxonomy gate and the e2e specs.
- **Tests:**
  - API: 1,115 passed, 26 skipped. `test_rbac.py`: 45, of which 6 are new batch tests.
  - tsc clean.
  - Full e2e: 22 passed, 2 skipped, and the 1 known environmental failure (`diagnostics.spec.ts`).
- **Mistake, corrected at once:** I ran `git stash` / `git stash pop` while comparing ruff output. Working changes were restored, and the stash list (including `stash@{0}`) is unchanged.
- **Local API:** restarted on the new code (in memory, no Graph).
- **UAT deploy:** `deploy/uat/deploy-uat.sh` built `renorys-uat-api:0cbe2b2` and `renorys-uat-web:0cbe2b2`, and updated both Container Apps.
- **UAT enforcement switched on:**
  - Activation checks were run for `CloudAventa@CloudAventa.onmicrosoft.com`: no problems.
  - In a simulation, the administrator kept 6 modules and licensing administration.
  - Wrote `entitlement-config` `enforced=true` (seat policy unchanged, `report`).
  - Audited as `uat-deployment-operator`, not as the user.
- **Verified after:**
  - The user resolves to Workspace Governance and Migration only (10 permissions, all direct, own scope).
  - The new route answers 401 without a token.
  - Production: image `249c1d7` unchanged, `/health` ok, both domains 200.
- **Not done:** no role assignments changed, no production change, nothing pushed or merged.

### 2026-12-04 · UAT deployment of Phases 1–7

Authorised by the user ("Deploy Phases 1–7 for Live User Acceptance Testing"). Every action:

- **Reviewed (read-only):**
  - workflows: API and engine deploys run only on `master`, and Web/e2e only on `master` and `claude/**`;
  - Azure resources in `rg-polaris-api`;
  - production app setting names, with non-secret values only;
  - app registrations, test accounts and tenant licence SKUs.
- **Backed up production** to `C:\Users\renjp\RENORYS-UAT-backups\`, outside Git:
  - app settings with secrets redacted;
  - the image reference (`polaris-api-func:249c1d7…`);
  - a `pg_dump -Fc` of `neondb` (Alembic `0022`, 30 tables) using a `postgres:18` container;
  - the SPA redirect URIs.
- **Database:**
  - created `renorys_uat` on the same Neon server;
  - ran `alembic upgrade head` (0001→0024) against it only. Production's database was not migrated.
- **Commits (local, not pushed):**
  - `7218d3f`, `764bd7e`, `748375b`, `1a12a37`, `3e0bb7b`: `deploy/uat/`;
  - `d2549ba`: FastAPI cap;
  - this entry and the handover report.
- **Images in ACR:**
  - `renorys-uat-api` and `renorys-uat-web`, built with `az acr build` from `git archive`;
  - the web image was re-tagged with `az acr import` for commits that changed only deployment scripts.
- **Failed and fixed:**
  - the `az acr build` log stream crashed on the Windows code page;
  - intermittent local DNS failures to `management.azure.com`;
  - the web build's pnpm overrides mismatch;
  - Git Bash path conversion of resource ids and of the build-context path;
  - FastAPI 0.165 returning 500 on every request.
- **Created Container Apps** `ca-renorys-uat-api` and `ca-renorys-uat-web`:
  - existing environment, registry and pull identity;
  - 0.5 vCPU and 1 GiB each, scaling from 0 to 1 replica;
  - secrets copied from the production Function App as Container App secrets, never printed.
- **Tenant changes:**
  - Added one SPA redirect URI (the UAT web address) to "Polaris Workspace API" (`5247dfcc-…`). No permission or consent changed.
  - Enabled the nine `renorys.test.*` accounts. No passwords were set or seen.
  - Created Microsoft 365 groups with the API's existing app-only Graph permission, each owned by the user and private:
    - "RENORYS UAT Team" (`ab8807c1-…`), with a Team;
    - "RENORYS UAT SharePoint" (`8e2202a4-…`).
- **Validation:**
  - ran one directory sync into `renorys_uat` from the committed code (actor `uat-deployment-validation`): 36 users and 170 groups;
  - read-only licence, RBAC and activation check;
  - smoke tests for health, 401 without a token, a header-only or forged token refused, CORS, and the web bundle configuration.
- **Break-glass drill** on `ca-renorys-uat-api`: set, healthy, removed, healthy.
- **Not done, by instruction or for lack of approval:**
  - no role assignments;
  - enforcement not switched on, because activation needs the user's first assignment;
  - no licences bought or assigned;
  - no push or merge;
  - no change to production, Conditional Access, MFA, business users, groups or workspaces.
- **Production after the deploy:** image unchanged, `/health` ok, both web domains 200.

### 2026-12-04 · Phase 7 stage 2: UI, e2e, screenshots, report

- **Committed stage 1** locally (`c54df7b`).
- **Web:**
  - new: `lib/api/identity.ts`, `components/shared/governance/identity-page.tsx`, `identity-parts.tsx`;
  - changed: `licensing-page.tsx`, `views.tsx`, both `nav-config.ts`, `hooks/use-entitlements.ts`, `lib/api/entitlements.ts`, both themes' `new-migration-page.tsx` and `plan-review-sheet.tsx`.
- **Tests:** new `e2e/tests/identity.spec.ts`.
- **Local only:**
  - stopped and restarted the in-memory local API four times: to load the Phase 7 code, and to reset state between e2e, screenshot and clean runs;
  - ran temporary Playwright screenshot scripts, which made demo role assignments in memory only, then deleted the scripts;
  - left the API running with clean state.
- **Checks:**
  - `tsc`: clean;
  - Playwright local: 17 passed, 2 skipped, and 1 environmental failure (`diagnostics.spec.ts` expects Postgres-backed storage);
  - `identity.spec.ts`: 2 passed.
- **Docs:** `docs/design/licensing-operations.md` §8; `docs/reports/identity-rbac-implementation-report.md`; 28 screenshots.
- **Not done:** no Azure, Microsoft 365, Graph permission, consent, tenant-policy or deployment changes. No production signing key. Nothing pushed, merged or deployed.
### 2026-12-04 · Phase 7 stage 1: RBAC engine, directory, identity API

- **Backend:**
  - new: `app/domain/rbac.py`, `app/domain/directory.py`, `app/services/rbac_service.py`, `app/services/directory_service.py`, `app/store/directory.py`, `app/api/operation_permissions.py`, `app/api/routes/identity.py`, `alembic/versions/0024_identity_directory.py`;
  - changed: `authz.py`, `deps.py`, `main.py`, the entitlements, migrations, assessment, copilot, agents, ai_governance, power_platform, my_workspaces and taxonomy routes, and the access-request, agent-registry, blob-archive, copilot-sync, entitlement, home, my-work and power-platform services.
- **Tests:**
  - new: `tests/test_rbac.py`, `tests/test_directory_pg.py`, `tests/rbac_helpers.py`;
  - changed: seven test files that mocked `authz.module_admin`.
- **Local only:**
  - started a throwaway `postgres:16` container (`polaris-p7-test`, port 5434);
  - ran alembic up to 0024, down to 0023 and up again;
  - ran the directory parity test (passed), then stopped the container, which removed it;
  - the existing `polaris-bench` container was not touched.
- **Checks:**
  - API suite: 1,109 passed, 26 skipped;
  - ruff: unused imports and import order fixed in the changed files; the remaining findings are older or follow repo convention (B008 `Depends`).
- **Not done:** no Azure, Microsoft 365, Graph permission, consent or deployment changes. Nothing pushed.
### 2026-12-04 · Final consolidated report

- **Committed Phase 6** locally (`2502bc4`).
- **Local only:**
  - restarted the in-memory API with a development licence of `workspace=3,migration=1` seats;
  - assigned the five demo licensing groups;
  - switched enforcement and the seat policy on;
  - raised one demo access request (Priya → Finance Legacy 2015);
  - captured 22 screenshots in both themes;
  - then restarted the API back to its usual local settings, so the in-memory state was discarded.
- **Added** `docs/reports/licensing-entitlements-implementation-report.md` and `docs/reports/licensing-entitlements/*.png` (30 images: 22 new, 8 from the Phase 3 and 4 runs).
- **Not done:** no Azure, Microsoft 365, permission or deployment changes. Production enforcement not enabled. Nothing pushed.
### 2026-12-04 · Phase 6: commercial licensing hardening and security regression (auto-proceed after Phase 5)

- **Committed Phase 5** locally (`dc3a0a2`).
- **Backend:**
  - new `app/services/licence_seats.py`;
  - changed `app/services/entitlement_service.py`, `app/api/routes/entitlements.py`, `app/store/records.py` (`create`), `app/domain/entitlements.py` (`no_seat`), `app/domain/group_members.py` (`enabled`), `app/providers/workspace_access.py` (`accountEnabled` on transitive members), `app/config.py` (doc path).
- **Tests:** new `tests/test_licence_seats.py`, `tests/test_security_regression.py`; changed `tests/test_access_requests.py`.
- **Web:** `lib/api/entitlements.ts`, `components/shared/governance/licensing-page.tsx`; e2e `create-workspace.spec.ts`.
- **Docs:** `docs/design/licensing-operations.md` (`GOVERNANCE_ADMINS`, seats, recovery, signing key, live tests).
- **Local only:**
  - restarted the local API twice (the second time for a clean in-memory state after an e2e run left a workspace behind);
  - measured p50/p95 latency of eight personal endpoints for three identities (all under 6 ms locally).
- **Checks:**
  - API suite: 1,070 passed, 25 skipped;
  - `tsc`: clean;
  - ruff: findings in new code fixed; the remaining findings are older;
  - `check:design`: 2 pre-existing warnings in `restore-jobs.tsx`;
  - full e2e: 15 passed, 2 skipped, 1 failed (`diagnostics` expects Postgres storage; environmental).
- **Not done:** no Azure, Microsoft 365, permission or deployment changes. No production signing key generated or stored. Production enforcement not enabled. Nothing pushed.
### 2026-12-04 · Phase 5: module authorisation (auto-proceed after Phase 4)

- **Committed Phase 4** locally (`901df65`).
- Ran a read-only authorisation audit of every module's routes (subagent), then fixed the gaps it found.
- **Backend changed:**
  - `app/api/authz.py`;
  - `app/api/routes/blob_archive.py`, `governance.py`, `migrations.py`, `power_platform.py`, `restores.py`;
  - `app/domain/notifications.py`;
  - `app/services/blob_archive_service.py`, `file_archive_service.py`, `notification_service.py`, `power_platform_service.py`.
- **Tests:** changed `tests/test_blob_archive.py`, `test_my_requests.py`, `test_pp_governance.py`; new `tests/test_source_site_authz.py`.
- **Web:** `components/shared/blob-archive.tsx`, `lib/api/blob-archive.ts`, `hooks/use-entitlements.ts`.
- **Docs:** `docs/design/licensing-operations.md` section 6.
- **Local only:** restarted the local API. Checked `/blob-archive/config` as Tom (no storage details) and as gov.admin, and the Power Platform governance 403 for Tom.
- **Checks:**
  - API suite: 1,052 passed, 25 skipped;
  - `tsc`: clean;
  - `check:design`: 2 pre-existing warnings in `restore-jobs.tsx`;
  - e2e: `find-access`, `my-requests`, `migration` (4 passed, 1 skipped).
- **Not done:** no Azure, Microsoft 365, permission or deployment changes. Nothing pushed.
### 2026-12-04 · Phase 4: governance integration (auto-proceed after Phase 3)

- **Committed Phase 3** locally (`2dbcdbf`). Removed the `test-results/` folder a Playwright run from the wrong folder had created at the repo root.
- **Backend:**
  - new `app/services/my_work_service.py`, `tests/test_my_requests.py`;
  - changed `app/services/access_request_service.py` (`granted_by_workspace`), `app/services/governance_service.py` (requested access in reviews), `app/api/routes/governance.py` (`requestedAccess`) and `app/api/routes/home.py` (`/me/requests`, `/me/approvals`).
- **Web:**
  - new `lib/api/my-work.ts`, `components/shared/my-work/my-requests-page.tsx`, `e2e/tests/my-requests.spec.ts`;
  - changed both `nav-config.ts`, `components/shared/views.tsx`, `components/shared/home/personal-home.tsx`, `lib/api/governance.ts` and `components/shared/governance/access-reviews-page.tsx`.
- **Local only:** restarted the local API. Screenshotted My Requests & Approvals in both themes as Tom and gov.admin; no API errors.
- **Checks:**
  - API suite: 1,045 passed, 25 skipped;
  - `tsc`: clean;
  - e2e: `my-requests`, `find-access`, `manage-workspace` and `my-workspaces` (9) pass.
- **Not done:** no Azure, Microsoft 365, permission or deployment changes. Nothing pushed.
### 2026-12-03 · Phase 3: Find & Request Access (auto-proceed after Phase 2)

- **Committed Phase 2** locally (`363dcce`). The stash's two older bench scripts, which measured the closure-table design, were left untracked; they are also still in `stash@{0}`.
- **Backend, new:**
  - `app/domain/access_request.py`, `app/services/access_request_service.py`, `app/api/routes/access_requests.py`;
  - `tests/test_access_requests.py`.
- **Backend, changed:**
  - `app/domain/approval.py` (stage alternates);
  - `app/domain/notifications.py` (access kinds);
  - `app/services/notification_service.py` (email links);
  - `app/store/records.py` (`save_if`);
  - `app/providers/site_discovery.py` (live access options; the demo provider remembers grants);
  - `app/services/inventory_service.py` (demo provider gets the site groups);
  - `app/config.py` (`ACCESS_REQUEST_TEAMS_SHAREPOINT_ONLY`, `ACCESS_REQUEST_HIDDEN_SENSITIVITIES`);
  - `app/main.py` (router, Workspace module);
  - `app/services/tenant_sync.py` (expiry).
- **Web, new:**
  - `lib/api/access-requests.ts`;
  - `components/shared/access/find-access.tsx`;
  - `e2e/tests/find-access.spec.ts`.
- **Web, changed:**
  - both `nav-config.ts`;
  - `components/shared/views.tsx`;
  - `hooks/use-entitlements.ts`;
  - `components/shared/governance/approvals-page.tsx`;
  - `components/shared/notification-bell.tsx`.
- **Local only:**
  - restarted the local API (in-memory, `GRAPH_ENABLED=false`, so in-memory writes only);
  - ran a browser walkthrough in both themes: Tom (modern) and James (classic) requested Finance Legacy 2015 Members, and Sofia approved. Both ended Completed after the read-back, with no API errors. Screenshots are in the session scratchpad (`shots4`).
- **Checks:**
  - API suite: 1,040 passed, 25 skipped;
  - `tsc`: clean;
  - `check:design`: only the two existing `restore-jobs.tsx` findings;
  - e2e: `find-access` (3), `manage-workspace` (3) and `my-workspaces` (2) pass.
- **Fixed during the work:**
  - a whitespace-only rejection reason is a 400 from the service; the test expectation was corrected;
  - `errorText` needs a fallback message.
- **A stray `python -` invocation opened a REPL that exited by itself:** no effect.
- **Not done:** no Azure, Microsoft 365, permission or deployment changes; no new Graph permissions needed. Nothing pushed.
### 2026-12-03 · Phase 2: My Workspaces (prompt: "continue with all remaining phases", auto-proceed)

- **Memory:** saved the standing instruction to commit each phase locally and continue without asking (`auto-proceed-phases`).
- **Stash review:** `stash@{0}` ("site-inventory WIP") holds only four untracked files and no tracked changes: the design doc, migration `0023` and two bench scripts. All four were already in the working tree, extended. The stash is kept.
- **Research:** used a read-only Explore subagent to map Manage Workspaces and My Workspaces in both themes (components, data hooks, e2e spec).
- **Backend, new files:**
  - `app/providers/site_discovery.py`, `app/services/inventory_service.py`, `app/api/routes/my_workspaces.py`;
  - `tests/test_my_workspaces.py`, `tests/test_inventory_pg.py`;
  - `scripts/bench/inventory_pg_bench.py`.
- **Backend, finished from the stash:**
  - `app/domain/inventory.py`, `app/store/inventory.py` (`all_sites` added);
  - `alembic/versions/0023_site_inventory.py`.
- **Backend, changed:**
  - `app/api/deps.py` (`Container.inventory`);
  - `app/main.py` (router, Workspace module);
  - `app/providers/workspace_access.py` (`read`, `read_all`, `transitive_groups`);
  - `app/services/tenant_sync.py` (inventory hook);
  - `app/services/home_service.py` (site and Team KPIs from the inventory).
- **Web, new:**
  - `lib/api/my-workspaces.ts`;
  - `components/shared/my-workspaces/inventory.tsx`;
  - `e2e/tests/my-workspaces.spec.ts`.
- **Web, changed:**
  - both themes' `manage-workspace-page.tsx`, `workspace-catalog-page.tsx` and `app-shell.tsx`;
  - `components/shared/workspace-navigation.tsx`;
  - `components/shared/home/personal-home.tsx`.
- **Docs:** `docs/design/site-discovery-inventory.md` gained an "Implementation" table of the differences from the design.
- **Local database (the `polaris-bench` Docker container only, port 5433):**
  - started it;
  - downgraded `0023` and upgraded again to apply the finished migration;
  - ran the parity test (it creates and deletes its own tenant);
  - seeded and benchmarked tenant `bench30k`.
  - A first benchmark run stalled with the whole seed in one transaction. I stopped it and cancelled its backend (`pg_cancel_backend`), then re-ran it with one transaction per step: 11 seconds.
- **Checks:**
  - API suite: 1,022 passed, 25 skipped;
  - `tsc`: clean;
  - `check:design`: only the two existing `restore-jobs.tsx` findings;
  - e2e: `manage-workspace.spec.ts` (3) and `my-workspaces.spec.ts` (2) pass.
  - A local browser check in both themes as Amara and Eleanor was clean: views, counts, the "Not Managed by RENORYS" label, Verify now, and managed workspaces opening the existing detail. The only 404s were "no permission scan yet".
- **Fixed during the work:**
  - the view picker stayed open after a choice; menu items now close it (`closeOnClick`);
  - a placeholder lock line in `ensure_ready` was replaced with a real lock.
- **Not done:** no Azure, Microsoft 365, permission or deployment changes. Nothing pushed.
### 2026-12-03 · Section 10: shared API security / Phase 2 badges

- **Review:** a read-only Explore subagent audited every route for tenant-wide reads, missing resource checks and ID substitution. Every finding was fixed except `GET /blob-archive/config`, which is recorded as a follow-up.
- **Backend:**
  - **new files:** `app/api/authz.py`, `tests/test_api_authorisation.py`, `tests/test_shared_api_scope.py`;
  - **routes changed:** `dashboard.py`, `governance.py`, `access.py`, `permissions.py`, `requests.py`, `migrations.py`, `power_platform.py`, `taxonomy.py`, `workspaces.py`, `dms.py`, `agents.py`, `ai_governance.py`, `copilot.py`, `archive.py`, `assessment.py`;
  - **services changed:** `home_service.py` (`counters`, `visible_scope`), `governance_service.py`, `dms_service.py`, `ai_service.py`, `blob_archive_service.py`, `taxonomy_service.py` (docstring), `app_settings_service.py` and `entitlement_service.py` (fail closed);
  - **tests updated:** `test_agent_registry.py`, `test_app_settings.py`, `test_assessment.py`, `test_copilot_governance.py`, `test_dms.py`, `test_governance.py`, `test_migrations.py`, `test_migration_picker.py`, `test_permissions.py`, `test_power_platform.py`, `test_taxonomy.py`, `test_workspace_access.py`.
- **Web:**
  - **new:** `hooks/use-counters.ts`;
  - **changed:**
    - both themes' `app-sidebar.tsx` and `nav-config.ts` (badges from `/me/counters`; the classic theme's hard-coded counts removed);
    - `hooks/use-entitlements.ts` (`canSeePage`: Audit and Settings for platform administrators, Copilot and Foundry pages for Copilot administrators);
    - `components/shared/home/personal-home.tsx` (personal Home for every non-platform-administrator).
- **Checks:**
  - API suite: 1,005 passed, 24 skipped;
  - `tsc`: clean;
  - `check:design`: only the two existing `restore-jobs.tsx` findings.
- **Local browser check:**
  - setup: in-memory API, Graph off, header identities, enforcement off, both themes;
  - Amara: zero badges, no `/dashboard/metrics` call;
  - Eleanor: only her own counts (16 violations, 2 certifications);
  - gov.admin: tenant-wide badges (19 violations, matching the Home);
  - Audit and Settings only for gov.admin;
  - no 4xx or 5xx responses.
- **Process:** an accidental inline `python -` command opened an interactive Python session twice more. I stopped it both times, and its pending edits were then applied with Edit.
- **Restarted** the local API twice to load the changes.
- **Not done:** no Azure, Microsoft 365, permission or deployment changes; nothing pushed.

### 2026-12-03 · Phase 2a: personalised Home

- **Backend:**
  - added `services/api/app/services/home_service.py` and `tests/test_personal_home.py` (8 tests);
  - extended `app/api/routes/home.py` with `GET /me/home`.
- **Web:**
  - added `components/shared/home/personal-home.tsx`;
  - extended `lib/api/home.ts` and `hooks/use-entitlements.ts` (`useEntitlementsState`);
  - wrapped both `components/dashboard/home-dashboard.tsx` and `components/classic/dashboard/home-dashboard.tsx` in `PersonalHomeOr`.
- **Research:** used a read-only Explore subagent to map the per-user data sources by module.
- **Checks:**
  - API suite: 985 passed, 24 skipped;
  - `tsc`: clean;
  - `check-design`: only the two existing findings.
- **Local browser check** (in-memory API, Graph off, header identities, enforcement on, both themes):
  - Amara sees Workspace and Archive;
  - James sees Migration and Archive;
  - Priya sees Workspace and Copilot;
  - Sofia sees Workspace and Migration, as administrator;
  - Tom sees the "no services" page;
  - gov.admin sees the full Home.
- **Problem found and fixed:**
  - the full Home had rendered while entitlements loaded, calling `/workspaces`, `/migrations` and others for every user;
  - Home now waits for entitlements, and non-administrators' browsers call only `/me/home` plus the shell's shared endpoints.
- **Process:** an accidental inline `python -` command opened an interactive Python session twice; I stopped it both times.
- **Not done:** no Azure, Microsoft 365 or deployment changes.

### 2026-12-03 · CloudAventa test identities (Microsoft 365 / Entra changes, approved by the user)

- **Identity used:**
  - signed in to the az CLI as `CloudAventa@CloudAventa.onmicrosoft.com`;
  - checked its directory roles (read only).
- **Users created** with Graph `POST /users`: `renorys.test.{workspace, migration, archive, ai, environment, multi, wsadmin, all, none}@CloudAventa.onmicrosoft.com`, all disabled and with no licences. Object ids are in `docs/design/renorys-test-identities.md`.
- **Groups created** with `POST /groups`: `RENORYS-TEST-{Workspace-Users, Migration-Users, Archive-Users, Copilot-Users, Agent-Users, Environment-Users, MultiModule-Users, Workspace-Admins, AllServices-Users}`, all cloud-only security groups.
- **Members added:**
  - as listed in the document, including MultiModule-Users nested in Workspace-Users and in Migration-Users;
  - test.all added to Workspace-Users afterwards, to test overlap.
- **Failure and fix:**
  - the first run hit a replication-delay 404 when nesting MultiModule-Users into Migration-Users;
  - a rerun failed because the lookup sent the eventual-consistency header and so didn't see the new user (no duplicate was created);
  - removed that header and reran: all memberships added, no duplicates (9 users and 9 groups confirmed).
- **Verification** (real Graph, read only):
  - ran a scratch script calling the API's `GraphWorkspaceAccess.member_groups` and `account_enabled`, on the az CLI's delegated token held in memory;
  - all 12 checks passed: per-user modules, nested, overlap, removal, and `accountEnabled`.
- **Denied:** reading the app's client secret from an earlier step was refused by the permission classifier, and no secret was used.
- **Not changed:** existing users and groups, Conditional Access, MFA, roles, tenant settings, application permissions and consent.
- **Commit:** no RENORYS assignments were saved in any deployed environment; committed the document and this log entry locally.

### 2026-12-03 · Licensing Phase 1 additions (user approved Phase 1 as a checkpoint and set additional requirements)

- **Phase 1 commit:** committed locally on `feature/licensing-entitlements` as `85aab6e`. Not pushed, merged or deployed.
- **Backend:**
  - added `services/api/app/domain/licence_signing.py` and `services/api/scripts/renorys_licence.py`;
  - edited `app/config.py`, `app/domain/entitlements.py`, `app/services/entitlement_service.py`, `app/providers/workspace_access.py` and `app/api/routes/entitlements.py`;
  - extended `tests/test_entitlements.py` (signed licences, administrator roles, activation).
- **Web:** edited `lib/api/entitlements.ts`, `hooks/use-entitlements.ts` and `components/shared/governance/licensing-page.tsx`.
- **Docs:** added `docs/design/licensing-operations.md`.
- **Checks:**
  - API suite: 977 passed, 24 skipped;
  - `tsc --noEmit`: clean;
  - `check-design`: only the two existing `restore-jobs.tsx` findings.
- **Local browser check** (in-memory API with Graph off, header identity as `gov.admin`, development mode):
  - the licence panel shows the "Development licence" badge;
  - the enforce switch is disabled, with two activation problems listed;
  - the assignment dialog offers "Licensing administrator", with modules hidden;
  - the Roles tab lists eight roles.
  - Screenshots stayed in the session scratchpad and were not committed.
- **Not done:**
  - no Azure, Entra or Microsoft 365 changes;
  - no signing key generated (REN-IT's to create and hold);
  - no settings changed in any deployed environment.
- **Site-inventory stash:** `stash@{0}` was left untouched.

### 2026-12-03 — User: "Group-Based Licensing and Self-Service User Portal" specification (Phase 1 implemented)

- **Repository:**
  - stashed the paused site-inventory files (`git stash push -u`, message "site-inventory WIP (paused 2026-11-22)");
  - created local branch `feature/licensing-entitlements` from `master`.
- **Reviewed (read-only):**
  - auth (`Caller`, `current_caller`, `GOVERNANCE_ADMINS`);
  - router mounting;
  - the record store and audit;
  - navigation configuration (both themes);
  - shell routing and the Settings page.
  - **Finding:** no RENORYS licensing system existed. The licence code found covers Microsoft Copilot licences only.
- **Code:**
  - **API:** domain, service and routes for entitlements; the module guard; the licence settings in `config.py`; `member_groups` on the Graph and in-memory access providers; demo licensing groups for local runs.
  - **Web:** the API client, the hook and visibility rules, the menu filter, `EntitlementGate`, and the Licensing & Entitlements page.
- **Tests:**
  - `tests/test_entitlements.py`: 25 passed, covering users A–F, the unlicensed module, the duplicate count, removal followed by refresh, fail-closed checks, the API guard and admin-only routes;
  - full API suite: 963 passed, 24 skipped;
  - `tsc --noEmit`: clean;
  - `check-design`: two existing violations in `restore-jobs.tsx`, none new.
- **Local browser check (in-memory API, nothing in the tenant):**
  - stopped my stale local API from the earlier session (PID 2488) and restarted it with `GOVERNANCE_ADMINS` set to a test UPN;
  - reused the running Next.js dev server on port 3000;
  - played each demo user with Playwright (script kept in the scratchpad, not the repo);
  - the menus and the API's 403s matched each scenario.
- **Housekeeping:** `tsconfig.tsbuildinfo` was restored with `git checkout` after `tsc` rewrote it (a build artefact).
- **Failures:**
  - two background server starts failed: the scratchpad folder was missing, then the ports were already in use;
  - one stray shell command opened an interactive Python prompt and was stopped.
- **Not done:**
  - Phases 2–6;
  - no test users or groups created in CloudAventa (needs approval);
  - nothing committed, pushed or deployed;
  - no Azure, Microsoft 365 or permission changes.

### 2026-11-22 — User: conditional approval of the site-inventory design; then "pause for now"

- **Read-only checks:**
  - dormant table columns and indexes, from the migrations;
  - the principals seed (`app/db/bootstrap.py`);
  - the Azure Container Apps pricing page and billing documentation, through a fetch agent. The free grant and job billing rules were read; the unit prices weren't displayed.
- **Design document:**
  - updated the status;
  - updated the `principals` row;
  - updated the deleted-sites wording;
  - added section 19 (conditions and resolutions, revised implementation order).
- **Created local branch `feature/site-inventory`** from `master` (`ecbaae8`).
- **Created migration `0023_site_inventory.py`** and applied it, then reverted and reapplied it, on a local Postgres 16 container (`polaris-bench`, port 5433). `pg_trgm` 1.6 is installed there.
- **Created** `scripts/bench/site_inventory_seed.sql` and `site_inventory_bench.py`.
- **Failures:**
  - the first seed run failed on array literals; fixed;
  - the second seed run (30k sites) was still running when the user said "pause for now", so it was stopped (aborted transaction, no partial data committed).
- **Container:** `polaris-bench` stopped (`docker stop`); not removed.
- **Not done:**
  - no benchmark results yet;
  - nothing committed, pushed or deployed;
  - no Neon, Azure, tenant or permission change.

### 2026-11-22 — User: enterprise testing plan; then "Manage Other Sites" specification (design only, no implementation)

- **Prompt 1 (testing approach for 30–50k sites):** asked two questions.
  - **CloudAventa functional testing:** the user chose the local API with the app's credentials in memory, read-only. Not started.
  - **"Three tabs":** the user explained these are new navigation tabs, not existing ones, and asked whether they had been implemented.
- **Answer given:** not implemented. `b37d82d` differs on every point (admin-only, live Graph, no inventory, no per-user roles).
- **Actions so far:**
  - started Docker Desktop locally, for a future throwaway test database; nothing was created in it;
  - a search of all branches for the tabs was declined by the user and not run.
- **Prompt 2 ("pause all … undo"; consolidated specification):**
  - created branch `reference/b37d82d-other-sites-readonly` at `b37d82d`;
  - ran `git reset --keep ecbaae8` on local `master` (never pushed);
  - restarted the local API on the reverted code.
- **Phase 1 review (read-only):**
  - migrations (dormant tables found);
  - Functions timers and uvicorn loops;
  - tenant sync run records and its overlap lock;
  - permission scanner calls;
  - auth claims (`oid`, `tid`);
  - navigation and Settings sections;
  - hosting (`az functionapp show`, `az containerapp env show`): Consumption profile, 1 vCPU / 2 GiB, min and max 1 replica, UK South;
  - Microsoft documentation for `getAllSites`, `sites/delta`, `groups/delta`, `users/delta`, audit log queries and SharePoint throttling, checked through a fetch agent.
- **Deliverable:** `docs/design/site-discovery-inventory.md`.
- **Not done:** no code, schema, setting, tenant or production change. Nothing committed, pushed or deployed.

### 2026-11-21 — User: "ok" (approval to deploy the group view, switch off)

- **Pre-checks:** `origin/master` was `e80f732`, and `feature/group-navigation-perf` (`249c1d7`) contains it, so the merge is a fast-forward. No migration, no new Graph permission.
- **Release:** fast-forward merged into `master` and pushed (`e80f732..249c1d7`).
- **Results:**
  - API run 44938424157: tests and deploy succeeded;
  - E2E run 44938424143: success;
  - Web run 44938424145: failed only on the design check (the 2 known `restore-jobs.tsx` violations);
  - Vercel production deployment `dpl_6ysEU77fttVZYCFMYG16b5mcwy5C` (`249c1d7`) READY.
- **Smoke test (production):**
  - `/health` ok (Graph configured, database ready, `authMode: required`);
  - signed out: group detail with `?refresh=true` returns 401, `GET /governance/features` returns 401, `PUT /governance/features` returns 401;
  - https://polaris.renit.co.uk returns 200;
  - Log Analytics, last 30 min: 35 requests, 0 5xx, 0 exceptions.
- **State:** the "Enhanced group view" setting is off (the default), so users see no change. The faster group reads and fresh reads for decisions are live.
- **Rollback:**
  - turn the setting off (it is off now);
  - or redeploy the API from `e80f732` and promote Vercel deployment `dpl_AfoznL666cgQPNb3VfHVfB2qEPzR` (`e80f732`).
- **Next:** the user (production governance admin) turns the setting on and validates with real cloudaventa groups. Then the `Group read` log lines are compared with the localhost benchmark.

### 2026-11-21 — User: release plan for the group view (prepare release; deploy after approval; validate with CloudAventa; confirm performance; approve full rollout)

- **Step 1, prepare release:** done in this session.
- **Steps 2–5:** wait for the user's approval to deploy.
- **Code:** the `enhancedGroupView` switch (see Decisions).
  - **API:**
    - `app_settings_service.py`: default, `enabled`, `forget_switches`;
    - `routes/governance.py`: field in/out;
    - `routes/permissions.py`: `display_cache`;
    - `routes/ai_governance.py`.
  - **Tests:** `tests/test_app_settings.py` and `tests/test_group_read_performance.py`, covering off, on and the default.
  - **Web:**
    - `lib/api/governance.ts`;
    - `components/shared/group-name-button.tsx`: `useEnhancedGroupView`;
    - both access panels and both group dialogs;
    - `components/shared/governance/settings-page.tsx`: the "Enhanced group view" switch.
- **Checks:**
  - API tests: 938 passed, 24 skipped;
  - `tsc`: clean;
  - `check:design`: only the 2 known violations;
  - `next build`: succeeded;
  - E2E (create-workspace, manage-workspace, migration): 7 passed, 1 skipped, with the API started with CI's `GOVERNANCE_ADMINS`. Without it, the create test fails locally at the governance-approval step (403), which is local configuration, not this change.
- **Localhost validation:**
  - **Switch off:** no clickable names and no Refresh row; the ⋯ menu (modern theme) and the Members button (classic theme) still open the dialog with Owners and Members.
  - **Switch on:** 15 of 15 checks passed in both themes, plus Unique Permissions in both themes.
  - **Settings page:** the switch shows and saves, audited as "changed setting enhancedGroupView → off".
- **Local only:** restarted the local API several times (in-memory data), re-granted the demo groups on `ws-atlas`, and toggled the local setting. The web dev server was stopped and restarted for `next build`.
- **Commit:** local commit on `feature/group-navigation-perf`. Not pushed, not merged, not deployed.
- **Rollback plan:**
  - **Turn the switch off** (Settings → Enhanced group view). This takes effect within about 15 s on the API and on the next page load in the web app.
  - **Full rollback:** redeploy `master` at `e80f732`, the current production commit: API through `deploy-service-container-api.yaml`, web through Vercel "promote" of the previous deployment.
  - No migration. The setting lives in the existing app-settings record, and an older build simply ignores it.

### 2026-11-21 — User: direct group navigation and membership performance (pasted spec; localhost only, no deploy)

- **Branch:** `feature/group-navigation-perf` from `master` (`e80f732`).
- **Investigation (read-only):**
  - Log Analytics `log-polapi-perrm346wmhua`: `AppRequests` timings for `/groups/` over 30 days. There are no `AppDependencies` (no outbound telemetry).
  - Microsoft Graph, read-only GETs with the Azure CLI user's token on the cloudaventa tenant: group, owners, members, nested `$count`, transitive members, and the workspace group's owners, members, drive and root permissions. Five runs each, timings only.
  - Read the code path: dialog → `getGroup` → route → `group_service.detail` → `GraphWorkspaceAccess` / `SharePointSiteGroups` → Graph and SharePoint REST.
- **Backend changes:**
  - **New files:** `app/timing.py`; `tests/test_group_read_performance.py`.
  - **Changed:**
    - `app/providers/workspace_access.py`: parallel reads, `grants_access`, drive ID kept, `group_view` display cache, single flight, `forget`, timing;
    - `app/providers/sharepoint_rest.py`: timing only;
    - `app/services/group_service.py`;
    - `app/services/agent_registry_service.py`;
    - `app/api/routes/permissions.py` and `ai_governance.py`: `refresh`, `Server-Timing`, log line;
    - `app/api/schemas.py`: `retrievedAt`;
    - `app/domain/group_members.py`: `GroupView`, `retrieved_at`;
    - `app/config.py`: `GROUP_DISPLAY_CACHE_SECONDS`;
    - `app/api/deps.py`;
    - `.env.example`;
    - `tests/test_group_owners.py`: two cache tests moved to the display view.
- **Frontend changes:**
  - new `components/shared/group-name-button.tsx`;
  - `components/{,classic/}workspace/workspace-access-panel.tsx`;
  - `components/{,classic/}workspace/unique-permissions.tsx`;
  - `components/{,classic/}workspace/group-members-dialog.tsx`;
  - `lib/api/client.ts` (`groupQuery`, `refresh`);
  - `lib/api/ai-governance.ts`;
  - `lib/api/types.ts`.
- **Checks:**
  - API tests: 935 passed, 24 skipped (without `DATABASE_URL`);
  - Ruff: no new findings in changed files;
  - `tsc`: clean;
  - `check:design`: only the 2 known `restore-jobs.tsx` violations;
  - E2E `manage-workspace.spec.ts`: 3 passed.
- **Localhost validation:**
  - **Setup:** restarted uvicorn :8000 and used Playwright on `next dev` :3000 as Eleanor, in both themes.
  - **Local in-memory data:** granted DemoGroup and Finance Analysts Read on `ws-atlas` again (lost on restart). The browser test added the site's Owners, Members and Visitors groups to the access list, because the in-memory API doesn't list them; production gets them from Graph.
  - **Results:** 15 of 15 checks passed in classic and in modern:
    - clicking the Owners, Members and Visitors names opens the dialog;
    - an Entra group name opens Owners and Members tabs;
    - the retrieved time is shown;
    - reopening makes no request;
    - Refresh shows an out-of-band change;
    - a failed Refresh keeps the earlier data, labelled;
    - an expired sign-in shows an error with Retry;
    - the ⋯ menu and the Members/Revoke buttons still work;
    - a group with no owners and no members;
    - keyboard Enter on a name;
    - 1,500 members show 200, then all;
    - opening groups sent only GETs.
  - **Unique Permissions:** a demo scan, then a group name in an item's sheet opened the dialog (both themes).
  - The out-of-band member add on the local DemoGroup was removed again.
- **Not done:** no commit, push or deploy. No Microsoft 365, permission or app-registration change.

### 2026-11-21 — User: "can you deploy this safely in prod" (group owners)

- **Pre-checks:**
  - `feature/group-owners` contains `origin/master` (`6679b45`), so the merge is a fast-forward;
  - no Alembic migration;
  - no new Graph permission (the owners call already ran in production for the editing rule);
  - the new API fields are additive, so the old web app keeps working during the rollout.
- **Release:** fast-forward merged into `master` and pushed. The API deploys through `deploy-service-container-api.yaml` and the web through Vercel. Results are recorded below.
- **Rollback:** redeploy the previous `master` commit (`6679b45`). No data or schema changed.
- **Results:**
  - pushed `6679b45..5140b06`;
  - API run 44906025020: tests and deploy succeeded; `/health` ok (Graph, Postgres, `authMode: required`);
  - E2E run 44906025074: success;
  - Web run 44906025144: failed on the design check (the 2 known `restore-jobs.tsx` violations);
  - Vercel production deployment of `5140b06` READY;
  - smoke test: group detail without sign-in returns 401; web returns 200.
- **Not yet verified:** the Owners tab with real cloudaventa groups. It needs a signed-in user to open a group.

### 2026-11-21 — User: enhance Unique Permissions with Entra security group owners (pasted spec; local only, no deploy)

- **Branch:** `feature/group-owners` from `master` (`6679b45`).
- **Backend changes:**
  - `app/domain/group_members.py`: `OwnersStatus`, `GroupOwner`, owner fields, `owner_fields`, `managed_by`;
  - `app/domain/agent_registry.py`: shared refusal wording;
  - `app/providers/workspace_access.py`: `_owners`, the cache, and in-memory owner details;
  - `app/services/group_service.py` and `agent_registry_service.py`;
  - `app/api/schemas.py`: `GroupOwnerOut` and new fields;
  - `app/api/deps.py`: local seed only. DemoGroup has two owners, including Eleanor; FranceUsers is owned by Sofia and James; Paris-Team has none.
- **Frontend changes:**
  - `lib/api/types.ts`;
  - new `components/shared/group-owners.tsx`;
  - `components/workspace/group-members-dialog.tsx` and `components/classic/workspace/group-members-dialog.tsx`: Owners and Members tabs.
- **Tests:** new `services/api/tests/test_group_owners.py` (18 tests) covering:
  - multiple owners across pages, including an app owner;
  - an owner with no mailbox;
  - no owners;
  - synced and Exchange groups (not exposed) and Microsoft 365 groups;
  - 403 returns forbidden while the members still load;
  - 429 retried; persistent 503 returns unavailable;
  - the cache, and refusals not cached;
  - GET-only;
  - owned by you, owned by others (add still refused), nested drill-down, add and remove still working;
  - no change to access, scans or audit;
  - unreadable owners still refuse editing;
  - the API contract, including SharePoint groups.
- **Checks:**
  - backend `pytest`: 910 passed, 24 skipped;
  - ruff: no new findings (11 already existed in the touched files);
  - `tsc --noEmit`: clean;
  - `check:design`: only the 2 known `restore-jobs.tsx` violations.
- **Localhost:**
  - started uvicorn (:8000, in-memory directory) and `next dev` (:3000, dev user Eleanor);
  - granted IT-UniquePermission-DemoGroup Read on `ws-atlas` in the local in-memory store;
  - captured the Classic dialog with Playwright: Members tab, Owners (you own it), nested FranceUsers Owners (owned by others) and Members (read-only), Paris-Team Owners (no owners).
- **Not done:**
  - no push, deploy, or Azure, Entra or app-registration change;
  - the Modern theme dialog is type-checked but not screenshotted.

### 2026-11-03 — User: "no need demo data" / "now" / "we can turn it on and test"

- **Azure change:** `az functionapp config appsettings set … AI_GOVERNANCE_DEMO=false` at 22:47 UTC, then read back as `False`.
- **Health:** `/health` ok at 22:47:43 (`storage: postgres`, `provisioner: microsoft-graph`, `authMode: required`).
- **Monitoring:** a Log Analytics watch on AI governance, Copilot and agent request timings from 22:47:30 UTC while the user runs Discover now and opens the pages. Results are recorded below.
- **Results, 22:47–23:20 UTC** (`AppRequests`, `AppTraces`), all requests succeeded:
  - **Agent created** (`POST /agents`): 201 in 8.2 s.
  - **Agent list and activity:** up to 0.35 s.
  - **Copilot pages:** Access, Usage, Violations and Data protection about 0.7 s; Overview about 9.9 s, the same as in demo mode.
  - **Agents page:** `ai-governance/sources` and `pricing` up to 0.3 s.
  - **Logs:** no warnings or errors.
- **Not yet observed:** a Discover now run (`POST /ai-governance/sync`) or the registry and violations reads (`/ai-governance/agents`, `/findings`).
- **Decision:** demo mode stays off.

### 2026-11-03 — User: "we had issues when it was turned on before; will they be resolved if we turn it on?" (real agent discovery, i.e. `AI_GOVERNANCE_DEMO` off)

- **Read-only analysis, no changes.** Queried production Log Analytics (`log-polapi-…`, `AppRequests`, AI governance and Copilot paths) and compared against commit times.
- **Before the fixes (10-26, 00:00–11:00 UTC):**
  - Copilot and agent pages took 100–236 s, with failures;
  - Discover now (`/ai-governance/sync`) took 218 s.
- **Fixes** (all on 10-26):
  - `95d7519` (11:28): pages read the registry without starting discovery;
  - `89933ad` (11:39): Discover now runs in the background.
- **Demo mode** was switched on at 11:43, four minutes after the fixes, so the fixes have never run live against real tenant data.
- **After 12:00 (demo mode):** pages take about 9–12 s with no failures; 11-03 `copilot/overview` took 10.3 s. That is still slow for about 10 sample agents.
- **Answer to the user:**
  - the two known causes are fixed in code, but not proven with real data (about 365 agents);
  - recommend a supervised switch-off with timing checks and an immediate switch-back if slow.

### 2026-11-03 — User: "agent creation, environment creation: will it sync with the tenant; if we create in RENORYS will it create in the tenant too?"

- **Read-only code review, no changes:**
  - `agents_service.create` / `_publish_real`;
  - `agent_publish.build_publishers`;
  - `power_platform_service.create` / `_start_real`;
  - `power_platform_admin`;
  - `agent_sources.build_sources`;
  - `agent_registry_service`.
- **Findings for production** (Graph configured, `FOUNDRY_PROJECT_ENDPOINT` set, `AI_GOVERNANCE_DEMO=true`):
  - **Microsoft 365 Copilot and Foundry agents:** created in the tenant.
  - **RENORYS and Copilot Studio agents:** RENORYS records only (`COPILOT_STUDIO_CONNECTED = False`).
  - **Trial and Sandbox environments:** created in Power Platform straight away.
  - **Production environments:** created in Power Platform after approval.
  - **Developer environments:** refused.
  - **Tenant to RENORYS:** demo mode replaces tenant agent discovery with sample agents. There is no listing of environments created outside RENORYS.

### 2026-11-03 — User: "I logged in to the Neon DB portal; is it possible to deploy now?"

- **Read-only check:** confirmed that the production API's `DATABASE_URL` points at a Neon host (`ep-tiny-resonance-…eu-central-1.aws.neon.tech`). Only the host name was printed; no credentials were read out.
- **Answer:** nothing more to deploy. The workspace approval release already applied migration 0022 to this Neon database through the API workflow (run 41720191344), and `/health` reports `databaseReady: true`.
- **Changes:** none.

### 2026-11-03 — User: "park whatever you have done so far" + SOC 2 operating-model update (pasted) + "deploy to production with API connected to cloudaventa tenant; if the API has issues, don't enable the feature and hide the option"

- **Parked:** committed the outstanding log entry on `feature/workspace-approval` (`76e5459`).
- **Read-only production checks:**
  - Function App `func-polapi-perrm346wmhua` (rg-polaris-api), tenant `d28b88dd-…`;
  - `AUTH_MODE=required`, `GOVERNANCE_ADMINS` set (1 admin), `APP_URL` set, `AI_GOVERNANCE_DEMO=true`;
  - the last API deploy ran `alembic upgrade` (the `DATABASE_URL` secret exists).
  - App setting names were listed; no secret values were read.
- **Local validation:**
  - started Docker Desktop and a throwaway `postgres:16` container (`polaris-pgtest`, port 55432);
  - `alembic upgrade head`, downgrade to 0021, upgrade again;
  - `pytest tests/test_repositories.py`: 24 passed;
  - a full suite with `DATABASE_URL` set showed the same 18 pre-existing harness failures as `master`, in the same files.
- **Commits:**
  - `2afea47`: tests;
  - `dedb768`: log.
- **Release:** fast-forward merged `feature/workspace-approval` into `master` and pushed (`05a96c4..dedb768`). This also published the local SOC 2 report commits `6ceee8a` and `d1b341c`.
- **CI:**
  - **API run 41720191344:** success. Migration 0021 -> 0022 applied to the production database; `/health` ok (`storage: postgres`, `provisioner: microsoft-graph`, `authMode: required`).
  - **E2E run 41720191366:** success (Postgres, two-stage approval).
  - **Web run 41720191809:** failure on the design check (the 2 known `restore-jobs.tsx` violations; it has failed on every recent `master` push).
  - **Vercel:** production deployment of `dedb768` READY.
- **Smoke test:**
  - `GET /api/v1/governance/approvals` and `POST /api/v1/requests/{id}/approve` without a token return 401;
  - web returns 200.
  - No API issues found, so the feature stays enabled and no option was hidden.
- **Not done:**
  - the pasted SOC 2 operating-model and shared-responsibility update has not been started;
  - no Azure or Entra settings were changed.

### 2026-11-03 — User: "park whatever you have done so far" + SOC 2 operating-model update (pasted) + "deploy to production with API connected to cloudaventa tenant; if the API has issues, don't enable the feature and hide the option"

- **Parked:** committed the outstanding log entry on `feature/workspace-approval` (`76e5459`).
- **Read-only production checks:**
  - Function App `func-polapi-perrm346wmhua` (rg-polaris-api) in tenant `d28b88dd-…`;
  - `AUTH_MODE=required`, `GOVERNANCE_ADMINS` set (1 admin), `APP_URL` set, `AI_GOVERNANCE_DEMO=true`;
  - the last API deploy ran `alembic upgrade` (the `DATABASE_URL` secret exists).
  - App setting names were listed; no secret values were read.
- **Local validation:**
  - started Docker Desktop and a throwaway `postgres:16` container (`polaris-pgtest`, port 55432);
  - `alembic upgrade head`, downgrade to 0021, upgrade again;
  - `pytest tests/test_repositories.py`: 24 passed;
  - a full suite with `DATABASE_URL` set showed the same harness failures as `master`.
- **Tests:** committed `2afea47` (`services/api/tests/test_repositories.py`).
- **Release:** merged into `master` and pushed (see the Decisions entry). Post-deploy results are recorded below.
