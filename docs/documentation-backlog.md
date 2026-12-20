# Documentation backlog

Behaviour decided and delivered that the future guides must describe. Each item names
its guide, what to say, and where the behaviour lives. Newest decisions first. When a
guide is written, move the item into it and delete it here.

Guides:
- **User Guide (UG)**: requesters, Business Owners, sponsors and reviewers.
- **Workspace Administrator Guide (WAG)**: workspace operations.
- **Service Administrator Guide (SAG)**: central configuration.

## 2026-12-20 · Policy governance, remediation and administration (UAT decisions)

### Service Administrator Guide

- **The policy catalogue.** Service Administration → Policies lists every governance
  rule (`app.domain.policy.CATALOGUE`). For each rule it shows:
  - code, name and description;
  - severity;
  - what it applies to;
  - where it is evaluated (at request, on live workspaces, or both);
  - the remediation;
  - whether it is enabled.

  One catalogue drives both the request-time checks and the live violations. A switch
  takes effect at once for new requests and for violations shown on existing workspaces.
- **Switchable policies:** POL-001, POL-002, POL-004, GUEST, SHARE, CERT and PII.
  - Always on: POL-003 (two valid Business Owners), CTRL (required controls), and the
    request basics and records.
  - Every change is audited ("changed policy").
- **POL-003, two valid Business Owners.**
  - Applies to every workspace, every classification, Internal and External Limited
    included.
  - A missing or invalid (departed or disabled) Primary or Secondary Business Owner is a
    **High** violation, listed first.
  - It can't be switched off.
- **Optional governance questions.** AI-ready answer and file-archiving decision.
  - Listed in the catalogue apart from the rules, and never violations.
  - Editing the AI-ready answer after creation waits for the AI governance module.
- **Separation of duties.** Service Administrators configure the central rules.
  Workspace Administrators and Business Owners resolve violations but can't change the
  rules (enforced by the API: `may_configure`).
- **Roles.**
  - A Service Administrator does not automatically hold Workspace Administrator access;
    both roles can be assigned to one person.
  - The designated provider break-glass administrator keeps both.
- **Override Approval.** Available in UAT; off by default in Production. Configured under
  Settings.
- **Guest lifecycle enforcement.**
  - Automatic disablement and deletion are separate switches under Policies → Lifecycle
    policies → Carrying out in Microsoft 365. Both are **off**.
  - While a switch is off, the action is recorded as pending and nothing changes in
    Entra ID.
  - The inactivity threshold (default 120 days) and recovery period (default 30 days) are
    set there too.
- **Microsoft Graph permissions.**
  - Sign-in activity needs AuditLog.Read.All plus Entra ID P1/P2. Under separate review.
  - Disabling needs User.EnableDisableAccount.All and deleting needs User.ReadWrite.All.
    Both are deferred until controlled testing and a review of the application
    registration that UAT and Production share.
  - None is requested automatically.

### Workspace Administrator Guide

- **Policy Violations.** Workspace Administrators see violations on every workspace in
  their scope (tenant-wide, or their divisions) and can open each one's remediation:
  - Workspace Renewal & Ownership opens on that workspace.
  - There they can record a missing or replacement Business Owner (recorded in RENORYS
    only), escalate to the owners, or lock the workspace.
  - This gives no access to the workspace's content and bypasses no approval of
    ownership changes owners request.
  - After a Business Owner is recorded, RENORYS returns to Policy Violations.
- **Access Governance.** It remains the administrators' read-only overview of access.
  Access reviews themselves are completed in My Tasks.
- **Operational audit.** Workspace Administrators see workspace, guest, request and
  review activity. Central configuration changes are shown to Service Administrators
  only.

### User Guide

- **My Tasks.** The one task centre, with three tabs: My Requests, Approvals and Access
  Reviews (with renewals above the list).
  - Access Reviews has no separate menu entry; old links open the My Tasks tab.
  - My Tasks lists only workspaces needing your review: ones you own, co-own or review,
    with a reason (new access, unique permissions, guests, sharing on, certification due
    within 30 days), not reviewed in the last 90 days.
  - Manage Workspaces lists every workspace you belong to. The two counts differ by
    design.
- **Fixing a violation or task.** Each one opens its corrective action directly:
  - Nominate Business Owner opens the ownership change on the workspace's Members tab.
  - Review access opens the Access tab.
  - Record the answer opens Overview.
  - Recertify opens Workspace Renewal.

  A "Back to …" link returns to Policy Violations or My Tasks (Access Reviews tab).
  After an ownership change is sent, RENORYS returns there automatically.
- **Severity.**
  - A red panel means a High severity violation.
  - Medium and Low violations are shown in amber.
  - Unanswered optional questions are a separate grey panel and are not violations.
- **Two Business Owners.** Every workspace needs a Primary and a Secondary Business
  Owner. Removing one that would leave fewer than two is refused; nominate a
  replacement first.
- **Guest renewal (sponsors).** The renewal email and task show:
  - the guest's last successful sign-in, or that it is unavailable (never counted as
    inactivity);
  - the days since it, highlighted at 120 days or more;
  - the workspaces the guest can reach, with a statement of what that list covers;
  - both sponsors, the invitation status and the deadline;
  - any recovery date.

## Additions from UAT feedback on 9dc0c65

- **User Guide:**
  - Opening a workspace from My Tasks → Access Reviews lists only the workspaces in that review list. "Show all workspaces" returns to the full list.
  - An ownership change request shows who can approve it.
  - The person nominated never approves their own appointment.
  - The My Requests counter counts every open request on the My Requests page, in all modules.
- **Workspace Administrator Guide:** in a workspace with one Business Owner, an ownership change goes to a delegated Workspace Approver for the division. When there is none, it goes to a Workspaces administrator as an audited exception, with a business justification.
- **Service Administrator Guide:**
  - A request that no one independent could approve is refused when it is raised, and the requester is told why.
  - To prevent this, assign at least one Workspace Approver for each division (Administration → Users & Access), or a second Workspaces administrator whose scope reaches the division.

## Guest invitations (UAT, 20 Dec)

- **User Guide:**
  - Microsoft sends the invitation email from invites@microsoft.com. RENORYS records what Microsoft 365 answered (the guest's Entra object id and the invitation status), but it cannot see whether the email arrived.
  - While the guest has not accepted, a sponsor can use "Resend invitation".
- **Service Administrator Guide:** to check an invitation, open the guest in Guest Users and compare the Entra object id and the Microsoft Graph answer with Entra ID's audit log ("Invite external user").

## Invitation link and guest record deletion (UAT, 20 Dec)

- **User Guide (sponsors):**
  - If the invitation email does not arrive, open the guest and choose "Copy invitation link", then send the link yourself. It works only for the invited address, and each use is recorded.
  - "Delete record" removes a guest who was never created in Entra ID, for example one entered by mistake. Give a reason. The history is kept in the audit log.
- **Service Administrator Guide:**
  - Neither action is available for a guest whose account exists in Entra ID. Such guests are disabled or renewed through the lifecycle instead.
  - The audit log shows "was given the invitation link of" and "deleted the record of a guest never created in Entra ID".
- **Workspace Administrator Guide:** an ownership change in a workspace with one Business Owner waits for an administrator exception, decided by a Workspaces Administrator other than the requester or the nominee. It appears under My Tasks → Approvals. Override Approval does not apply to ownership changes.
