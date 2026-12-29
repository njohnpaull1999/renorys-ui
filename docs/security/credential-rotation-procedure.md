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

**Severity: high. Status: restricted on 7 December 2026; controlled retirement approved in principle on 8 December 2026 (plan in 7.4); the steps that touch production still await separate approval.**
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

### 7.4 Controlled retirement plan

**Approved in principle by the owner on 8 December 2026.** Approval in principle covers the plan and the
safe UAT-only steps. It does **not** cover any change to production RBAC assignments, credentials, secrets
or production deployment identities: each of those steps is marked below and waits for separate, explicit
approval. Until the plan is complete, UAT is deployed only with the image-only script, and the original
script is not run.

**State on 8 December 2026:** steps P-0 and P-5 (for the current release) are done. Nothing else has been
changed in Azure. No identity, role assignment, secret or setting was created, changed or removed.

| Step | What | Scope | Needs | State |
|---|---|---|---|---|
| P-0 | Image-only deployment is the only mechanism in use. The original script refuses to run unless `RENORYS_UAT_ALLOW_PRODUCTION_SECRET_READ=owner-approved` is set. | Repository | Nothing | **Done** (7 December) |
| P-1 | **UAT-only deployment identity.** A user-assigned managed identity, `id-renorys-uat-deploy`, in a UAT resource group, used through workload identity federation from the build pipeline. No client secret exists for it, so there is nothing to store or leak. Until a pipeline exists, a named person's own account with the P-2 roles and nothing else on production. | UAT only (a new identity; no production resource) | Owner to create, or to approve creation | Not started |
| P-2 | **UAT-only permissions** for that identity, and nothing wider: `Container Apps Contributor` on `ca-renorys-uat-api` and `ca-renorys-uat-web` only (resource scope, not the resource group); `AcrPush` scoped to the repositories `renorys-uat-api` and `renorys-uat-web` (repository-scoped permission, or a separate UAT registry: see the note below); `Reader` on the Container Apps environment (to read its domain). No role on the production Function App, the production database server, the production Key Vault or the subscription. | UAT only, **except** that the registry is shared with production: see the note | Owner approval for the registry scope | Not started |
| P-3 | **UAT's own secrets, held by UAT.** A UAT Key Vault; the four UAT secrets (`database-url`, `azure-client-secret`, `sharepoint-cert-pem`, `sharepoint-key-pem`) become Key Vault references read by the Container App's own managed identity. Their values are UAT-only: a UAT database role that owns only `renorys_uat` (I-1), a UAT app registration credential (I-2) and a UAT certificate. A `deploy/uat/configure-uat.sh` sets non-secret settings from a file in the repository. No secret passes through a shell. | UAT only. Creating the UAT database role is a change on the shared database **server**. | Owner approval for the database role (it is made on the server production also uses) | Not started |
| P-4 | **Remove production-secret access from UAT deployment.** Remove from every identity used to deploy UAT the right to list the production Function App's settings (`Microsoft.Web/sites/config/list/action`, held through Contributor, Website Contributor or Owner at the resource group or subscription). | **Production RBAC.** | **Separate, explicit owner approval. Not covered by approval in principle.** | Not started |
| P-5 | **Validate UAT deployment and rollback** with the image-only script and the P-1 identity: deploy the current release, check health, the unauthenticated refusals and that setting and secret **names** are unchanged; roll back to the previous release and forward again. Repeat for each release. | UAT only | Nothing | **Done for the current RenSpace release with the present account** (Section 7.6). To be repeated with the P-1 identity. |
| P-6 | **Retire the original script.** Delete `deploy/uat/deploy-uat.sh` (and its `prod_setting` function); update `deploy/uat/README.md` and this document. | Repository | P-3 and P-5 verified; owner's go-ahead to delete | Not started |
| P-7 | **Rotate production's credentials** (Section 4). After this the values UAT once held are worthless. | **Production.** | **Separate, explicit owner approval; planned cutover.** | Not started |

**Order and dependencies:** P-1 and P-2 first (they add, and take nothing away). P-3 next, verified with
P-5. Only then P-4 (removing access the old path needed) and P-6 (removing the old path). P-7 last, so that
no still-valid production credential is left in UAT.

**The registry is shared.** UAT's images are built in the same Azure Container Registry as production's
(`renorys-uat-*` repositories). `AcrPush` at registry scope would let the UAT identity overwrite a
production image tag. P-2 therefore asks for repository-scoped permissions, or a separate UAT registry.
Either is a decision for the owner; this is the one place where "UAT-only" is not automatic.

**What stays true until P-6:** the original script is used only for a change that adds or alters a UAT
setting, only with owner approval for that run, in a fresh shell, and never inside an AI-assisted session.
A setting change that can't wait for P-3 needs neither the original script nor production:
`az containerapp update --set-env-vars NAME=value` for a plain setting, or `az containerapp secret set` with
a UAT-only value for a secret, both on the UAT Container App.

**Rollback of the plan itself:** P-1 to P-3 add things and are undone by removing them. P-4 is undone by
restoring the role assignment that was removed (record it before removing it). P-6 is undone from version
control. P-7 is the cutover described in Section 4 and has its own rollback there.

### 7.5 What this finding does not claim

- It does not claim that any credential was misused. The access log review in Section 2, step 2 is the check for that, and it remains the owner's action.
- It does not close the incident. Section 6 still applies, and P-7 is the same action as Section 4.

### 7.6 Deployment and rollback evidence for the current RenSpace release (8 December 2026)

Done with `deploy/uat/deploy-uat-image.sh` only. The original script was not run. Only setting **names** and
secret **names** were read; no value was read.

| Step | Time (UTC) | Images after | Revisions after | Health | Without a token |
|---|---|---|---|---|---|
| Before | 16:09 | `452b842` | — | ok | 401 |
| Roll back to the previous release | 16:09 to 16:14 | `4c3cff3` | API `--0000022`, web `--0000020` | ok | 401 |
| Roll forward to the current release | 16:14 to 16:16 | `452b842` | API `--0000023`, web `--0000021` | ok | 401 |

- After every step the API's setting names had the same fingerprint (`a32a4ed498a3d114`) and the secret names
  were the same four: `azure-client-secret`, `database-url`, `sharepoint-cert-pem`, `sharepoint-key-pem`. The web
  app has no setting and no secret.
- **Why the two releases are interchangeable:** `452b842` adds no required setting (`page_cache_seconds` and the
  ownership settings have defaults and are unset in UAT), no secret, and no table or column. Its one migration
  (`0026`) is an index, and it has **not** been applied to UAT: the image-only script runs no migration. Both
  releases run against the database as it is.
- **What this does not show:** a rollback after `0026` has been applied (the index is ignored by the older
  release, so none is expected to be needed, but it was not exercised); and the same steps with the P-1
  identity, which does not exist yet.
- **One failure on the way:** the first deployment of `452b842` built both images and then stopped on a DNS
  failure on the operator's machine (`management.azure.com` could not be resolved) before either app was
  changed. UAT stayed on `4c3cff3`. The deployment was run again and completed. The first drill after that
  therefore "rolled back" to the release already running, which proves nothing; it was repeated from
  `452b842`, and the table above is the repeat.
