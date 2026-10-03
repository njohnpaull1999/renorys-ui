# Microsoft 365 Archive for files — Tasks

Status: **Approved; in implementation** · 2026-10-03

| # | Task | Traces | Status |
|---|---|---|---|
| F0 | Tenant spike: archive/unarchive/status/folder behaviour | FR3–FR5 | ✅ done (design §1) |
| F1 | Domain: facts, skip rules, plans, job/items, finish | FR1–FR3, FR5.3, FR5.5 | |
| F2 | Data: migration 0014, Postgres + memory repositories | FR3.2, FR5.5 | |
| F3 | Provider: protocol, Graph, mock | FR3, FR4, FR6 | |
| F4 | Service: libraries, browse, preview, jobs, process, archived files, reactivate | FR1–FR5 | |
| F5 | API routes + timer | FR1–FR6 | |
| F6 | UI: files form (rule + picker), jobs, archived files + Reactivate — both themes | FR1–FR5 | |
| F7 | End to end against the tenant (lab site) | all | |

Each task test-first; done = its tests pass, full API suite from the repo root, `tsc`
clean for UI, development log updated.
