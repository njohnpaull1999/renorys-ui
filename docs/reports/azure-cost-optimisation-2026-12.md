# RENORYS – Azure cost and utilisation review (read-only)

Date: 22 December 2026 · Subscription: "Subscription Polaris" (pay-as-you-go, UK South unless noted)
Scope: read-only. Nothing was created, changed, resized, re-tiered or deleted. No storage keys and no
production app settings were read.

Sources: Cost Management actual cost (Sep–Dec 2026, by resource and billing meter), resource
metadata, Azure Monitor metrics (30 days to 22 Dec), storage service properties via Azure Resource
Manager, and the development log for each resource's history.

> **Correction, 23 Dec 2026: R2 is withdrawn for production.** The migration engine's always-ready
> instance was added deliberately: with scale-to-zero, migrations that were running were stopped
> (`migration-manager/infra/main.bicep`). Keep it for production. The recommended saving is
> therefore R1 only, **about £41 a month (about £495 a year)**, and the estimated cost is about £99 a
> month. See `docs/reports/demonstration-readiness-2026-12.md`.

## 1. Summary

- **November 2026 actual cost: £116.37.** October £117.11, December to 22 Dec £95.06 (≈ £134 for the
  full month, now including UAT).
- **Storage data itself costs almost nothing.** All six storage accounts together hold about 190 MB,
  and capacity charges round to £0.00. What is billed under "Storage" is:
  - two **Premium SSD disks** from the retired SPMT virtual-machine proof of concept (£35.86);
  - **queue transactions** from the migration engine's always-on polling (£4.67).
- **£41.29 a month (35%) is the SPMT proof of concept** in France Central. It was replaced by the
  native migration engine on 22 Sep 2026. Its VM is deallocated; one disk and one public IP are orphaned.
- **£24.61 a month is the migration engine sitting idle.** One instance is kept "always ready",
  £19.60, and that instance polls its queues and tables continuously: 17.3 million storage
  transactions in 30 days, about £5.
- **£45.52 a month is the production API** (`func-polapi-perrm346wmhua`), pinned to one always-on
  1 vCPU / 2 GiB replica. It is production, so it is reported here but not proposed for change
  without your separate approval.
- There are **no budgets or cost alerts** on the subscription.

**Recommended (non-production) changes save about £65 a month, about £785 a year,** and keep every
RENORYS capability.

## 2. Current monthly cost per resource (November 2026 actual)

| Resource | Group | Purpose | Meter(s) | £/month | Actual utilisation |
|---|---|---|---|---:|---|
| `func-polapi-perrm346wmhua` | rg-polaris-api | **Production** RENORYS API (Functions on Container Apps), serving the Vercel production web | vCPU and memory, active and idle | 45.52 | Min = max = 1 replica, 1 vCPU / 2 GiB, always on |
| `func-polmig-hx6pkce7wovkc` | rg-polaris-migration | Migration engine (Durable Functions, Flex Consumption) | Always Ready Baseline | 19.60 | 1 always-ready instance (2 GB) for the `durable` group; idle between migrations |
| `spmt-0acb8db7_disk1_…` | polaris-spmt-poc (France Central) | Disk of a deleted SPMT VM | P10 Premium SSD 127 GB | 17.93 | **Unattached**, no VM |
| `spmt-3e2b5a89_disk1_…` | polaris-spmt-poc | OS disk of SPMT VM `spmt-3e2b5a89` | P10 Premium SSD 127 GB | 17.93 | VM **deallocated** since the native engine replaced SPMT (22 Sep) |
| `stpolmighx6pkce7wovkc` | rg-polaris-migration | Migration engine storage: task hub queues and tables, job blobs | Queue Class 2 ops, blob ops | 5.01 | 72 MB stored; 18.0 M transactions in 30 days (15.5 M queue, 1.8 M table, 0.7 M blob) |
| `crpolapiperrm346wmhua` | rg-polaris-api | Container registry, **shared by production and UAT** images | Basic registry unit, data stored | 4.17 | Basic tier, the smallest available |
| `spmt-3e2b5a89PublicIP` | polaris-spmt-poc | Static IP of the deallocated SPMT VM | Standard static IPv4 | 2.71 | Not in use |
| `spmt-mig-d73168f0bfc6PublicIP` | polaris-spmt-poc | Static IP on an **orphaned NIC** (VM deleted) | Standard static IPv4 | 2.71 | Not in use |
| `stpolapiperrm346wmhua` | rg-polaris-api | Production API Functions host storage (leases, keys) | Blob ops | 0.79 | 6 KB stored; 0.72 M blob transactions in 30 days (host lease renewals) |
| All others | – | Key Vault, Log Analytics (×4), Application Insights, Event Grid topics (×2), SQL serverless (free offer), governance Functions (Flex, no always-ready), Azure OpenAI (pay per use), docgen workload, Purview `ren-it`, Syntex billing link, Power Platform billing link `copilotbill` | – | 0.00 | Within free allowances or unused |
| **Total** | | | | **116.37** | |

