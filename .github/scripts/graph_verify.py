"""Verify an Entra ID app registration from a CI runner. Read-only.

Talks to Entra and Graph with nothing but the standard library, so it needs no
install step and can run before — or entirely without — a deployment. The
permission assessment is imported from `app.domain.graph_permissions`, the same
module the deployed /admin/graph-check endpoint uses, so both paths give the
same verdict.

Every Graph call here is a GET. Adding anything else defeats the purpose: this
exists so that "are these credentials right" can be answered without the answer
costing a real Microsoft 365 group.

Exit status:
  0  a token was issued (consent may still be incomplete — reported as warnings)
  1  no token could be issued: the credentials themselves are wrong or missing
"""

from __future__ import annotations

import json
import os
import pathlib
import sys
import urllib.error
import urllib.parse
import urllib.request

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "services" / "api"))
sys.path.insert(0, str(REPO_ROOT / ".github" / "scripts"))

from app.domain.graph_permissions import assess, decode_claims  # noqa: E402
from graph_report import main as render  # noqa: E402

GRAPH_ROOT = "https://graph.microsoft.com/v1.0"
GRAPH_BETA = "https://graph.microsoft.com/beta"
LOGIN_ROOT = "https://login.microsoftonline.com"
TIMEOUT = 30

PROBES = (
    (
        "organization",
        "/organization?$select=id,displayName,verifiedDomains",
        "Confirms the token is accepted by Graph and names the tenant it opened.",
    ),
    (
        "users",
        "/users?$top=1&$select=id",
        "Owner UPNs are resolved through this before a group is created.",
    ),
    (
        "groups",
        "/groups?$top=1&$select=id",
        "Name availability is checked against this before provisioning.",
    ),
    (
        "sharepoint-root",
        "/sites/root?$select=id,webUrl",
        "Confirms SharePoint is reachable and reports the tenant's root site URL.",
    ),
    (
        "site-permissions",
        "/sites/root/permissions",
        "Whether this app can manage site grants, which decides if it can grant "
        "itself access to sites it creates.",
    ),
)

#: Reading published labels with an *application* permission has moved between
#: Graph versions and paths, and the documentation lags. Rather than hard-code
#: one guess, try the known shapes in order and report which answered — the
#: result is a fact about this tenant, not a reading of the docs.
LABEL_ENDPOINTS: tuple[str, ...] = (
    f"{GRAPH_BETA}/security/informationProtection/sensitivityLabels",
    f"{GRAPH_ROOT}/security/dataSecurityAndGovernance/sensitivityLabels",
    f"{GRAPH_BETA}/security/dataSecurityAndGovernance/sensitivityLabels",
    f"{GRAPH_ROOT}/informationProtection/policy/labels",
    f"{GRAPH_BETA}/informationProtection/policy/labels",
)


class TokenError(Exception):
    pass


