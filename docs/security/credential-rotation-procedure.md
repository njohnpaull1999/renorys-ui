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

## 7. Finding: the original UAT deployment script reads production secrets

**Severity: high. Status: restricted on 7 December 2026; retirement proposed, awaiting owner approval.**
Recorded during RenSpace V1 (outstanding implementation and UAT acceptance). No value was read, printed or copied to produce this section: it is written from the script's source alone.

### 7.1 What the script does

`deploy/uat/deploy-uat.sh` builds UAT's configuration by reading the **production** Function App's application settings (`az functionapp config appsettings list` on `func-polapi-perrm346wmhua`) and writing them into the UAT Container App.

| Read from production | Kind | Written to UAT as |
|---|---|---|
| `DATABASE_URL` | Secret: database owner credential. The UAT URL is derived by replacing the database name. | Container App secret |
| `AZURE_CLIENT_SECRET` | Secret: app registration credential | Container App secret |
| `SHAREPOINT_CERT_PEM`, `SHAREPOINT_KEY_PEM` | Secret: certificate and private key | Container App secrets |
| `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `ENTRA_TENANT_DOMAIN`, `SHAREPOINT_HOST` | Identifiers | Plain settings and web build arguments |
| `RETENTION_LABELS`, `SITE_COLLECTION_ADMINS`, `FOUNDRY_SUBSCRIPTIONS`, `COPILOT_STUDIO_ENVIRONMENTS` and similar | Configuration | Plain settings |

### 7.2 Why this is a finding

1. **A routine UAT deployment needs production secret access.** Whoever deploys UAT must be able to list the production Function App's settings, which returns every production secret in clear text. UAT work should need no right on any production resource.
2. **Production secrets pass through the operator's shell.** They are held in shell variables for the length of the run. Any mistake in that shell can disclose them, which is how the incident in Section 1 happened.
3. **UAT holds production's credentials.** A compromise of UAT, a less protected environment by design, is a compromise of production's database owner role, Graph application identity and SharePoint certificate.
4. **Rotation is coupled.** Production's credentials can't be rotated without breaking UAT until Section 3 is done.
5. **The database separation is by name only.** UAT connects with the role that owns production's database; only the database name in the connection string differs.

### 7.3 What has been done (UAT only, no production change)

- **Image-only deployment is the normal mechanism.** `deploy/uat/deploy-uat-image.sh` replaces the two images and nothing else. It reads no secret and no production resource: only the registry, the Container Apps environment's domain, and two identifiers (client id and tenant id) from the UAT API's own plain settings. A secret reference has no readable value through that query. All RenSpace V1 UAT deployments use it.
- **The original script refuses to run by default.** It exits before any Azure call unless the operator sets `RENORYS_UAT_ALLOW_PRODUCTION_SECRET_READ=owner-approved`. The refusal message points here. This guards against accident; it is not an access control. The access control is R-2 below.
- **Rollback was exercised with the image-only script.** See the development log entry for 7 December 2026.

### 7.4 Proposal: retire the original script

Each step needs owner approval. None changes production configuration; R-2 changes who may read it.

| Step | Action | Depends on | Production impact |
|---|---|---|---|
| R-1 | Complete Section 3 (I-1, I-2): a UAT-only database role and a UAT-only app registration credential. | Owner approval | None |
| R-2 | Remove the right to list production Function App settings from every identity used for UAT deployment. Give UAT deployers a role scoped to the two UAT Container Apps, with push rights on the two `renorys-uat-*` repositories only. Better: move UAT to its own resource group, so the scope is the group. | Owner approval (Azure RBAC) | None to the running service; narrows access |
| R-3 | Replace the settings path with a `deploy/uat/configure-uat.sh` that takes UAT values from a UAT Key Vault (Container App Key Vault references with the app's managed identity), so no secret passes through a shell. Non-secret configuration moves to a committed `deploy/uat/uat.env`. | R-1 | None |
| R-4 | Delete `deploy/uat/deploy-uat.sh` and its `prod_setting` function. Update `deploy/uat/README.md`. | R-3 verified on UAT | None |
| R-5 | Rotate production's credentials (Section 4). After this, the values UAT once held are worthless. | R-1 to R-4 | Planned cutover, Section 4 |

**Until R-4:** use the original script only for a change that adds or alters a UAT setting, only with owner approval for that run, in a fresh shell, and never inside an AI-assisted session.

**A setting change that can't wait for R-3** needs neither the original script nor production: `az containerapp update --set-env-vars NAME=value` for a plain setting, or `az containerapp secret set` with a UAT-only value for a secret, both on the UAT app alone.

### 7.5 What this finding does not claim

- It does not claim that any credential was misused. The access log review in Section 2, step 2 is the check for that, and it remains the owner's action.
- It does not close the incident. Section 6 still applies, and R-5 is the same action as Section 4.
