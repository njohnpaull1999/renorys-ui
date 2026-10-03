# Microsoft 365 Archive for files — Tasks

Status: **Implemented** · 2026-10-03

| # | Task | Traces | Status |
|---|---|---|---|
| F0 | Tenant spike: archive/unarchive/status/folder behaviour | FR3–FR5 | ✅ done (design §1) |
| F1 | Domain: facts, skip rules, plans, job/items, finish | FR1–FR3, FR5.3, FR5.5 | ✅ done (12 tests) |
| F2 | Data: migration 0014, Postgres + memory repositories | FR3.2, FR5.5 | ✅ done (Postgres 16 upgrade/downgrade checked) |
| F3 | Provider: protocol, Graph, mock | FR3, FR4, FR6 | ✅ done (11 tests) |
| F4 | Service: libraries, browse, preview, jobs, process, archived files, reactivate | FR1–FR5 | ✅ done (12 tests) |
| F5 | API routes + timer | FR1–FR6 | ✅ done (7 route tests) |
| F6 | UI: files form (rule + picker), jobs, archived files + Reactivate — both themes | FR1–FR5 | ✅ done (`components/shared/file-archive.tsx`; Playwright, both themes) |
| F7 | End to end against the tenant (lab site) | all | ✅ PASS (`scripts/e2e_file_archive.py`) |

Each task test-first; done = its tests pass, full API suite from the repo root, `tsc`
clean for UI, development log updated.
