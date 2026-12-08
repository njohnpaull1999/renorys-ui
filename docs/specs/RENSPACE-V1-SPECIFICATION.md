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
