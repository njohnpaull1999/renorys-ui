# Restoring archived sites — Tasks

Status: **Approved; in implementation** · 2026-10-03

| # | Task | Traces | Status |
|---|---|---|---|
| S1 | Domain: SiteRestore, Notification, recipients, overdue | SR1, SR2, SR4 | |
| S2 | Data: migration 0015, memory + Postgres repositories | SR5.3 | |
| S3 | Mail provider (Graph sendMail, mock), settings, health | SR4.3, SR5.2 | |
| S4 | Services: restore tracking in archive_service, notification_service, restore list | SR1–SR4 | |
| S5 | API routes | SR3, SR4.2, SR5.1 | |
| S6 | UI: Restore jobs (both themes), notification bell (both themes) | SR3, SR4.2 | |
| S7 | Tenant: restore of the lab site end to end; email after Mail.Send is set up | all | |

Each task test-first; done = its tests pass, full API suite from the repo root, `tsc`
clean for UI, development log updated.
