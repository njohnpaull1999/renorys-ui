# Credential exposure (7 December 2026): containment, rotation and environment isolation

**Status: open. This is a security release blocker until Section 4 is complete.**
No credential values appear in this document, and none may be added to it.

## 1. What happened

During unattended UAT validation, a malformed shell command (an `export` with no arguments) printed the process environment to the AI session's console output. The environment had been loaded from the UAT helper script, which reads production's Function App settings into memory.

| Exposed setting | Where it is used | Shared with production? |
|---|---|---|
| `DATABASE_URL` (Neon database owner credential), shown with the `renorys_uat` database name | UAT API; the same owner role owns production's `neondb` | **Yes**: same Neon project and role |
| `AZURE_CLIENT_SECRET` (RENORYS app registration) | Production Function App, UAT API, Graph provisioning | **Yes**: same app registration |
| A local session messaging token | The developer workstation's AI tool | No; it expires with the session |

**Where the values went:** the session console and its local transcript file, under `%USERPROFILE%\.claude\projects\` on the developer workstation.

**Where they did not go:**
- Git: verified, see Section 5.
- Application logs, reports or the development log.
- Any external service. The output was not sent anywhere else.

## 2. Immediate containment (no production impact; owner may do now)

1. **Delete or secure the local transcript.** Delete the session transcript file in `%USERPROFILE%\.claude\projects\c--Work-git-polaris\`, or move it to encrypted storage.
2. **Review access logs since 7 Dec 2026, about 06:00 UTC:**
   - Neon: project activity and connections from unknown IP addresses.
   - Entra ID: sign-in logs for service principals, filtered to the RENORYS app registration.
3. **Stop the cause:**
   - Never run a bare `export`, `env` or `set` in a shell holding credentials.
   - Filter command output (already the working practice).
   - The UAT helper script will be replaced by UAT-only credentials (Section 3), so that shell no longer holds production values.

## 3. Environment isolation (UAT only; no production impact)

The root weakness is that UAT reuses production's credentials: `deploy/uat/deploy-uat.sh` copies them from the production Function App. Separate them first, so rotating production later doesn't break UAT, and so UAT can never again expose a production secret.

| Step | Action | Who | Production impact |
|---|---|---|---|
| I-1 | In Neon, create a role `renorys_uat_app` that owns only the `renorys_uat` database, with a new password. | Owner (Neon console) | None |
| I-2 | In Entra ID, create a UAT app registration, or a separate certificate credential on a UAT-only registration. Grant only the Graph permissions UAT uses, with admin consent. | Owner (Entra admin) | None |
| I-3 | Change `deploy-uat.sh` to read UAT values from operator-supplied variables or a UAT Key Vault, instead of `prod_setting`. Redeploy UAT. | Developer, after I-1 and I-2 | None |
| I-4 | Verify UAT: `/health` ok, Graph reads work, directory sync works. | Developer | None |

**Approval needed:** I-1 and I-2 are Entra and Neon changes. Owner approval is needed before the developer acts on them.

## 4. Production credential rotation (cutover, needs owner approval)

Do this only after Section 3, so that UAT is unaffected. Pick a low-traffic window, about 30 minutes.

**Neon owner password:**
1. Take a fresh `pg_dump -Fc` of `neondb`. Record row counts.
2. Reset the owner role's password in Neon.
3. Immediately update `DATABASE_URL` on Function App `func-polapi-perrm346wmhua`, which restarts it, plus any other consumer: GitHub Actions secrets used by `alembic upgrade`, and the migration engine if it uses the database.
4. Verify:
   - `/health` reports `databaseReady: true`;
   - one authenticated read in the web app;
   - scheduled jobs (`reconcile_*`) succeed in Log Analytics.
5. **Rollback:** none is needed for a password. If the app can't connect, re-check the connection string. The old password is invalid by design.

**App registration client secret:**
1. In Entra, add a **new** client secret. Don't delete the old one yet.
2. Update `AZURE_CLIENT_SECRET` on the production Function App, and on any other consumer (GitHub Actions secrets, the migration manager).
3. Verify:
   - `/health` reports `graphConfigured` and `graphCredentialsPresent`;
   - a Graph read, such as a directory lookup or a workspace members read;
   - provisioning stays healthy: check `reconcile_provisioning` runs.
4. **Delete the old secret** in Entra. This is the moment of containment.
5. **Rollback:** before step 4, revert the setting to the old secret.

**Optional hardening:** move production to certificate credentials or managed identity where Graph allows it, and hold secrets in Key Vault references instead of plain app settings.

## 5. Verification that nothing was committed

- No commit on any branch contains `DATABASE_URL=`, `AZURE_CLIENT_SECRET=`, a Neon `npg_` password pattern or a client secret pattern. This is checked with `git log -p` over the branch before every push; see the handover.
- `.env` files and `services/api/app/store/demo_rename.py` are not tracked.

## 6. Closing the incident

The blocker is lifted when all of the following are done:
- Section 2, steps 1 and 2;
- Section 3, steps I-1 to I-4;
- Section 4, both rotations, with the old Entra secret deleted.

Record each step, with date and actor and without values, in `docs/development-log.md`.
