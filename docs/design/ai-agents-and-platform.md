# AI & Agents, Power Platform, assessment, taxonomy and governance pages

Status: built 2026-10-07 (spec sections 11–24). This document is the reference
for implementation and deployment, and the starting point for user and
administrator training material.

## 1. Where things live

Every page here is shared by both UI themes (Polaris Classic and Modern):
`components/shared/views.tsx` maps a navigation id to a page, and each theme's
shell falls back to it before "Coming soon". Navigation is defined per theme in
`components/app-shell/nav-config.ts` and `components/classic/app-shell/nav-config.ts`:

```
HOME
WORKSPACES       My Workspaces · Create Workspace · Manage Workspaces
POWER PLATFORM   Overview · My Environments · Create Environment · My Apps · My Flows
AI & AGENTS      Overview · My Agents · Create Agent · Manage Agents · AI Document Generator
OPERATIONS       Migrations (New Migration · Pre-Migration Assessment · AI-Driven ROT Detection ·
                 Migration History) · Archive & Restore
GOVERNANCE       Access Reviews · Certifications · Recertify & Renew · Policy Violations ·
                 Approvals · Taxonomy
ADMINISTRATION   Templates · Policies · Access Governance · Audit · Settings
```

There is no separate DMS area: DMS is delivered by the DMS workspace template.

Document-shaped entities are stored in one table, `app_records` (migration
0021, `app/store/records.py`), one JSON payload per record, grouped by kind:

| Kind | Feature |
|---|---|
| `agents.agent`, `agents.meta` | Agents |
| `ai-source`, `ai-draft`, `ai-output` | AI Document Generator |
| `pp-environment-request` | Power Platform |
| `migration-assessment` | Pre-Migration Assessment / ROT |
| `taxonomy-termset`, `taxonomy-tags` | Taxonomy |
| `access-review` | Access review sign-offs |

All changes are written to the audit log, correlated to the record id.

## 2. Real, simulated and demo

| Area | Real today | Simulated / demo until connected |
|---|---|---|
| Agents | Records, rules, owners, audit, reviews | Copilot Studio publishing (timed provisioning steps; UI says "not configured") |
| AI Document Generator | Demo engine extraction, summaries, Edit with AI, Q&A, search; Word/PowerPoint/Excel/PDF export; save to a DMS workspace | Azure OpenAI when configured; SharePoint URLs read only for the bundled sample; audio/video transcription not connected (said plainly, nothing invented); upload to non-DMS libraries |
| Power Platform | Governed environment requests, approval (not by the requester), DLP rules, audit | Environments/apps/flows inventory (demo, marked); provisioning is timed |
| Home KPIs | Workspaces, agents, AI-ready counts | Teams count is demo unless Graph is configured; Power Platform counts demo |
| Assessment / ROT | Rules engine, seven areas, CSV export, audited decisions; Graph inventory when configured | Demo inventory (154 items) without Graph and for file shares; never deletes anything |
| Taxonomy | Term sets, terms, workspace tagging (owners), coverage score | SharePoint Term Store connection (stub, `SharePointTermStore`) |
| Governance pages | Approvals, violations, access reviews, access, audit, settings from live data | — |

### AI engine

`app/providers/ai_engine.py`: `DemoEngine` (default) fills every field with
sentences quoted from the source, and marks anything it can't find "Not stated
in the source". It never invents facts. On the bundled transcript it reproduces
`app/ai_samples/Project_Opportunity_Expected_Extraction.json`.
`AzureOpenAiEngine` is used when all three `AZURE_OPENAI_*` settings are set:
JSON mode, temperature 0, a system prompt that requires grounding in the source.
The engine in use is shown as a badge on the page and in Settings.

Office files are written with the standard library (zipped OOXML, hand-written
PDF); the API takes no new dependencies. The classification is printed in the
header and footer of every format.

## 3. Governance rules

- **Agents:** two distinct owners; external sharing ⇔ External Limited (the
  workspace guest rule); an organisation-wide audience is refused for Strictly
  Confidential, GDPR or sensitive agents; review due 180 days after the last
  review ("Review Required" when overdue); owners manage, governance admins can
  manage but not delete.
- **Power Platform:** two distinct owners; Production needs a security group and
  approval by someone other than the requester; Strictly Confidential needs the
  "Business data only" data policy.
- **ROT:** recommendations only; there is no delete endpoint.
- **Taxonomy:** owners tag their workspaces; single-value sets (Division,
  Classification, Record Category); deprecated terms can't be newly applied.

## 4. Configuration (API app settings)

| Setting | Effect |
|---|---|
| `AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_API_KEY`, `AZURE_OPENAI_DEPLOYMENT` (+ optional `AZURE_OPENAI_API_VERSION`) | Use the model instead of the demo engine |
| `AI_ACTIONS` | Limit the AI actions offered (ids: answer, summarise, generate, search, power-automate, approved-systems) |
| `GOVERNANCE_ADMINS` | Who may manage any agent, sign off any access review, open any assessment |
| `GRAPH_ENABLED` + Azure app credentials | Real Teams count; real assessment inventories |

Graph permissions used: Teams count reads group memberships (`User.Read.All`
plus `GroupMember.Read.All` or the app's `Group.ReadWrite.All`); assessment
inventories read sites (`Sites.Read.All`; the app has `Sites.FullControl.All`).

## 5. Data model mapping (spec section 24)

| Spec | Implemented as |
|---|---|
| `Workspace.externalGuestAccess` | `externalGuestAccess` (migration 0018) |
| `Workspace.sensitivityLabel` | `sensitivity` (existing; not duplicated) |
| `Workspace.aiReady` | `aiReady` (0018) |
| `Workspace.rotCleanupEnabled / rotCleanupFrequency` | `rotCleanup` ("Monthly" when AI-ready, else null) and `nextRotAssessment` |
| `Workspace` file archiving | `fileArchiving` (0020) |
| `Agent` | `app/domain/agents.py`, camelCase on the wire, all spec fields plus `reviewDue`, `provisioning`, `canManage` |
| `ManagedDocument` | DMS items (`app/domain/dms.py`): `assignedTo`, `approver`, `status`, `classification`, `effectiveDate`, `reviewDate`, `record.isRecord/declaredAt/declaredBy` |

## 6. Follow-ups

- Copilot Studio publishing, the Power Platform admin API, the SharePoint Term
  Store, Graph file read for SharePoint URLs, Graph upload of generated
  documents, Speech / Video Indexer transcription, file-share inventory agent.
- Training and guides: every page has a one-line description and tooltips;
  section 2 and 4 above are the core of the administrator and deployment guides.