**UAT** (`ca-renorys-uat-api`, `ca-renorys-uat-web`) did not exist in November. December to date it
cost £11.71. Both apps scale to zero, and the earlier UAT assessment put its run rate at about £24 a
month. Expected ongoing total with UAT: **about £140 a month.**

## 3. Findings by area

1. **Costs by service:**

   | Service | £/month | Share |
   |---|---:|---:|
   | Container Apps (production API) | 45.52 | 39% |
   | Managed Disks (SPMT) | 35.86 | 31% |
   | Functions Flex always-ready (migration) | 19.60 | 17% |
   | Storage transactions | 5.80 | 5% |
   | Public IPs (SPMT) | 5.42 | 5% |
   | Container Registry | 4.17 | 4% |

2. **Blob Storage.**
   - Six StorageV2 accounts, all **Standard LRS, Hot**: no GRS, no Premium storage accounts, no
     Archive-tier data.
   - Stored data: migration engine 72 MB, docgen 62 MB, governance Functions 52 MB, Blob Archive test
     target `polmigdstqhcnxibi` 20 KB (15 KB Cool, 5 KB Hot, containers `demo`, `finance`,
     `sharepoint-archive`), migration source test account 0 blobs, production host 6 KB.
   - Capacity cost is effectively £0. Hot LRS is already the right tier; moving to Cool or Archive
     would add per-transaction and early-deletion charges and save nothing at this size.
3. **Azure File Shares.**
   - One share, `hr-share`: 5 GiB quota, pay-as-you-go standard, about 84 KB used. It sits in the
     migration test accounts and is used for file-share migration tests.
   - No provisioned (Premium) shares, so there is no provisioned-capacity cost.
4. **Snapshots, versioning, soft delete, backup.**
   - No disk snapshots.
   - Blob versioning, change feed and point-in-time restore are **off** everywhere.
   - Blob soft delete is off, except docgen (7 days). File-share soft delete is on (7 days, default).
   - No Recovery Services vaults and no backup.
   - Nothing hidden is accruing here.
