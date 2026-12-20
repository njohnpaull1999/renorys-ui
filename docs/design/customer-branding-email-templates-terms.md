# Customer Branding, Email Templates and Terms of Use: proposed design

Status: **proposed, for product owner review.** Nothing in this document is built yet.
Raised: 20 Dec 2026 (UAT decisions, section 5).

## 1. Goals and boundaries

Three Administration capabilities, configured by an authorised **Service Administrator** for one
customer tenant:

1. **Customer Branding**: company name, logo, email header and footer.
2. **Email Templates**: per-notification subject and body, with dynamic fields, preview, test send
   and "restore default".
3. **Terms of Use and Compliance Acknowledgements**: versioned terms that a nominated Business
   Owner accepts as part of their own approval stage, with a permanent acceptance record.

Out of scope until separately approved:
- No new mandatory acceptance or re-acceptance rule. Terms apply only where a Service
  Administrator has published them for a template and classification.
- No acceptance for Guest Sponsors, external collaboration, access requests or AI usage yet. The
  model supports them (section 5.6).
- Email is not switched on by this work (see the UAT email findings in the development log).

## 2. Who can do what

| Action | Who |
|---|---|
| Edit branding, email templates, terms; publish terms; send a test email | Service Administrator (platform administrator or `platform.services.manage`) |
| View published terms, accept them in an approval | The nominated Business Owner whose approval stage it is |
| View acceptance records | Service Administrators (All Requests detail, audit log); the Business Owner sees their own acceptance on the request |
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

### 5.1 What the nominee sees

In the approval card, as in the reviewed mock-up:
- Title: "Business Owner Responsibilities".
- The workspace name and its classification.
- The responsibilities text.
- "Terms of Use · Version n".
- A required checkbox: "I have read and understood the Terms of Use and accept my responsibilities
  as a Business Owner".
- **Accept & Approve**, which stays disabled until the box is ticked, and **Reject**.

The customer's logo and company name head the card. The same card serves the Primary and the
Secondary, each in their own turn of the sequential approval.

### 5.2 Terms documents (record `terms`)

| Field | Notes |
|---|---|
| Title | For example "Business Owner Responsibilities". |
| Audience | `business-owner` now. Reserved for later: `guest-sponsor`, `external-collaboration`, `access-request`, `ai-usage`. |
| Applies to | Workspace templates (types) and classifications (sensitivity labels); "all" allowed for each. |
| Versions | Each has a number, status (Draft, Published, Retired), body, created/published by and when, and a SHA-256 hash of the published text. |

- **Body.** Restricted Markdown: headings, paragraphs, bullet lists, bold, italic, links. Raw HTML
  is stripped, so no script can be stored.
- **Placeholders.** The body may use `{{workspace.name}}`, `{{workspace.classification}}`,
  `{{company.name}}` and `{{role}}`.
- **Publishing.** A published version is never edited. Changing the text creates a new draft, and
  publishing it makes it the current version for new approvals. The previous version is retired
  but kept.
- **Which terms apply.** The most specific published terms for the audience win: template and
  classification, then template only, then classification only, then "all". Two published terms
  with the same scope are refused at publish time.
- **Preview.** Shows the card exactly as a nominee will see it, with sample values.

### 5.3 Where acceptance is required

Only in a **nominee stage** of:
- workspace creation (Primary and Secondary Business Owner);
- Business Owner addition and replacement, including a sole owner's replacement with its
  Secondary.

In those stages:
- **When it applies.** Only if published terms apply to the workspace's template and
  classification *at the moment of the decision*. Otherwise approval is exactly as today.
- **Approving.** The approve request carries `{termsId, version, hash}`. The server checks it is the
  current applicable version. If the terms changed while the card was open, the server refuses and
  asks the nominee to read the new version.
- **Rejecting** needs no acceptance.
- **Requester as nominee.** A requester who is a nominee accepts in their own stage like anyone
  else.
- **Override.** An override records **no acceptance**: nobody accepted. The administrators' view
  shows "Terms not accepted: approved by override". Whether to allow this is a decision for you
  (section 9).

### 5.4 Acceptance record (record `terms-acceptance`, append-only)

| Field | |
|---|---|
| Person | UPN, Entra object ID and display name, from the signed-in token, never from the request body |
| Role | Primary, Secondary or Additional Business Owner |
| Workspace and request | Workspace ID and name (or the proposed name for a new workspace), request ID |
| Terms | Terms ID, version number, hash of the accepted text |
| When | UTC date and time |
| Context | The approval stage label; tenant ID |

- Acceptances are never updated or deleted.
- Publishing a new version does not touch earlier acceptances. **No re-acceptance is required**
  (no rule is added).
- Each acceptance is also written to the audit log: "accepted Terms of Use v3 as Secondary Business
  Owner".
- It shows in the request's details and in All Requests.

### 5.5 Administration UI

Administration → **Terms of Use**:
- the list of terms, with audience, scope, current version and status;
- create, edit draft, preview, publish (with a reason) and retire;
- version history, and a read-only view of any version;
- an "Acceptances" tab, filterable by workspace, person and version, with CSV export for audit.

### 5.6 Extensibility

- Audience is a closed list in code. Adding Guest Sponsor responsibilities later means:
  1. allow `guest-sponsor` in the admin UI;
  2. call the same `terms.applicable()` / `terms.accept()` from the sponsor approval stages (guest
     creation, sponsor change).
- No data model change is needed.
- The same applies to external collaboration, access requests and AI Usage Approval.

## 6. Email Templates

### 6.1 Model (record `email-template`, one per notification kind that is overridden)

- **Defaults stay in code.** No record means the RENORYS default. "Restore default" deletes the
  override, and the deletion is audited.
- **Fields.** An override holds the subject and body (restricted Markdown, as for the terms), plus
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
| Terms | `GET/POST terms`; `GET/PUT terms/{id}` (draft); `POST terms/{id}/publish`; `POST terms/{id}/retire`; `GET terms/{id}/versions/{n}`; `GET terms-acceptances` (+ CSV) |
| Approvals | `GET …/terms` on each nominee request, for the applicable terms; approve bodies gain an optional `terms` object, required only when terms apply |

## 8. Delivery plan (UAT first, each phase separately approved)

1. **Footer and branding:** branding settings, the branded email wrapper, and the replacement of the
   Polaris footer.
2. **Email templates:** templates, editor, preview and test send. The test send needs email
   enabled in UAT.
3. **Terms of Use:** authoring and versioning, the acceptance card in the Business Owner nominee
   stages, acceptance records and audit.
4. **Later, on request:** Guest Sponsor responsibilities and the other audiences.

Each phase comes with backend tests, acceptance (E2E) tests, a development log entry and
documentation backlog items.

## 9. Decisions needed from the product owner

1. **Terms with an override:** may a Service Administrator's override complete a nominee stage
   whose terms were not accepted (recorded as "not accepted"), or must the override be refused while
   terms apply?
2. **Existing owners:** when terms are first published, should existing Business Owners be asked to
   accept? This design says **no**, since no new rule was approved.
3. **Logo and colour only:** are a logo, one brand colour, header text and footer text enough, or is
   a full colour theme needed?
4. **Template scope:** do the terms apply by workspace template **and** classification, as this
   design proposes, or by template only?
