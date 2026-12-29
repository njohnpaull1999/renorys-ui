# Security remediation: audit of service-entitlement refusals

**Status: implemented and covered by automated tests (8 December 2026). Not yet observed in UAT with
signed-in accounts: see "Verification" below.** Scope: narrow. SaaS Administration V1 is unchanged; no role,
permission, licence or entitlement rule was altered. What changed is that a refusal is now recorded.

## The gap

RenSpace V1's security review (delivery report, Part 2) found that when the service-entitlement guard
refused a request it answered `403` and wrote nothing to the audit log. A person probing services they are
not entitled to left no trace. Refusals made deeper in the application (a workspace the person doesn't own,
an approval they may not decide) were already audited; the guard in front of every service was not.

## What is recorded now

Every refusal by the guard (`require_module`, `services/api/app/api/routes/entitlements.py`) writes one
audit event through `services/api/app/services/denial_audit.py`, then answers `403` exactly as before.

| Refusal | Reason code |
|---|---|
| The tenant's licence doesn't include the service | `licence-excludes-service` |
| The service is switched off for the tenant | `service-disabled` |
| The person is entitled but every licence seat is held (seat policy "enforce") | `no-licence-seat` |
| Entitlement couldn't be verified (directory unavailable), so nothing is granted | `entitlement-unverified` |
| The person has not been given the service | `service-not-assigned` |
| The person has the service but not the permission the operation needs | `permission-not-held` |
| The operation isn't mapped to a permission, so it is refused rather than allowed | `operation-not-available` |

Each event holds:

| Field | Content |
|---|---|
| Actor | The acting identity (sign-in name), and whether it came from a verified token (`identity=verified` or `unverified`) |
| Action | `was refused access to` |
| Target | The service, by its display name |
| Detail | `reason=<code>; operation=<METHOD> <route template>; service=<id>; tenant=<tenant id>`, plus `permission=<id>` where one was required |
| Time | The audit store's own timestamp |
| Correlation id | The request's `X-Correlation-Id` or `X-Request-Id`, when one was sent and is well formed |

## What is never recorded

- No token, cookie, header value, query string or request body. The operation is the HTTP method and the
  **route template** (`/workspaces/{workspace_id}/changes`), not the address requested, so an identifier or
  search text typed into a URL is not stored.
- No secret or setting value.
- A correlation id is kept only if it is short and made of letters, digits, `-`, `_`, `.` or `:`; anything
  else is dropped rather than stored.

## Repetition

A browser that is refused retries, and a page asks for several things at once. Recording each would bury the
log. One event is written per **person, operation and reason** every 10 minutes; refusals in between are
counted, and the next event says how many were not recorded (`repeats-not-recorded=N`). A different person,
operation or reason is always recorded at once. The count is kept in memory per API instance (at most 5,000
keys): two instances can each record the same refusal once in a window, and a restart forgets the count.
That errs towards recording, never towards silence.

## It cannot make things worse

Writing the event never changes the answer. If the audit store fails, the failure is logged and the request
is still refused with `403`. A refusal is never turned into a success, and a successful request is not
audited by this path.

## Tests

`services/api/tests/test_denial_audit.py` (10 tests): a disabled service is recorded with who, what and
why; a missing entitlement and a missing permission are each recorded; an allowed request records nothing;
repeats are recorded once and a different operation separately; nothing of the request but its route is
kept; the window reopens and reports how many it suppressed; a different reason is its own event; the
memory is bounded; a broken audit store never raises (the request is still refused); and a request with no
identity at all (refused earlier, with `401`) writes no event.

## Verification

| Check | State |
|---|---|
| Automated tests | Pass |
| Local, in the browser suite | Pass (no regression in the entitlement journeys) |
| UAT, with signed-in accounts | **Not yet observed.** Acceptance checklist, section 15: sign in as the no-service account, open a RenSpace address, then read Administration → Audit as the platform administrator |

Until the UAT check is done this control is **implemented, not verified in UAT**.