def acquire_token(tenant: str, client_id: str, secret: str) -> str:
    payload = urllib.parse.urlencode(
        {
            "grant_type": "client_credentials",
            "client_id": client_id,
            "client_secret": secret,
            "scope": "https://graph.microsoft.com/.default",
        }
    ).encode()
    request = urllib.request.Request(
        f"{LOGIN_ROOT}/{tenant}/oauth2/v2.0/token",
        data=payload,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
            body = json.loads(response.read())
    except urllib.error.HTTPError as exc:
        raise TokenError(_entra_error(exc)) from None
    except urllib.error.URLError as exc:
        raise TokenError(f"Could not reach {LOGIN_ROOT}: {exc.reason}") from None

    token = body.get("access_token")
    if not token:
        raise TokenError("The token endpoint returned 200 with no access_token.")
    return token


def _entra_error(exc: urllib.error.HTTPError) -> str:
    """Entra's error codes are genuinely diagnostic — AADSTS7000215 for a wrong
    secret, AADSTS700016 for an unknown client, AADSTS90002 for a tenant that
    does not exist. Pass the code through; the secret is never in the response.
    """
    raw = exc.read().decode("utf-8", "replace")
    try:
        body = json.loads(raw)
        detail = body.get("error_description") or body.get("error") or raw
    except ValueError:
        detail = raw
    first = next(iter((detail or "").splitlines()), "no detail returned")
    return f"{exc.code} — {first[:300]}"


def probe(
    token: str, name: str, path: str, why: str, bodies: dict | None = None
) -> dict:
    url = path if path.startswith("http") else f"{GRAPH_ROOT}{path}"
    request = urllib.request.Request(url, headers={"Authorization": f"Bearer {token}"})
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
            body = json.loads(response.read() or b"{}")
        if bodies is not None:
            bodies[name] = body
        return {
            "name": name,
            "ok": True,
            "status": response.status,
            "detail": _describe(name, body),
            "why": why,
        }
    except urllib.error.HTTPError as exc:
        return {
            "name": name,
            "ok": False,
            "status": exc.code,
            "detail": _graph_error(exc),
            "why": why,
        }
    except urllib.error.URLError as exc:
        return {"name": name, "ok": False, "status": 0, "detail": str(exc.reason), "why": why}


def find_labels(token: str) -> tuple[dict, list | None]:
    """Locate an endpoint that lists sensitivity labels, and read it.

    Returns the probe result and the labels, or None when nothing answered.
    Every candidate is a GET.
    """
    attempts: list[str] = []
    for url in LABEL_ENDPOINTS:
        bodies: dict = {}
        result = probe(token, "sensitivity-labels", url, "", bodies)
        short = url.replace("https://graph.microsoft.com/", "")
        if result["ok"]:
            labels = bodies.get("sensitivity-labels", {}).get("value")
            count = len(labels) if isinstance(labels, list) else 0
            return (
                {
                    "name": "sensitivity-labels",
                    "ok": True,
                    "status": result["status"],
                    "detail": f"{count} label(s) via {short}",
                    "why": "Published label GUIDs, which apply_label needs.",
                },
                labels if isinstance(labels, list) else [],
            )
        attempts.append(f"{short} -> {result['status']}")

    # 403 rather than 404 across the board is the informative case: the
    # resources exist, and an application-only token is refused. Graph does not
    # expose label definitions to app-only credentials, whatever the consented
    # permission says — so this is not a consent gap to chase, and the GUIDs
    # have to come from Security & Compliance PowerShell instead.
    denied = all("-> 40" in attempt and "-> 404" not in attempt for attempt in attempts)
    return (
        {
            "name": "sensitivity-labels",
            "ok": False,
            "status": 0,
            "detail": ("app-only access refused by every endpoint: " if denied else "no endpoint answered: ")
            + "; ".join(attempts),
            "why": "Published label GUIDs, which apply_label needs.",
        },
        None,
    )


def _describe(name: str, body: dict) -> str:
    if name == "organization":
        orgs = body.get("value") or []
        if not orgs:
            return "No organization returned."
        org = orgs[0]
        default = next(
            (d.get("name") for d in org.get("verifiedDomains", []) if d.get("isDefault")),
            None,
        )
        return f"{org.get('displayName', 'unknown tenant')}" + (f" ({default})" if default else "")
    if name == "sharepoint-root":
        return body.get("webUrl", "OK")
    value = body.get("value")
    return f"Readable ({len(value) if isinstance(value, list) else 0} record sampled)."


def _graph_error(exc: urllib.error.HTTPError) -> str:
    raw = exc.read().decode("utf-8", "replace")
    try:
        error = json.loads(raw).get("error", {})
        code = error.get("code", "unknown")
        first = next(iter(error.get("message", "").splitlines()), "")
        return f"{code}: {first[:200]}" if first else code
    except ValueError:
        return raw[:200] or f"HTTP {exc.code}"


def build_report() -> tuple[dict, bool]:
    settings = {
        "AZURE_TENANT_ID": os.environ.get("AZURE_TENANT_ID", "").strip(),
        "AZURE_CLIENT_ID": os.environ.get("AZURE_CLIENT_ID", "").strip(),
        "AZURE_CLIENT_SECRET": os.environ.get("AZURE_CLIENT_SECRET", "").strip(),
    }
    missing = [name for name, value in settings.items() if not value]
    if missing:
        return (
            {
                "reachable": False,
                "summary": "Graph credentials are incomplete. Missing: "
                + ", ".join(missing)
                + ".",
                "missingSettings": missing,
                "provisioningEnabled": False,
            },
            False,
        )

    try:
        token = acquire_token(
            settings["AZURE_TENANT_ID"],
            settings["AZURE_CLIENT_ID"],
            settings["AZURE_CLIENT_SECRET"],
        )
    except TokenError as exc:
        return (
            {
                "reachable": False,
                "summary": f"Could not acquire a token: {exc}",
                "missingSettings": [],
                "provisioningEnabled": False,
            },
            False,
        )

    claims = decode_claims(token)
    report = assess(claims.roles)
    probes = [probe(token, name, path, why) for name, path, why in PROBES]
    label_probe, labels = find_labels(token)
    probes.append(label_probe)

    return (
        {
            "reachable": True,
            "summary": _summarise(report, probes, claims.decoded),
            "tenantId": claims.tenant_id,
            "appId": claims.app_id,
            "appName": claims.app_name,
            "permissionsReadable": claims.decoded,
            "grantedPermissions": sorted(claims.roles),
            "unusedPermissions": list(report.extra),
            "requirements": [
                {
                    "capability": v.capability,
                    "granted": v.granted,
                    "blocking": v.blocking,
                    "satisfiedBy": v.satisfied_by,
                    "anyOf": list(v.any_of),
                    "why": v.why,
                }
                for v in report.verdicts
            ],
            "canProvision": report.can_provision and claims.decoded,
            "probes": probes,
            # This script never enables anything; it reports on credentials
            # only. Whether the deployed service has the write path armed is a
            # separate question, answered by /health.
            "provisioningEnabled": False,
            "missingSettings": [],
            # None when the labels could not be read at all, which is not
            # the same as an empty list meaning none are published.
            "sensitivityLabels": labels,
        },
        True,
    )


def _summarise(report, probes: list[dict], decoded: bool) -> str:
    if not decoded:
        return (
            "A token was issued, so the client id and secret are valid. The token "
            "could not be parsed, so the consented permissions are unknown — read "
            "the probe results instead."
        )
    blocking = report.missing_blocking
    failed = [p["name"] for p in probes if not p["ok"]]
    if not blocking and not failed:
        return (
            "Credentials are valid and every permission on the provisioning path "
            "is consented. Sensitivity label mapping is still outstanding before "
            "provisioning can be enabled."
        )
    parts = []
    if blocking:
        parts.append(
            f"{len(blocking)} required permission(s) not consented: "
            + ", ".join(v.capability for v in blocking)
        )
    if failed:
        parts.append("read-only probe(s) failed: " + ", ".join(failed))
    return "A token was issued, but " + "; ".join(parts) + "."


def _check_sharepoint_host(report: dict) -> None:
    """Compare the configured SharePoint host against the tenant's real one.

    The default is a placeholder, and a wrong host yields site URLs that belong
    to no tenant — visible in the UI, written to the audit trail, and only
    obviously wrong to someone who knows the tenant. Since the probe already
    reads the root site, checking costs nothing.
    """
    configured = os.environ.get("SHAREPOINT_HOST", "").strip().rstrip("/")
    probe = next((p for p in report.get("probes", []) if p["name"] == "sharepoint-root"), None)
    if not probe or not probe["ok"]:
        return
    actual = str(probe["detail"]).strip().rstrip("/")
    if not actual.startswith("https://"):
        return

    print()
    if not configured:
        print(f"SharePoint root: {actual}")
        print("::warning::SHAREPOINT_HOST is not configured. Set the repository")
        print(f"variable SHAREPOINT_HOST to {actual} — the built-in default is a")
        print("placeholder, and every composed site URL depends on it.")
    elif configured.casefold() != actual.casefold():
        print(f"SharePoint root: {actual}")
        print(f"::warning::SHAREPOINT_HOST is set to {configured}, but the tenant's")
        print(f"root site is {actual}. Composed site URLs will be wrong.")
    else:
        print(f"SharePoint root: {actual} (matches SHAREPOINT_HOST)")


def _print_site_access(report: dict) -> None:
    """Say whether provisioning can grant itself access to the sites it makes.

    Reading a site's permissions and creating one need the same privilege, so
    a read-only GET answers a question about a write without performing one.
    Under Sites.Selected alone this is expected to be refused — that is the
    boundary working, not a fault — but which it is should be a fact about the
    tenant rather than a claim from the documentation.
    """
    probe = next((p for p in report.get("probes", []) if p["name"] == "site-permissions"), None)
    if probe is None:
        return
    print()
    if probe["ok"]:
        print("Site permissions: readable, so this app can grant itself site access.")
        print("Provisioning's grant_site_access step will work unattended.")
        return

    print(f"Site permissions: not manageable by this app ({probe['status']}).")
    print("Expected under Sites.Selected: an app holding it cannot widen its own")
    print("access. Provisioning will create the container and then stop at")
    print("grant_site_access with the exact command an administrator needs:")
    print("  Grant-PnPAzureADAppSitePermission -AppId <id> -Site <url> -Permissions Write")
    print("Granting Sites.FullControl.All would let it self-grant, at the cost of")
    print("full control over every site in the tenant.")


def _print_labels(report: dict) -> None:
    """List the published sensitivity labels and their GUIDs.

    apply_label refuses to guess a label id, because a wrong GUID applies the
    wrong protection. This prints the real ones so the mapping is made from the
    tenant rather than from someone reading a portal screen.
    """
    labels = report.get("sensitivityLabels")
    if labels is None:
        # Not a failure to fix in this repository — see find_labels.
        print()
        print("Sensitivity labels: not readable with application-only credentials.")
        print("Get the GUIDs from Security & Compliance PowerShell instead:")
        print("  Connect-IPPSSession")
        print("  Get-Label | Format-Table Name,Guid,ContentType")
        print("ContentType names which labels are container-scoped — only those")
        print("can be applied to a group or site.")
        return
    print()
    if not labels:
        print("Sensitivity labels: none published.")
        print("::warning::No published sensitivity labels found. Container labels")
        print("must be published in Purview before provisioning can apply one.")
        return
    print("Published sensitivity labels:")
    for label in labels:
        name = label.get("displayName") or label.get("name") or "(unnamed)"
        print(f"  {label.get('id', '(no id)')}  {name}")
    print()
    print("Map the container labels to Sensitivity values in providers/graph.py.")


def main() -> int:
    report, got_token = build_report()
    destination = os.environ.get("REPORT_PATH") or "/tmp/graph-check.json"
    pathlib.Path(destination).write_text(json.dumps(report, indent=2))
    render(destination)
    if got_token:
        _check_sharepoint_host(report)
        _print_site_access(report)
        _print_labels(report)
    return 0 if got_token else 1


if __name__ == "__main__":
    raise SystemExit(main())
