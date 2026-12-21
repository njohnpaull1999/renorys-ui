# Customer Branding, Email Templates and Terms of Use: proposed design

Status: **UI designs approved (20 Dec 2026).** Customer Branding and Email Templates (phases 1 and
2) are built (20 Dec 2026, UAT only). Terms of Use (phase 3) are built (21 Dec 2026, UAT only) to
the decisions in section 9. Email is on in UAT (section 11). Manual end-to-end UAT is still to come.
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
- **Override (decided 20 Dec 2026).** A Service Administrator's override approval is permitted,
  including where the nominated individual has not accepted the Terms of Use. The existing override
  functionality and the normal user-facing approval status are kept. The override is recorded in
  the **existing administrative audit log**, with the default audit information and the Service
  Administrator's identity, justification and comments, and, where terms applied, that **the Terms
  of Use were not accepted by the nominated individual**. No acceptance is ever recorded on their
  behalf.

**Guest User Terms of Use (decided 21 Dec 2026):**
- **Accepted** by the nominated Guest Sponsor in their own approval stage of a guest request (guest
  creation) and of a sponsor change (sponsor nomination), with the same rules as above (applies only
  once published, rejecting needs no acceptance, the server checks the version, override as above).
- **Acknowledged** by the sponsor who completes a guest renewal, before anything is changed. It is
  recorded the same way, with the context "guest renewal" and the audit action "acknowledged Terms
  of Use".

**No retrospective acceptance (decided 21 Dec 2026).** Publishing terms asks nothing of existing
Business Owners or Guest Sponsors. Acceptance is asked only at the decision points above.

**As built.** An approval or renewal sent without the current terms is refused with HTTP 409:
`{"detail": {"message", "termsRequired": true, "terms": {…}}}`. The page then shows the acceptance
card and sends the same decision again with `terms: {template, version, hash}`. A version that
changed while the card was open is refused again with the new version, which must be read and ticked
again. The card's "Reject" opens the page's own rejection, which asks for a reason.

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

- **As built:** the fields are those every stored notification can fill reliably when it is sent
  or retried, without a database change: `{{notification.title}}` (the standard subject),
  `{{notification.message}}` (the standard message, which already names the requester, stage,
  dates and so on), `{{recipient.email}}`, `{{workspace.name}}`, `{{workspace.classification}}`,
  `{{company.name}}` and `{{link}}`.
- Separate fields such as `{{requester.name}}`, `{{stage}}`, `{{waiting_for}}` or `{{due_date}}`
  would need each notification's details stored with it, which the notifications table does not
  hold. They are not built; adding them needs your approval.
- The editor offers only these fields; saving is refused if a template uses an unknown one. Every
  email ends with an "Open in RENORYS" button, so `{{link}}` is optional in the text.
- Values are HTML-escaped when rendered. Templates cannot run code: a simple field replacement, no
  template language.

### 6.2.1 Gap 6 and recipient name fields (built 21 Dec 2026)

Built as proposed below, together with separate templates for Guest User creation, Guest Sponsor nomination and Business Owner changes, and the fields `guest.name`, `due_date`, `role` and `workspace.url`. Each template offers only the fields that apply to it. Per-notification values are kept in the records store (`notification-fields`); there is no database change. A name is read again from the directory when an email is retried, and bell notices don't use the fields. The original backlog text follows.

#### Backlog text (21 Dec 2026)

**Recipient name fields** (product owner, 21 Dec 2026, from UAT). Backlogged with gap 6; not scheduled.

- **Fields:** `{{recipient.first_name}}`, `{{recipient.last_name}}` and `{{recipient.display_name}}`, in the subject and the body of every editable template.
- **Source:** the recipient's Entra ID directory entry (`givenName`, `surname`, `displayName`), read when the email is rendered for that recipient. Never derived from the email address. `User.Read.All` is already held: no new permission.
- **Missing values:**
  - Real accounts in the tenant lack some name attributes (for example, no first name or surname is recorded).
  - An empty field renders as nothing, and spacing is tidied, so "Dear {{recipient.first_name}}," can't read as "Dear ,".
  - The editor will show a note suggesting `display_name` as the safest choice, or a greeting that reads well without a name.
  - An account not found in the directory, or a directory that doesn't answer, gives empty values. Sending is never delayed or stopped for a name.
- **Preview:** sample names, plus a "missing name" sample to show the fallback.
- **Send test email:** the sender's own directory names.
- **Open questions for the build:**
  - Should a name be read again when a stored notification is retried later? Recommended: yes, read at send time.
  - Whether bell notices should use the fields too. Recommended: no, email only, as requested.

### 6.3 Preview and test

- **Preview** renders the branded HTML and the plain-text version with sample values.
- **Send test email** sends only to the signed-in Service Administrator's own mailbox, from the
  configured sender, at most 5 per hour. It is audited. It is unavailable while email is off, and
  the page says why.

### 6.4 Rendering

