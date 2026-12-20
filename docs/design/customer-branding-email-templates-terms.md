# Customer Branding, Email Templates and Terms of Use: proposed design

Status: **UI designs approved (20 Dec 2026); business rules and implementation sequencing not yet
approved.** Nothing in this document is built yet.
Raised: 20 Dec 2026 (UAT decisions, section 5). Revised 20 Dec 2026 with the product owner's
Terms of Use decisions (two templates, HTML formatting, retention to be clarified).

UI designs, approved by the product owner on 20 Dec 2026 (illustrative, not built): the canvas "RENORYS branding, email templates and
Terms of Use: UI designs" (see section 10).

## 1. Goals and boundaries

Three Administration capabilities, configured by an authorised **Service Administrator** for one
customer tenant:

1. **Customer Branding**: company name, logo, email header and footer.
2. **Email Templates**: per-notification subject and body, with dynamic fields, preview, test send
   and "restore default".
3. **Terms of Use**: two configurable, versioned templates, both with HTML formatting and
   hyperlinks:
   - **Workspace Terms of Use**, accepted by a nominated Business Owner in their own approval stage;
   - **Guest User Terms of Use**, covering the Guest Sponsor's responsibilities throughout the
     guest's lifecycle, accepted by the sponsor.

   Each acceptance is recorded. How long acceptance records are kept is still to be decided
   (section 5.4).

Out of scope until separately approved:
- No new mandatory acceptance or re-acceptance rule beyond what the product owner approves. Terms
  apply only once a Service Administrator has published that template.
- No separate terms by workspace classification or workspace template. Classification-specific
  requirements and company policies are covered by hyperlinks to the customer's intranet.
- No terms for external collaboration, access requests or AI usage.
- Email is not switched on by this work (see the UAT email findings in the development log).

## 2. Who can do what

| Action | Who |
|---|---|
| Edit branding, email templates, terms; publish terms; send a test email | Service Administrator (platform administrator or `platform.services.manage`) |
| View published terms, accept them in an approval | Workspace Terms: the nominated Business Owner whose approval stage it is. Guest User Terms: the Guest Sponsor (section 5.3) |
| View acceptance records | Service Administrators (All Requests detail, audit log); the person who accepted sees their own acceptance on the request |
| Workspaces Administrator, Workspace Approver | No access to these settings |

Every change is audited: who, when, what changed, and a reason for publishing terms.

## 3. Tenant isolation

- Each customer runs its own RENORYS deployment and records store, so branding, templates, terms
  and acceptances are already separate per customer.
- Every record also carries the customer's Entra tenant ID. The service refuses to read or write a
  record whose tenant ID differs from the deployment's. This protects against a shared store
  later, without changing today's deployment model.
- The records store is used; **no database migration** is needed.

## 4. Customer Branding

### 4.1 Settings (record `branding`, one per tenant)

| Field | Notes |
|---|---|
| Company name | Plain text, at most 100 characters. Used in emails and the terms card. |
| Logo | PNG or JPEG, at most 256 KB and 600×200 px, stored in the record. **SVG is refused** (it can carry script). Rendered with an `alt` of the company name. |
| Brand colour | One hex colour for the email header bar and buttons, checked for contrast against white text (WCAG AA). |
| Email header text | Optional, one line. |
| Email footer text | Plain text, at most 500 characters, for example the company's legal footer. |
| Support contact | Optional email or URL shown in the footer. |

### 4.2 Defaults

- With nothing configured, emails use the RENORYS default: RENORYS wordmark, neutral colour, and
  the footer "Sent by RENORYS on behalf of {company}". The company name comes from
  `RENORYS_CUSTOMER_NAME`.
- This **replaces the outdated "Sent by Polaris Workspace Governance."** footer, hard-coded today in
  `app/providers/mail.py`.

### 4.3 Where it shows

- Every notification email (header, footer).
- The Terms of Use acceptance card (logo and company name).
- The in-app interface is unchanged in this phase.

## 5. Terms of Use and Compliance Acknowledgements

### 5.1 What the reader sees

**Business Owner (Workspace Terms of Use).** In the approval card, as in the reviewed mock-up:
- Title: "Business Owner Responsibilities".
- The workspace name and its classification.
- The responsibilities text.
- "Terms of Use · Version n".
- A required checkbox: "I have read and understood the Terms of Use and accept my responsibilities
  as a Business Owner".
- **Accept & Approve**, which stays disabled until the box is ticked, and **Reject**.

The customer's logo and company name head the card, and the branding footer closes it. The same
card serves the Primary and the Secondary, each in their own turn of the sequential approval.

**Guest Sponsor (Guest User Terms of Use).** The same card with:
- Title: "Guest Sponsor Responsibilities".
- The guest, the workspace and its classification.
- The checkbox: "I have read and understood the Terms of Use and accept my responsibilities as a
  Guest Sponsor".

### 5.2 The two templates (record `terms`, one per template)

