# RENORYS internal environments: Start Environment / Suspend Environment (investigation)

23 December 2026 · Investigation only: nothing has been changed or shut down.

## Summary

- **Recommendation:** one administrative script, `environment.sh start | suspend | status`, using existing Azure settings and the existing RENORYS mode settings. No new RENORYS interface and no new Azure resources.
- **When it applies:** after customer demonstrations, once customers run RENORYS in their own Production tenants. Until then, the internal "production" API and migration engine still serve production. Suspending them now would take production down, and the engine's always-ready instance stays as agreed.
- **UAT already behaves on demand.** Both UAT container apps scale to zero, so idle UAT costs about £0. Its cost (about £24 a month at the earlier run rate) comes from use.
- **Expected start-up:** about 1–2 minutes to fully ready, and no redeployment.
- **Residual cost while suspended:** about £5–6 a month.
- **Estimated saving:** about £70 a month (about £840 a year) compared with leaving the internal environment running all month. This is on top of the about £41 a month from removing the SPMT proof of concept.

## What runs today, and what suspending would mean

| Component | Today | On suspend | On start | Shared with production? |
|---|---|---|---|---|
| UAT API and web (`ca-renorys-uat-api`, `ca-renorys-uat-web`) | Scale to zero (min 0, max 1) | Nothing extra is needed. Optionally set max replicas to 0 so they cannot wake | Restore max 1 | No |
| Internal "production" API (`func-polapi-perrm346wmhua`) | Always on (min = max = 1), £45.52/month | Set min replicas 0 (or stop the app) | Set min 1 again | **It is production today** |
| Migration engine (`func-polmig-hx6pkce7wovkc`, Flex Consumption) | One always-ready instance, £19.60, plus about £5 queue polling | Stop the function app. Its storage, task hub and history stay | Start the app, then restore always-ready 1 | **It is production's engine today** |
| Engine storage (`stpolmighx6pkce7wovkc`) | Queues, tables, job blobs | Kept (about £0 while idle; polling stops) | – | Yes |
| Database: Neon server, with UAT in its own `renorys_uat` database | Neon compute | **Not touched.** It is the same server as production's database. Neon suspends idle compute by itself | – | **Yes** |
| Container registry (Basic) | £4.17 | Kept (images are needed to start without redeploying) | – | Yes |
| Key Vault, Event Grid, Log Analytics, App Insights, Blob test account `polmigdstqhcnxibi` | About £0 | Kept | – | Some |

Everything that holds data is kept: databases, storage accounts, registry images, Key Vault secrets, app settings, the audit log and operation history. Suspending changes only replica counts and whether apps are running. Starting again reverses those changes and does not redeploy.

## The script's steps (proposed)

**`suspend`**
1. **Refuse to start if the target is a customer production environment.** The script works only on resource names on an allow-list held in the script.
2. **Stop new jobs.** Set the existing **Migration mode** and **Microsoft 365 Archive mode** to Disabled through the API, with the reason "Environment suspended". Both changes are audited. The Blob Archive mode setting is being added next and joins this step.
3. **Wait for active jobs to finish.** Poll the API for any migration that is not in a final state (Queued, Enumerating, Compiling, AwaitingApproval, Copying, Verifying), any site or file restore in progress, and any archive job in progress. Time out with a report and change nothing else while one is active. AwaitingApproval jobs are listed so that someone can decide whether to cancel them.
4. **Stop the processing infrastructure.** Stop the migration engine and set the API's minimum replicas to 0. Optionally set UAT's maximum replicas to 0.
5. **Record the result.** Print what changed, and add a line to the development log by hand.

**`start`**
1. Start the migration engine and restore its always-ready instance. Restore the API's minimum replicas (and UAT's maximum replicas, if they were set to 0).
2. **Check readiness:** `GET /health` must return `databaseReady: true`, the expected `migrationEngineConfigured` value and the expected version. Then run a read-only call (`GET /migrations`). The engine is checked through its host status.
3. Put the Migration and Archive modes back to their values before the suspend. The suspend step saves those values.
4. Print "Ready" with the time taken.

**`status`** shows each component's state, the modes, and any active jobs.

## Start-up time (estimate)

| Step | Time |
|---|---|
| Container app from zero to first response | 20–60 s (seen on UAT: the first request after idle fails briefly, then succeeds) |
| Migration engine start and host ready | 30–90 s |
| Neon compute wake (if it was idle) | Under a few seconds |
| Health and read-only checks | Under 10 s |
| **Total to "Ready"** | **About 1–2 minutes** |

## Costs (£ a month)

| | Running all month | Suspended all month |
|---|---:|---:|
| Internal API | 45.52 | ≈ 0 |
| Migration engine (always-ready plus polling) | ≈ 24.6 | ≈ 0 |
| UAT | ≈ 24 when used; ≈ 0 when idle | 0 |
| Registry | 4.17 | 4.17 |
| Storage, logs, Key Vault and others | ≈ 1–2 | ≈ 1 |
| **Total** (after SPMT removal) | **≈ 75–100** | **≈ 5–6** |

**Saving:** about £70 a month (about £840 a year) for each month the environment is suspended, not counting UAT use. A typical pattern is a few demonstration days a month. Billing is per second, so active days add only a small amount: for example, about £2–3 per full day with the API and engine running.

## Dependencies to validate before any implementation

1. **The production split.** The internal API and engine are production today. The script must not run against them until customers' Production environments are live elsewhere and you confirm that the internal ones are no longer production.
2. **The shared Neon server.** It is never stopped by the script. UAT has its own database on it.
3. **The engine status queue's single reader.** Starting must not create a second reader. The script restarts the same app; it never creates one.
4. **Durable Functions recovery.** A suspend runs only when no job is active, so no orchestration is interrupted. This is the failure seen in September, which is why always-ready was added. To validate: suspend, start, then run a small migration in Demonstration Mode and one real test migration.
5. **Scheduled background work.** The guest lifecycle and renewal schedulers run only while the API is awake (G4). A long suspension delays their notices. They catch up when the API starts.
6. **Budgets.** The four new budgets stay as they are. A suspended month simply comes in under them.

## Validation plan (when approved)

1. Run `status` read-only on UAT.
2. Run `suspend` and `start` on UAT only. Time the start-up and confirm the health, the modes and that the Demonstration Mode migration completes.
3. Only after the production split, and with your explicit approval, run the same steps on the internal API and engine, with a real test migration afterwards.
