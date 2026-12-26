# RENORYS — RenSpace V1
## Complete Functional, Architectural, Branding and UI Implementation Specification

> **Provenance.** Supplied by the owner on 2026-12-07 and saved as received.
> **The text was cut off in transit part-way through section 14** (it ends at
> "Maintain existing escalation, notification"). Nothing after that point was
> received: the rest of section 14 and any later sections (for example Guest
> Access, testing, deployment or acceptance requirements) are **not** in this
> file. See the note at the end.
>
> **Implementation status (8 December 2026): Implemented — Pending UAT Acceptance.**
> Not production-ready; production deployment is not authorised. Part 2 (near the
> end of this file) supplied the missing Access Reviews list and Guest Access. Part 3
> (at the end) is the final closure instruction: single-owner approvals, standalone
> SharePoint sites, channels deferred to V2, the refusal audit, performance and the
> UAT deployment plan.
> What was built against each requirement, with its evidence, limitations and
> outstanding actions, is the traceability matrix in
> [../reports/renspace-v1-delivery-report.md](../reports/renspace-v1-delivery-report.md).
> Technical ownership enforcement is built and **switched off everywhere**; it is
> unverified against Microsoft 365 until the validation plan in
> [../design/renspace-ownership.md](../design/renspace-ownership.md) is run.

### 1. Authorisation to proceed

The missing RenSpace V1 specification is provided in full below.

Continue from the existing local branch:

- Branch: `feature/renspace-v1`
- Baseline: `saas-admin-v1-dev-baseline-2026-12-07`
- Baseline commit: `829a0bd`
- Latest preparation commit: `1bb88fd`

Verify these against the actual repository state before proceeding.

Save this specification as:

`docs/specs/RENSPACE-V1-SPECIFICATION.md`

Update the Feature Completion Register to remove the specification blocker.

Do not create another feature branch or repeat completed preparation work.

You are authorised to implement, test and deploy RenSpace V1 to UAT.

You are not authorised to deploy to production.

---

## 2. Product architecture and positioning

RENORYS remains the enterprise Microsoft 365 governance platform.

RenSpace is the customer-facing workspace governance service within RENORYS, designed to provide a simple, intuitive experience for business users, workspace owners, approvers and governance administrators.

The intended future experience includes pinning RenSpace as an application within Microsoft Teams.

The relationship is:

- **RENORYS:** Enterprise governance platform.
- **RenSpace:** Workspace governance service powered by RENORYS.
- **Microsoft 365:** Underlying workspace and collaboration environment.

RenSpace is not a separate SaaS platform, database, tenant registration mechanism or licensing system.

Reuse the existing RENORYS architecture, authentication, authorisation, database, licensing, commercial entitlements, notification framework, auditing and Microsoft 365 integration.

Do not duplicate existing capabilities.

### Scope boundaries

Do not redesign or modify the completed SaaS Administration V1 functionality.

Preserve:

- Service Management.
- Service activation and deactivation.
- Licensing.
- Commercial entitlements.
- Licence allocation.
- Users & Access.
- Administration Audit.
- Provider and customer administrative separation.
- Existing security controls.
- Other RENORYS modules.

The existing production security remediation and credential rotation release blockers remain open. Do not modify production or resolve these through unrelated RenSpace changes.

---

## 3. RenSpace branding

### Product name

**RenSpace**

Always use this exact capitalisation.

Do not use:

- RENSPACE
- Renspace
- REN Space
- Ren Space

### Main tagline

**Your workspaces. Every stage. One place.**

### Supporting description

Create, request, approve, manage, recertify and govern your Microsoft 365 workspaces.

### Six lifecycle capabilities

- Create
- Request
- Approve
- Manage
- Recertify
- Govern

These represent the complete workspace lifecycle, not six mandatory navigation items.

### Platform attribution

**Powered by RENORYS**

### Footer

Powered by RENORYS

Create. Govern. Protect.

Where appropriate, retain the existing REN-IT copyright and legal links.

Do not present RenSpace as an independent company or independent software platform.

### Branding scope

Apply the RenSpace branding to the workspace governance service only.

Do not globally rename Workspace Governance in internal APIs, database tables, commercial entitlement identifiers or existing integration contracts merely for cosmetic consistency.

Where necessary, map the existing Workspace Governance entitlement to the customer-facing RenSpace service label.

Preserve backwards compatibility.

---

## 4. RenSpace V1 colour palette

Use the following colours as the approved base for the RenSpace visual identity.

### Primary brand colours

| Colour | Hex | Usage |
|---|---|---|
| Primary Navy | #111F35 | Primary brand and navigation surfaces |
| Deep Navy | #0D192C | Dark navigation and branding areas |
| Secondary Navy | #112C4D | Secondary surfaces and accents |
| Primary Blue | #196BE1 | Primary actions and interactive elements |
| Action Blue | #195FC4 | Hover and active action states |
| Cyan Accent | #39C5F2 | Brand accents and selected highlights |
| Light Background | #F3F6FA | Light theme page background |
| White | #FFFFFF | Light theme cards and surfaces |
| Primary Text | #12233D | Main text in light surfaces |
| Success Teal | #0D9488 | Success and healthy status |
| Pending Amber | #D97706 | Pending and attention-required status |
| Security Risk Red | #DC2626 | Errors, overdue and security risks |

### Additional supporting UI tokens

The following supporting colours extend the base palette to cover practical application requirements.

| Colour | Hex | Usage |
|---|---|---|
| Secondary Text | #475569 | Supporting descriptions |
| Muted Text | #64748B | Secondary metadata |
| Neutral Border | #DCE3EC | Card and table borders |
| Neutral Surface | #E8EDF4 | Subtle backgrounds |
| Information Background | #EFF6FF | Information messages |
| Success Background | #F0FDFA | Success status background |
| Pending Background | #FFFBEB | Pending status background |
| Risk Background | #FEF2F2 | Security and error backgrounds |
| Dark Surface | #18283F | Dark theme cards |
| Dark Border | #30435D | Dark theme borders |
| Dark Primary Text | #F1F5F9 | Main text on dark backgrounds |
| Dark Muted Text | #94A3B8 | Supporting dark theme text |

### Theme implementation

Support both existing Modern and Classic themes.

Do not remove either theme.

Use shared design tokens and theme-aware components rather than hardcoding colours independently across pages.

Apply these tokens within RenSpace without changing the frozen SaaS Administration design or other RENORYS services.

Use accessible foreground/background combinations that meet WCAG AA contrast requirements.

Do not rely exclusively on colour to convey status.

Avoid excessive gradients, oversized cards, excessive whitespace, unnecessary illustrations or decorative elements.

The design should be professional, compact and appropriate for enterprise customers, including regulated financial institutions.

---

## 5. Navigation and information architecture

Replace the customer-facing Workspace Governance navigation group with **RenSpace**.

The intended navigation order is:

1. RenSpace — Home
2. My Workspaces
3. Create Workspace
4. Find & Request Access
5. My Requests
6. Approvals
7. Access Reviews
8. Guest Access

RenSpace itself should open the service landing page.

Do not introduce a redundant Home menu immediately below RenSpace if the parent navigation item already opens the landing page.

### Navigation principles

- Display navigation according to existing entitlements and effective permissions.
- Do not show administrative capabilities to ordinary users.
- Approvals should only appear for users entitled to perform approval activities.
- Access Reviews must respect assigned review responsibilities.
- Guest Access must respect applicable policies and permissions.
- Preserve existing administrative navigation separately.
- Preserve deep links and existing valid application routes.
- Maintain appropriate counters and notification badges.
- Do not show notifications or badge counts from unauthorised modules.

Do not introduce six new menu items simply because the branding contains six lifecycle verbs.

---

## 6. RenSpace landing page

The landing page must be user-centric, not a tenant-wide administration dashboard.

Display:

- RenSpace branding.
- Powered by RENORYS.
- Main tagline.
- Supporting lifecycle description.
- Relevant workspace summaries.
- Outstanding requests.
- Pending approvals, where applicable.
- Access reviews requiring action, where applicable.
- Appropriate shortcuts to common tasks.

### Workspace summary cards

Use only meaningful, authoritative counters, such as:

- My Workspaces.
- Workspaces I Own.
- My Requests.
- Actions Required.

Use the existing authorised data sources and counter services.

Do not introduce a counter named “RENORYS Workspaces” or “RenSpace Workspaces” that represents an unexplained additional workspace category.

Do not display tenant-wide workspace counts to ordinary users.

Every actionable card must open the relevant page with the correct filter.

If a capability is not available to a user, do not show an empty or inaccessible card for that capability.

---

## 7. Unified workspace inventory

Maintain one authoritative registered-workspace inventory.

The RenSpace rebranding must not reverse the previously agreed workspace inventory architecture.

### Included workspaces

- Workspaces created through RENORYS.
- Workspaces already governed by RENORYS.
- Workspaces undergoing approved enrolment.
- Existing Microsoft 365 workspaces explicitly registered by authorised administrators.

### Exclusions

Do not automatically discover all SharePoint sites and Microsoft Teams across the tenant.

Do not introduce continuous tenant-wide membership scanning.

Do not query the entire Microsoft 365 tenant whenever a user opens My Workspaces.

Do not reintroduce the previously rejected automatic Other Sites discovery mechanism.

The enterprise architecture must remain suitable for tenants containing approximately 30,000 SharePoint sites or more.

### My Workspaces

Use one underlying authorised inventory with appropriate views and filters.

Preserve useful existing views, including:

- All Workspaces.
- Sites I Own.
- Teams I Own.
- Sites I Have Access To.
- Teams I Belong To.
- Manage My Other Sites.
- Favourites.

Manage My Other Sites must contain only explicitly registered workspaces that the user is authorised to manage or enrol.

If some existing views are implemented as filters rather than tabs, preserve that implementation where appropriate.

Do not create duplicate inventory tables or parallel workspace services.

### Governance status

Retain meaningful governance statuses where applicable:

- Managed by RENORYS.
- Not managed by RENORYS.
- Enrolment pending.

The governance status is an attribute of a registered workspace, not a separate workspace inventory.

All counters, exports, search results, details and workspace actions must use consistent inventory and authorisation rules.

---

## 8. Business ownership model

RenSpace must distinguish between business ownership and Microsoft 365 technical ownership.

### Business Owner

A Business Owner is responsible for the business governance of a workspace.

Depending on applicable permissions and policies, a Business Owner can:

- View and manage the workspace through RenSpace.
- Review membership.
- Approve or reject access requests.
- Request changes to membership.
- Nominate or request a change of Business Owner.
- Perform access recertification.
- Review guest access.
- Request lifecycle actions.
- Review relevant governance history.

Business ownership is a RENORYS-governed responsibility.

It must not automatically grant unrestricted native SharePoint or Microsoft Teams ownership.

For group-connected workspaces, the Business Owner should normally be a Microsoft 365 Group Member with the appropriate native collaboration permissions, rather than a native Group Owner.

For standalone SharePoint workspaces, use the approved member permission model, normally Edit, subject to the applicable workspace template and governance policy.

Do not assign Full Control merely because someone is designated as a Business Owner in RenSpace.

### Business ownership rules

- Support existing primary and secondary business ownership arrangements.
- Preserve existing ownership approval requirements.
- Prevent unauthorised ownership changes.
- Prevent removal of the final required Business Owner.
- Maintain ownership change history.
- Validate user eligibility.
- Apply existing workspace classification and information barrier policies.
- Use the existing ownership records where possible.

The UI must make the distinction between business ownership and technical ownership understandable.

---

## 9. Technical ownership model

Native Microsoft 365 ownership must remain under controlled technical administration.

A designated and approved technical ownership identity must retain the required Microsoft 365 Group Owner or SharePoint Owner permissions.

This is intended to prevent ordinary Business Owners from bypassing governance processes through native ownership privileges.

### Requirements

- Technical ownership identities must be configurable.
- Do not hardcode tenant-specific account names or credentials.
- Do not expose technical account credentials to business users.
- Preserve approved emergency and break-glass access.
- Prevent removal of the final required technical owner.
- Record technical ownership changes in the audit trail.
- Use least-privilege application permissions for automated operations.
- Do not grant administrative privileges to ordinary RenSpace users.
- Do not use or expose shared credentials in the application.

### Important safety requirement

Do not immediately remove existing native Microsoft 365 owners or modify the ownership of existing production workspaces.

Implement and validate the ownership model in UAT using designated test workspaces.

For existing workspace enrolment, provide an assessment and controlled reconciliation process before modifying native ownership.

Where Microsoft 365 imposes technical constraints, document the limitation and implement the closest secure supported behaviour.

Do not silently claim that native ownership restrictions have been enforced when they have not.

---

## 10. Workspace creation

Reuse the existing Create Workspace capability.

Preserve:

- Approved workspace templates.
- Workspace naming standards.
- Duplicate-name prevention.
- Business justification.
- Business ownership selection.
- Applicable primary and secondary owner requirements.
- Classification.
- Sensitivity labels.
- Retention configuration.
- External sharing requirements.
- Information barrier requirements.
- Approval routing.
- Provisioning.
- Failure recovery.

Update customer-facing terminology and styling to RenSpace.

Do not rebuild the existing provisioning engine.

All workspace creation requests must follow the applicable governance policy.

A workspace must enter the authoritative registered inventory at the appropriate point in its lifecycle.

Failed requests must retain the existing permitted Retry, Close and Discard operations.

---

## 11. Access management

Find & Request Access must allow users to locate eligible registered workspaces and request appropriate access.

### Security requirements

- Do not expose restricted workspace names or metadata.
- Respect existing visibility and discoverability policies.
- Apply information barrier restrictions.
- Validate eligibility on the server.
- Prevent unauthorised direct membership changes.
- Preserve existing approval requirements.
- Maintain a complete audit trail.
- Do not allow access to widen because of a RenSpace operation.

The workspace access management experience should distinguish between:

- Existing access.
- Pending access requests.
- Approved access.
- Rejected requests.
- Expired requests.
- Access requiring further review.

Preserve the existing 30-day access request expiry and reminder three days before expiry, where already implemented and applicable.

### Permission visibility

Preserve existing authorised capabilities for:

- Owners.
- Members.
- Visitors.
- Microsoft 365 Groups.
- Entra security groups.
- Nested group membership.
- Unique permissions.

Do not replace or weaken the existing permission analysis engine.

Do not initiate tenant-wide permission scanning as part of an ordinary user request.

---

## 12. My Requests

Provide one consistent view of the user's own relevant workspace requests.

Include existing supported request types, such as:

- Workspace creation.
- Workspace access.
- Workspace enrolment.
- Ownership changes.
- Guest access.
- Other existing supported governance requests.

Display appropriate information:

- Request type.
- Workspace.
- Submission date.
- Current status.
- Pending action.
- Last updated.
- Available actions.

Reuse existing request records and APIs.

Do not create a separate request database solely for RenSpace.

Preserve valid cancellation, resubmission, retry and closure operations.

---

## 13. Approvals

Provide a unified approval experience for authorised approvers.

Reuse the existing approval engine and routing configuration.

Preserve:

- Approve.
- Reject.
- Ask for more information.
- Existing multi-stage approval mechanisms.
- Delegation rules where implemented.
- Approval history.
- Comments and audit records.
- Relevant approval notifications.

Ensure the Ask for more information interface is usable, without overlapping controls or inaccessible text.

Approval counters must match the actual actionable approval records.

Users must not approve requests outside their effective authorisation scope.

Prevent self-approval where prohibited by existing policy.

---

## 14. Access Reviews and recertification

Access Reviews is the customer-facing name for the workspace access recertification experience.

Preserve the existing recertification engine, schedules and configuration.

Where configured, support the existing classification-based review cycles:

- Internal: 12 months.
- Confidential: 8 months.
- Strictly Confidential: 4 months.

These are existing configurable governance cycles, not new globally hardcoded defaults.

Display:

- Workspace.
- Classification.
- Review due date.
- Assigned reviewer.
- Review status.
- Outstanding decisions.
- Completed review history.
- Overdue reviews.

Where supported, review:

- Direct membership.
- Group-based membership.
- Nested group membership.
- Unique permissions.
- Guest access.
- Ownership assignments.

Maintain existing escalation, notification

---

> **End of the received text.** The message stopped here, mid-sentence. The
> remainder of section 14 and any following sections were not received and
> must be supplied by the owner before the stages that depend on them are
> treated as fully specified. Guest Access in particular appears only as a
> navigation item (section 5) and as review and request types (sections 8, 12
> and 14); it has no section of its own in the received text.

---

