# RENORYS — RenSpace V1
## Complete Functional, Architectural, Branding and UI Implementation Specification

> **Provenance.** Supplied by the owner on 2026-12-07 and saved as received.
> **The text was cut off in transit part-way through section 14** (it ends at
> "Maintain existing escalation, notification"). Nothing after that point was
> received: the rest of section 14 and any later sections (for example Guest
> Access, testing, deployment or acceptance requirements) are **not** in this
> file. See the note at the end.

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
