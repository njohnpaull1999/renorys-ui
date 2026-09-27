# Site templates: creating, discovering and applying them

Status: **built** (2026-09-26): templates in `services/api/app/site_templates/`, published to the tenant, applied by the provisioner's `apply_template` step. Not yet built: the Templates admin page and page (web part) templates.

## Goal

Workspace templates should live in SharePoint as real, versioned objects. The
Polaris API should discover them, and the create-workspace flow should offer
them. Provisioning should then apply the chosen template to the new site and
record the result.

Today a template is only a name. `app/domain/specs.py` gives each workspace
type a hard-coded `default_template_id` (e.g. `tpl-gadd-deal-v4`). The
provisioner's `apply_template` step raises `ControlUnavailable`, because Graph
can't apply one. The Administration → Templates page is a static mock.

## Options

| | SharePoint site templates (site designs + site scripts) | PnP provisioning templates | Polaris engine on Graph + SharePoint REST |
|---|---|---|---|
| **What it can set up** | Lists and libraries, columns, content types (including from the hub), views, navigation, theme and branding, hub join, regional settings, sharing, SPFx apps and extensions, flows | The most: all of the left, plus pages and web parts, files, folders, security groups and unique permissions, taxonomy | Lists, columns, content types, folders, pages (Graph's 14 standard web parts), unique permissions (SharePoint REST) |
| **What it can't** | Pages, web parts, folders, files, unique permissions, custom groups | — | Themes and SPFx extensions are awkward; we'd build the engine ourselves |
| **Runs as the API (app-only)** | **Yes, verified on the tenant** (below) | Yes (certificate or managed identity, documented) | Yes (documented) |
| **Runtime** | None: SharePoint runs it server-side, and Python calls REST | PowerShell 7.4+ (.NET): a separate PowerShell Function, with cold starts and module-bundling caveats | Python, in the API |
| **Discoverable** | Yes: `GetSiteDesigns`, and shown in SharePoint's "From your organization" gallery | No: files we store | No: our own store |
| **Versioning** | An integer `Version` only, with no history | Ours (git) | Ours (git) |
| **Limits** | 100 templates and 100 scripts per tenant; 300 actions (or 100,000 characters) when applied as a task | Throttling; long runs | Graph and REST throttling |

## Verified on the tenant (2026-09-26, app-only, certificate)

- **Listing:** `GetSiteDesigns` and `GetSiteScripts` work on both the root and
  `-admin` hosts. The tenant has 0 of its own templates; Microsoft provides 30
  (`store: 1`: Project management, Event planning, Human resources and
  others).
- **Capturing:** `GetSiteScriptFromWeb` on FA-test17-CONF returned a site
  script (`createSPList` for Documents with its fields, content types and
  views, plus `setSiteBranding`, `setSiteExternalSharingCapability` and
  `setRegionalSettings`). So a template can be captured from a reference
  site that an admin builds by hand.
- **Creating:** `CreateSiteScript` and `CreateSiteDesign` (`WebTemplate` 64)
  work on `-admin`.
- **Applying:** `AddSiteDesignTask` on the target site worked. SharePoint
  recorded the app as the caller (`i:0i.t|…|app@sharepoint`). The run
  appeared after about 30 seconds with outcome 0 (success), and the list
  existed with its description. This answers the open question: the only
  prior evidence was a 2018 report of a 401 from `ApplySiteDesign`.
- **Cleanup:** the test list was recycled, and the template and script
  deleted. The tenant is back to 0 of each.
- **Rights:** `GrantSiteDesignRights` first returned 400 ("Cannot convert a
  primitive value to Edm.Int64"). It works with `"grantedRights": "1"` (OData
  v3 sends 64-bit numbers as strings).

## As built

- **Templates:** in `services/api/app/site_templates/<id>/`, each a
  `site-script.json` and a `manifest.json`. The manifest takes the place of
  `polaris.json` below, and today its extras are folders only. See the
  folder's README.
- **Published copies:** found by the marker `[polaris:<id> v<n>]` in the
  description rather than by stored IDs. Visible only to
  `SITE_TEMPLATE_VIEWERS`.
- **Applying:** polls `GetSiteDesignTask` until SharePoint deletes the
  finished task, then reads `GetSiteDesignRunStatus`.
- **Discovery:** `GET /catalog/templates` reports published, outdated,
  missing or unknown. "Unmanaged" (templates made directly in SharePoint)
  isn't listed yet.

## Recommendation (as proposed)

**Use SharePoint site templates as the template itself, with Polaris steps
for what they can't express, and keep the source in git.**

1. **Source of truth in the repo.** Each template is a folder under
   `templates/<id>/` holding:
   - `site-script.json`: the SharePoint actions (lists, columns, content
     types, views, navigation, branding);
   - `polaris.json`: what site scripts can't do (folders, unique permissions
     on named folders, pages from Graph's standard web parts), plus metadata:
     the workspace types it serves, allowed sensitivities, version and
     description.

   Git gives the version history SharePoint lacks, and review for changes.

2. **Publish.** A script (later an admin endpoint) creates or updates the
   site script and site template in the tenant:
   - title `Polaris · <name> v<n>`;
   - Polaris' version in the description;
   - scoped with `GrantSiteDesignRights`, so it's hidden from SharePoint's
     gallery (templates are applied through Polaris, not self-service);
   - SharePoint's IDs recorded against the template ID.

   Capture (`GetSiteScriptFromWeb`) is how a first draft is made from a
   reference site. The output is then edited and committed.

3. **Discover.** `GET /catalog/templates` lists the tenant's site templates
   (`GetSiteDesigns`) and joins them to Polaris' registry:
   - *published*: in both;
   - *missing*: in the registry, not in the tenant;
   - *unmanaged*: in the tenant, not in the registry, shown to admins so
     they can adopt it.

   The create flow offers the published templates for the chosen workspace
   type, and the Templates admin page becomes real.

4. **Apply.** The provisioner's `apply_template` step:
   - calls `AddSiteDesignTask` for the new site (the task form: up to 300
     actions, and more reliable than `ApplySiteDesign`);
   - polls `GetSiteDesignRun` and `GetSiteDesignRunStatus`, recording each
     action's outcome on the step;
   - then runs the `polaris.json` steps through Graph and SharePoint REST.

   A failed action is recorded as a control gap, the way other controls
   are, rather than silently ignored.

**Why not PnP now:** it needs a PowerShell 7 Function beside the Python
services, with cold starts, module bundling and assembly conflicts. What it
adds over the hybrid (rich pages, arbitrary web parts, taxonomy) isn't
needed yet. If deal sites need designed landing pages, a PnP worker behind
the same `apply_template` step can be added then.

**Why not only a Polaris engine:** we'd rebuild what SharePoint already does
server-side (content types, views, themes, extensions), and templates
wouldn't exist in SharePoint for admins to inspect.

## Open questions for the product owner

- What each template should contain: libraries, columns and content types,
  folder structure, which folders get unique permissions, and a landing
  page. Deal sites and document hubs are the ones that need it.
- Should templates be hidden from SharePoint's own template gallery, so
  they can only be applied through Polaris? The recommendation is yes.
- Is there a reference site to capture the first templates from?