| Field | Notes |
|---|---|
| Template | `workspace` (Workspace Terms of Use) or `guest` (Guest User Terms of Use). A closed list of two; no other templates can be created. |
| Title | Shown to the reader, for example "Business Owner Responsibilities" or "Guest Sponsor Responsibilities". |
| Versions | Each has a number, status (Draft, Published, Retired), body, created/published by and when, and a SHA-256 hash of the published text. |

- **No scoping.** Neither template varies by workspace classification or workspace template.
  Classification-specific requirements and company policies are linked from the text to the
  customer's intranet.
- **Body: HTML with formatting and hyperlinks.** The editor offers text styles (paragraph, heading,
  subheading), bold, italic, underline, bulleted and numbered lists, and insert or remove a link.
  - The body is stored as HTML and **sanitised on the server**, on save and again when shown, with an
    allow-list: `p`, `br`, `h2`, `h3`, `strong`, `b`, `em`, `i`, `u`, `ul`, `ol`, `li`, `a`.
  - Links keep only `href`, and only `https:` or `mailto:` addresses. Every link opens in a new tab
    with `rel="noopener noreferrer"`.
  - Everything else (scripts, styles, event attributes, images, frames, embedded content) is
    removed, so no script can be stored or run.
- **Content of the Guest User Terms.** They cover the sponsor's responsibilities throughout the
  guest's lifecycle: when sponsoring, while the guest has access, **before renewing the guest
  (reviewing the requirements that apply at that time)**, and when the sponsor's role changes. The
  wording is the customer's; the design shows sample text.
- **Placeholders.** The body may use `{{workspace.name}}`, `{{workspace.classification}}`,
  `{{company.name}}`, `{{role}}` and, in the Guest User Terms, `{{guest.name}}`.
- **Publishing.** A published version is never edited. Changing the text creates a new draft, and
  publishing it (with a reason) makes it the current version from that moment. The previous version
  is retired but kept.
- **Preview.** Shows the card exactly as the reader will see it, with sample values.

### 5.3 Where acceptance is required

**Workspace Terms of Use:** only in a **nominee stage** of:
- workspace creation (Primary and Secondary Business Owner);
- Business Owner addition and replacement, including a sole owner's replacement with its
  Secondary.

In those stages:
- **When it applies.** Only if the template has a published version *at the moment of the
  decision*. Otherwise approval is exactly as today.
- **Approving.** The approve request carries `{termsId, version, hash}`. The server checks it is the
  current applicable version. If the terms changed while the card was open, the server refuses and
  asks the nominee to read the new version.
- **Rejecting** needs no acceptance.
- **Requester as nominee.** A requester who is a nominee accepts in their own stage like anyone
  else.
- **Override.** An override records **no acceptance**: nobody accepted. The administrators' view
  shows "Terms not accepted: approved by override". Whether to allow this is a decision for you
  (section 9).

**Guest User Terms of Use (proposed, to confirm in section 9):** in the Guest Sponsor's approval
stage of a guest request and of a sponsor change, with the same rules (applies only once published,
rejecting needs no acceptance, the server checks the version). Showing the terms again when a
sponsor renews a guest would be a new rule, so it is **not** included unless you approve it.

### 5.4 Acceptance record (record `terms-acceptance`, append-only)

| Field | |
|---|---|
| Person | UPN, Entra object ID and display name, from the signed-in token, never from the request body |
| Role | Primary, Secondary or Additional Business Owner, or Guest Sponsor |
| Workspace and request | Workspace ID and name (or the proposed name for a new workspace), the guest for Guest User Terms, request ID |
| Terms | Template (`workspace` or `guest`), version number, hash of the accepted text |
| When | UTC date and time |
| Context | The approval stage label; tenant ID |

- Acceptances are never edited.
- **Retention is to be clarified.** How long acceptance records are kept will be decided later;
  this design does not assume permanent retention. Until then no deletion job is built, and the
  retention period will be added as a setting once decided.
- Publishing a new version does not touch earlier acceptances. **No re-acceptance is required**
  (no rule is added).
- Each acceptance is also written to the audit log: "accepted Terms of Use v3 as Secondary Business
  Owner".
- It shows in the request's details and in All Requests.

### 5.5 Administration UI

Administration → **Terms of Use**:
- two tabs, **Workspace Terms of Use** and **Guest User Terms of Use**, each with its title, the
  HTML editor, current version and status;
- edit draft, insert link, preview as reader, publish (with a reason) and retire;
- version history, and a read-only view of any version;
- an "Acceptances" tab, filterable by template, workspace, person and version, with CSV export for
  audit.

### 5.6 Extensibility

- The templates are a closed list of two in code. Adding another (for example external
  collaboration or AI usage) would need your approval and a small code change, but no data model
  change: the same `terms.applicable()` / `terms.accept()` calls serve every template.

## 6. Email Templates

### 6.1 Model (record `email-template`, one per notification kind that is overridden)

- **Every applicable template is available by default** (product owner, 20 Dec 2026). Each
  notification kind in the families below is listed with its RENORYS default, which is used until
  a Service Administrator selects that template and customises it. Templates are customised one at
  a time; the others keep their defaults.
