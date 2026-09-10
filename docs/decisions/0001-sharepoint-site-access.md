# 1. SharePoint site access: tenant-wide FullControl, for now

**Status:** Accepted, with a known follow-up
**Date:** 2026-09-10

## Context

Polaris creates SharePoint sites and must then act on them — read them back,
apply templates, sync membership.

The project originally held `Sites.Selected`, which is the least-privilege way
to hold SharePoint access: the application gets nothing until a specific site
is granted to it. That has a consequence which is easy to miss — **a site
Polaris just created is a site Polaris cannot read.** Every call against it
returns 403 until that site is explicitly granted.

The obvious fix is for provisioning to grant itself access to each site it
creates, via `POST /sites/{id}/permissions`. That does not work, and the reason
is not a bug:

> Creating a site permission is itself privileged. An application holding only
> `Sites.Selected` is not permitted to widen its own access — if it were,
> `Sites.Selected` would not be a boundary.

This was confirmed against the tenant rather than inferred from documentation:
the credential check probes `GET /sites/root/permissions`, which needs the same
privilege as creating one, and it returned **403**.

That left three options.

## Options considered

### A. Tenant-wide `Sites.FullControl.All` on the Polaris application

Provisioning runs unattended. The application also gains read, write and delete
on **every site in the tenant**, including sites that predate Polaris and sites
it will never touch.

This is what the established governance vendors do. AvePoint and comparable
tools are multi-tenant applications installed by a Global Administrator
consenting once to broad tenant-wide permissions, because their product has to
act on sites it did not create. They do not hold something narrower and
escalate; they take the broad grant at install.

### B. Split into two applications

| Application | Holds | Exposure |
| --- | --- | --- |
| Polaris API | `Sites.Selected`, `Group.ReadWrite.All`, `User.Read.All`, `Team.Create` | Internet-facing; handles user requests |
| Site granter | `Sites.FullControl.All` and nothing else | No inbound public route; one job |

The API asks the granter to grant it a site. The API never holds FullControl.

The argument for this is sharper than "least privilege is good". The Polaris
API already holds `Group.ReadWrite.All`, so it can already reach the content of
sites it creates by way of group membership. Granting it `write` on those same
sites adds almost nothing to its effective power. `Sites.FullControl.All` on
that same internet-facing application is a categorically larger blast radius.

Two conditions decide whether this is worth anything:

1. **The API process must not be able to read the granter's credential.** Both
   secrets in one environment is a second line in the audit log and nothing
   more.
2. **The granter's validation is the actual security control.** A granter that
   does as it is told is a network-attached proxy for FullControl. It must
   grant only to the API's client id, only the configured role, and only for
   sites whose backing group was created moments earlier under a Polaris
   request that exists in the database in `PROVISIONING` state. Without the
   third constraint, a compromised API can request grants on any site it can
   name.

Placement options, strongest last: a second process alongside the API; an Azure
Function with a **managed identity** holding the app role, which has no secret
to steal at all and is the easiest version to defend in a security review.

### C. An administrator grants each site

No standing FullControl anywhere. Provisioning stops at `grant_site_access`
until someone runs:

```powershell
Connect-PnPOnline -Url <site> -Interactive
Grant-PnPAzureADAppSitePermission -AppId <client-id> -Site <site> -Permissions Write
```

Viable at low volume; the step everyone routes around at high volume.

## Decision

**Option A.** `Sites.FullControl.All` has been granted to the Polaris
application. Provisioning grants itself access to the sites it creates, with no
administrator in the loop.

This was taken deliberately as the pragmatic choice at this stage of the
project, not by default, and not because the alternatives were unworkable.

## Consequences

- `grant_site_access` now succeeds unattended. No code change was needed to
  move between options — the step and its configuration are identical.
- The Polaris application can read, write and delete **every SharePoint site in
  the tenant**. That is the property to raise at security review, and it will
  be raised: it is the single broadest permission the service holds.
- Actions remain fully attributable. Every write lands in the unified audit log
  against the application's identity, which is a large part of how comparable
  tools pass review — not least privilege, but complete traceability.

## Revisit this when any of the following becomes true

- **Before a formal security review.** Option A is defensible, but it must be
  defended explicitly rather than discovered by a reviewer.
- **Before the service is exposed to real users.** The API currently has no
  authentication: `X-Polaris-User` is a forgeable header and there is no API
  key by design. Tenant-wide FullControl on a service anyone who finds the URL
  can call is a materially worse proposition than the same permission behind
  Entra ID SSO. **SSO should land before `GRAPH_ENABLED` does, independently of
  this decision.**
- **If the tenant gains sites Polaris has no business touching** — an
  acquisition, a regulated business line, a legal hold area. Option A's blast
  radius grows with the tenant while Polaris's actual need does not.
- **If a compromise or near-miss occurs.** The split is the prepared answer.

The implementation in `services/api/app/domain/site_access.py` and
`GraphProvisioner.grant_site_access` is unchanged by which option is in force,
so moving to Option B is adding a granter and pointing the step at it — not a
rewrite.