- Every email is built as branding header, then the template body, then the branding footer.
- The logo is sent as an inline attachment, so mail clients show it without loading anything.
- Microsoft Graph's `sendMail` takes one body, so RENORYS sends the HTML version. Exchange Online
  makes the plain-text version for recipients that need one. The preview shows RENORYS's own
  plain-text version.
- The in-app bell keeps the short title and body. Only email uses the templates.

## 7. API (all under `/api/v1/administration/`, Service Administrators only)

| Area | Endpoints |
|---|---|
| Branding | `GET/PUT branding` (the logo travels in the PUT, or `removeLogo`); `DELETE branding` (restore the default) |
| Email templates | `GET email-templates`; `GET/PUT/DELETE email-templates/{kind}`; `POST email-templates/{kind}/preview`; `POST email-templates/{kind}/test` |
| Terms | `GET terms` (both templates); `GET/PUT terms/{workspace\|guest}` (draft); `POST terms/{template}/publish`; `POST terms/{template}/retire`; `GET terms/{template}/versions/{n}`; `GET terms-acceptances` (+ CSV) |
| Approvals (as built) | Approve bodies (`/requests/{id}/approve`, `/workspace-changes/{id}/approve`, `/guest-requests/{id}/approve`, `/guest-sponsor-changes/{id}/approve`) and `/guests/{id}/renewal/complete` take an optional `terms` object, required only when terms apply; 409 with the terms otherwise. `GET /api/v1/terms/{template}/current` (any signed-in person) returns the current terms and the branding for the card |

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

Decided on 20 Dec 2026 (second set): a Service Administrator's override is permitted where the
nominee has not accepted the terms, and is recorded as described in section 5.3. The approved
designs settle the branding scope: logo, one brand colour, header and footer text.

Decided on 21 Dec 2026:
1. **Existing owners and sponsors** are not asked for retrospective acceptance.
2. **Guest Sponsors accept** the Guest User Terms in their approval stage of guest creation and of a
   sponsor nomination, and **acknowledge** them on guest renewal (section 5.3).
3. The Service Administrator override and its audit are kept as decided on 20 Dec 2026.
4. The two HTML templates (Workspace, Guest User) are kept.

Still open:
1. **Retention of acceptance records:** to be clarified. Nothing is deleted until then.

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

## 11. Email sending: Exchange permission findings and UAT configuration

### 11.1 Findings (read-only, 20 Dec 2026)

- **App:** the API app registration "Polaris Workspace API" (shared by UAT and production) holds the
  Microsoft Graph **Mail.Send application permission**, granted 12 Oct 2026.
- **Scoping:** an Exchange Online **application access policy** restricts it:
  - access right `RestrictAccess`, scope group "RENORYS Mail Senders", description "RENORYS API
    sends only as renorys-notifications";
  - the group is a mail-enabled security group whose only member is the shared mailbox
    `renorys-notifications`;
  - `Test-ApplicationAccessPolicy`: the notification mailbox is **Granted**, an ordinary user
    mailbox is **Denied**.
- No RBAC for Applications role assignment exists for the app. The application access policy is
  the only scoping, and it is in force.
- **UAT API settings:**
  - `NOTIFICATION_SENDER` is not set, so email is off and the notification service holds no
    mailer;
  - `APP_URL` is set, so emails carry the link to RENORYS;
  - `RENORYS_COMMERCIAL_NOTIFICATIONS` is `false`.
- **Backlog:** 0 notifications are waiting for email in UAT. Notifications created while email was
  off are stored as "off" and are **not** sent when email is switched on, so no old notifications
  would go out.

No mailbox, app registration, permission or policy needs to be created or changed.

### 11.2 Steps to turn on email in UAT (done 21 Dec 2026, as approved)

Done on 21 Dec 2026. `NOTIFICATION_SENDER` was set on the UAT API only, which created revision
`ca-renorys-uat-api--0000049` (Healthy, minReplicas 0, `/health` 200). One test email was sent to
the tenant administrator's mailbox: Graph accepted it, and the send is in the audit log. The UAT
image deploy script changes only the image, so the setting is kept across deployments. Production
was not touched.
The steps, for reference:

1. Set one setting on the UAT API container app only (production untouched):
   `NOTIFICATION_SENDER=renorys-notifications@<tenant domain>`. Use
   `az containerapp update -n ca-renorys-uat-api -g rg-polaris-api --set-env-vars …`, which creates
   a new revision. minReplicas stays 0.
2. Check that the new revision is healthy and `/health` returns 200.
3. As a Service Administrator, open Administration → Email Templates, choose a template and press
   **Send test email**. The test goes only to your own mailbox.
4. Confirm it arrives from `renorys-notifications`, with the Customer Branding header and footer.
5. From then on, every new notification is emailed to its recipients. In UAT those are the
   test-tenant users and any guests named in requests, including external addresses.
6. **To turn email off again,** remove the setting the same way. Notifications stay in the
   in-app bell.