- **Defaults stay in code.** No record means the RENORYS default. "Restore default" deletes the
  override, and the deletion is audited.
- **Fields.** An override holds the subject and body (formatted text stored as sanitised HTML, with
  the same allow-list as the terms), plus
  updated by, updated at and a version.
- **Families covered:**
  - **Approvals:** workspace request awaiting, approved and rejected; ownership and access changes;
    guest requests; sponsor changes.
  - **Renewals:** workspace and guest renewal due and overdue.
  - **Certification:** due and overdue.
  - **Guest management:** guest request awaiting and decided; sponsor attention.
  - **Governance:** owner invalid, no valid owners, workspace locked.
- **Not customer-editable:** commercial notifications to the provider.

### 6.2 Dynamic fields

- Each notification kind declares the fields it supports, for example: `{{recipient.name}}`,
  `{{requester.name}}`, `{{workspace.name}}`, `{{workspace.classification}}`, `{{request.id}}`,
  `{{stage}}`, `{{waiting_for}}`, `{{due_date}}`, `{{link}}`, `{{company.name}}`.
- The editor offers only those fields. Saving is refused if a template uses an unknown field or
  leaves out `{{link}}` where the notification needs one.
- Values are HTML-escaped when rendered. Templates cannot run code: a simple field replacement, no
  template language.

### 6.3 Preview and test

- **Preview** renders the branded HTML and the plain-text version with sample values.
- **Send test email** sends only to the signed-in Service Administrator's own mailbox, from the
  configured sender, at most 5 per hour. It is audited. It is unavailable while email is off, and
  the page says why.

### 6.4 Rendering

- Every email is built as branding header, then the template body, then the branding footer.
- Each email has HTML and a plain-text alternative.
- The in-app bell keeps the short title and body. Only email uses the templates.

## 7. API (all under `/api/v1/administration/`, Service Administrators only)

| Area | Endpoints |
|---|---|
| Branding | `GET/PUT branding`; `PUT branding/logo` (upload); `DELETE branding/logo` |
| Email templates | `GET email-templates`; `GET/PUT/DELETE email-templates/{kind}`; `POST email-templates/{kind}/preview`; `POST email-templates/{kind}/test` |
| Terms | `GET terms` (both templates); `GET/PUT terms/{workspace\|guest}` (draft); `POST terms/{template}/publish`; `POST terms/{template}/retire`; `GET terms/{template}/versions/{n}`; `GET terms-acceptances` (+ CSV) |
| Approvals | `GET …/terms` on each nominee (and, if approved, sponsor) request, for the applicable terms; approve bodies gain an optional `terms` object, required only when terms apply |

## 8. Delivery plan (UAT first, each phase separately approved)

1. **Footer and branding:** branding settings, the branded email wrapper, and the replacement of the
   Polaris footer.
2. **Email templates:** templates, editor, preview and test send. The test send needs email
   enabled in UAT.
3. **Terms of Use:** the two templates with the HTML editor and versioning, the acceptance card in
   the Business Owner nominee stages and (once confirmed) the Guest Sponsor stages, acceptance
   records and audit. Retention is added once decided.

Each phase comes with backend tests, acceptance (E2E) tests, a development log entry and
documentation backlog items.

## 9. Decisions needed from the product owner

Decided on 20 Dec 2026: two templates only (Workspace, Guest User), HTML formatting with hyperlinks,
no scoping by classification or workspace template, Guest User Terms cover the sponsor's lifecycle
responsibilities, and acceptance retention to be clarified later.

Still open:

1. **Terms with an override:** may a Service Administrator's override complete a nominee stage
   whose terms were not accepted (recorded as "not accepted"), or must the override be refused while
   terms apply?
2. **Existing owners and sponsors:** when terms are first published, should existing Business
   Owners or Guest Sponsors be asked to accept? This design says **no**, since no new rule was
   approved.
3. **Logo and colour only:** are a logo, one brand colour, header text and footer text enough, or is
   a full colour theme needed?
4. **Where the Guest Sponsor accepts:** confirm the sponsor's approval stage of a guest request and
   of a sponsor change (section 5.3). Should the terms also be shown when a sponsor renews a guest?
   That would be a new acceptance rule.
5. **Retention of acceptance records:** to be clarified later.

## 10. UI designs

**Approved by the product owner on 20 Dec 2026 as the visual designs.** This approves the
screens only: the business rules in section 9 and the delivery sequence in section 8 are decided
separately. Illustrative designs on the canvas "RENORYS branding, email templates
and Terms of Use: UI designs" (a private Claude artifact owned by the product owner's account):

1. Customer Branding configuration (with contrast check and live preview).
2. Email Template editor (formatting toolbar, insert field, restore default, test send disabled
   while email is off).
3. Branded email preview (HTML and plain text).
4. Terms of Use editor with the two templates, HTML toolbar and insert-link dialog, versions and
   publish with a reason.
5. Terms of Use acceptance screens: Business Owner, and Guest Sponsor.

Sample company, people and text in the designs are placeholders.
