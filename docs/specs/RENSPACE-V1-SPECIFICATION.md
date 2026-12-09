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