> **Part 2 follows, saved verbatim as received** (headings moved down one level so they sit under
> this part; section numbers are Part 2's own). Where Part 2 and Part 1 differ, Part 2 is the later
> instruction and governs. Part 2 section 5 supplies the Access Reviews list that Part 1 section 14
> was cut off in, and section 6 supplies Guest Access.

### Part 2 — Outstanding Implementation and UAT Acceptance (received 7 December 2026, after UAT `91d1072`)

Thank you for the implementation and deployment report.

Continue from UAT version `91d1072` and the existing `feature/renspace-v1` branch.

Do not create another branch or repeat completed development.

Before continuing, save this entire instruction into the RenSpace specification file so that the remaining requirements are not lost or truncated again.

### 1. Completion status

The reported implementation is acknowledged.

However, authenticated UAT acceptance has not been completed, and several functional requirements remain outstanding.

Use the status **Implemented — Pending UAT Acceptance** where live acceptance has not been completed.

Do not mark incomplete ownership or Guest Access functionality as production-ready.

Production deployment is not authorised.

### 2. Branding and administration labels

RenSpace is the customer-facing name of the Workspace Governance service.

Use RenSpace consistently in customer-facing service labels, including:

- Service Management.
- Commercial entitlement display.
- Service selection.
- Licensing display.
- User access administration.
- Customer-facing role descriptions, where appropriate.

Preserve existing internal role definitions, entitlement identifiers, database identifiers, API contracts and role assignments.

Do not redesign the frozen SaaS Administration functionality.

Only make the necessary display-label changes.

### 3. Colour palette

Retain the darker accessible text shades.

The approved RenSpace palette remains the brand palette.

Accessibility takes precedence where the exact brand colour fails WCAG AA contrast requirements.

Maintain both Modern and Classic themes.

### 4. Navigation

RenSpace is a standalone service within the RENORYS platform.

Do not reorganise Migration and Archive & Restore into a new Operations category merely because RenSpace has been introduced.

These are independently entitled RENORYS services.

Preserve their previous navigation hierarchy unless a specific change has been approved.

Provide screenshots of the complete sidebar for:

- RenSpace-only user.
- Multi-service user.
- RenSpace administrator.
- Platform administrator.

Ensure users only see services and operations to which they are entitled.

### 5. Complete Access Reviews requirements

Where supported, access recertification must review:

- Direct workspace membership.
- Microsoft 365 Group membership.
- Entra security group membership.
- Nested group membership.
- Unique SharePoint permissions.
- Guest access.
- Business ownership assignments.
- Technical ownership exceptions.

Preserve existing review schedules, notifications and escalation mechanisms.

Maintain the existing configurable classification-based review frequencies:

- Internal: 12 months.
- Confidential: 8 months.
- Strictly Confidential: 4 months.

Do not hardcode these values globally.

Review completion must require all applicable mandatory decisions.

Where a permission cannot be reviewed or revoked automatically, clearly identify the exception and required remediation.

Do not silently exclude unsupported permission types.

### 6. Guest Access

Implement Guest Access using existing RENORYS governance infrastructure.

Do not introduce a separate guest identity management platform.

#### User experience

An authorised workspace Business Owner should be able to:

- View guests associated with their workspaces.
- View the workspace access granted to each guest.
- View guest access status.
- View sponsor information where available.
- View access expiry where configured.
- Review guest access.
- Request new guest access where permitted.
- Request removal of existing guest access.
- Participate in guest access recertification.

Ordinary users must not see a tenant-wide guest directory.

#### Security

Respect:

- Workspace sensitivity classification.
- Information barriers.
- Tenant external sharing configuration.
- Approved external domains.
- Existing-guests-only policies.
- Sponsor requirements.
- Applicable approval processes.
- Access expiry and recertification requirements.

Guest invitations and access grants must not bypass existing Microsoft 365 policies.

Where required, route guest access through approval before executing the access change.

Do not enable external sharing automatically.

Guest Access must not be presented as fully implemented if it is only a read-only page.

Identify which capabilities already exist, reuse them and implement the missing capabilities within the agreed architecture.

### 7. Business ownership

Business Owners are responsible for workspace governance through RenSpace.

Business ownership must not automatically grant native Microsoft 365 ownership or SharePoint Full Control.

For group-connected workspaces, Business Owners should normally receive the appropriate Member access.

For standalone SharePoint sites, Business Owners should normally receive the approved member permission level, subject to workspace policy.

Preserve primary and secondary Business Owner functionality.

Prevent removal of the last mandatory Business Owner.

All ownership changes must be audited.

### 8. Business Owner change approval workflow

Implement a governed request-and-approve process for changes to Business Owners.

An existing authorised Business Owner should be able to:

- Request an additional Business Owner.
- Request replacement of a Business Owner.
- Request removal of a Business Owner.
- Request transfer of primary ownership.

Reuse the existing request and approval engine.

Apply the configured governance approval policy.

Prevent unauthorised self-approval.

Do not apply the ownership change until the required approvals have completed.

Validate that the proposed owner is eligible and that mandatory ownership requirements remain satisfied.

Display ownership change requests within My Requests and Approvals.

An authorised administrator may perform an exceptional administrative ownership change only where explicitly permitted by policy, with mandatory justification and audit.

### 9. Technical ownership — Microsoft 365 validation

The existing implementation is acknowledged.

Do not enable technical ownership enforcement globally at this stage.

Implement configuration for approved technical ownership identities at the appropriate tenant or environment scope.

Do not hardcode account names.

Do not store account passwords.

Use the existing approved Microsoft 365 application authentication mechanism for automated operations.

I will provide the actual UAT technical ownership identity and approved test workspaces separately.

Continue all development and non-destructive validation that does not require these details.

#### Required validation scenarios

Prepare a controlled Microsoft 365 validation plan covering:

- New group-connected SharePoint workspace.
- Microsoft Teams workspace.
- Standalone SharePoint workspace.
- Existing registered workspace undergoing ownership reconciliation.
- Primary and secondary Business Owner changes.
- Protection of the final technical owner.
- Failed ownership reconciliation.
- Rollback.

Before changing native ownership, produce a preview showing:

- Existing native owners.
- Existing Business Owners.
- Proposed native owners.
- Proposed membership changes.
- Potential access impact.
- Policy exceptions.
- Rollback actions.

Ensure legitimate collaboration access is preserved.

Do not modify existing production workspace ownership.

### 10. Standalone SharePoint ownership

Standalone SharePoint sites are part of the RenSpace governance scope.

Extend the ownership architecture to support standalone sites.

Assess the appropriate controls for:

- SharePoint Owners group.
- Site collection administrators.
- Members group.
- Direct Full Control permissions.
- Business Owner assignments.
- Unique permissions.
- Approved technical administration access.

Do not assume Microsoft 365 Group ownership and standalone SharePoint ownership are equivalent.

Document limitations and implement the supported secure behaviour.

### 11. Teams channel ownership

Assess standard, private and shared Teams channels separately.

Do not apply the parent Team ownership model blindly to channel ownership.

Identify:

- Which ownership controls are inherited.
- Which channels maintain separate membership or ownership.
- Which channels have separate SharePoint sites.
- Which restrictions can be enforced.
- Which exceptions require review.

Do not introduce destructive changes to channel membership or ownership.

Document any Microsoft-supported limitations before implementation.

### 12. Administrator reconciliation

An authorised RenSpace governance administrator must not need to call an API manually merely because they are not a Business Owner of a workspace.

Provide an administrative reconciliation interface.

It must support:

- Viewing the current ownership state.
- Previewing proposed changes.
- Displaying exceptions.
- Executing approved reconciliation.
- Displaying success or failure.
- Viewing audit history.

The operation must be protected by effective RBAC, resource scope and tenant isolation.

Ordinary users must not have this administrative capability.

### 13. Unified workspace inventory

Confirm that the previous authoritative registered-workspace inventory architecture remains unchanged.

Do not reintroduce:

- Tenant-wide discovery.
- Continuous tenant-wide membership scanning.
- Duplicate workspace inventories.
- Unnecessary workspace categories.
- Unexplained RENORYS Workspace counters.

All RenSpace pages, counters, requests, approvals, exports and administrative views must use consistent inventory and authorisation rules.

Validate suitability for a tenant containing approximately 30,000 SharePoint sites.

### 14. Security, licensing and audit

Preserve the existing SaaS Administration enforcement mechanisms.

Validate:

- Active service entitlement.
- Valid licence allocation where required.
- Time-limited role assignments.
- Resource-level permissions.
- Tenant isolation.
- Provider and customer administrator separation.
- Direct API authorisation.
- Denial of access through manually entered URLs.
- Existing hidden-means-not-found behaviour.
- Notification visibility.
- Auditing of denied and successful governance operations.

Do not introduce duplicate role definitions or commercial entitlements.

Do not expose credentials or access tokens.

### 15. Teams readiness

RenSpace should be suitable for future publication and pinning within Microsoft Teams.

Validate responsive operation at constrained application widths.

Retain the existing authentication architecture.

Do not publish or pin an application within the production Microsoft Teams tenant.

### 16. Credential exposure and UAT deployment

The discovery that the original UAT deployment script reads production secrets is a significant security finding.

Document it in the existing security workstream.

Preserve and validate the new image-only UAT deployment mechanism.

Ensure normal UAT deployment does not require access to production secrets or production resources.

Do not print, retrieve, copy or expose existing production secrets.

Review the obsolete deployment mechanism and propose how it can be safely retired or restricted.

Do not rotate production credentials or change production configuration without separate approval.

Verify that the documented rollback procedure restores the intended UAT images and configuration compatibility.

### 17. Testing

Explain the reasons for all:

- 27 skipped API tests.
- 2 skipped browser tests.

Identify whether any skipped tests cover security, ownership, entitlements or other release-critical requirements.

Run the applicable additional automated tests.

Do not classify an untested security control as verified.

Complete authenticated UAT acceptance wherever available.

Where interactive user authentication is required, provide the exact manual test steps, expected outcomes and required roles.

Do not bypass MFA or authentication requirements.

### 18. Documentation and final delivery

Update the specification, Feature Completion Register, development log, ownership design document and acceptance checklist.

Provide a requirement-by-requirement traceability matrix with:

- Requirement.
- Implementation status.
- Relevant component.
- Automated test evidence.
- UAT evidence.
- Known limitation.
- Outstanding action.

Distinguish clearly between:

- Implemented and verified.
- Implemented but not verified.
- Partially implemented.
- Blocked by a genuine external dependency.
- Not implemented.

Continue all safe development stages without requesting repeated approval.

Deploy the completed changes to UAT using the approved isolated deployment mechanism.

Do not enable native ownership enforcement globally.

Do not modify production.

Do not merge into the production release branch.

Provide the consolidated delivery report with screenshots of all main RenSpace pages in both themes.

---

> **Part 3 follows, saved verbatim as received** (headings moved down so they sit under this part;
> section numbers are Part 3's own). Where Part 3 differs from Parts 1 and 2, Part 3 is the later
> instruction and governs: in particular it brings standalone SharePoint site ownership **into** V1
> (section 3), defers private and shared Teams channel ownership to V2 (section 4), and sets the
> approval precedence for single-owner workspaces (section 2).
>
> **The text was cut off in transit at the end of section 10.** It ends mid-sentence at "Provide one
> consolidated final report identifying only completed outstanding items, genuine". Nothing after
> that was received, so what else the final report was to identify is not known and has not been
> guessed at.
>
> **Status after Part 3 (8 December 2026): Implemented — Pending UAT Acceptance.** Not
> production-ready. No live ownership change has been made.

### Part 3 — Final Closure and UAT Acceptance Preparation (received 8 December 2026, after UAT `4c3cff3`)

The Part 2 delivery at `4c3cff3` is acknowledged.

Continue from the existing `feature/renspace-v1` branch.

Do not repeat completed development, redesign existing pages or introduce additional unrelated functionality.

The current status remains **Implemented — Pending UAT Acceptance**.

### 1. Technical ownership identity

The intended dedicated UAT technical ownership identity is:

`RenSpace-TechnicalOwner-UAT@CloudAventa.onmicrosoft.com`

This is a proposed account name. Do not assume the account exists until verified.

The account will be provisioned separately.

Requirements:

- No Global Administrator role.
- No SharePoint Administrator role.
- No Teams Administrator role.
- No unnecessary Azure administrative roles.
- No production workspace access.
- No account password stored in RENORYS.
- No interactive sign-in dependency for normal RENORYS operations.

The existing approved application identity must execute authorised Microsoft 365 governance operations.

Do not enable technical ownership enforcement globally.

Prepare the validation plan and configuration interface so the approved identity can be supplied by UPN or object ID.

### 2. Single-owner workspaces

Implement the following approval precedence for Business Owner changes:

1. Another eligible Business Owner.
2. An authorised delegated Workspace Approver within the applicable scope.
3. An explicitly authorised governance administrator using the audited exception process.

The administrator exception must require:

- Appropriate scoped permissions.
- Mandatory business justification.
- Recorded approval decision.
- Complete audit history.
- Protection of the last mandatory Business Owner.
- No self-approval.

Do not automatically make every administrator a workspace approver.

Do not allow ownership requests to become permanently blocked simply because a workspace has only one Business Owner.

### 3. Standalone SharePoint sites

Include standalone SharePoint site ownership within RenSpace V1.

Implement the supported ownership separation model for:

- SharePoint Owners group.
- Members group.
- Direct Full Control assignments.
- Site collection administrator visibility.
- RenSpace Business Owners.
- Approved technical ownership identities.

Business Owners must not receive unrestricted native ownership merely because they are Business Owners in RenSpace.

Preserve legitimate collaboration permissions.

Identify direct or inherited privileged permissions that would undermine the intended ownership separation.

Do not remove site collection administrators or privileged assignments automatically without an approved reconciliation plan.

Provide preview, exception reporting, controlled execution and rollback.

Test locally before live Microsoft 365 validation.

### 4. Teams channel ownership

Defer active ownership enforcement for private and shared Teams channels to RenSpace V2.

For V1:

- Preserve the existing registered-workspace inventory rules.
- Identify applicable channel-related ownership limitations.
- Document exceptions.
- Do not claim that parent Team ownership reconciliation governs separate private or shared channel ownership.
- Do not modify channel owners or membership.

Record the outstanding capability in the Feature Completion Register as deferred to V2.

### 5. Security audit correction

The reported absence of audit events for service-entitlement refusals must be corrected.

Treat this as a narrowly scoped security remediation, not a redesign of SaaS Administration.

Audit appropriate denied operations, including:

- Disabled service.
- Missing entitlement.
- Invalid licence allocation, where required.
- Unauthorised service access.

Record the acting identity, tenant, requested operation, denial reason, timestamp and correlation identifier where available.

Prevent excessive repetitive audit logging.

Do not record secrets, tokens or sensitive request contents.

Add appropriate regression tests.

### 6. Performance optimisation

Address the reported scalability concerns before production acceptance.

#### Guest Access

Confirm that the 100-record limit is implemented through server-side pagination and filtering rather than loading the entire result and truncating it afterwards.

Validate search, pagination, authorisation and accurate result counts.

#### Landing page

Investigate administrator landing-page performance.

Use efficient PostgreSQL queries, appropriate indexes and caching where justified.

Ensure caches are tenant-aware and permission-aware.

Invalidate affected cached data following relevant changes.

#### Performance testing

Test against a representative PostgreSQL dataset containing approximately 30,000 registered workspaces.

Report actual measurements, including:

- Response time.
- Response payload size.
- Database query count.
- Cold-cache performance.
- Warm-cache performance.

Do not reintroduce tenant-wide discovery or scanning.

### 7. UAT deployment security

The controlled retirement of the obsolete UAT deployment script is approved in principle.

Continue using the isolated image-only UAT deployment mechanism.

Prepare the controlled retirement plan covering:

- UAT-only deployment identity.
- UAT-only permissions.
- Removal of unnecessary production-secret access.
- Validation of UAT deployment and rollback.
- Retirement of the obsolete script.

You may complete safe UAT-only changes.

Do not modify production RBAC assignments, credentials, secrets or production deployment identities without separate explicit approval.

Do not execute the old deployment script.

Verify rollback compatibility for the current RenSpace release, not only the earlier image versions.

### 8. Live Microsoft 365 validation

Prepare the following controlled test scenarios:

- New standalone SharePoint site.
- New Microsoft 365 group-connected SharePoint site.
- New Microsoft Teams workspace.
- Existing disposable workspace for ownership reconciliation.

Use only explicitly approved UAT test workspaces.

Before any live ownership modification, provide:

- Existing native ownership.
- Existing Business Owners.
- Proposed ownership.
- Proposed membership changes.
- Potential impact.
- Required permissions.
- Rollback procedure.

Do not perform live ownership changes until I have supplied and approved the technical ownership identity and test workspace details.

### 9. Final UAT acceptance

Provide a concise manual acceptance checklist for me covering:

- RenSpace branding.
- Navigation.
- Service activation.
- Workspace creation.
- My Workspaces.
- Find and Request Access.
- My Requests.
- Approvals.
- Business Owner change requests.
- Guest Access.
- Access Reviews.
- Ownership reconciliation.
- Service Administrator experience.
- Ordinary user experience.
- Unentitled user access denial.

Include the UAT URL, required test roles, exact steps and expected results.

Do not bypass sign-in or MFA.

### 10. Completion and release boundaries

Complete all remaining safe development and automated testing that does not require my interactive sign-in or approved Microsoft 365 test identities.

Update the existing:

- RenSpace specification.
- Feature Completion Register.
- Development log.
- Delivery report.
- Ownership design document.
- UAT acceptance checklist.
- Security remediation documentation.

Do not revisit completed features unless regression testing identifies a genuine defect.

Keep production unchanged.

Do not merge into the production release branch.

Do not mark RenSpace V1 as production-ready while live ownership validation, authenticated UAT acceptance or production security release blockers remain outstanding.

Provide one consolidated final report identifying only completed outstanding items, genuine

---

### Part 4 — Consolidated UAT Findings and Targeted Refinement (received 8 December 2026, after UAT `452b842`)

### 1. Objective and implementation boundaries

The product owner has completed a substantial round of signed-in functional UAT using Cloud Aventa and John Smith.

The purpose of this instruction is to implement the consolidated UAT improvements and resolve the genuine outstanding issues.

This is NOT a new development cycle, architectural redesign or replacement of existing functionality.

Continue from the current RenSpace V1 baseline on `feature/renspace-v1`.

The last reported deployed UAT application version is `452b842`, with `1941cc8` containing subsequent tests and documentation. Verify the actual current development and deployment state before making changes.

Mandatory instructions:

- Preserve all completed and accepted functionality.
- Review the existing implementation before changing anything.
- Reuse existing components, services, APIs, permission resolution, database records and synchronisation mechanisms.
- Implement only missing functionality, confirmed defects and the agreed refinements below.
- Do not repeatedly revisit completed or frozen features.
- Do not introduce parallel permission engines or duplicate workspace inventories.
- Maintain the existing RENORYS branding, visual design system, responsive layouts, colours and light/dark themes.
- Keep technical ownership enforcement OFF.
- Do not execute live ownership reconciliation.
- Do not modify production.
- Do not push or merge without explicit approval.
- Do not run the legacy UAT deployment script.
- Use bounded timeouts for external operations.
- Do not retry failed builds or deployments indefinitely.
- Avoid unnecessary builds, repeated full regression exercises and repeated rollback drills.

### 2. UAT functionality already demonstrated to work

The product owner has successfully tested the following:

#### Workspace Registration

- Individual registration of existing SharePoint sites.
- Individual registration of existing Microsoft Teams workspaces.
- Bulk CSV registration of multiple workspaces.
- Duplicate registration prevention.
- Removal of registered workspaces.
- Re-registration of removed workspaces.
- Registration history and administrator identity tracking.
- Workspace inventory counters.

#### Permission resolution

- SharePoint Member access through AD security groups.
- SharePoint Visitor access through AD security groups.
- Nested AD group membership.
- Microsoft 365 group membership.
- Visibility of registered external SharePoint sites.
- Visibility of registered external Teams workspaces.
- Recognition of multiple permission sources.
- Effective Member and Visitor roles.
- Restriction of workspace management actions for non-owners.

#### Access removal and refresh

- Removal of user access through AD group membership changes.
- Microsoft 365 correctly denying access following membership removal.
- RenSpace manual Refresh correctly removing the workspace when no access remains.
- Associated workspace counters updating correctly.
- Refresh timestamp updating.

#### Licensing and requests

- RENORYS licence assignment.
- RENORYS licence removal.
- Standard access request and approval, including John Smith's Visitor access request for `FA-TrudoProject-INT`.
- Submission of workspace enrolment requests.
- Consistent enrolment pending status across My Requests, My Workspaces, Manage Workspaces and Workspace Registration.

The earlier Teams visibility issue resolved following Microsoft 365 licence enablement and synchronisation. The precise cause has not been independently isolated. Do not treat it as a confirmed permission-engine defect.

The earlier access-removal visibility issue resolved using the existing manual Refresh functionality.

Nested AD group access has also passed functional UAT.

Do not rewrite these working capabilities.

The product owner has agreed not to manually register thousands of workspaces. Large-scale validation must be automated.

### 3. Non-negotiable workspace inventory architecture

This requirement was established previously and is already implemented through Workspace Registration.

There are ONLY two routes into the RenSpace workspace inventory:

1. A workspace created through RenSpace, which is included automatically.
2. An existing workspace explicitly registered by an authorised administrator through the existing Workspace Registration process.

The existing registration process supports individual site URLs, supported resource identifiers and bulk CSV registration.

Preserve the existing registration page, validation, duplicate handling, optional division assignment, registration history and CSV capacity of up to 1,000 sites.

Registration and full governance enrolment are distinct operations:

- Registration includes the existing workspace in the RenSpace inventory.
- Registration does not automatically alter permissions or apply governance policies.
- An existing registered workspace may subsequently be enrolled into full RenSpace governance through the approved enrolment process.
- Enrolment is not a third route for discovering or importing unregistered workspaces.

All other tenant workspaces remain outside RenSpace.

There must be:

- No tenant-wide workspace discovery.
- No automatic tenant-wide site or Team imports.
- No permission scanning of unregistered workspaces.
- No governance or recertification of unregistered workspaces.
- No background process that bypasses explicit registration.
- No reintroduction of previously removed tenant-wide discovery functionality.

A tenant may contain 30,000 or more sites. If only 200 workspaces are created through RenSpace or explicitly registered, RenSpace operates on those 200 workspaces.

All applicable RenSpace functions must use the same authoritative registered inventory, with additional managed-only and user-access restrictions where required.

Preserve a single logical workspace entry for a Team and its associated SharePoint site.

The 10,000–15,000 workspace scalability requirement refers to registered workspaces, not the total tenant inventory.

### 4. Simplify My Workspaces — UX-001 to UX-004

The current seven tabs create unnecessary complexity:

- All Workspaces
- Sites I Own
- Teams I Own
- Sites I Have Access To
- Teams I Belong To
- Manage My Other Sites
- Favourites

Replace these with exactly four primary tabs:

1. **All Workspaces**
2. **Owned by Me**
3. **Shared with Me**
4. **Favourites**

#### Tab behaviour

**All Workspaces**

All registered workspaces the signed-in user owns or has authorised site-level access to.

**Owned by Me**

Workspaces for which the user holds recognised ownership, including RenSpace Business Ownership where applicable.

Include both SharePoint and Teams workspaces.

**Shared with Me**

Registered workspaces where the user has non-owner access, including Members, Visitors and other recognised site-level permission roles.

Include direct permissions, AD group permissions, nested group permissions and Microsoft 365 group access.

Do not introduce a separate tab for access to workspaces created outside RenSpace.

**Favourites**

Preserve existing favourite functionality, subject to the user's current access.

Revoked access must not remain exposed merely because a workspace was previously added to favourites.

#### Filters

Provide appropriate filters for:

- Workspace type: All, SharePoint, Teams.
- Governance status: All, Managed, Registered only, Enrolment pending.
- Role: Owner, Member, Visitor and other supported roles.
- Division.
- Sensitivity classification.
- Existing useful status filters where applicable.

Preserve search, sorting, pagination, export, refresh and counters.

Maintain a clearly documented and consistent counter/filter behaviour.

#### Manage My Other Sites

Remove this as a separate primary tab.

Its existing functionality must remain available through:

**Owned by Me → Governance filter → Registered only**

Owners must still be able to review registered workspaces and request enrolment.

Do not remove the underlying functionality or existing data.

### 5. Simplify the left-hand navigation — UX-002, UX-003, UX-005

The primary end-user RenSpace navigation should contain four destinations:

- My Workspaces
- Create Workspace
- Find & Request Access
- My Tasks

Home and Training Materials remain in their appropriate existing locations.

#### My Tasks

Consolidate the existing My Requests, Approvals and Access Reviews experience into one destination.

Provide three internal tabs:

- My Requests
- Approvals
- Access Reviews

**My Requests** displays requests submitted by the signed-in user, their current status and next action.

**Approvals** displays requests the signed-in user is authorised to decide, including applicable:

- Workspace creation requests.
- Access requests.
- Enrolment requests.
- Ownership change requests.
- Guest access requests.
- Other existing RenSpace approval workflows.

**Access Reviews** displays applicable access reviews, certifications and recertification activities requiring the user's action.

Provide meaningful counters and request status filters.

Avoid duplicating approval lists in several destinations.

Preserve existing workflow functionality, request history, audit history, deep links and authorisation rules.

#### Workspace management

Use My Workspaces as the main workspace journey.

Owners should be able to open the existing management experience contextually from a workspace.

Members and Visitors should receive appropriate View/Open actions.

Avoid maintaining duplicate primary navigation destinations for My Workspaces and Manage Workspaces where the same user journey can be achieved using the existing management detail view.

Retain the required administrator-level workspace management and oversight capabilities.

#### Guest Access

Make owner-level Guest Access available contextually within the relevant workspace.

Preserve central Guest Access administration and oversight for authorised administrators.

Do not remove existing guest workflows or permissions.

#### Administrative navigation

Retain appropriately role-controlled administration functionality, including:

- Service Management.
- Licensing.
- Users & Access.
- Audit.
- Templates.
- Policies.
- Workspace Registration.
- Ownership Reconciliation.
- Access Governance.
- Taxonomy.
- Settings.
- Identity & Roles.
- AI & Platform.

Review overlapping Governance navigation entries, including Manage Workspaces, Certifications and Policy Violations.

Avoid unnecessary duplication for ordinary users while preserving legitimate administrator functions.

Do not redesign or rebuild the completed SaaS Administration functionality.

Other RENORYS services must remain governed by their existing entitlements, service settings and RBAC rules.

Do not change service ON/OFF configuration as part of this UX exercise.

### 6. Governance terminology and contextual actions — UX-006 to UX-008

Simplify workspace-facing governance terminology:

- Managed by RENORYS → Managed
- Not managed by RENORYS → Registered only
- Enrolment pending → Enrolment pending

Use explanatory tooltips where useful.

A Registered only workspace is explicitly included in RenSpace but is not yet under full governance.

Do not describe registered workspaces as unknown, discovered or outside the inventory.

Workspace actions must reflect the user's actual permission and governance status.

Examples:

- Managed workspace owner: Manage.
- Registered-only workspace owner: Review / Request enrolment.
- Member or Visitor: View / Open.
- SharePoint-only access to a Teams-connected workspace: Open SharePoint.
- Confirmed Teams membership with appropriate entitlement: Open Teams and Open SharePoint where applicable.
- Pending enrolment: View request/status.

Do not expose management actions to unauthorised users.

Keep native Microsoft 365 membership, RenSpace Business Ownership and Microsoft 365 licensing as separate concepts.

### 7. Improve access-source transparency — ACC-001 to ACC-003

The existing permission resolution is functioning, including nested AD group membership.

The required improvement is to make permission sources more transparent without replacing the existing engine.

The current Why you have access section displays generic messages such as:

- Site Members group — through a group you belong to.
- Site Visitors group — through a group you belong to.

Enhance this to display actual access-grant sources.

#### My Workspaces list

Provide a compact Access via summary alongside the existing Your role information, or an equivalent compact, clickable presentation.

Examples:

- Member — Direct.
- Visitor — IT-UniquePermission-DemoGroup.
- Member — Microsoft 365 group.
- Member — Nested security group.
- Member — Multiple sources (2).

Avoid making the workspace table excessively wide or cluttered.

#### Detailed permission view

When the user selects the role or access source, provide the available permission details using the existing workspace detail view or a consistent side panel.

Show:

- Effective workspace role.
- Actual permission level.
- Direct or indirect assignment.
- SharePoint group name.
- Actual Entra ID / AD security group name.
- Microsoft 365 group name.
- Nested group relationship where supported.
- Multiple access paths.
- Permission scope.
- Last verified timestamp.

Example from the product owner's actual test:

John Smith  
→ IT-UniquePermission-DemoGroup  
→ NonRenSpaceTeams Visitors  
→ Read permission.

Where Microsoft 365 membership provides additional access, show that as a separate permission path.

Retain all distinct legitimate permission sources even when the user's highest effective permission is Member or Owner.

Inspect the existing permission records and APIs before implementing this enhancement.

If exact source information is not currently retained, extend the existing data model minimally. Do not invent group names or infer unverifiable permission paths.

#### Duplicate permission display

The product owner observed the following entry twice for Cloud Aventa:

Microsoft 365 group owner — Full Control.

Investigate whether this represents duplicate data or two legitimate permission paths.

Deduplicate identical records or clearly distinguish genuinely different sources.

Do not remove legitimate permissions.

#### Permission scope accuracy

Do not incorrectly represent document-only, folder-only, library-only or Limited Access permissions as full-site Member or Visitor access.

Clearly identify restricted permission scopes where the existing system supports them.

Do not introduce expensive item-level scanning into the ordinary My Workspaces journey.

### 8. Teams and associated SharePoint access

RenSpace must recognise both Microsoft Teams membership and permissions on the associated SharePoint site.

These are related but not identical.

An existing registered Team may have:

- Microsoft 365 group owners.
- Microsoft 365 group members.
- SharePoint Members.
- SharePoint Visitors.
- Direct SharePoint permissions.
- AD group permissions.
- Nested group permissions.

A user with SharePoint Visitor access must not be incorrectly described as belonging to the actual Microsoft Team.

The current Teams I Belong To tab counts Teams-connected workspaces even when the user may only have SharePoint Visitor access. The new four-tab model must remove this ambiguity.

Retain one logical workspace entry, with separate access details for Teams and SharePoint.

Do not create duplicate workspace records.

Where a user has only SharePoint access, provide the correct SharePoint navigation action.

Where the user has confirmed Team membership, provide the appropriate Teams action.

Do not make Microsoft 365 licence assignment a substitute for permission verification.

Private and shared Teams channel governance remains outside V1. Preserve the existing V2 deferral and clearly communicate that limitation.

### 9. Find & Request Access — ACC-004

Review the existing search and access request experience.

Search must remain restricted to eligible registered workspaces, subject to existing security, discoverability, information barrier and other applicable policy restrictions.

Do not expose unregistered tenant sites or confidential workspaces to unauthorised users.

Recognise the user's existing access before presenting request actions.

Expected behaviour:

- No access: Request Access, where permitted.
- Existing Visitor access: Open SharePoint or request additional access where allowed.
- Existing Member access: Open or request a different permitted role.
- Existing Team membership: Open Teams where appropriate.
- Workspace owner: Manage or Review, subject to governance status.
- Pending request: View Request.

Do not encourage users to request access they already possess.

Preserve existing approval and provisioning functionality.

Consolidate request history under My Tasks without introducing duplicate request records.

Never widen permissions or bypass existing information barriers through the search or access request journey.

### 10. Automatic access synchronisation — SYNC-001 to SYNC-003

The product owner confirmed that manual Refresh works.

Actual test:

- John Smith was removed from the AD security group granting access to NonRenSpaceTeams.
- SharePoint immediately denied access when tested.
- RenSpace initially retained the workspace in My Workspaces.
- Following Refresh, the workspace disappeared.
- Workspace counters changed from three to two.
- The Refresh timestamp updated.

This demonstrates successful manual access revalidation.

Do not replace or rebuild this mechanism.

Investigate the existing automatic/background synchronisation architecture and establish:

- Current synchronisation frequency.
- How AD group membership additions and removals are detected.
- How nested group changes are detected.
- How direct permissions and Microsoft 365 membership changes are handled.
- How cached permissions and workspace counters are invalidated.
- Whether updates are incremental.
- How synchronisation behaves across multiple API instances.

Reuse the existing implementation where sufficient.

Where genuine gaps exist, implement targeted incremental improvements.

When membership of a group changes, recalculate the affected registered workspace access relationships rather than scanning every workspace.

If one group grants access to 500 registered sites, maintain the group relationship efficiently and avoid 500 independent membership lookups.

When one permission path is removed, retain the workspace if another valid path remains and update the effective role accordingly.

When all access paths are removed, remove the workspace from the user's relevant views and update counters.

#### Freshness

Distinguish clearly between:

- Last refreshed by user.
- Last inventory synchronisation.
- Last permission verification.

The product owner observed older synchronisation timestamps alongside newly verified permission information. Avoid misleading timestamps.

Use an initial target of processing membership changes within five minutes of the change becoming detectable through supported Microsoft APIs.

This is a proposed engineering target, not a claim about current behaviour or a guarantee of Microsoft 365 propagation.

Report actual achievable freshness and limitations.

#### Security

Cached or indexed visibility must not be treated as definitive authorisation for sensitive operations.

Revalidate relevant authorisation before permission changes, approvals and other privileged actions.

Do not compromise security to improve response times.

### 11. Resolve workspace enrolment approval — ENR-001 to ENR-004

This is the main unresolved functional workflow identified during UAT.

#### Actual UAT evidence

Workspace: `NonRenSpaceTeams`

Workspace type: Microsoft Teams

Division: IT

Requested by: Cloud Aventa

Request submitted: 8 December 2026, 19:05

The workspace was previously registered successfully.

The owner requested enrolment into RenSpace governance.

The request is correctly visible in:

- My Requests — Awaiting Approval.
- My Workspaces — Enrolment pending.
- Manage Workspaces — Enrolment requested.
- Workspace Registration — Enrolment pending.

However:

- Approvals shows zero pending approvals for Cloud Aventa.
- My Approvals shows zero.
- Workspace Registration has no visible approval action.
- Access Governance has no enrolment approval action.
- Clicking Open from My Requests redirects to Manage Workspaces, where the request remains pending without a decision action.

#### Root-cause investigation

Determine whether this behaviour is caused by:

- Requester and approver being the same person.
- Existing self-approval restrictions.
- Missing or incorrect role assignment.
- Missing eligible approver.
- Incorrect approval routing.
- An incomplete UI/API integration.
- A genuine workflow implementation defect.

Do not assume the cause.

Cloud Aventa is both an owner and an administrator. The product owner has not yet established whether another eligible administrator can approve the request.

#### Required resolution

Complete the existing enrolment approval workflow.

Expose eligible enrolment requests through My Tasks → Approvals.

An appropriately authorised administrator must be able to inspect and decide an enrolment request.

Preserve separation of duties and existing self-approval restrictions.

Do not make every administrator an approver.

Do not silently bypass security controls to resolve this specific test request.

If no eligible approver exists, show a clear actionable status and the authorised remediation path.

Do not automatically grant additional administrator roles.

#### Request visibility

Display:

- Workspace name and URL.
- Requester.
- Request submission date.
- Current governance status.
- Requested governance state.
- Current approval stage.
- Responsible approver or required approval role.
- Reason for any blocked or outstanding decision.
- Next action.
- Request history.

For an eligible approver, provide appropriate existing or required actions:

- Approve.
- Reject with reason.
- Request further information.

Use the existing approval architecture and audit mechanisms.

#### Governance onboarding

After approval, ensure the existing workspace transitions correctly from Enrolment pending to Managed only after the required onboarding steps succeed.

Validate applicable:

- Business Ownership.
- Division.
- Sensitivity classification.
- PII/GDPR information.
- Governance policies.
- Recertification schedule.
- Permission management responsibilities.

Identify any missing mandatory information before applying governance.

Do not silently change existing permissions, external sharing, retention or sensitivity settings without the authorised onboarding process.

Do not activate technical ownership enforcement.

Do not automatically approve or modify the existing pending NonRenSpaceTeams request on behalf of the product owner.

Preserve it for signed-in UAT validation.

### 12. Access Governance scope — GOV-001

The product owner observed:

- Workspace Registration: six workspaces.
- Managed by RENORYS: four.
- Administrator-registered workspaces: two.
- Access Governance: four workspaces.

This may be the correct managed-only scope.

However, the Access Governance description currently suggests visibility across every workspace.

Clarify the intended scope and make it explicit in the UI.

If Access Governance is intentionally managed-only, label it accordingly.

If registered-only workspaces are intended to be included in a read-only access oversight view, distinguish them clearly without automatically applying governance policies.

Do not expand governance scope merely to make counters match.

Use the authoritative registered inventory and clearly defined managed-only subsets.

Ensure counters, filters, exports and descriptions are consistent with their actual scope.

### 13. Enterprise performance — PERF-001 to PERF-004

The application must perform efficiently as customers gradually increase their registered inventory to 10,000–15,000 workspaces.

Do not confuse registered inventory size with tenant size.

The product owner is not going to manually register thousands of sites.

Use synthetic datasets and realistic automated performance testing.

Reuse existing PostgreSQL indexing, access relationships and caching architecture wherever possible.

Do not query every registered SharePoint site whenever a user signs in, opens My Workspaces, switches tabs, searches or refreshes.

Avoid N+1 queries and per-site remote calls in ordinary user journeys.

Use server-side pagination, indexed queries, efficient joins, bounded concurrency and appropriate incremental updates.

Maintain efficient relationships between:

- Registered workspaces.
- Permission assignments.
- SharePoint groups.
- Entra ID groups.
- Group membership.
- Nested group relationships.
- User access.
- Permission sources.

Do not introduce an unnecessary parallel database or permission engine.

#### Outstanding findings from the previous closure report

The previous synthetic performance test at 30,000 registered workspaces reported:

- Administrator landing figures: 8.4 seconds, 31 queries.
- Administrator sidebar counters: 6 seconds, 14 queries.
- Access Reviews: 5.1 seconds with a 36 MB response.
- My Workspaces: 3.2 seconds for an owner of 300 workspaces.
- Cache and audit throttling operating per API instance.

The previous per-workspace AI-agent rule-check performance issue was already fixed. Preserve that fix and do not reopen unrelated AI functionality.

#### Access Reviews

The 36 MB Access Reviews response is unacceptable for enterprise production.

Implement efficient server-side pagination, filtering, search and counting, reusing the approach already implemented successfully for Guest Access where appropriate.

Preserve all review functionality and accurate counts.

Do not retrieve all review records in a single normal page request.

Exports must remain controlled and scalable.

#### Proposed performance targets

Validate the following as initial engineering targets under documented test conditions:

- My Workspaces initial load: under two seconds.
- Tab switching: under 500 milliseconds where data is already available or efficiently cached.
- Search and filtering: under one second.
- Workspace access details: under one second where indexed information is available.
- Administrator landing page: under two seconds.
- Sidebar counters: under one second.
- Zero tenant-wide workspace discovery.
- Zero site-by-site enumeration on normal user sign-in.

Report first-request and cached timings separately.

Measure representative concurrent user scenarios, payload size, database query count and remote API call count.

Assess the existing multi-instance cache invalidation and audit throttling behaviour. Introduce distributed infrastructure only if a genuine requirement is established and justify the decision.

Where a target is not achievable, report the measured result, limitation and recommended remediation. Do not claim an unverified performance improvement.

#### Database migration 0026

The previous closure report identified migration 0026 as an unapplied index migration.

Review its relevance to these performance improvements.

Do not silently execute database migrations through the image-only deployment script.

If a database migration is required, document its purpose, impact, backup and rollback arrangements, and obtain the required separate approval before applying it.

### 14. Preserve existing security and commercial architecture

Do not modify the established SaaS Administration or commercial model unnecessarily.

Preserve:

- Service Administrator role.
- Explicit role assignments.
- Provider/customer separation.
- Service entitlement checks.
- Licence assignment and removal.
- Service ON/OFF controls.
- Role-controlled navigation.
- API-level authorisation.
- Audit history.
- Refusal auditing.
- Tenant isolation.
- Existing approval security.
- Existing information barrier and sensitivity restrictions.

Hidden functionality must remain inaccessible through direct navigation or API calls when the user is not authorised.

Do not equate Microsoft 365 technical ownership with RenSpace Business Ownership.

Do not change the established technical ownership enforcement model.

Technical ownership enforcement must remain OFF throughout this exercise.

### 15. Validation approach

Perform targeted tests covering the changed functionality.

Use existing test suites and fixtures wherever possible.

Do not repeat extensive validation of unrelated frozen features.

Include regression coverage for:

- The four My Workspaces tabs.
- Workspace filters and counters.
- Role-dependent navigation.
- My Tasks and all existing approval types.
- Existing workspace registration.
- Direct, AD group and nested group access.
- Multiple permission sources.
- Teams membership versus SharePoint-only access.
- Access removal and refresh.
- Automatic synchronisation improvements.
- Enrolment approval and onboarding.
- Self-approval and unauthorised approval prevention.
- Licence entitlement enforcement.
- Light and dark themes.
- Registered inventory boundary.
- Performance at 10,000 and 15,000 registered workspaces.

Use the existing UAT examples where appropriate:

- IT-NonRenSpace-INT.
- NonRenSpaceTeams.
- FA-TrudoProject-INT.
- HR-GramaProject-CONF.
- IT-MyTestSite-CONF.
- IT-RenoProject-CONF.
- Cloud Aventa.
- John Smith.
- IT-UniquePermission-DemoGroup.

Do not modify live Microsoft 365 permissions or ownership merely to manufacture successful test evidence.

Use controlled test fixtures where possible and clearly distinguish automated tests from live signed-in UAT.

The product owner will conduct the remaining functional acceptance testing.

### 16. Deployment and completion

Once the targeted refinements are implemented and validated:

- Preserve the current stable UAT baseline and rollback capability.
- Commit the completed changes locally with clear descriptions.
- Deploy the refined release to UAT using the approved image-only deployment process.
- Verify the deployed version and application health.
- Avoid duplicate builds.
- Verify the existing authorisation configuration remains intact.
- Confirm technical ownership enforcement remains OFF.
- Confirm production remains untouched.
- Do not push or merge without explicit approval.

If an external build or deployment fails, establish the existing operation's state before initiating another attempt.

Do not repeat the lengthy rollback exercise solely because one was performed during the previous closure phase. Perform additional rollback validation only where the nature of the changes genuinely requires it.

### 17. Required final delivery report

Provide one consolidated completion report containing:

1. Every UAT finding and requirement addressed.
2. Existing functionality preserved.
3. Root cause of the enrolment approval issue.
4. Enrolment approval route and required roles.
5. Screenshots of the new four-tab My Workspaces layout.
6. Screenshots of simplified RenSpace navigation.
7. Screenshots of My Tasks and its three internal tabs.
8. Screenshots of actual access-source details.
9. Teams versus SharePoint-only access behaviour.
10. Automatic synchronisation design and measured freshness.
11. Performance results at 10,000 and 15,000 registered workspaces.
12. Access Reviews pagination and payload improvement.
13. Targeted test results.
14. Actual deployed UAT version.
15. UAT URL.
16. Known limitations and genuinely outstanding items.
17. A short functional retest checklist focusing only on changed functionality.
18. Confirmation that production was not modified and technical ownership enforcement remains OFF.

Update the existing delivery report, feature completion register, development log and UAT acceptance checklist.

Do not create unnecessary parallel documentation.

The following previously identified production release blockers and controlled activities remain separate from this instruction:

- Live Microsoft 365 technical ownership validation.
- Technical ownership identity configuration.
- Legacy deployment retirement and shared registry decisions.
- Production RBAC remediation.
- Credential rotation.
- Production release approval.

Do not undertake those activities without the required separate approval.

Retain the release status:

**Implemented — Pending UAT Acceptance**

Do not mark RenSpace as production-ready or fully accepted until the product owner has completed the remaining acceptance testing and all applicable production release blockers have been resolved.

Proceed with this consolidated targeted refinement and deploy the completed improvements to UAT.

No additional development outside this scope is authorised.

> **Status after Part 4 (8 December 2026): Implemented — Pending UAT Acceptance.** Not
> production-ready. Technical ownership enforcement is OFF; no live ownership change has been made.

---

### Part 5 — Workspaces V1: Final Targeted UAT Refinements (received 9 December 2026, after UAT `556f374`)

### 1. Objective and scope

Continue from the latest UAT release `556f374`, subject to verifying the current development and deployment state.

The product owner's immediate priority is to complete Workspaces V1, resolve the remaining UAT findings and achieve functional acceptance.

This is a targeted refinement exercise, not a new development cycle or platform-wide redesign.

Preserve all completed, tested and accepted functionality.

Review the existing implementation before making changes. Reuse existing components, services, APIs, database structures and authorisation mechanisms.

Do not undertake development outside the scope of this instruction.

### 2. Restore Workspaces as the module name

The product owner has decided to defer the RenSpace branding decision.

Restore **Workspaces** as the customer-facing top-level module name.

Update the relevant navigation labels, breadcrumbs and customer-facing references consistently.

Do not unnecessarily rename internal services, API endpoints, database entities, technical routes or permission identifiers.

RenSpace branding, customer-specific naming and white-labelling are deferred for future consideration.

### 3. Final agreed navigation arrangement

The product owner prefers the previous staging navigation arrangement shown in the supplied reference screenshot.

Implement the following menu order:

**Home**

**Workspaces**
- My Workspaces
- Create Workspace
- Manage Workspaces
- Find & Request Access
- My Tasks

**SharePoint & Teams Governance**
- Access Reviews
- Certifications
- Policy Violations
- Guest Access
- Taxonomy

**Operations**
- Migrations
- Archive & Restore

**Environments**

**Agents**

**Administration**

**Training Materials**

Place SharePoint & Teams Governance immediately after Workspaces, followed by Operations.

Preserve existing submenus and functionality within the other modules.

#### Mandatory visual requirements

- Retain ALL existing menu icons.
- Retain the original Migration and Archive & Restore icons.
- Retain the existing colours, branding, typography, spacing, badges and visual styling.
- Preserve Modern and Classic themes.
- Use the previous staging screenshot as the navigation design reference.
- Do not introduce alternative icons or redesign the sidebar.
- Maintain consistent indentation, alignment and menu expansion behaviour.

This is primarily a naming, ordering and grouping exercise.

#### Menu visibility and security

Preserve the existing role-based access, commercial entitlements, licence allocation and service ON/OFF controls.

Users must only see services and functionality they are authorised to access.

A Workspaces licence must not automatically provide access to Migration or Archive & Restore.

Where neither Migration nor Archive & Restore is available to the signed-in user, hide the Operations section.

Preserve existing authorisation enforcement at both UI and API levels.

Do not change the commercial licensing model of Migration, Archive & Restore or any other service during this exercise.

Do not enable disabled services.

### 4. Retain My Tasks under Workspaces

The product owner has decided that My Tasks will remain under Workspaces for now.

Do not move My Tasks next to Home.

Retain exactly three primary internal tabs:

- My Requests
- Approvals
- Access Reviews

My Tasks must provide a clean and consistent workspace request and approval experience.

#### Remove duplication

The current implementation contains overlapping request and approval tabs and separate sections that repeat enrolment request information.

Remove unnecessary nested tabs and duplicate request displays.

Each request must appear once in the relevant list.

Opening a request should provide its complete details, including:

- Request type.
- Workspace.
- Requester.
- Submission date.
- Current status.
- Eligible approver or required approval role.
- Current approval stage.
- Next action.
- Request and decision history.

Preserve existing request identifiers, workflow functionality, audit history and deep links.

My Tasks is the user's central workspace task inbox. The separate governance pages remain available for authorised operational and administrative activities.

Both must use the same authoritative underlying records.

Do not create parallel request or approval mechanisms.

Platform-wide My Tasks, service filters and cross-service task aggregation are deferred until the other RENORYS services mature.

### 5. Preserve the four-tab My Workspaces experience

Retain the recently implemented four primary tabs:

1. All Workspaces
2. Owned by Me
3. Shared with Me
4. Favourites

Do not restore the previous seven-tab arrangement.

Retain existing filters for:

- SharePoint and Teams.
- Managed, Registered only and Enrolment pending.
- Role.
- Division.
- Sensitivity.
- Other existing useful filters.

Manage My Other Sites must remain accessible through Owned by Me and the Registered only governance filter.

Preserve:

- Search, sorting and pagination.
- Accurate workspace counters.
- Favourites.
- Refresh functionality.
- Access via information.
- Actual permission-source details.
- Direct and indirect permissions.
- AD security group and nested group access.
- Microsoft 365 group membership.
- Multiple permission paths.
- Teams membership versus SharePoint-only access.
- Contextual workspace management actions.
- Existing access removal behaviour.

Do not rewrite the existing permission-resolution engine.

### 6. Investigate and correct Create Workspace presentation

The product owner observed that the Create Workspace experience appears unusually long or different when accessed from another computer as a user.

Logging out and refreshing did not resolve the issue.

Investigate the root cause before making changes.

Compare the current UAT experience with the previous working version.

Check:

- Role-specific presentation.
- Form length and layout.
- Responsive behaviour.
- Screen resolution and browser zoom.
- Browser-specific rendering.
- Modern and Classic themes.
- Persisted user interface preferences.
- Conditional and template-dependent fields.
- Duplicate or unnecessarily repeated sections.
- Loading delays and API requests.
- Differences between administrator and ordinary user experiences.

Do not assume that this is merely a browser caching issue.

Restore a compact, consistent and user-friendly Create Workspace experience, using the previous working experience as the reference.

Preserve all mandatory creation functionality, including:

- Workspace templates.
- Naming conventions.
- Division.
- Ownership.
- Sensitivity classification.
- Personal data and GDPR requirements.
- External sharing.
- Approval requirements.

Do not remove required governance fields simply to shorten the form.

Do not redesign the workspace provisioning engine.

Validate the experience across representative user roles, screen sizes and both supported themes.

Provide before-and-after screenshots and explain the actual cause identified.

### 7. Investigate and resolve the performance regression

The product owner reports that the latest UAT release feels noticeably slower than the previous version.

This is a priority UAT concern.

Do not rely solely on the previous synthetic PostgreSQL performance tests.

Investigate actual browser and API behaviour in UAT.

Use the previous stable release `452b842` as a comparison baseline where practical, without unnecessarily rolling back the active UAT environment.

Measure comparable scenarios under consistent conditions.

Investigate:

- Initial application loading.
- Sign-in to usable landing page.
- Navigation between pages.
- My Workspaces initial loading.
- Switching workspace tabs.
- Search and filtering.
- Create Workspace loading.
- My Tasks loading.
- Sidebar counters.
- Administrator landing figures.
- Duplicate API requests.
- Unnecessary background fetching.
- Serial versus parallel API calls.
- Repeated permission resolution.
- Cache effectiveness and invalidation.
- Frontend rendering.
- Azure Container Apps cold starts.
- Excessive response payloads.

Pay particular attention to changes introduced during the recent My Tasks and navigation refinement.

Opening an unrelated page must not trigger unnecessary loading of all requests, approvals or access review records.

Use lightweight counters, efficient queries and on-demand loading.

Preserve the recently implemented Access Reviews server-side pagination.

#### Performance targets

Retain the previously established engineering targets:

| Operation | Target |
|---|---|
| My Workspaces initial load | Under 2 seconds |
| Tab switching | Under 500 milliseconds |
| Search and filtering | Under 1 second |
| Access details | Under 1 second |
| Sidebar counters | Under 1 second |
| Administrator landing page | Under 2 seconds |

Report actual measured results.

Separate cold-start performance from normal warm application performance.

Identify and resolve genuine regressions without introducing unnecessary infrastructure or architectural changes.

Do not compromise security, access accuracy or tenant isolation to improve performance.

Do not claim improved performance without supporting measurements.

### 8. Review enrolment approval and Service Administrator authority

Preserve the recently implemented enrolment approval workflow.

The product owner has identified a practical issue with the existing `NonRenSpaceTeams` enrolment request.

Cloud Aventa is the overall Service Administrator and submitted the enrolment request.

The application identifies `nithish.rajkrish` as an eligible approver.

Nithish is not currently available to participate in UAT.

#### Investigate the existing implementation

Establish:

- Which exact role assignment makes Nithish eligible.
- Whether that assignment is tenant-wide or division-scoped.
- Whether platform administrators automatically qualify for customer workspace enrolment approvals.
- The existing authority of the Service Administrator.
- Whether Service Administrators can initiate controlled workspace governance onboarding.
- How the application behaves when the customer has only one Service Administrator.

Preserve the separation between provider-level platform administration and customer-level service administration.

#### Proposed administrative enrolment route

Review the feasibility of allowing an appropriately authorised Service Administrator to directly enrol an already registered workspace through a controlled administrative process.

This should be distinct from approving their own ordinary enrolment request.

Any proposed process must address:

- Explicit authorisation.
- Mandatory governance information.
- Business justification.
- Audit logging.
- Separation-of-duties requirements.
- Customer-specific approval policies.
- Prevention of unauthorised privilege escalation.

Provide the recommendation and identify the required changes.

Do not implement an unrestricted self-approval bypass.

Do not grant additional roles automatically.

Do not change Nithish's or John Smith's permissions.

Do not automatically approve the existing pending request.

Obtain separate product owner approval before implementing any change to the enrolment authority or security model.

### 9. Preserve the established workspace inventory architecture

This is a mandatory, previously agreed architectural requirement.

Workspaces manages only:

1. Workspaces created through RENORYS, which are included automatically.
2. Existing workspaces explicitly registered through the existing Workspace Registration process, using individual site URLs, supported resource identifiers or bulk CSV registration.

All other tenant workspaces remain outside scope.

Preserve the distinction between registration and full governance enrolment.

Registration does not automatically change Microsoft 365 permissions or apply governance policies.

There must be:

- No tenant-wide workspace discovery.
- No automatic tenant-wide imports.
- No scanning of unregistered sites.
- No governance or recertification of unregistered sites.
- No separate implicit registration mechanism.
- No duplicate workspace inventories.

Preserve the existing Workspace Registration functionality, including bulk CSV registration, validation, duplicate prevention, removal, re-registration and registration history.

The product owner has successfully tested these capabilities.

Do not redevelop them.

Maintain scalability to 10,000–15,000 registered workspaces.

This refers to the registered inventory, not the total number of sites in the customer's Microsoft 365 tenant.

Use automated synthetic performance testing where required. Do not ask the product owner to manually register thousands of sites.

### 10. Preserve access synchronisation improvements

The product owner has successfully tested:

- Direct and group-based access.
- Nested AD group membership.
- Microsoft 365 group membership.
- SharePoint and Teams workspace visibility.
- Multiple permission sources.
- Access removal.
- Manual Refresh.
- Workspace counter updates.

Preserve these working capabilities.

Retain the improved permission-source transparency and the distinction between:

- Last refreshed by user.
- Last inventory synchronisation.
- Last membership verification.

The outstanding automatic synchronisation limitations identified in the previous delivery report must remain recorded.

These include:

- Group membership update intervals requiring live validation.
- Site-level permission verification taking approximately 5.6 hours at 10,000 registered workspaces and 8.3 hours at 15,000.
- Background processing being dependent on the UAT API remaining awake.
- Per-instance cache consistency.

Do not initiate a new background processing architecture as part of this targeted UAT exercise.

Preserve these as explicit pre-production scalability and security considerations.

### 11. Preserve completed SaaS Administration and security functionality

Do not unnecessarily modify or redesign:

- Service Management.
- Service ON/OFF controls.
- Licensing.
- Licence assignment and removal.
- Commercial entitlements.
- Users & Access.
- Service Administrator functionality.
- Tenant isolation.
- Provider/customer separation.
- Role-based access controls.
- Existing audit mechanisms.
- Existing approval controls.
- Workspace Registration.

Technical ownership enforcement must remain OFF.

Do not execute live ownership reconciliation.

Do not modify Microsoft 365 technical ownership.

Do not alter production configuration.

### 12. Explicitly deferred requirements

The following are recorded for future RENORYS development but are NOT part of this instruction:

- RenSpace product branding.
- Customer-configurable module names.
- White-labelling.
- Global platform-level My Tasks.
- Cross-service task aggregation.
- Migration TB-based commercial licensing.
- Archive & Restore consumption-based licensing.
- Migration development.
- Archive & Restore development.
- Copilot and Agents development.
- Environments development.
- Microsoft 365 Multi-Geo implementation or expansion.
- Microsoft Entra Multitenant Organization (MTO) implementation.

Multi-Geo remains an important architectural requirement for RENORYS.

MTO support should be accommodated where required in future enterprise deployments.

Do not introduce new single-geography or cross-tenant security assumptions through the current changes.

However, do not undertake a Multi-Geo or MTO implementation, database redesign or infrastructure expansion during this exercise.

The sole functional development priority is Workspaces V1.

### 13. Testing approach

Perform focused testing of the changed functionality.

Validate:

- Workspaces module name restored.
- Correct sidebar ordering.
- All existing icons retained.
- My Tasks remains under Workspaces.
- No duplicate request displays.
- Correct role-based menu visibility.
- Four My Workspaces tabs retained.
- Existing filters and permission-source details preserved.
- Create Workspace consistency and presentation.
- Performance improvements supported by measurements.
- Modern and Classic themes.
- Existing registration boundaries.
- Existing licensing and approval security.

Use existing test suites and fixtures wherever possible.

Perform appropriate regression testing of affected shared components and navigation.

The previous delivery report confirmed that the full browser suite was not rerun after its final fixes. Retain this as an outstanding release-validation requirement and complete the appropriate final regression coverage before production release approval.

Do not repeat extensive testing of unrelated frozen features.

Do not reopen completed development unnecessarily.

### 14. UAT deployment controls

Once the targeted corrections are complete and tested:

- Preserve the existing stable baseline.
- Commit changes locally with clear descriptions.
- Deploy to UAT using the approved image-only deployment process.
- Verify application health.
- Verify the actual deployed application version.
- Confirm authorisation remains intact.
- Confirm technical ownership enforcement remains OFF.
- Confirm production remains untouched.

Do not:

- Push or merge changes without explicit approval.
- Run the legacy UAT deployment script.
- Apply migration `0026` or other database migrations without separate approval.
- Perform production RBAC remediation.
- Rotate credentials.
- Change production settings.
- Execute unnecessary rollback exercises.
- Initiate duplicate builds.
- Retry failed external operations indefinitely.

Use reasonable bounded timeouts.

If an Azure operation fails, establish its actual state before retrying.

### 15. Final completion report

Provide one concise consolidated delivery report containing:

1. Changes completed against this instruction.
2. Screenshot of the final Workspaces navigation.
3. Confirmation that all original menu icons have been retained.
4. Screenshots of My Tasks and its three internal tabs.
5. Confirmation that duplicate request displays have been removed.
6. Before-and-after Create Workspace screenshots.
7. Root cause of the Create Workspace presentation issue.
8. Before-and-after performance measurements.
9. Root cause of any identified performance regression.
10. Explanation of Nithish's enrolment approval eligibility.
11. Recommendation regarding Service Administrator enrolment authority.
12. Test results.
13. Known limitations and genuine outstanding issues.
14. Deployed UAT version.
15. Current UAT URL.
16. Short product owner retest checklist.
17. Confirmation that production remains untouched.
18. Confirmation that technical ownership enforcement remains OFF.

Update the existing delivery report, acceptance checklist, development log, specification and feature completion register.

Do not create unnecessary parallel documentation.

Retain the status:

**Implemented — Pending UAT Acceptance**

Do not mark Workspaces V1 as production-ready until product owner acceptance and all applicable production release blockers are resolved.

Proceed with these targeted Workspaces corrections only.

No additional functional development outside this scope is authorised.

> **Status after Part 5 (9 December 2026): Implemented — Pending UAT Acceptance.** Not
> production-ready. Technical ownership enforcement is OFF; no live ownership change has been made.

---

### Part 6 — Consolidated Workspaces V1 Stabilisation and Lifecycle Governance Delivery Specification (received 10 December 2026, after UAT `5f72fb9`)

RENORYS — Consolidated Workspaces V1 Stabilisation and Lifecycle Governance Delivery Specification
Product owner instruction — single consolidated master prompt. This replaces the two separate, not-yet-submitted ChatGPT prompts. It does not authorise production changes or automatically approve any previously proposed decision.

Continue from the latest verified development and UAT baseline. The last reported deployed UAT version is 5f72fb9 (API revision ca-renorys-uat-api--0000025, web revision ca-renorys-uat-web--0000023); documentation commit 6f96a5b follows locally. Verify current repository, deployed versions, database schema, delivery reports, acceptance checklist and feature completion register before changing anything. Do not reset or overwrite intervening legitimate work. The reported status is Implemented — Pending UAT Acceptance; signed-in UAT acceptance has not yet been completed. Production is untouched according to the report, and technical ownership enforcement is OFF.

This is a continuation of the existing product, not a redesign. Reuse existing services, components, data entities, permission resolution, approval workflows, RBAC, notifications and background processing. Do not repeat completed development or reopen frozen SaaS Administration features except to integrate specifically approved lifecycle policy configuration. Read the entire specification now so early architectural decisions do not conflict with later lifecycle requirements.

#### A. Delivery order and approval gates
- Phase 0 — Preserve baseline: verify the current state and identify completed, pending, new and blocked requirements. Do not repeat completed work. Preserve existing UI, menu, icons, both themes and security boundaries.
- Phase 1 — V1 stabilisation (start now): complete the non-destructive engineering and investigation tasks in section B below. Report evidence and outstanding decisions. Administrative enrolment, UAT replica changes and database migrations are explicit decision gates, not preapproved changes. Do not implement administrative enrolment until the product owner approves N5; if approved, implement its disabled-by-default controls and test in isolation. Do not apply migration 0026 or change replicas without approval. Signed-in UAT acceptance remains the product owner's decision. If blocked, report the blocker rather than marking the baseline complete.
- Phase 2 — Ownership and workspace lifecycle (after Phase 1 acceptance and explicit approval): deliver owner validity monitoring, remediation, shared lifecycle orchestration, workspace renewal, configurable notifications and corresponding governance views, using sections 2–5, 11–15 below. Implement supporting technical ownership model features as appropriate, but enforcement remains OFF. No live access changes without explicit approval.
- Phase 3 — Guest identity lifecycle (after Phase 2 acceptance and explicit approval): deliver bulk guest identity requests, sponsor inventory and remediation, guest identity renewal and appropriate recovery requests, using sections 7–9 and shared sections 5, 11–15 below. Preserve existing Guest Access for already-approved directory guests. No live invitations or access changes without authorisation.
- Phase 4 — Enforcement and recovery (after Phase 3 acceptance and explicit approval): deliver controlled workspace locking and recovery and guest disablement/re-enablement workflows, using sections 6 and 10 and the shared orchestration/policy/audit requirements. Default OFF; start with previews, dry runs and isolated simulations. Explicit approval is required before actual enforcement or access-changing UAT scenarios. Technical ownership enforcement requires a separate explicit decision and remains OFF.
- Phase 5 — Consolidated validation and release readiness: complete all applicable acceptance scenarios, performance and security validation, documentation and rollback planning. Product-owner UAT acceptance and production release authorisation are separate gates. Do not deploy to production.

During Phase 1, inspect the later phases for dependencies and produce a concise reuse/gap analysis and proposed delivery sequence, but do not begin new lifecycle coding. Use this master specification for traceability; after each phase, update the same reports and completion register. Do not reopen accepted phases unless a genuine defect or agreed dependency requires it. If any requirement is already implemented, validate and reuse it rather than creating a duplicate.

#### B. Phase 1 — outstanding Workspaces V1 stabilisation

##### B1. Preserve the accepted design and functionality
Retain customer-facing Workspaces naming (no RenSpace rebrand), previous staging navigation order and original icons, including Migration and Archive & Restore. My Tasks stays under Workspaces, with exactly three tabs: My Requests, Approvals and Access Reviews. My Requests remains one authoritative list (/me/requests), with no duplicate sections or nested tabs. A request appears once, and Approvals must not include the user's own requests for decision. Preserve the four My Workspaces tabs: All Workspaces, Owned by Me, Shared with Me, Favourites. SharePoint/Teams, Managed/Registered and other dimensions remain filters, not additional tabs. Retain access roles and sources, counters, the compact Create Workspace page and Modern default for browsers with no saved theme; preserve existing saved preferences. Keep both Modern and Classic themes, light/dark support and the existing UI design system. Preserve the restored staging order, separate role-controlled Governance and Operations sections and hide empty headings. Migration and Archive & Restore visibility remains subject to service entitlement, licensing and authorised roles. Do not alter existing commercial models in this phase. Preserve SaaS Administration, existing RBAC, licensing and access governance.

Inventory includes only RENORYS-created workspaces and explicitly administrator-registered existing sites and Teams (including existing governed/enrolling records in that scope). No tenant-wide SharePoint/Teams discovery or scanning. Registered-only does not imply automatic enforcement.

##### B2. Performance and scale
Investigate the reported misses: tab switching 0.62–0.90 s, owner/user search around 1.1 s, first sidebar counters 1.25–1.85 s, owner/user Home 2.55 s. The report used warm local production builds, not authenticated UAT measurements. My Tasks duplicate loading was reported fixed; do not repeat the fix unless testing identifies a regression.

| Operation | Warm performance target |
|---|---|
| My Workspaces initial load | Under 2 s |
| Tab switching | Under 0.5 s |
| Search and filtering | Under 1 s |
| Workspace details | Under 1 s |
| Initial sidebar counters | Under 1 s |
| User/Owner Home | Under 2 s |
| Administrator Home | Under 2 s |

Investigate database indexes, query plans, round trips, duplicate API calls, permission resolution, counter aggregation, pagination and secure caching. Improve bottlenecks without UI redesign. Validate with representative isolated datasets of 10,000 and 15,000 registered workspaces, realistic user/group memberships and relevant concurrency. Include direct access, SharePoint groups, Microsoft 365 groups, Entra groups and supported nested membership, correct source/role display, tenant isolation and Multi-Geo compatibility. Future MTO support should be architecturally considered without expanding scope into a new MTO integration.

Add safe request-duration instrumentation if needed. No credentials, tokens, secrets or sensitive payloads in logs. Measure authenticated warm and cold UAT separately where authorised, with sample counts, median and P95, test conditions, workload and infrastructure configuration. Compare observed performance to targets and explain misses. Do not present local figures as measured UAT results. If authenticated testing is unavailable, give the product owner an actionable retest procedure and report that limitation. Cache inventory only with safe invalidation and authoritative access checks; revoked access must not be authorised by stale cache. Do not claim Microsoft directory propagation is instantaneous.

##### B3. Administrative enrolment — decision N5 (not yet approved)
Inspect existing enrolment and ownership approval paths and present a concise implementation proposal, avoiding a second approval engine. If and only if explicitly approved, implement a narrowly scoped administrative enrolment exception:
- Dedicated permission not automatically included in any built-in role, plus a tenant setting OFF by default.
- Require Workspaces Administrator and explicitly assigned permission within the applicable scope. Service Administrator alone never confers enrolment or approval rights; prevent self-grant and privilege escalation.
- Use ordinary independent approval whenever an eligible approver exists. Prevent self-approval and requester bypass. Require mandatory governance details and written business justification.
- Audit actor, policy, reason, scope, outcome and related requests; notify owners and appropriate stakeholders.
- Close any superseded pending request with an explicit reference to the administrative enrolment, not a false normal-approval record. Prevent duplicates, races and conflicting enrolments.
- Keep the setting disabled except during explicitly authorised, isolated tests.

Do not change existing user permissions or process the pending NonRenSpaceTeams request. Do not silently reinterpret a proposed feature as approved. If N5 is deferred, record it as deferred, not completed.

##### B4. Verify Nithish's effective approval rights
The previous report listed possible roles but did not establish the exact assignment. Determine the actual effective role, permission, assignment origin and scope allowing Nithish to decide enrolments (direct role, supported group role, custom role, scoped approver or other existing mechanism). Use authorised read-only Administration or API facilities; do not access or print credentials/secrets. If unable to verify, provide exact product-owner steps to inspect Administration → Users & Access and state the finding remains unverified. Do not modify Nithish, John Smith or Cloud Aventa assignments. Verify that Service Administrator can manage authorised assignments without automatically inheriting workspace approvals or granting privileged roles to themselves.

##### B5. UAT cold start — decision N6 (cost review first)
The previous report attributes the first visit after idle to scale-to-zero and reports approximately 20–25 seconds cold versus warm. Verify the actual configuration. Propose minimum replicas of 1 for each UAT Web and API app, retaining existing maximum settings. Estimate incremental monthly Azure cost using the actual region, plan, allocated CPU/memory, applicable idle/active billing and usage assumptions. Explain cost uncertainty and how to revert after UAT. Do not change replica settings until cost and configuration have been explicitly approved. Do not modify production.

##### B6. Migration 0026 and PostgreSQL tests
Identify exact migration contents, dependencies, current UAT schema, reasons for non-application, compatibility, data risk and whether current or planned functionality requires it. Prepare backup, validation and rollback/roll-forward plan. Review and run the previously skipped 33 PostgreSQL-specific tests in an appropriate isolated PostgreSQL environment. Explain any remaining skips. Do not apply database migrations to UAT or production without explicit approval, including migrations required by later phases.

##### B7. Consolidated final validation of Phase 1
Run the complete API, PostgreSQL and browser test suites on the final consolidated baseline, rather than relying only on individual reruns. Prior reported results were 1,409 API passed/33 skipped and 84 browser passed/2 skipped after targeted reruns; do not present those as fresh full-suite results. Run type and design checks and identify old versus new findings. Validate authorisation, licensing, inventory access, direct/group/nested membership, revoked-access handling, four workspace tabs, three My Tasks tabs, request detail display, no duplicate requests, correct pending NonRenSpaceTeams visibility for relevant test accounts, correct menu/icon visibility, both themes, Create Workspace in fresh/private browser and at different zoom levels, warm performance and scalability. Do not mutate the pending real request. Use authorised fixtures/test identities. Report authenticated and manual UAT gaps separately from automated results.

Update existing delivery report, feature completion register, acceptance checklist, specification and development log. Identify resolved issues, open decisions, test evidence, exact version deployed and any remaining blockers. Keep the baseline status Pending UAT Acceptance until the product owner accepts it. Only then mark applicable features Production Ready — Pending Release Approval if all relevant release criteria are satisfied; do not conflate this with permission to deploy.

#### C. Shared release restrictions (apply to EVERY phase)
- Production must remain untouched: no deployment, infrastructure, database, configuration, RBAC, credential or Microsoft 365 changes.
- Technical ownership enforcement remains OFF. No ownership reconciliation against live resources without explicit authorisation.
- New automatic enforcement settings are disabled by default. Do not send real notifications or perform real guest invitations, disablement, re-enablement, ownership/membership changes, workspace locking or unlocking, or other access-changing tests without explicit authorisation for the specific UAT test resources and operations. Use dry runs and test fixtures first.
- Do not change existing UAT or production user role assignments, credentials or secrets. Maintain the existing credential-exposure remediation and production RBAC/security release blockers until verified resolved through separately authorised work. Never print secrets or tokens.
- Do not apply any UAT or production database migration, change replica settings, request new consent or grant new application permissions without explicit approval. Document dependencies and stop at the relevant gate if required.
- Use the existing controlled UAT deployment procedure (image-only where applicable); do not use the legacy deployment path. Do not push, merge or release to production without explicit approval. Record deployed revisions and schema compatibility.
- Maintain current role and service entitlement boundaries, tenant isolation, least privilege, auditability, retention/legal holds and the principle that access never widens through recovery or caching. No tenant-wide discovery or workspace inventory scanning.
- Report genuine blockers and incomplete verification; do not represent planned or simulated behaviour as live-tested capability.

#### D. Phases 2–5 — full lifecycle functional specification
The following requirements retain the complete functional scope of the additional Workspaces Governance, Guest Lifecycle and Automated Recertification specification. They are governed by the phase order, explicit approvals and shared release restrictions above. Where wording describes a future enforcement or ownership target, it is not an instruction to activate that target now. Use the existing approved interface rather than a separate application, and obtain approval for any necessary navigation changes.

##### 1. Preserve previously agreed requirements
Retain the following:
- Customer-facing module name: Workspaces.
- Existing approved staging navigation, icons (including Migration and Archive & Restore), colour scheme and both Modern and Classic themes. Retain existing user theme preferences; use Modern for browsers without a saved choice.
- My Tasks under Workspaces, retaining exactly three tabs: My Requests, Approvals and Access Reviews. Integrate new task types through these existing views and filters; propose the mapping for owner/sponsor remediation before altering their semantics. No new tabs without product-owner approval.
- Separate role-controlled Governance and Operations sections, in the approved order. Hide headings that contain no visible services. Preserve service entitlements and role-based menu visibility.
- Four My Workspaces tabs:
  - All Workspaces
  - Owned by Me
  - Shared with Me
  - Favourites
- SharePoint, Teams, Managed and Registered only as filters rather than additional tabs.
- Existing licensing, service entitlement and RBAC controls.
- Existing workspace ownership approval workflows.
- Existing Information Barrier, sensitivity and access governance controls.

Workspace inventory must continue to include only workspaces created through RENORYS and existing workspaces explicitly registered through Administration → Workspace Registration.

Do not reintroduce tenant-wide SharePoint or Teams discovery.

Design for 10,000–15,000 registered workspaces, Microsoft 365 Multi-Geo environments and future MTO requirements.

##### 2. Business ownership and technical ownership
Maintain a clear separation between business ownership and technical Microsoft 365 ownership.

Business Owners

Business Owners are responsible for:
- Workspace lifecycle.
- Membership and permission management.
- Access requests and approvals.
- Guest access.
- Workspace recertification.
- Classification confirmation.
- Ownership changes.

Target model only: Business Owners should be ordinary members within the underlying SharePoint site or Microsoft Team, rather than members of the technical Owners group. Until explicitly authorised enforcement is enabled, preserve the current effective ownership model and existing authorisation behaviour. Do not alter any live ownership assignment.

Their business ownership designation and management authority must be maintained within RENORYS.

Technical ownership

The designated technical automation or break-glass account should retain the required technical ownership.

Business Owners must manage permissions through the RENORYS Workspace Management Centre rather than directly through SharePoint or Teams.

Validate the actual Microsoft 365 enforcement capabilities, including:
- Microsoft 365 group ownership.
- Teams ownership.
- SharePoint Owners groups.
- Site collection administrators.
- Direct permission assignments.
- Sharing and invitation capabilities.
- Private and shared channel permissions.
- Alternative access management routes.

Do not assume that removing someone from the Owners group alone prevents every method of granting access.

Document any Microsoft platform limitations and required additional controls.

Technical ownership enforcement must remain OFF until explicitly authorised.

##### 3. Automated owner validity monitoring
Introduce continuous monitoring of Business Owner validity using Microsoft Entra ID, subject to the approved delivery phases above. Document detection latency and supported change-detection coverage; do not claim instant detection where directory propagation or scheduled reconciliation introduces delay.

An owner should be flagged as invalid when:
- Their Entra ID account is disabled.
- Their account is deleted.
- Their account no longer exists.
- They no longer meet the configured business ownership eligibility requirements.

Do not wait until the next scheduled workspace recertification.

As soon as RENORYS detects that an owner has become invalid, identify all affected registered workspaces using the existing ownership inventory.

Use supported directory change detection mechanisms, incremental synchronisation and periodic reconciliation. Avoid repeatedly scanning every workspace.

When one Business Owner becomes invalid

Immediately:
1. Flag the affected workspace as requiring ownership attention.
2. Notify the remaining valid Business Owner.
3. Create an ownership remediation task in My Tasks.
4. Identify the invalid owner and reason.
5. Request nomination of a replacement owner.
6. Display the ownership issue in Manage Workspaces and relevant Governance dashboards.
7. Record the event in the audit history.

Example notification:

Subject: Action required — Workspace owner replacement

One of the Business Owners of your workspace is no longer valid in the organisation's directory.

As the remaining Business Owner, you must nominate an eligible replacement owner to ensure continued governance of this workspace.

Please open RENORYS and complete the ownership remediation task.

Include a secure direct link to the task.

When all Business Owners become invalid

Escalate to the appropriately scoped Workspace Administrator or designated governance team.

Flag the lack of an accountable valid Business Owner immediately upon detection and assign a scoped administrative remediation task; do not invent, silently appoint or automatically grant ownership to a substitute.

Provide an administrative remediation queue for orphaned workspaces.

Ownership replacement

Reuse the existing approved ownership change workflow.
- Validate replacement owners against Entra ID.
- Prevent duplicate or invalid owner assignments.
- Prevent unauthorised self-approval.
- Use the agreed delegated approver and administrator exception process where required.
- Require justification for administrative exceptions.
- Maintain complete audit history.

Make the ownership remediation deadline and escalation reminders configurable.

##### 4. Workspace renewal and recertification
Implement or extend a unified renewal process covering:
- Microsoft Teams workspaces.
- Microsoft 365 group-connected SharePoint sites.
- Standalone SharePoint sites.
- Other supported registered workspace types where governance is enabled.

Registered-only workspaces must not become subject to automatic enforcement merely because they are registered. Their governance policy must explicitly authorise it.

Default renewal policies

| Classification | Renewal frequency |
|---|---|
| Internal — INT | 12 months |
| Confidential — CONF | 8 months |
| Strictly Confidential — SCONF | 4 months |

These are initial defaults, not hardcoded values.

Administrators must be able to configure renewal periods in days or months, including short periods for UAT testing.

Renewal workflow

Provide a clean, compact and intuitive RENORYS experience.

Do not reproduce the existing AvePoint/MyHub interface. Use its functional process only as a reference.

The renewal experience should contain the following stages.

Stage 1 — Workspace overview

Display:
- Workspace name and type.
- Workspace URL.
- Business division.
- Current classification and sensitivity label.
- Microsoft 365 geographic location.
- Primary and secondary Business Owners.
- Technical ownership status.
- Number of members, visitors and external users.
- Last workspace activity.
- Storage consumption.
- Last successful recertification.
- Next renewal date.
- Applicable governance policy.
- Current renewal status.

Distinguish unavailable information from zero values.

Stage 2 — Ownership review

Display the current Business Owners and their validity.

Clearly highlight invalid, disabled, deleted or ineligible owners.

The reviewer must replace invalid mandatory Business Owners before proceeding with successful recertification.

Use a responsive directory people picker and the existing ownership approval process.

Do not allow an invalid owner to be silently accepted.

Stage 3 — Membership and access review

Present a consolidated view of workspace access, including:
- Business Owners.
- Members.
- Visitors.
- Internal users.
- Guest users.
- Direct access.
- SharePoint group membership.
- Microsoft 365 group membership.
- Entra ID security group membership.
- Nested group membership where supported.
- Unique permissions and other access paths already covered by the existing governance implementation.

Display:
- User or group name.
- Effective role.
- Access source and group name.
- Account validity.
- Internal or external status.
- Last available directory sign-in.
- Last available workspace activity, where supported.
- Review decision.

Clearly distinguish directory sign-in from actual workspace activity.

Support search, filtering, sorting and appropriate bulk review actions.

Require an explicit review decision for each applicable access type.

Where access cannot be directly removed because it originates from an externally managed or nested security group, identify the source and provide an appropriate remediation or escalation workflow.

Never remove someone from a shared Entra security group automatically where that action could affect unrelated resources.

Reuse the existing access review implementation rather than creating a duplicate permission engine.

Stage 4 — Classification and metadata review

Allow Business Owners to confirm the existing:
- Workspace classification.
- Business division.
- Business purpose.
- Geographic information.
- Other mandatory governance metadata.

Classification changes must follow existing approval, sensitivity, Information Barrier and compliance controls.

Do not permit unrestricted classification downgrades.

Where a change requires approval, route it through the existing workflow.

Stage 5 — Review and submit

Display a concise summary of:
- Ownership changes.
- Membership decisions.
- Guest access decisions.
- Classification changes.
- Outstanding exceptions.
- Next renewal date.

Allow the reviewer to save progress and resume later.

Complete recertification only when all mandatory requirements have been satisfied.

Record the reviewer, decisions, date, policy version and resulting changes.

##### 5. Renewal notifications and escalation
Implement a shared configurable notification mechanism for workspace and guest renewal.

Initial default:
- Two renewal notices.
- Seven days between notices.
- First notice 14 days before expiry.
- Final notice seven days before expiry.
- Enforcement at the configured deadline if renewal remains incomplete.

The administrator must be able to change:
- Renewal period.
- Number of notices.
- Notification interval.
- Initial notification lead time.
- Grace period.
- Escalation recipients.
- Enforcement action.
- Notification templates.
- Notification sender configuration.

Notifications should include:
- Customer branding.
- Workspace or guest identity.
- Renewal deadline.
- Required action.
- Consequences of non-renewal.
- Secure direct link to the relevant RENORYS task.

Send notifications to the appropriate Business Owners or Guest Sponsors.

Avoid duplicate notifications when multiple owners are assigned to the same renewal task.

Once an authorised reviewer successfully completes renewal, close the task and cancel outstanding reminders for that renewal cycle.

##### 6. Workspace locking for non-renewal
If a governed workspace is not renewed by its configured enforcement deadline, RENORYS must initiate the approved workspace locking process.

Introduce clear lifecycle states:
- Active.
- Renewal Due.
- Renewal Pending.
- Renewal Overdue.
- Lock Pending.
- Locked.
- Unlock Pending.
- Enforcement Failed.

Keep governance status, ownership health and renewal status separate.

Locking requirements
- Prevent normal user access according to the configured enforcement policy.
- Preserve workspace content.
- Preserve existing retention policies, legal holds and compliance obligations.
- Preserve recoverable permission and membership information.
- Preserve authorised technical and recovery access where supported.
- Record the reason, policy and execution result.
- Notify Business Owners and administrators.

For Teams-connected workspaces, evaluate the complete Teams and SharePoint access surface.

Locking the SharePoint site alone must not be reported as complete Teams access enforcement.

Validate supported Microsoft APIs and platform limitations before implementing enforcement.

Do not permanently delete workspaces or indiscriminately remove memberships as a substitute for a reversible locking process.

Unlock and recovery

Provide an authorised renewal and recovery process for locked workspaces.

After successful remediation and approval:
- Restore permitted access.
- Revalidate current account validity.
- Revalidate Information Barriers and sensitivity restrictions.
- Do not restore previously revoked or no-longer-authorised permissions.
- Verify the resulting workspace state.
- Record the complete recovery history.

Access must never widen as a consequence of recovery.

##### 7. Guest user creation — redesigned experience
Introduce or enhance a dedicated Guest User Lifecycle capability within Workspaces.

The existing AvePoint guest creation experience is unnecessarily cumbersome. RENORYS should provide a significantly simpler interface. This is a NEW guest identity lifecycle capability, not a change to the existing workspace Guest Access capability, which remains limited to already-approved directory guests. Keep invitation permissions, workspace access permissions and lifecycle enforcement permissions separate; propose any new consent and policy settings for approval.

Users must be able to request multiple guest users within a single request.

Provide:
- Add individual guest.
- Add multiple guest rows.
- Paste multiple email addresses.
- CSV upload for bulk requests.
- Shared sponsor assignment across multiple guests.
- Individual sponsor overrides.
- Inline validation.
- Duplicate detection.
- Existing guest account detection.
- Clear per-guest processing results.

Guest information should include:
- First name.
- Last name.
- Display name.
- Email address.
- Organisation or external domain.
- Business justification.
- Primary Guest Sponsor.
- Secondary Guest Sponsor.
- Requested access, where applicable.
- Applicable guest lifecycle policy.

Allow users to review and correct all entries before submission.

Do not require users to open and close a separate form for every guest.

Guest creation governance

Guest creation must be controlled by:
- Customer-configured invitation policies.
- Allowed and blocked domains.
- Appropriate approval workflows.
- Entra external collaboration settings.
- Information Barrier and sensitivity restrictions.
- Existing RBAC and licensing controls.

Separate guest identity creation from granting workspace access.

Creating a guest account must not automatically grant access to a SharePoint site or Team.

Retain the existing workspace Guest Access functionality for adding already-approved directory guests to eligible workspaces.

##### 8. My Guest Users
Provide a sponsor-facing guest inventory, integrated into the existing Workspaces experience.

Sponsors should only see guest users they are authorised to manage.

Display:
- Guest name and email.
- External organisation.
- Primary and secondary sponsors.
- Entra account status.
- Invitation acceptance status.
- Last available sign-in.
- Creation date.
- Last renewal date.
- Next renewal date.
- Renewal status.
- Associated governed workspaces.
- Pending actions.

Support search, filtering and appropriate bulk actions.

Use the existing RENORYS UI design system.

Avoid unnecessary additional navigation and duplicated inventories. Propose the precise menu placement before changing the approved sidebar.

##### 9. Guest user renewal
Implement a configurable guest identity renewal process.

Default renewal period: 120 days, configurable per authorised guest lifecycle policy. Existing directory guests are not automatically enrolled merely because they appear in a registered workspace. Require explicit identity-lifecycle governance scope.

The primary and secondary Guest Sponsors should receive renewal notifications according to the configured policy.

The renewal task should appear in Workspaces → My Tasks.

Guest renewal workflow

Stage 1 — Guest overview

Display the guest's identity, invitation status, account status, sponsor information, last sign-in and renewal deadline.

Stage 2 — Sponsor review

Confirm the primary and secondary Guest Sponsors.

Highlight invalid sponsors and require appropriate replacement before successful renewal.

Apply the same event-driven invalidation and escalation principles used for workspace Business Owners.

Stage 3 — Access review

Display the governed workspaces the guest can access, including:
- Workspace name.
- Workspace type.
- Classification.
- Access role.
- Access source.
- Workspace Business Owners.
- Review decision.

Allow the authorised reviewer to confirm or request removal of access.

Identify access outside the RENORYS-governed inventory as unknown or outside scope rather than implying that no such access exists.

Stage 4 — Renewal confirmation

Provide the following actions, subject to permissions:
- Renew guest.
- Remove specific workspace access.
- Request sponsor replacement.
- Request guest account disablement.
- Indicate that the reviewer is no longer responsible.
- Remind me later within policy limits.

Successful renewal must calculate the next renewal date and record the review history.

##### 10. Guest disablement and re-enablement
If a guest is not renewed after the configured notices and enforcement deadline, initiate controlled disablement of the guest account in Microsoft Entra ID.

The default action is disablement, not permanent deletion.

Before disabling an identity:
- Verify that it is a guest account.
- Verify that RENORYS is authorised to govern its identity lifecycle.
- Check known dependencies and applicable exceptions.
- Assess the impact on resources outside the governed workspace inventory.
- Prevent accidental disablement of internal users, service identities or protected accounts.
- Recheck that renewal has not been completed concurrently.

Guest account disablement is tenant-wide in effect. Do not treat it as equivalent to removing access to one workspace.

Where authorised, revoke sign-in sessions as appropriate and document Microsoft token propagation limitations.

Notify sponsors and administrators after execution.

Re-enable or recreate guest

Provide an authorised recovery workflow.
- Search for the existing guest identity before creating a new account.
- Prefer re-enabling the existing disabled identity when appropriate.
- Validate current sponsors and business justification.
- Require the applicable approval.
- Reassess all existing access before re-enabling.
- Do not automatically restore revoked access.
- Recreate or reinvite only when the original identity no longer exists and policy permits it.
- Record all actions in the audit history.

##### 11. Administration — Lifecycle and renewal policies
Extend the existing Administration portal with a consolidated configuration area for lifecycle policies.

Do not create a separate administration application.

Provide configuration for:

Workspace policies
- Renewal frequency by classification.
- Renewal frequency by workspace type where required.
- Number of notices.
- Notification interval.
- First notification lead time.
- Grace period.
- Owner validity monitoring.
- Ownership remediation deadline.
- Escalation recipients.
- Automatic locking.
- Recovery and unlocking controls.
- Policy exceptions.

Guest policies
- Guest renewal frequency.
- Number of notices.
- Notification interval.
- First notification lead time.
- Grace period.
- Sponsor requirements.
- Sponsor invalidation escalation.
- Automatic guest disablement.
- Re-enablement approval requirements.
- Protected guest exceptions.

Testing configuration

Administrators must be able to configure short renewal periods, including one day.

For UAT, support shorter notification intervals where necessary to test the complete lifecycle without waiting weeks or months.

Provide a controlled preview or dry-run capability showing:
- Workspaces due for renewal.
- Guests due for renewal.
- Invalid owners and sponsors.
- Notifications that would be sent.
- Workspaces that would be locked.
- Guest accounts that would be disabled.

Validate policy timings so notification schedules remain consistent with the configured renewal period.

Policy changes must be audited and versioned.

Clearly define whether a policy change applies to existing renewal cycles or future cycles.

##### 12. My Tasks integration
Reuse the existing Workspaces → My Tasks implementation.

Do not create separate task engines.

Support the following task types:
- Workspace renewal.
- Guest renewal.
- Invalid Business Owner replacement.
- Invalid Guest Sponsor replacement.
- Membership review.
- Ownership change approval.
- Guest creation approval.
- Guest re-enablement approval.
- Workspace unlock approval.
- Administrative exceptions.

Provide useful filters for task type, status, due date and priority.

Use consistent task counters throughout RENORYS.

Secure direct email links must validate the signed-in user's authorisation before displaying task details.

##### 13. Governance monitoring and reporting
Extend the existing Governance dashboards with compact summaries for:
- Workspaces due for renewal.
- Overdue workspaces.
- Locked workspaces.
- Workspaces with invalid owners.
- Orphaned workspaces.
- Guests due for renewal.
- Guests with invalid sponsors.
- Disabled guests.
- Failed enforcement actions.
- Pending remediation tasks.

Allow appropriately authorised administrators to drill down into affected records.

Avoid duplicating existing dashboard components or introducing unnecessary categories.

##### 14. Architecture, scalability and security
Reuse the existing RENORYS architecture.

Implement a shared lifecycle orchestration mechanism for:
- Scheduled renewals.
- Directory account validity changes.
- Task generation.
- Notification scheduling.
- Escalations.
- Enforcement.
- Recovery.
- Audit recording.

Use incremental processing, indexed queries, asynchronous jobs, batching, throttling-aware retries and idempotent operations.

Support:
- At least 10,000–15,000 registered workspaces.
- Large guest populations.
- Microsoft 365 Multi-Geo.
- Tenant isolation.
- Future MTO integration where required.
- Concurrent renewal processing.
- Recovery from interrupted jobs.
- Duplicate-event protection.
- Prevention of duplicate emails and enforcement actions.

Do not perform expensive tenant-wide Microsoft Graph or SharePoint scans during normal page loading.

Document required Microsoft Graph, SharePoint and Teams application permissions.

Apply least privilege and identify any additional consent requirements.

Do not print credentials, secrets or access tokens.

##### 15. UI and user experience
The supplied AvePoint process is a functional reference only.

RENORYS must provide a more modern, compact and intuitive experience.

Maintain:
- Existing RENORYS colours.
- Existing icons.
- Approved sidebar structure.
- Light and dark themes.
- Responsive layout.
- Consistent buttons and status indicators.
- Fast-loading pages.
- Clear validation messages.
- Accessible controls.

Avoid excessive whitespace, unnecessary wizard pages, slow-loading forms and repetitive data entry.

Do not redesign previously accepted pages unless required to integrate these enhancements.

##### 16. UAT acceptance scenarios
Test and document at least the following:
1. Create one guest.
2. Create multiple guests in one request.
3. Detect duplicate and existing guest accounts.
4. Validate guest sponsors.
5. Generate guest renewal tasks.
6. Complete guest renewal successfully.
7. Send both configured renewal notices.
8. Disable an unrenewed test guest.
9. Re-enable a disabled test guest through approval.
10. Disable a test Business Owner in Entra ID and verify automatic detection and escalation.
11. Verify the remaining owner receives an ownership remediation task.
12. Verify escalation when all owners become invalid.
13. Prevent recertification while mandatory ownership remains invalid.
14. Replace an invalid owner through the approved workflow.
15. Complete Teams workspace renewal.
16. Complete standalone SharePoint workspace renewal.
17. Review direct, group-based and nested access.
18. Verify classification approval controls.
19. Lock an unrenewed test workspace.
20. Verify effective locking across supported access surfaces.
21. Renew and recover a locked workspace without widening access.
22. Configure a one-day renewal policy.
23. Verify configurable notification intervals.
24. Verify concurrent renewal and enforcement protection.
25. Verify My Tasks counters and email deep links.
26. Verify unauthorised users cannot access lifecycle administration.
27. Verify registered-only workspaces are not unintentionally enforced.
28. Verify tenant isolation and Multi-Geo compatibility.
29. Verify performance with representative large-scale inventories.
30. Verify that previously completed functionality has not regressed.

Use dedicated UAT test identities and workspaces for destructive or access-changing scenarios.

Do not execute live guest invitations, guest disablement/re-enablement, workspace locking/unlocking, owner/sponsor changes, technical ownership enforcement or other Microsoft 365 access-changing tests without explicit authorisation for the dedicated test identities, resources and operation. Until then use isolated fixtures, mocks, previews and dry-run execution.

##### 17. Delivery approach and release controls
First inspect the latest codebase and identify:
- Already completed functionality.
- Existing components that can be reused.
- Outstanding changes from the previous UAT delivery.
- New development required by this specification.
- Microsoft platform limitations.
- Additional API permissions or dependencies.
- Security and release blockers.

Proceed with non-destructive implementation in the existing development and UAT environments only for the currently authorised phase. Do not begin new lifecycle implementation before Phase 1 baseline acceptance and explicit approval to proceed to Phase 2. Follow the phase gates and shared release restrictions above.

Keep automatic enforcement disabled by default and provide dry-run testing.

Do not reopen or redesign completed SaaS Administration functionality unnecessarily.

Do not modify production.

Do not enable production RBAC enforcement or technical ownership enforcement.

Do not deploy to production without explicit product-owner approval.

Maintain the existing credential exposure remediation as a release blocker until it is confirmed resolved.

Update the consolidated delivery report and feature completion register.

Provide:
- Implementation summary.
- Requirement traceability matrix.
- Database migration details.
- API and permission changes.
- Screenshots in both themes.
- Automated and manual test results.
- Performance test results.
- Known limitations.
- Remaining decisions requiring product-owner approval.
- UAT deployment version.
- Production readiness and rollback plan.

Clearly distinguish:
- Implemented.
- Tested.
- Pending UAT Acceptance.
- Production Ready — Pending Release Approval.
- Blocked.

The objective is to deliver a unified, enterprise-grade workspace and guest lifecycle governance experience within RENORYS, with configurable policies, accountable ownership, automated recertification, controlled enforcement and auditable recovery.

Complete the outstanding previously agreed Workspaces refinements first, then deliver the additional requirements in the agreed phases, without duplicating completed work. Do not report a feature as production-ready merely because it is implemented or deployed to UAT.

#### Part 6 addendum A — Targeted Ownership and Group Membership Display Clarification (received 11 December 2026)

> Saved verbatim. Treated as a targeted correction to the existing Manage Workspaces page within Phase 1.

##### RENORYS — Targeted Ownership and Group Membership Display Clarification

Please incorporate this clarification into the existing development work. Do not restart the development exercise, discard completed work or redesign the entire Manage Workspaces interface.

Review the attached screenshots from the current UAT environment, particularly workspace FA-TrudoProject-INT.

##### 1. Business ownership model

Every governed workspace must have two named and eligible Business Owners:

- Primary Business Owner.
- Secondary Business Owner.

Business ownership is a RENORYS governance responsibility and must be maintained independently of Microsoft 365 technical ownership.

Under the intended governance model:

- Business Owners must be ordinary members of the underlying Microsoft Team or SharePoint site.
- Business Owners must not receive Full Control or technical ownership solely because they are Business Owners.
- The designated technical service or break-glass account retains the required technical ownership.
- Business Owners manage permissions, requests, approvals and recertification through RENORYS.

Do not derive RENORYS Business Owner assignments solely from Microsoft 365 group ownership.

Preserve the existing ownership approval and invalid-owner remediation workflows.

Technical ownership enforcement must remain OFF until explicitly authorised.

##### 2. Investigate the existing permission display

The current Manage Workspaces interface is confusing.

For FA-TrudoProject-INT:

- Cloud Aventa and Fiona MacLeod appear as Business Owners sourced from Microsoft 365 group ownership.
- John Paull Kristopher Paull appears as a Microsoft 365 group member.
- John Smith appears when expanding the SharePoint Visitors group.
- Opening the SharePoint Owners group displays an ownership-related group and System Account rather than clearly identifying the effective owners.
- Opening the SharePoint Members group leads to another Microsoft 365 group screen with separate Owners and Members tabs.
- The SharePoint Owners group is displayed with an Edit permission badge, which requires investigation.

Establish the actual permissions and membership sources through authorised read-only inspection.

Distinguish:

- RENORYS Business Owners.
- Microsoft 365 group owners and members.
- SharePoint Owners, Members and Visitors groups.
- Site collection administrators.
- Technical and system accounts.
- Direct permissions.
- Nested security group membership.
- Library, folder and item-level unique permissions.

Do not infer effective permissions solely from group names or UI labels.

##### 3. Simplify the existing Manage Workspaces display

Retain the existing page structure, navigation, colours, icons and functionality.

Clearly identify the following within the existing People and Groups area:

- Primary and Secondary Business Owners.
- Members.
- Visitors.
- Technical Owners.
- Additional permission groups and assignments.

Keep unique permissions within the existing separate section.

Provide a clear distinction between business responsibility and actual Microsoft 365 permissions.

A Business Owner may also appear as a Member because these represent different responsibilities. However, avoid duplicate permission entries and misleading counts.

Display the actual current permission state while technical ownership enforcement remains OFF. Do not present the intended future ownership model as already enforced.

##### 4. Directly expandable group membership

Apply this improvement consistently throughout Manage Workspaces and the existing recertification functionality.

- Make group names or rows directly clickable.
- Display group members inline when expanded.
- Remove the need to select a separate View option to inspect membership.
- Support expansion and collapse of nested groups within the existing interface.
- Display actual user names, effective permissions and access sources.
- Distinguish direct membership from resolved indirect membership.
- Display accurate direct and resolved membership counts.
- Avoid opening multiple nested pop-up windows or unnecessary Owners and Members tabs.
- Preserve existing Add, Remove, Contact and other authorised management actions.
- Preserve protection for system accounts and technical ownership principals.
- Clearly indicate empty, unresolved, inaccessible or partially resolved groups.

Apply this consistently to SharePoint groups, Microsoft 365 groups and Entra security groups, including supported nested membership.

Do not represent group owners as members unless the actual membership or access relationship establishes that.

##### 5. Preserve the existing recertification functionality

I am satisfied with the existing recertification process through Manage Workspaces.

Do not replace or substantially redesign it.

Reuse the existing functionality for scheduled workspace renewal and recertification.

The directly expandable group membership improvement should also be available during recertification.

##### 6. Security and performance

Use the existing permission-resolution services and avoid creating a duplicate permission engine.

Support efficient on-demand group expansion, pagination, caching and nested group resolution.

Do not retrieve every group's complete membership during initial page loading.

Maintain performance at 10,000–15,000 registered workspaces and across Microsoft 365 Multi-Geo environments.

Validate the controls necessary to prevent Business Owners from independently changing access or sharing through native SharePoint and Teams interfaces under the intended ownership model.

Document Microsoft platform limitations rather than claiming restrictions that have not been enforced or verified.

##### 7. Delivery restrictions

Continue all previously agreed lifecycle enhancements and outstanding stabilisation work.

Do not make actual ownership, membership, sharing or permission changes as part of this display correction.

Do not enable technical ownership enforcement.

Do not modify production.

Provide before-and-after screenshots in both themes and demonstrate the correct display of Business Owners, Members, Visitors, Technical Owners and nested groups.

Keep this a targeted correction to the existing functionality, not a new redesign exercise.

#### Part 6 addendum B — Existing recertification and automated renewal experience: mandatory clarification (received 11 December 2026)

> Saved verbatim. Clarifies section D4/D5; supersedes addendum A, section 5, where they differ.

##### 5. Existing recertification and automated renewal experience — mandatory clarification

When I say that I am satisfied with the existing RENORYS recertification functionality through Manage Workspaces, this does not mean that the current manual recertification process alone is sufficient.

All previously specified automated workspace renewal and recertification requirements remain mandatory.

###### Automated recertification

RENORYS must automatically initiate workspace recertification according to the configured governance policies.

The initial configurable defaults remain:

- Internal: 12 months.
- Confidential: 8 months.
- Strictly Confidential: 4 months.

Send automated email notifications to both named Business Owners, including configurable reminders, the renewal deadline, consequences of non-renewal and a secure direct link to the recertification task.

The same task must also be available through Workspaces → My Tasks.

###### Guided recertification experience

When a Business Owner clicks the email link or opens the task, present a complete guided recertification experience covering the functional stages previously supplied through the AvePoint/MyHub screenshots:

1. Workspace overview and governance information.
2. Primary and Secondary Business Owner confirmation.
3. Invalid Business Owner identification and replacement.
4. Membership and permission review.
5. Guest and external access review.
6. Classification and governance metadata confirmation.
7. Final review and certification submission.

The AvePoint screenshots are a functional reference only. Do not copy the AvePoint visual design.

Use the existing RENORYS design system, permission management components and recertification services wherever possible.

###### Group membership visibility during recertification

During the membership and access review stage, the Business Owner must be able to see all applicable users and groups, including:

- Business Owners, clearly distinguished from technical ownership.
- Microsoft 365 group members.
- SharePoint Members.
- SharePoint Visitors.
- Guest users.
- Additional security groups.
- Direct permission assignments.
- Nested group membership where supported.
- Unique permissions covered by the existing RENORYS implementation.

Clicking any group must directly expand and display its membership without requiring a separate View action or unnecessary nested pop-up windows.

Show actual users, permission levels, access sources and membership relationships.

Provide appropriate individual and group-level review decisions, including retain, remove or remediation where direct removal is not authorised.

Do not allow reviewers to inadvertently remove users from shared Entra security groups where that would affect unrelated resources.

###### Integration with existing functionality

Preserve the existing manual recertification functionality through Manage Workspaces.

Reuse its existing components, permission-resolution services, review decisions, approval workflows and audit capabilities within the automated recertification journey.

Do not build a separate duplicate permission management engine.

However, introduce the necessary guided renewal interface, automated scheduling, email notifications, task integration, progress tracking and completion controls required to deliver the full automated recertification experience.

Both manual and scheduled recertification must use consistent governance rules and audit history.

###### Completion and enforcement

Successful recertification must record the review decisions, reviewer, completion date and next renewal date.

Incomplete recertification must follow the previously agreed configurable reminder, escalation, locking and recovery policies.

All existing enforcement restrictions and approval gates remain unchanged.

Production must remain untouched, and technical ownership enforcement must remain OFF.

This clarification supersedes any previous wording that could be interpreted as restricting development to the existing manual recertification interface alone.

All other requirements in the consolidated master specification remain unchanged.

> **How the addenda were taken (12 December 2026).** Addendum A is a targeted correction to existing screens and
> was delivered within Phase 1 (delivery report P6.9): display only, no ownership, membership or permission
> change. Addendum B is lifecycle work. It is mapped onto **Phase 3 (renewal)** of the proposed sequence (delivery
> report P6.8, items D4, D5 and D12), and nothing of it was coded, because section A's approval gate applies:
> - automated scheduling at 12 / 8 / 4 months is D4 on the existing certification records and months-per-classification setting;
> - emails to both Business Owners and the My Tasks task are D5 and D12 (email is recorded only until a sender and Mail.Send are approved);
> - the seven-stage guided recertification is the D4 wizard, built on the existing review and certification code;
> - inline group membership during review reuses the addendum A group view, already shown in the review dialog
>   ("Who has access here").
>
> Manual and scheduled recertification would share one rule set. Enforcement and approval gates are unchanged.

#### Part 6 addendum C — AD Groups and Scalable Unique Permissions (received 12 December 2026)

Saved verbatim.

##### Additional clarification — AD Groups and Scalable Unique Permissions

This requirement supplements the previously agreed permission display refinement and Excel reporting specification.

###### 1. Preserve genuine AD group visibility

Do not remove or flatten genuine Entra ID / AD security groups as part of the visual deduplication exercise.

Whenever an AD security group appears within site-level permissions, SharePoint groups, library permissions, folder permissions, document permissions or recertification:

- Make the group directly clickable.
- Display its members and owners through the existing group inspection components.
- Clearly distinguish group ownership from group membership and effective workspace access.
- Allow nested AD groups to be expanded recursively within the same interface.
- Preserve direct and indirect membership information and the complete access source.
- Retain the existing Contact Group Owner functionality.
- Support search and pagination for large groups.
- Clearly identify unresolved, inaccessible or partially resolved membership.

Only suppress redundant Microsoft 365 system membership headings where the underlying permission information remains fully represented.

Do not remove genuine nested group relationships.

Do not automatically grant Business Owners permission to modify shared AD security groups.

###### 2. Preserve the existing Unique Permissions interface

I am satisfied with the existing Unique Permissions display. Do not replace or substantially redesign it.

Enhance it to support workspaces containing large numbers of unique permissions at library, folder, document and item level.

Provide:

- Compact permission statistics.
- Last successful scan date and completeness status.
- The existing detailed permission display with search, filtering and pagination.
- An expandable library and folder hierarchy where this helps navigate large permission inventories.
- Detailed Excel export.
- A separate background permission scan action.

Retain the existing permission management controls and design system.

The hierarchical view should show only objects with unique permissions or branches leading to such objects.

Do not load the complete folder hierarchy or all document-level permissions during initial workspace loading.

###### 3. Performance and throttling

Reuse the existing permission inventory, group-resolution services and background scanning architecture.

Implement on-demand expansion, indexed queries, server-side pagination and reusable group membership snapshots.

Where the same AD group is assigned to multiple resources, reuse its membership information rather than repeatedly querying Microsoft Graph.

Prevent excessive recursive requests, duplicate processing and uncontrolled concurrency.

Apply appropriate throttling handling, retry policies and circular membership protection.

Generate Excel exports from stored permission information without automatically initiating a new Microsoft 365 scan.

Clearly identify the age and completeness of permission and membership data.

Do not use cached reporting information to authorise live access.

###### 4. Scope and validation

Apply these improvements consistently to Manage Workspaces, Unique Permissions, existing access reviews and forthcoming automated recertification.

Test functionality using the existing CloudAventa UAT workspaces.

Use synthetic enterprise-scale datasets separately to validate complex nested groups, large libraries and substantial granular permission inventories.

Do not repeat completed performance optimisation unnecessarily or introduce a new permission engine.

Production must remain untouched. Technical ownership enforcement must remain OFF.

All previously agreed lifecycle requirements and approval gates remain unchanged.

> **Note (12 December 2026).** No separate "Excel reporting specification" exists in this specification or the
> repository; the export is built to section 3 of this addendum (stored data only, age and completeness shown).

#### Part 6 addendum D — Unexplained Full Control Assignments and Break-Glass Configuration (received 12 December 2026)

During UAT, I have observed that System Account and Cloud Aventa appear across all tested workspaces.

Cloud Aventa is specifically displayed under Additional permission groups and direct assignments as:

Cloud Aventa — Document library permission — Full Control.

I do not understand why this permission has been assigned.

##### 1. Investigate the root cause

Perform a read-only investigation across the existing CloudAventa registered workspace inventory.

Establish:

- Why Cloud Aventa appears across the workspaces.
- Whether RENORYS explicitly grants this permission during workspace creation, registration, enrolment or permission scanning.
- Whether it originates from delegated authentication, provisioning or temporary administrative elevation.
- Whether Cloud Aventa is a site collection administrator.
- Whether the displayed Full Control is a genuine role assignment, inherited permission, effective administrator access or incorrect permission mapping.
- Whether any temporary provisioning permissions remain after provisioning completes.
- The actual identity, principal type and purpose of System Account.
- Whether this behaviour differs between RENORYS-created and manually registered workspaces.

Review the relevant source code, provisioning logs, Microsoft 365 role assignments and available audit history.

Provide evidence identifying the responsible code path or permission assignment mechanism. Where historical evidence is unavailable, state this explicitly.

Do not assume that Cloud Aventa is a required technical account.

##### 2. Correct the intended ownership architecture

RENORYS must not automatically grant persistent Full Control to the signed-in administrator, Service Administrator or workspace creator.

Maintain two named Business Owners, with business ownership independent of technical Microsoft 365 ownership.

Use appropriately authorised application identities for routine automation wherever supported.

Preserve legitimate Microsoft system principals and required technical ownership.

Do not hardcode Cloud Aventa into the ownership or provisioning model.

##### 3. Break-glass configuration

Provide a proposed configuration within Administration → Workspaces → Ownership & Recovery.

The customer must be able to designate one or more eligible emergency recovery accounts.

These accounts must be distinct from ordinary Business Owners and routine automation identities.

Configured break-glass accounts must not:

- Automatically become Business Owners.
- Receive ordinary access review tasks.
- Receive recertification emails.
- Become routine workspace approvers.
- Receive unnecessary permanent document library permissions.

They must support controlled emergency recovery when no valid Business Owners remain or normal recovery mechanisms cannot operate.

Validate the technical requirements separately for SharePoint, Microsoft 365 groups and Teams.

##### 4. Access review eligibility

Investigate whether Cloud Aventa receives access review tasks because of its technical permissions, administrative role, workspace creation history or legitimate Business Owner assignment.

Full Control alone must not confer business review authority.

Ensure access review assignments, notifications, counters and sign-off permissions use consistent business governance eligibility rules.

##### 5. Restrictions

Complete the investigation before proposing remediation.

Do not remove Cloud Aventa, System Account or any existing permissions.

Do not create or configure actual break-glass accounts yet.

Do not enable technical ownership enforcement or perform ownership reconciliation.

Do not modify production.

Provide the root cause, affected workspaces, security implications, recommended correction and proposed recovery account configuration for my approval.

> **Response (12 December 2026):** investigation and proposal only, no code or tenant change —
> [design/full-control-investigation-and-break-glass.md](../design/full-control-investigation-and-break-glass.md).

> **Status after Part 6, Phase 1 (12 December 2026): Implemented — Pending UAT Acceptance.** Not
> production-ready. Phase 1 (section B) and the addendum A display correction only; Phases 2–5 (section D, which
> now includes addendum B) await approval and have no code. Technical ownership enforcement is OFF; no live
> ownership change has been made. N5, N6 and migration `0026` await decisions.

#### Part 6 addendum E — Approval of Ownership and Governance Corrections (received 12 December 2026)

<pasted_content id="2ae5">

Thank you for completing the investigation.

###### D1 — Approved

Proceed with corrections R1–R6 in development and UAT.

Both Primary and Secondary Business Owners must be explicitly selected during workspace creation and enrolment. Do not automatically assign the requester, site collection administrator or Microsoft 365 group owner as a RENORYS Business Owner.

Separate technical permissions from business governance responsibilities.

Correct the misleading document library permission display for site collection administrators.

Preserve legitimate System Account permissions.

Governance administrators must retain authorised oversight but must not automatically receive ordinary access reviews, recertification tasks or unrestricted sign-off authority.

###### D2 — Approved for UAT only

Retire the legacy SITE_COLLECTION_ADMINS automatic provisioning mechanism after validating that RENORYS can continue operating correctly through its authorised application identities.

Do not remove existing site collection administrator assignments.

Ensure UAT and production configurations remain independent.

###### D3 — Approved in principle

Provide the customer-configurable Ownership & Recovery capability through the existing Administration portal.

The customer must be able to designate emergency recovery accounts.

These accounts must not become Business Owners, ordinary reviewers or approvers.

Before implementation, resolve and validate the permanent technical ownership requirements for SharePoint sites, Microsoft 365 groups and Teams when both Business Owners have ordinary Member access.

Distinguish protected technical ownership from temporary emergency recovery access.

Ensure the emergency approval process cannot become deadlocked when valid Business Owners or normal approvers are unavailable.

Technical ownership enforcement must remain OFF.

###### D4 — Test preparation approved

Prepare the live UAT test scenarios, proposed test identities, disposable workspaces, required permissions and rollback procedures.

Obtain my explicit approval before performing live access-changing tests.

Complete the outstanding direct SharePoint permission verification using appropriately authorised read-only access.

###### D5 — Retain Cloud Aventa

Keep Cloud Aventa as the current RENORYS UAT administrator.

Its administrator role must not automatically confer business ownership, access review or recertification authority.

Retain existing legitimate Business Owner assignments until the separate reconciliation exercise is approved.

Do not automatically designate Cloud Aventa as a break-glass account.

###### Outstanding UAT corrections

Include the previously agreed requirements:

- Remove redundant Owners and Members group headings.
- Preserve AD group owners, members and nested group inspection.
- Retain the existing Unique Permissions interface.
- Support scalable library and folder permission navigation.
- Enhance Excel permission reporting from stored scan results.
- Correct the Policy Violations counter discrepancy of 22 versus 2.

Preserve existing performance improvements and avoid repeating completed development.

All previously agreed automated recertification, email notifications, owner validity monitoring, guest lifecycle and enforcement requirements remain in the phased delivery plan.

###### Restrictions

R7 retrospective permission clean-up is NOT approved.

Do not change existing workspace permissions or ownership, enable technical ownership enforcement, apply database migrations, change Azure replica settings, push, merge or modify production without separate approval.

Retain all existing security release blockers.

Update the development log, feature register, delivery report and UAT acceptance checklist.

---

### Part 7 — Governance Reports: Workspace Governance and Guest User Governance (received 23 December 2026)

> **Status (23 December 2026): requirements agreed; design mock-ups awaiting approval; not implemented.**
> Nothing here may be implemented before the product owner approves the mock-ups. No new enforcement
> rule, Microsoft Graph permission or database migration is to be made without separate approval. The
> stable demonstration release must be preserved.
>
> Findings, reusable parts, gaps and phases: `docs/reports/governance-reports-proposal.md`.

#### 1. Consolidated requirements

1. **Location.** One **Reports** menu under Administration, with two tabs: **Workspace Governance**
   and **Guest User Governance**.
2. **Permissions.** Separate report permissions, one per report, initially held only by Service
   Administrators. Enforced by the API, not only by the page.
3. **Fields.** All previously agreed reporting fields, including:
   - workspace ownership;
   - renewal history;
   - lock status;
   - access information;
   - classification;
   - storage;
   - policy violations;
   - guest sponsorship;
   - invitation status;
   - workspace access details.
4. **Non-RENORYS Entra guests** are included, for reporting only. The report must not imply that
   RENORYS knows all of their SharePoint access or their sponsors:
   - sponsors are shown only as recorded in Entra;
   - workspace access is limited to workspaces RENORYS has scanned, and says so;
   - no actions are offered for them.
5. **Last successful guest sign-in** is required, with:
   - the time since the last sign-in;
   - a configurable inactivity threshold, 120 days by default.

   The Microsoft permission and licensing requirements must be confirmed before consent is requested
   (§3). Missing sign-in data must never be read as inactivity: it is shown as *No sign-in data* and
   counted separately.
6. **Refresh.** Overnight, 02:00 UK time by default and configurable. A controlled manual refresh is
   allowed: rate-limited, incremental and audited.
7. **Performance.**
   - Database-backed reporting with incremental processing and server-side paging.
   - The agreed target of p95 under 500 ms for paged queries.
   - Validated with representative datasets of at least 15,000 workspaces, with scalability to
     30,000 assessed.
8. **No unnecessary recrawls.** The whole tenant is not re-read without need. Locked workspaces keep
   their last-known data, and the report clearly shows its refresh status.
9. **Table features.** Configurable columns, search, filters, sorting, and both CSV and Excel export.
10. **History.** 12 months of aggregated daily governance counts are kept for trends. Complete
    records are not duplicated.
11. **Mock-ups.** Clickable mock-ups of both reports, with their drill-down panels, go to the product
    owner for review.
12. **Reuse.** Existing functionality and database information are reused wherever possible.

#### 2. Visual dashboards (same date)

- **Donut charts:**
  - classification distribution;
  - RENORYS-governed versus Entra-only guests.
- **Bar charts:**
  - governance issues;
  - renewal status;
  - guest inactivity.
- **Trend charts** from the retained nightly aggregated statistics.
- **Clickable tiles and segments.** Selecting a summary tile or chart segment filters the detailed
  report underneath.
- **Clear labelling:** counts, percentages, legends and the last refresh time.
- **Look:** RENORYS branding in both themes; clean, professional and suitable for enterprise
  customers.
- **One dataset.** Every chart uses the same pre-computed, database-backed reporting dataset. No
  Microsoft Graph call is made when a report is opened or used.

#### 3. Microsoft requirements for last sign-in (confirmed 23 December 2026 from Microsoft Learn)

- **Property:** `signInActivity.lastSuccessfulSignInDateTime` on `GET /v1.0/users`.
- **Permissions:** application permissions `AuditLog.Read.All` and `User.Read.All`.
  - `User.Read.All` is already granted. `AuditLog.Read.All` is **not granted** and needs approval and
    administrator consent.
- **Licence:** Microsoft Entra ID P1 or P2. CloudAventa has E5, which includes P2; each customer
  tenant must be checked.
- **History:** recorded from 1 December 2023, with no backfill.
  - Empty when the account never signed in, or last signed in before that date. Shown as *No sign-in
    data*, never as inactive.
  - It may lag by up to 24 hours.
- **Paging:** with `signInActivity` selected, a page holds at most 500 users (999 otherwise).
  - Whether it can be selected on `/users/delta` is not confirmed: test before relying on it.
  - Otherwise read sign-in activity in one paged pass a night.
- **Guest sign-ins:** whether a guest's sign-ins to this tenant populate the property must be
  verified in the tenant before release.
- **Mock-ups:** `https://claude.ai/artifact/UxoatJMHgYzwXBoSEyPJDL` (illustrative data).

#### Part 7 addendum A — Refinements and sign-in validation (received 23 December 2026)

**Requirements added:**

1. **Schedule.** The overnight refresh time is configurable per tenant, with 02:00 UK as the default.
2. **One refresh at a time.** Refresh jobs never run concurrently: a scheduled or manual refresh does
   not start while another is running for the tenant. The manual refresh limit applies **per tenant**,
   shared by all administrators.
3. **Locked workspaces** display the date and time of their **last successful refresh**.
4. **Entra-only guests** are strictly for reporting: no renewals, reminders, tasks, escalations or
   actions.
5. **Export** supports both the **filtered results** and the **complete report**, in CSV and Excel.
6. **History.** 12 months of aggregated historical statistics are kept, including **counts and
   compliance percentages**.
7. **Data source.** All reporting uses information held in the RENORYS database, never live Microsoft
   Graph queries. Graph is read only by the refresh job.
8. **Without sign-in data.** The Guest User Governance Report remains functional if the customer
   doesn't grant `AuditLog.Read.All` or has no Entra ID P1/P2 licence:
   - sign-in figures are shown as *not available*;
   - nothing is counted as inactive;
   - everything else works.
9. **Validate before finalising.** Guest sign-in data accuracy, successful sign-in timestamps and
   delta query support are checked before the refresh architecture is finalised.
10. **No additional permissions and no implementation** until the final mock-ups are approved. All
    development and testing is restricted to CloudAventa UAT. No production changes.

**Validation (23 December 2026, CloudAventa tenant, read-only, the operator's delegated Graph
access; no application permission added or changed):**

| Check | Result |
|---|---|
| `GET /v1.0/users?$filter=userType eq 'Guest'&$select=…,signInActivity` | Works. 4 guests:<br>– 2 accepted, with `lastSuccessfulSignInDateTime`;<br>– 2 pending acceptance, with no `signInActivity` at all.<br>So *no data* is returned as an absent value and must be shown as *No sign-in data*. |
| Successful versus attempted sign-ins | `lastSuccessfulSignInDateTime` matches or is later than the interactive time. In one case it equals the non-interactive time, 6 s after the interactive one, so it covers non-interactive sign-ins too. |
| Accuracy against the sign-in logs | Both guests last signed in more than 30 days ago, beyond the logs' retention. No successful sign-in newer than the property exists in the logs, so the property isn't stale. **An exact timestamp match needs a fresh guest sign-in, to be repeated in UAT before release.** |
| `signInActivity` on `/users/delta` (v1.0 and beta) | **Not supported.** HTTP 400: "$select is not supported for … signInActivity". |
| `/users/delta` without `signInActivity` | Works, including the guest fields `externalUserState`, `accountEnabled` and `createdDateTime`. |
| `$filter=signInActivity/lastSuccessfulSignInDateTime ge <time>` | **Works on its own**, returning only users who signed in since that time. Combined with `userType eq 'Guest'`: "Filter not supported". |

**Refresh architecture that follows (proposed):**

- **Identity changes:** `/users/delta` (`User.Read.All`, already held), storing the delta link.
- **Sign-ins:** one call a night, `GET /users?$filter=signInActivity/lastSuccessfulSignInDateTime ge
  <last successful run − 24 h>&$select=id,userType,signInActivity`, at most 500 per page. It returns
  only people who signed in since the last run; guests are matched against the database. A full
  sign-in pass runs only on the first run, or after the permission is first granted.
- **Without `AuditLog.Read.All` or the licence:** the sign-in step is skipped and recorded as *not
  available*, and the rest of the refresh runs.
- **Workspaces:** RENORYS records, plus the daily usage report. Sites locked to *NoAccess* are not
  read, and their last successful refresh time is kept.

### Part 7, addendum B — architecture approved; Phase 1 migration approved in principle (23 December 2026)

**Approved:** the reporting architecture and refresh approach, subject to final visual approval of
the mock-ups. Phase 1 database migration is approved in principle, subject to confirmation of
migration safety, rollback compatibility, tenant isolation and performance (see
`docs/reports/governance-reports-migration-safety.md`).

**Requirements added:**

1. **Nothing previously agreed is dropped.** All Workspace and Guest User Governance Report fields,
   interactive charts, filters, exports and drill-down are retained.
2. **Incremental sign-in refresh loses nothing:**
   - **delayed updates:** each run re-reads 48 hours before the last watermark, and a stored
     sign-in time only ever moves forward;
   - **failed refreshes:** the watermark and delta link advance only after a run completes; a failed
     run is recorded as *partial* and the dashboard keeps showing the last complete data;
   - **retries:** HTTP 429 and 5xx are retried, honouring `Retry-After`, with backoff;
   - **pagination:** every `@odata.nextLink` is followed, and the position is saved so a resumed run
     carries on from the same page;
   - an expired delta token (HTTP 410) triggers a full identity pass.
3. **Guest states kept apart:**
   - *Pending invitation*: not yet accepted, never counted as inactive;
   - *Sign-in data not available*: no permission or licence, never counted as inactive;
   - *No sign-in recorded*: accepted, but Entra holds no sign-in (Entra keeps them from December
     2023), never counted as inactive;
   - *Inactive*: a recorded last successful sign-in older than the threshold;
   - *Active*: a recorded sign-in within the threshold.
   Missing data is never classified as inactivity.
4. **One dataset, one set of filters.** Every tile, chart, trend, table and filtered export is
   computed from the same reporting tables, and the report filters (workspace: division and type;
   guest: source and account) apply to all of them. The complete export ignores filters and says so.
5. **Refresh is off by default** for every tenant until configuration and testing are complete.
6. **`AuditLog.Read.All` is not requested or granted.** It will be approved separately after its
   implications for the shared UAT and production app registration have been reviewed. Until then
   sign-in figures show as *not available*.
7. **The demonstration release and all operational functionality are preserved.**
8. **Deployment:** reporting changes go to CloudAventa UAT only, and only after the migration is
   approved. Production remains untouched.

### Part 8 — Requirements received and delivered 24–26 December 2026 (CloudAventa UAT only)

Recorded on 26 December 2026, before Information Barrier Phase 1. Everything here is on branch
`feature/governance-reports` and deployed to CloudAventa UAT only. **Production is untouched.**
"Signed-in UAT: pending" means it has been validated by automated local tests only. Readiness
waits for the product owner's signed-in UAT run (see `docs/UAT-OUTSTANDING-TEST-REGISTER.md`).
The detail of each item is in `docs/development-log.md` (Decisions, same date).

#### 1. Governance Reports (Part 7) — delivered
- Phases 1–4: the report store, sources and refresh, and the report API (Service
  Administrators only). Workspace Governance dashboard and Guest User Governance dashboard.
  Migrations 0026–0028 applied to UAT after approval.
- Instant report rows after RENORYS changes. A full refresh never replaces a newer instant update.
  Report and Microsoft 365 times are shown apart.
- Owner and sponsor validity reported per person.
- The overnight refresh stays **off**. `AuditLog.Read.All` is **not** requested; sign-in figures
  show as *not available*.

#### 2. Session stability and access (24 December)
- Identity isolation per browser window, enforced by the API. Place kept across sign-in.
  Duplicate archive jobs refused. *View archived files*. "Simulated" labels in Demonstration Mode.
- Background sign-in renewal no longer reloads the app at an old approval link.
- Role-based access correction: AI & Platform for Service Administrators only. Access Governance
  scoped by Workspaces Administrator scope.
- Certifications: Classification column, filter and sorting. "Awaiting first certification"
  instead of "Certified" for workspaces never certified.

#### 3. Certification Demo Controls (UAT only)
- Administration → Settings, Service Administrators only. Move up to 25 workspaces' next
  certification date (Upcoming, Due, Overdue or a specific date), run the existing renewal pass
  for them alone, and restore the dates.
- An optional real SharePoint NoAccess lock, only for workspaces this UAT created. It is unlocked
  on certification or restore. No global enforcement switch is changed.

#### 4. Workspace locking, Business Owner remediation, Service Desk, classification change
- Several lock reasons at once. Unlock by Service Administrators only, with a ticket reference and
  justification. A temporary unlock (3 days by default, at most 14) while a renewal or owner
  reason is outstanding. External SharePoint locks and unlocks are reconciled.
- An invalid or missing Business Owner raises POL-003 and opens a 7-day remediation, with a
  reminder and an expiry notice.
- Service Desk instructions (Settings → Workspace locking) are shown on the renewal page and in
  emails.
- 16 new email templates. Every template keeps the common branded layout and the footer
  "Create. Govern. Protect.".
- Classification change through governed approval. Sensitivity label and name suffix applied and
  read back. The certification date is recalculated, never restarted. **A classification change
  never changes sharing.**

#### 5. Scheduled lifecycle job (approved)
- `caj-renorys-uat-lifecycle` runs every 30 minutes in UAT.
- One pass at a time, with no queueing. Decisions are re-checked under the workspace lock at the
  point of action. No duplicate notifications.
- Run audit in Settings. A failed step is reported to Service Administrators.

#### 6. External sharing only through External Collaboration (EXT)
- Every type except External Collaboration allows `Disabled` sharing only, in the type definitions
  and in backend validation.
- A guest is given access only on an EXT workspace. No existing workspace's sharing is changed.

#### 7. Find & Request Access: Requested for
- **Myself** (the default), **Another internal user**, or **Existing guest user** (EXT only). All
  three use the existing approval routing, and the recipient never decides their own request.
- The requester must be internal and hold a RENORYS licence.
- **The recipient needs no RENORYS licence** (25 Dec). Microsoft 365 workspace access is
  independent of RENORYS and is granted subject to the site owners' approval. No licence is
  allocated; the recipient needs one only to use RENORYS itself.
- The dedicated guest picker offers existing Entra guests only.

#### 8. Workspace access and guest access
- The workspace's direct add control offers internal users and groups only. Guests are added
  under Guest access.
- **Guest access domains** (Settings, Service Administrators): either *Use Microsoft 365 tenant
  policies* (no RENORYS domain restriction) or *Restrict to approved domains*. The default is set
  per deployment by `GUEST_DOMAIN_POLICY_DEFAULT`; **UAT uses tenant policies**, while other
  deployments keep approved domains. No Microsoft 365, Conditional Access or sharing setting is
  changed.
- A guest's sign-in name (`…#EXT#@…`) is URL-encoded in the directory lookup. Before this fix an
  existing guest was reported as not in the directory.
- **A Business Owner adds an existing guest straight away, without approval** (product owner
  decision, 25 Dec). Every guest rule still applies, and is checked again as the guest is added:
  existing Entra guest only, EXT only, POL-001, the domain setting, an end date of at most 365
  days, and the sponsor. A guest asked for through Find & Request Access by someone who isn't an
  owner still needs the owners' approval.

#### 9. Information barriers — feasibility review only
- `docs/reviews/information-barriers-feasibility-2026-12-26.md`. No code yet. Phase 1 waits for
  the decisions listed there and the product owner's go-ahead.

#### Restrictions carried forward
- CloudAventa UAT only; no Production change or deployment; no merge into `master`.
- No new Graph permission. `AuditLog.Read.All` is not requested.
- No Microsoft 365 tenant policy, Conditional Access or sharing-setting change.
- Guest auto-disable and deletion stay off. The overnight report refresh stays off.
- The live Archive & Restore and its Syntex billing linkage are preserved.

### Part 9 — Information barriers, workspace creation restrictions and initial governance approval (agreed 26 December 2026)

Branch `feature/information-barriers`, CloudAventa UAT only. **Production is untouched.** The three
configurations are independent of each other. The existing approval, classification and sharing
rules are retained.

#### 1. Information barrier configuration (Settings → Information barriers)
- **Segments:** an Entra security group (static or dynamic) and the workspace divisions that belong
  to it. A segment may have no division.
- **RBN division (added 26 Dec):** RBN is now a division in the division configuration, with naming
  prefix `RBN`, so RBN workspaces can be created and the RBN segment mapped to them.
- **Barriers:** two-way, between two segments, all configured (nothing hard-coded).
- **UAT configuration (saved 26 Dec):**
  - segments GA Bankers = `RENORYS-TEST-IB-GA-Bankers` (division GA), FA = `RENORYS-TEST-IB-FA`
    (division FA), RBN = `RENORYS-TEST-IB-RBN` (division RBN);
  - barriers GA Bankers ↔ FA and GA Bankers ↔ RBN, both restricted both ways;
  - no barrier between FA and RBN. Everyone else follows normal access and approval policies.
  - Creation restrictions and initial approvals are configured separately and were left unchanged.
- **Panel layout (UI only, 26 Dec):** three sections in this order:
  1. **Information Barrier Segments**: aligned columns Segment Name, Entra Security Group and
     Associated Divisions. Divisions are chosen from a multi-select dropdown and shown as blue badges.
  2. **Information Barrier Rules**: segment ↔ segment, each rule restricted in both directions.
  3. **Effective Information Barrier Matrix**.

  The layout changed only the presentation. Mappings, stored data and enforcement are unchanged.
- **Effective Information Barrier Matrix:** a read-only table on the Information barriers panel (both themes):
  - rows are the configured segments plus *Other users*; columns are the divisions mapped to a
    segment plus *Other divisions*;
  - cells show **Allowed** (green badge on light green) or **Blocked** (red badge on light red),
    with the note "Allowed means subject to normal access and approval policies.";
  - it is drawn from the saved configuration and redrawn after each save. It configures nothing,
    and GA, FA and RBN are not hard-coded. It uses the same rule as enforcement: a member of a
    segment is blocked on the divisions of every segment barred from it.
- **People:** checked live with transitive membership, so nested and dynamic groups count.
- **Evaluated with the workspace template access restrictions** (section 2): each is checked separately,
  and a refusal names every one that applies.
- **Groups:** a group's effective users, nested groups included, are compared with the barred
  groups' effective users. One barred member refuses the whole group. A group too large to read in
  full is refused.
- **Live membership for every enforcement decision (cache correction, approved 26 Dec):**
  - Both the restricted groups (barrier segments and template access rules) and the security group
    being added are read live from Microsoft Entra, nested membership included. Graph
    `transitiveMembers` is read across every page, immediately before the change is made.
  - Nothing is kept between decisions. The earlier 10-minute cache of a barred group's members is
    removed: someone added to a barred group was otherwise allowed through inside another group for
    up to 10 minutes.
  - Within one decision, each group is read once, so the barrier and the template restriction
    share a read of GA Bankers.
  - A person is checked live with `checkMemberGroups` (transitive), as before.
  - Any membership that can't be verified in full refuses the change. That covers a failed read,
    throttling that persists after the Graph client's retries (three, honouring `Retry-After`, up to
    30 s each), and a group over 50,000 users.
  - Non-enforcement views don't read barrier membership. The matrix is drawn from the saved
    configuration, so no cache was needed there. The 30-second group display cache used for
    showing group members is unchanged and plays no part in these decisions.
  - **Performance:** a page holds up to 999 users, read one after another: 2 pages for 1,000
    members, 6 for 5,000 and 11 for 10,000. Local processing is under 0.2 s at 10,000 (measured).
    Time is dominated by Graph: at an assumed 0.4 s a page (not measured here; the CloudAventa test
    groups hold 2–3 people), about 0.8 s, 2.6 s and 4.7 s for the group being added. Each restricted
    group that applies to the workspace adds its own pages (small groups: one page). Throttled pages
    are retried; persistent throttling refuses.
  - **Microsoft Entra propagation limits (remaining):**
    - Graph is eventually consistent. A membership change made moments before a decision may not
      yet be visible (usually seconds, occasionally longer).
    - Dynamic group membership is evaluated by Entra in the background and can take minutes, or
      longer in large tenants.
    - Groups synchronised from on-premises Active Directory change only when Entra Connect runs
      (every 30 minutes by default).
    - RENORYS checks at the moment access is given. A person who joins a barred group afterwards,
      while a group of theirs already has access, isn't detected until Phase 2 detection, and
      changes made directly in Microsoft 365 aren't seen.
- **Applies to:**
  - direct permission changes;
  - workspace group membership changes;
  - access requests, when raised and again before provisioning;
  - Business Owner nominations and changes;
  - guest additions;
  - workspace creation's nominated owners.
- **Failure handling:** if Microsoft Entra can't be read while a barrier could apply, the change is
  refused, never assumed allowed. Refusals are audited.
- **Limits:**
  - RENORYS can't stop changes made directly in Microsoft 365. Purview Information Barriers would be
    needed for that, configured separately and with separate approval.
  - Ongoing detection of breaches made outside RENORYS is Phase 2.

#### 2. Workspace creation and access restrictions (Settings → Workspace creation and access restrictions)
- **Rules:** each rule names an Entra security group and two lists of workspace types:
  - **Can't create:** types its members may not create;
  - **Can't access:** types its members may not be given access to, or Business Owner responsibility
    for, *whatever the division*.

  Nothing is hard-coded. In the Settings panel, both lists are multi-select dropdowns shown as blue badges.
- **UAT setting:** RENORYS-TEST-IB-GA-Bankers can't create and can't access External Collaboration.
  The access part was added on 26 Dec, extending the earlier creation-only rule.
- **Creation:** checked live when a request is submitted, refused with the reason and audited. The create
  conversation leaves out the restricted types for that person.
- **Access** (`access_policy_service`): evaluated *independently* of the information barriers (division)
  and enforced on:
  - direct user additions;
  - security group assignments, where a group is refused if it is a restricted group or holds a
    restricted member through nesting;
  - access requests, when raised and again just before provisioning;
  - Business Owner and guest changes, when raised and again when applied;
  - workspace creation's nominated owners, at submission and again just before provisioning.
- **Combined refusal:** when both restrictions apply, for example a GA Banker on an RBN or FA External
  Collaboration workspace, one message names both:

  > **Access blocked — Governance policy violation**
  > User (or Group): … · Workspace: …
  > The following restrictions apply:
  > • Information Barrier: …
  > • Workspace template restriction: … members are restricted from accessing External Collaboration workspaces.
  > Access cannot be granted. (For owners: Business Owner responsibility cannot be given.)

  Both themes lay it out as above. The audit action names the restrictions that applied.
- **Failure handling:** if Microsoft Entra can't be read, the change is refused, never assumed allowed.
- **Existing access** is not changed automatically. A review on 26 Dec found no conflicting access in UAT
  (see the development log).

#### 3. Initial governance approval (Settings → Initial governance approval)
- **Rules:** a division prefix, a workspace template, or both, and the Entra group whose members
  decide. Examples: WM requests are approved first by the designated WM group; External
  Collaboration requests may need one too, where configured.
- **Order:** initial approval first, then the existing sequential Primary and Secondary Business
  Owner approvals, then any governance approval by template (unchanged).
- **Who decides:** any member of the group (transitive membership), never the requester or a
  nominated Business Owner. Override by a Service Administrator is unchanged.
- **Scope:** requests submitted after the change; a request already waiting keeps its stages.

#### Storage and permissions
- The records store (`governance-config`) holds all three configurations, so no database migration
  is needed.
- No new Graph permission: `GroupMember.Read.All`, `Group.ReadWrite.All` and `User.Read.All` are
  already held.

### Part 10 — One Workspace Renewal & Recertification process (approved 26 December 2026)

Approved after the review `docs/reviews/renewal-vs-certification-2026-12-26.md`. CloudAventa UAT only.
It replaces the separate certification sign-off. Nothing else changes: lifecycle policies,
certification intervals, classification changes, owner remediation, locking, temporary unlocking
and the Service Desk instructions stay as they are.

#### 1. One process
- **Review & Renew** (the workspace renewal page) is the only place a workspace is certified.
  Completing it signs off the access review and sets the next due date by the classification's
  period, as before.
- The standalone sign-off is removed. The certification sign-off loophole is closed in the API:
  `POST /governance/access-reviews/{id}` refuses "No changes needed" and "Access removed"; only
  the renewal may give them.
- There is no separate **Changes requested** outcome. Outstanding governance issues are resolved
  within the renewal. Completion is refused while any remain: an invalid owner, too few owners,
  an invalid person not removed, a permission-scan block, or Microsoft 365 unreadable. Until then
  the renewal stays outstanding, the due date isn't moved and the workspace isn't marked as
  certified.
  - A review recorded as Changes requested before this change still reads as *Remediation
    outstanding*, until the renewal is completed.
  - A classification change asked for during the renewal works as before: it is raised as a
    governed request, and the renewal completes.

#### 2. Certifications page (governance oversight)
- Kept, both themes: states, due dates, intervals, history and filters, as before.
- Its action is **Review & Renew**, which opens the full renewal. The page signs off nothing.
- My Tasks → Access Reviews: **Sign off** becomes **Review & Renew**, which opens the same page.
  Earlier reviews are still listed.

#### 3. No manual escalation; overdue renewals, locking and temporary unlocking (clarified 26 December 2026)
- **Removed (product owner, 26 Dec):** the manual Escalate action on the renewal page, its API route,
  the "Escalated" review outcome, and a governance administrator's ability to complete a renewal on
  the Business Owners' behalf.
  - The manual escalation was never a product-owner requirement. It came from the first build of
    the Access Reviews dialog (7 Oct 2026) and was moved onto the renewal page in error.
  - The standalone `POST /governance/access-reviews/{id}` route is removed with it, as it had no
    remaining use.
  - Business Owners (and named reviewers) always complete the renewal and recertification.
    Administrators have oversight only.
  - Reviews recorded earlier as "Changes requested" or "Escalated" (none in UAT) still read as
    *Remediation outstanding* until the Business Owners complete the renewal.
- **Retained as configured by the lifecycle policy:**
  - automatic escalation of an overdue renewal at the deadline (escalation contacts notified);
  - reminders and notifications;
  - locking where the classification's action is "lock".
- **Temporary unlocking:**
  - a Service Administrator may temporarily unlock a locked workspace against a Service Desk
    ticket, with an audited justification;
  - all existing permissions stay unchanged, and normal authorised access returns for the
    configured temporary period;
  - temporary access isn't restricted to Business Owners;
  - Business Owners remain responsible for completing the renewal;
  - completed in time, the workspace stays unlocked, provided no other lock reason exists;
  - not completed within the period, it is locked again automatically.
- **Unchanged:** the existing audited administrative overrides for Business Owner remediation
  (Workspace oversight).

#### 4. Emails
- **Certification due** and **Certification overdue** are retired: the scheduled reminder that
  sent them (tenant sync) is removed, and they no longer appear in the email template editor.
- The renewal templates keep their kinds, customised content and branding. They are shown as
  *Workspace renewal & recertification due / overdue / overdue: escalation*.
- Any customisation saved for the retired templates is kept, unused. Earlier notifications of
  those kinds still open Certifications.

#### 5. Data
- No migration. The review records, dates and lifecycle policy are unchanged.
