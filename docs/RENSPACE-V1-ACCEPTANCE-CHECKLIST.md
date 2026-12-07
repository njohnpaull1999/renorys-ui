# RenSpace V1: manual acceptance checklist (UAT)

For the owner's acceptance of RenSpace V1 in UAT. Each line is one thing to look at and what you should
see. Tick it, or note what differed. Nothing here changes production.

- **UAT web:** https://ca-renorys-uat-web.delightfulstone-1994ed23.uksouth.azurecontainerapps.io
- **Sign in as:** Cloud Aventa (administrator and owner), then as an ordinary user who owns nothing
  (for section 3).
- **Do each section in both themes** (Modern and Classic) unless it says otherwise.
- The deployed version is shown on `/health` of the UAT API and in the development log.

## 1. Branding and colours

| # | Check | Expected |
|---|---|---|
| 1.1 | The name everywhere a customer sees the service | "RenSpace", with that capitalisation. Not "Workspace Governance", except in Administration (see 7.1) |
| 1.2 | Open RenSpace (click the group name in the sidebar) | Hero with "RenSpace", "Powered by RENORYS", "Your workspaces. Every stage. One place.", the description sentence, and the six stages: Create, Request, Approve, Manage, Recertify, Govern |
| 1.3 | Foot of the RenSpace landing page | "Powered by RENORYS · Create. Govern. Protect." |
| 1.4 | Colours on RenSpace pages | The approved palette: navy hero, blue primary buttons, cyan accent, teal / amber / red for status |
| 1.5 | Open Home, then Administration | Their colours and layout are unchanged from SaaS Administration V1 |
| 1.6 | Any status (Awaiting Approval, Rejected, Overdue…) | Always a word beside the colour, never colour alone |
| 1.7 | Small grey text, red and amber text | Comfortably readable. Text uses a slightly darker shade than the palette's fills so it meets WCAG AA; say if you want the exact palette colour for text instead |

## 2. Navigation

| # | Check | Expected |
|---|---|---|
| 2.1 | Sidebar group order | RenSpace, then: My Workspaces, Create Workspace, Find & Request Access, My Requests, Approvals, Access Reviews, Guest Access |
| 2.2 | Under RenSpace | No separate "Home" item; the group name itself opens the landing page |
| 2.3 | Below those | A "Governance" heading with Manage Workspaces, Certifications, Policy Violations, Taxonomy |
| 2.4 | Migrations and Archive & Restore | In their own "Operations" group, not under RenSpace |
| 2.5 | Badges (Access Reviews, Approvals, Policy Violations) | Each number equals the rows on the page it opens |
| 2.6 | An old link, e.g. `/?view=approvals` or `/?view=my-workspaces` | Still opens the same page |
| 2.7 | Administration menu | Unchanged |

## 3. Who sees what

Sign in as someone who owns no workspace and approves nothing.

| # | Check | Expected |
|---|---|---|
| 3.1 | Sidebar | My Workspaces, Create Workspace, Find & Request Access, My Requests. **No** Approvals, Access Reviews or Guest Access |
| 3.2 | Landing page | No approvals or reviews panels and no empty cards; "Nothing is waiting on you." |
| 3.3 | Sign back in as an owner | Approvals, Access Reviews and Guest Access are there |

## 4. Landing page

| # | Check | Expected |
|---|---|---|
| 4.1 | Cards | My Workspaces, Sites I own, Teams I own, My Requests, Actions Required. Your own figures only: no tenant-wide total and no "RENORYS workspaces" counter |
| 4.2 | Click "Sites I own" | My Workspaces opens on the Sites I Own view, with the same number of rows |
| 4.3 | Click each other card | It opens the matching page, already filtered |
| 4.4 | Shortcuts | Create a workspace and Find & request access both work |

## 5. Workspaces, requests, approvals, reviews

| # | Check | Expected |
|---|---|---|
| 5.1 | My Workspaces | The same seven views and counters as before; nothing discovered from the tenant |
| 5.2 | Create Workspace: submit a test request | Same steps, templates, naming, duplicate-name check and approval as before |
| 5.3 | Find & Request Access: request access to a test site | Same search and options; a restricted site's name is not revealed |
| 5.4 | My Requests | Columns: Request (with its type), Service, Submitted, Status, Pending action, Updated. "Pending action" says in words what it is waiting for |
| 5.5 | Approvals: on a pending access request choose "Ask for information" | A dialog with one question box, a character count, Cancel and Send question. Nothing overlaps; long text wraps |
| 5.6 | The same on a phone-width window | The three decisions (Ask for information, Reject, Approve) wrap onto the card and all stay reachable |
| 5.7 | Send the question, then answer it as the requester | The question shows under the request; after the answer it returns to the approver with the whole conversation |
| 5.8 | You cannot approve your own request | Refused, as before |
| 5.9 | Access Reviews | Columns include Classification and Review due; an overdue review says "Overdue by N days" |
| 5.10 | Settings → certification intervals | Internal 12, Confidential 8, Strictly Confidential 4 months, still editable |

## 6. Ownership

UAT is on the **native** model (the default), so no workspace's Microsoft 365 owners have been changed.

| # | Check | Expected |
|---|---|---|
| 6.1 | Manage Workspaces → a workspace you own → People and groups | An "Ownership" box naming the Business Owners (primary, secondary) |
| 6.2 | Its status | "Not separated in this deployment", with a sentence saying a Business Owner is not the same as a Microsoft 365 owner and that here they are still both. It must **not** claim native ownership is restricted |
| 6.3 | The lists below | "Business Owners" and "Members" (previously "Owners") |
| 6.4 | Add and remove a member; try to remove the last owner | Works as before; the last owner is refused |
| 6.5 | In Microsoft 365, the same workspace's group owners | Exactly as they were before this release |

**Not testable in UAT yet** (needs your decision, see 8.2): the enforced model, where a technical ownership
identity holds native ownership and Business Owners become members. It is built, tested against the
in-memory provider and switched off.

## 7. Known and deliberate

| # | Item |
|---|---|
| 7.1 | Administration still says "Workspace Governance" for the service and its roles (e.g. "Workspace Governance User"). Frozen with SaaS Administration V1 |
| 7.2 | Guest Access is read-only: it lists guests on workspaces you own, from the last permission scan. A workspace never scanned says so. No invite, remove or expiry |
| 7.3 | An administrator who is not an owner of a workspace does not see it in Manage Workspaces (the list is per person, as before) |

## 8. Decisions needed from you

| # | Decision |
|---|---|
| 8.1 | **The rest of the specification.** Section 14 stops at "Where supported, review:" and nothing after it arrived (including Guest Access). Please resend from there |
| 8.2 | **Ownership model in UAT.** Name a technical ownership identity (a dedicated account; no password is given to RENORYS) and one or two test workspaces, so the model can be validated against Microsoft 365 |
| 8.3 | **Administration labels.** Keep "Workspace Governance" there, or rename the service and role labels to RenSpace |
| 8.4 | **Ownership-change requests.** The specification lists them under My Requests; today an owner changes owners directly (audited, last owner protected). Build a request-and-approve flow, or keep it |
| 8.5 | **Text colours** (see 1.7): the darker AA shades, or the exact palette colours |

## Still blocking any production release

Unchanged by RenSpace V1, and not addressed by it:

- The credential exposure of 7 December: UAT isolation and production rotation
  ([security/credential-rotation-procedure.md](security/credential-rotation-procedure.md)).
- Production security remediation (enforcement is off in production).