5. **Migration infrastructure.**
   - `func-polmig` keeps one 2 GB instance always ready (£19.60).
   - Because that instance never stops, the Durable Functions task hub (`polarismigrations`, four
     control queues, a work-item queue, three tables) is polled around the clock. That is the
     17.3 M queue and table transactions (≈ £5).
   - Event Grid topics cost £0.
   - The SPMT VMs are obsolete (development log, 22 Sep 2026: "Native migration engine replaces SPMT
     on VMs"). Nothing in the application code refers to them.
6. **Private endpoints, monitoring, logging.**
   - No private endpoints.
   - Four Log Analytics workspaces (PerGB2018, 30-day retention), all within the free ingestion
     allowance (£0).
   - **No daily ingestion cap** is set on any of them. That is a risk if verbose logging is ever left on.
7. **Background processes generating transactions.**
   - The migration engine's task-hub polling (above) is the only one that costs money.
   - The production Functions host's lease renewals (0.72 M blob transactions) cost £0.79.
   - UAT does not use these accounts.
   - The new Archive Demonstration Mode keeps its records in the RENORYS database. Its browser
     refresh runs only while an operation is in progress, and it causes no storage transactions.
8. **Shared dependencies between environments.** See section 6.

## 4. Recommended lowest-cost configuration

| # | Change | Retains | £ saving / month | Production impact | Approval needed |
|---|---|---|---:|---|---|
| R1 | **Remove the SPMT proof of concept.** Delete resource group `polaris-spmt-poc` (VM, two P10 disks, two public IPs, NIC, NSG, VNet). Optionally take a Standard HDD snapshot of the VM disk first (≈ £1–2 a month) and delete it after 30 days. | Migration uses the native engine; SPMT is not used by any code path. | **41.29** | None | Yes (deletion) |
| R2 | **Make the migration engine on-demand.** Set `func-polmig` always-ready instances for `durable` from 1 to 0. Flex Consumption then scales to zero and starts on the Event Grid trigger. | Migration fully works; the first step of a migration after an idle period starts a few seconds later (cold start). | **≈ 24** (19.60 baseline + ≈ 4.5 polling transactions) | Production's migration feature uses this engine; only start-up latency changes | Yes (production dependency) |
| R3 | **Subscription and environment budgets with alerts.** Budgets: subscription £90; `rg-polaris-migration` £10; UAT apps (resource filter) £30; production API (resource filter) £55. Alerts at 50/80/100% actual and 100% forecast, by email to the owner. Plus Cost Management anomaly alerts. | Everything (alerts only; budgets never stop resources) | 0 (prevents overruns) | None | Yes (new configuration) |
| R4 | **Daily ingestion cap** of 0.5 GB on the non-production Log Analytics workspaces (`log-polmig-…`, `polaris-law-…`), with an alert when the cap is reached. | Logging (stays within the free allowance) | 0 (guards against a spike) | None (production workspace `log-polapi-…` left alone) | Yes |
| R5 | **Keep as they are:** Hot LRS everywhere, the Blob Archive test account `polmigdstqhcnxibi`, the migration source test account, `hr-share`, the Basic registry, UAT scale-to-zero. These *are* the "small dedicated storage for integration testing" and cost ≈ £0. | Blob Archive and Migration integration testing | – | – | No |
| R6 | **Use simulation for routine demonstrations.** Microsoft 365 Archive & Restore already has Demonstration Mode (UAT, no Microsoft 365 Archive billing). Blob Archive and Migration have no simulation; you asked to leave them unchanged, so live tests keep using the ≈ £0 test accounts above. | All capabilities | 0 now; avoids future Microsoft 365 Archive charges | None | No |
| P1 *(production, information only)* | Right-size the production API from 1 vCPU / 2 GiB to 0.5 vCPU / 1 GiB, still one always-on replica. | Same behaviour if load stays at today's level (needs a load check first) | ≈ 20 | **Production change** | Separate explicit approval; not recommended until production usage is measured |

**Not recommended:**
- Cool or Archive tiers: the data is too small, and the change would add retrieval and transaction
  charges.
- GRS removal: nothing uses GRS.
- Deleting the migration engine: it is needed for the Migration capability.
- Scale-to-zero for the production API: it would affect production availability, and the production
  Functions host was deliberately pinned to fix earlier restart loops.

**Cleanup of obsolete development data.** Beyond R1, nothing obsolete of material size was found.
The largest leftovers are kilobytes: the test blobs in `polmigdstqhcnxibi` and `hr-share`. They are
used by integration tests and should stay.

## 5. Estimated future monthly cost

| Scenario | £/month | £/year | Saving per month | Saving per year |
|---|---:|---:|---:|---:|
| Today (November actual + UAT run rate) | ≈ 140 | ≈ 1,680 | – | – |
| After R1 (remove SPMT) | ≈ 99 | ≈ 1,185 | ≈ 41 | ≈ 495 |
| **After R1 + R2 (recommended)** | **≈ 75** | **≈ 895** | **≈ 65** | **≈ 785** |
| Optional P1 (production right-size, separate approval) | ≈ 55 | ≈ 655 | ≈ 85 | ≈ 1,025 |

What remains after R1 + R2:
- production API ≈ £45.5;
- UAT ≈ £24 (scales to zero; varies with use);
- registry £4.2;
- storage transactions ≈ £1.3;
- migration engine when running: pennies per migration.

Microsoft 365 Archive, if ever used live, bills through the Syntex pay-as-you-go link to this
subscription. That is the main future cost risk, and R3 budgets would catch it.

## 6. Dependencies and risks

**Shared with production. Identified before recommending; none of R1, R3 or R4 touches these.**
- Container Apps environment `cae-polapi-perrm346wmhua` hosts both the production API and the two
  UAT apps, and sends their logs to `log-polapi-perrm346wmhua`.
- Container registry `crpolapiperrm346wmhua` holds both production and UAT images.
- The UAT app registration is shared with production (per the UAT README). It holds Storage Blob Data
  Contributor on `polmigdstqhcnxibi`, the Blob Archive test account.
- The migration engine (`func-polmig`, `stpolmig…`, both Event Grid topics) is connected to the
  production API: the `api-migration-status` queue and earlier production migration work in the
  development log. UAT has no migration engine settings. **R2 therefore changes the start-up behaviour
  of a production dependency.** Confirming the production wiring would need a names-only look at
  production settings, which was not done here.
- `stpolapiperrm346wmhua` is the production Functions host's own storage.
- Everything is in one subscription, so a subscription budget covers production too (alerts only).

**Not RENORYS:** `rg-docgen-cloudaventa` (AI document generator, £0) is a separate workload, left as is.

**Risks:**
- **R1:** deletion is irreversible.
  - Mitigation: an optional snapshot.
  - Confirm that no one uses the VM's contents, such as SPMT logs or test data from September.
- **R2:** a cold start of a few seconds on the first migration after an idle period.
  - Durable Functions on Flex Consumption with zero always-ready instances is a supported
    configuration, but it should be checked with one test migration afterwards.
  - Reversible in one setting.
- **R3 and R4:** none functional. A reached ingestion cap stops log collection until the next day,
  which is why it is proposed for non-production workspaces only.
- **Measurement limits.**
  - Costs are pay-as-you-go actuals from Cost Management, excluding VAT.
  - Savings are estimates from November's meters.
  - The UAT figure is a run-rate estimate, because UAT only started in December.
  - The SPMT VM's disk contents were not inspected.
