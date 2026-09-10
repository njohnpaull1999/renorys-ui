"""Render an /admin/graph-check response as a readable CI log.

Kept as a file rather than a heredoc inside the workflow: an indented heredoc
inside a YAML `run:` block silently fails to match its own delimiter, and the
indentation is then part of the Python source.

Reads the JSON body from the path given as the first argument. Exits 0 even
when consent is incomplete — Polaris runs without Graph by design, so this is
a report, not a gate.
"""

from __future__ import annotations

import json
import sys


def main(path: str) -> int:
    with open(path, encoding="utf-8") as handle:
        report = json.load(handle)

    print(report["summary"])
    print()

    if not report.get("reachable"):
        missing = report.get("missingSettings") or []
        if missing:
            print("Not configured: " + ", ".join(missing))
        print("::warning::Graph credentials are not usable yet — see the summary above.")
        return 0

    print(f"Tenant:      {report.get('tenantId') or 'unknown'}")
    print(f"Application: {report.get('appName') or report.get('appId') or 'unknown'}")
    print(f"Write path:  {'ARMED' if report.get('provisioningEnabled') else 'off (mock provisioner)'}")
    print()

    if not report.get("permissionsReadable"):
        print("The token could not be parsed, so consented permissions are unknown.")
    else:
        print("Permissions:")
        for requirement in report.get("requirements", []):
            if requirement["granted"]:
                mark = "granted"
            elif requirement["blocking"]:
                mark = "MISSING"
            else:
                mark = "absent"
            detail = requirement.get("satisfiedBy") or " | ".join(requirement.get("anyOf", []))
            print(f"  {mark:8} {requirement['capability']:38} {detail}")

        unused = report.get("unusedPermissions") or []
        if unused:
            print()
            print("Consented but not required by Polaris — justify or remove:")
            for name in unused:
                print(f"  {name}")

    print()
    print("Read-only probes:")
    for probe in report.get("probes", []):
        mark = "ok  " if probe["ok"] else "FAIL"
        print(f"  {mark} {probe['name']:16} {probe['status']:>3}  {probe['detail']}")

    if not report.get("canProvision"):
        print()
        print("::warning::Consent is incomplete — a provisioning run would fail. See above.")
    return 0


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print("usage: graph_report.py <path-to-json>", file=sys.stderr)
        raise SystemExit(2)
    raise SystemExit(main(sys.argv[1]))
