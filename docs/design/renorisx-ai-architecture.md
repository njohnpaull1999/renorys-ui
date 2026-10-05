# RenOrisX AI: architecture assessment

Status: **assessment and UI preview only.** No AI backend has been built. The
preview at `/platform/ai` is front-end only and uses labelled sample data
(`lib/platform/ai-sample.ts`). Nothing is read from or sent to a tenant.

Guiding rule throughout: **ACCESS NEVER WIDENS.** RenOrisX AI may only ever
see, cite or generate from content the signed-in user can already open, and
that is enforced on the server *before* retrieval. Nothing is retrieved and then
hidden after the model has seen it.

---

## Blocking prerequisite (read first)

The API does **not** validate who the caller is today. `current_user_upn` in
`services/api/app/api/deps.py` trusts the `X-Polaris-User` header, protected
only by a shared `X-API-Key`. That is acceptable for an internal governance
tool, but **not** for permission-aware AI: anyone holding the key could ask
as anyone else.

Before any AI retrieval is built:

1. The API validates the Entra access token the browser already obtains through
   MSAL (`lib/auth/msal-config.ts`): issuer, audience, signature, expiry, `tid`.
   The user identity comes from the token (`oid` / `upn`), never from a header.
2. The API gets a **delegated** Graph token via **on-behalf-of (OBO)** for that
   user. All AI retrieval uses that delegated token, so SharePoint/Graph trims
   results to what the user can see. The app-only credentials used by
   governance (certificate, `Sites.Selected`) are **never** used for AI retrieval.

This is item R in detail, and it is phase 0 in item Z.

---

## A. Existing application architecture

- **Web:** Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind
  v4, shadcn on Base UI. There is one main route `/` with internal views
  (`AppShell` with `activeItem`), in two themes: Classic (`components/classic/**`)
  and Modern (`components/app-shell/**`). The RenOrisX platform POC adds
  `/platform`, `/platform/policies` and now `/platform/ai`.
- **API:** FastAPI (`services/api`). The layers are `api/routes`,
  `services`, `domain`, `providers` (Graph, SharePoint REST, directory, site
  activity, migration engine) and `store` (in memory when there is no
  `DATABASE_URL`, otherwise Postgres through SQLAlchemy async plus Alembic).
- **Migration manager:** a separate Python package (`migration-manager/`) with
  adapters (Azure Files, Entra, SharePoint) and clients (Blob, File share, Graph,
  SharePoint). It runs as Azure Durable Functions and uses Event Grid for
  progress events.
- **CI/CD:** `deploy-service-container-api.yaml` deploys the API container
  on a push to master and runs `alembic upgrade head`. `web.yml` only builds;
  no workflow in this repository deploys the web front end.

## B. Authentication mechanism

- **Browser:** MSAL (`NEXT_PUBLIC_AZURE_CLIENT_ID` / `NEXT_PUBLIC_AZURE_TENANT_ID`).
  Local development uses `NEXT_PUBLIC_POLARIS_DEV_USER` instead.
- **API:** `X-API-Key` plus an `X-Polaris-User` header. **No token validation.**
  See the blocking prerequisite above.

## C. Existing Graph / SharePoint integrations

- `providers/graph.py` covers groups, owners, members and Teams. It is
  app-only (client secret).
- `providers/sharepoint_rest.py` covers site provisioning and permissions.
  It is app-only, uses a certificate (`sharepoint_cert_*`) and `Sites.Selected`.
- `providers/directory.py` and `providers/site_activity.py` read users and
  last activity.
- The migration-manager clients do bulk copying into SharePoint.

All of these are **app-only** governance integrations. None are suitable for
user-scoped AI retrieval.

## D. Existing Azure integration / configuration

Settings (`services/api/app/config.py`) include `azure_tenant_id`,
`azure_client_id`, `azure_client_secret`, `sharepoint_cert_*`,
`graph_enabled`, `database_url`, `migration_events_topic_*` (Event Grid) and
`migration_azure_files_accounts`. Azure Functions host the migration engine.
**No Azure AI resources** are configured: there is no Azure OpenAI, AI Search,
Document Intelligence or Speech.

## E. Existing file-processing capability

**None.** No PDF, Office, OCR, audio or video parsing libraries are present
(`requirements.txt` holds FastAPI, SQLAlchemy, httpx and cryptography). The
migration manager copies bytes without reading their content.

## F. Proposed frontend component hierarchy

These components are built as the preview:

```
app/platform/ai/page.tsx
└─ AiModule                      components/platform/ai/ai-module.tsx
   ├─ PlatformChrome section="ai"   (shared platform frame)
   ├─ AiHome                     three journeys + Template Library entry
   ├─ AskView                    conversations, grounded answer, citations
   ├─ ExtractView                Sources → Processing → Extracted Data → Analysis → Review
   │   ├─ SourcesStep, ProcessingStep
   │   ├─ ExtractedDataStep      state pills, conflict picker, missing-info actions
   │   │   └─ EvidencePanel      page / sheet!cell / timestamp + speaker, quote
   │   └─ AnalysisStep           SOURCE FACT kept apart from AI ANALYSIS
   ├─ GenerateView               8-step document journey, section list, export
   ├─ TemplateLibrary / TemplateCard   "First template · in build" vs "Coming next"
   ├─ MyDocuments, HistoryView
```

Once real data exists, sample data is replaced by `lib/api/ai.ts` calls (the
same pattern as `lib/api/*`), and each step gets its own empty, loading and
error states.

## G. Proposed backend architecture

There are two options:

- **Option 1 (recommended to start):** a new package `services/api/app/ai/`
  inside the existing API, with its own router prefix `/v1/ai`, its own tables
  and its own provider interfaces. It reuses settings, the database and
  deployment, and has no imports into the governance domain.
- **Option 2 (later, if load requires it):** split it into `services/ai-api`
  as its own container. Option 1's package boundaries make that a move rather
  than a rewrite.

Long-running work (OCR, transcription, extraction, generation) runs in **jobs**
(item U), not in request handlers.

```
browser ──token──▶ /v1/ai (FastAPI) ──OBO──▶ Graph (delegated, user-trimmed)
                       │
                       ├─▶ job queue ──▶ workers: parse · OCR · speech · extract · generate
                       │                    │
                       │                    └─▶ temp storage (Blob, per-job, TTL)
                       └─▶ Postgres: jobs, sources, evidence, fields, documents, audit
```

## H. Provider interfaces

Each provider is a Python `Protocol` with a local fake and an Azure
implementation, following the pattern of the existing `providers/`.

| Interface | Responsibility | Azure implementation | Local fake |
|---|---|---|---|
| `SourceReader` | list and download items **as the user** | Graph delegated (OBO) | fixtures on disk |
| `DocumentParser` | text, layout, tables, page numbers | Document Intelligence (layout) | pypdf / python-docx / openpyxl / python-pptx |
| `OcrProvider` | images and scanned pages | Document Intelligence (read) | fixture text |
| `SpeechProvider` | transcription with timestamps and speakers | Azure AI Speech (batch, diarisation) | fixture transcript |
| `MediaExtractor` | audio track and key frames from video | ffmpeg in the worker | same |
| `LlmProvider` | extraction, analysis, drafting (JSON schema output) | Azure OpenAI | deterministic stub |
| `SearchIndex` | per-job chunk retrieval | in-database (pgvector) or AI Search | in-memory |
| `DocumentRenderer` | DOCX / PDF output | docx template engine + LibreOffice/Gotenberg | same |

## I. Proposed Azure services

These need approval and are not created:

- Azure OpenAI (a chat model and an embedding model, in-region, with no data
  retention for training)
- Azure AI Document Intelligence
- Azure AI Speech (batch transcription)
- a Storage account (private container for temporary media)
- a Storage Queue or Service Bus (jobs)
- Container Apps or Functions for workers
- optional: Azure AI Search (only if Ask needs a corpus beyond per-job sources)
- Key Vault (secrets)

## J. Multimodal processing architecture

```
source → download (as user) → detect type
  pdf/docx/pptx/xlsx → parser (native text; OCR per page only when text is missing)
  image             → OCR
  audio             → speech (timestamps + speakers)
  video             → ffmpeg: audio → speech;  key frames → OCR (slides on screen)
  transcript        → parse speakers, timestamps
→ normalised "segments" {sourceId, locator, text}
→ chunk + embed (per job)
→ template-specific extraction → validation → analysis → review → render
```

The locator is `{page}`, `{sheet, cell}`, `{slide}` or
`{timestamp, speaker}`. It is the root of all provenance (item O).

## K. Audio / video processing design

- **Video:** ffmpeg extracts mono 16 kHz audio and key frames (scene change,
  at most one every 10 seconds). Frames are OCR'd only when they contain text.
- **Speech:** Azure Speech batch transcription with diarisation and word
  timestamps. Speakers start as "Speaker 1"; the reviewer can name them
  ("CFO").
- Long files are handled by the batch API (no request timeouts). A job tracks
  progress and allows cancellation.
- "Play from timestamp" streams the user's own copy from SharePoint (through
  the delegated permission); RenOrisX never re-hosts the media.

## L. OCR design

Use Document Intelligence `prebuilt-read` / `prebuilt-layout`. Native text is
used when it exists, and OCR runs only for pages without a text layer. Each
OCR line carries a confidence score; low-confidence values move the field to
**Review required**.

## M. Search / RAG design

- **Extract & Generate:** retrieval is scoped to **the sources the user
  selected for this job**. Chunks are embedded per job and deleted with the job.
- **Ask:** phase 1 retrieves through the Graph search API as the user
  (delegated, so results are already permission-trimmed), then fetches the top
  items as the user. A RenOrisX-wide index is **out of scope** (no full tenant
  indexing). If one is ever added, it must store ACLs and filter at query time
  with the user's identity, and its freshness and leakage risks need a
  separate review.
- Answers must cite. An answer with no supporting chunk says "not found in
  your sources" and does not guess.

## N. Structured extraction design

- Each template defines a **JSON schema** of fields (name, type, section,
  required, validation).
- The LLM runs per section with retrieved chunks and must return
  `{value, evidence:[{segmentId, quote}]}`. A value without evidence is
  rejected.
- **Validation:** types and units; the quote must appear in the segment (exact
  or normalised match); cross-source comparison sets **Conflict**.
- **States:** Verified (human-confirmed), Source supported (one source),
  Multiple sources (agreeing), Conflict, Missing, Review required (low OCR or
  speech confidence, or an inferred value).
- **Analysis** (risks, opportunities) is stored separately as
  `analysis_item`. It cites its basis fields and is always labelled AI analysis.

## O. Evidence / provenance data model

As in `lib/platform/ai-sample.ts`:

```
source(id, job_id, drive_item_id, name, kind, etag, size, modified, status)
segment(id, source_id, page?, sheet?, cell?, slide?, ts_start?, ts_end?, speaker?, text, confidence)
field(id, job_id, template_field, value?, state, reviewed_by?, reviewed_at?)
field_candidate(id, field_id, value)
evidence(id, field_id|candidate_id|analysis_id|section_id, segment_id, quote)
```

Every value in the final document links back to its evidence rows. The
`etag` records which version of the file was read.

## P. Template data model

```
template(id, name, category, status[draft|approved|retired], owner, output_formats)
template_version(id, template_id, version, schema_json, sections_json, docx_blob, approved_by, approved_at)
```

Generation always pins a `template_version`. Investment Memo is first; the
other ten stay "Coming next" until their schema and DOCX exist.

## Q. DOCX / PDF generation design

- Render from an approved DOCX template with placeholders (docxtpl), filling
  only **reviewed** fields and sections. Missing values render as visible
  "[Missing — …]" markers, never blank.
- Add a "Sources / Evidence" appendix generated from the evidence rows.
- Convert to PDF with LibreOffice headless or Gotenberg in the worker.
- Export is blocked while any field is in Conflict, unless the reviewer
  explicitly accepts it.

## R. Permission-aware retrieval design

1. Validate the user's token (see the blocking prerequisite).
2. Get an OBO delegated Graph token with the minimum scopes (item W).
3. List, search and download **only through that token**. Graph returns 403
   or omits items the user cannot open, so nothing unauthorised reaches the
   worker or the model.
4. Re-check access at download time using the item etag and permissions.
   Re-check again before a saved document is reopened, if its sources changed.
5. Jobs, extracted data and documents are private to their creator (owner
   check on every route). Sharing is a later, explicit feature.
6. The audit log records who, which sources (ids and etags), which template,
   which model deployment, and when. It never records content.

## S. Proposed database entities / migrations

These come in a new Alembic migration in a later phase (`00xx_ai_core`):

- `ai_job`
- `ai_source`
- `ai_segment`
- `ai_field`
- `ai_field_candidate`
- `ai_evidence`
- `ai_analysis_item`
- `ai_template`
- `ai_template_version`
- `ai_document`
- `ai_document_section`
- `ai_conversation`
- `ai_message`
- `ai_audit`

They are additive, with no changes to existing tables. The in-memory store
gets equivalent fakes for local development.

## T. API endpoints (proposed, `/v1/ai`)

| Method | Path | Purpose |
|---|---|---|
| GET | `/templates` | list templates and their status |
| POST | `/jobs` | create a job (template, selected sources) |
| GET | `/jobs/{id}` | status and progress per source |
| POST | `/jobs/{id}/sources` | add sources (drive item ids or uploads) |
| GET | `/jobs/{id}/fields` | extracted fields with state and evidence |
| PATCH | `/jobs/{id}/fields/{fid}` | confirm, choose a candidate, set manually, mark N/A |
| GET | `/jobs/{id}/analysis` | analysis items |
| POST | `/jobs/{id}/documents` | generate a draft |
| POST | `/documents/{id}/sections/{sid}/regenerate` | regenerate one section |
| GET | `/documents/{id}/export?format=docx\|pdf` | download |
| GET | `/documents` | my documents |
| POST | `/conversations`, `/conversations/{id}/messages` | Ask |
| GET | `/conversations` | history |

## U. Background-job requirements

- A queue (Storage Queue or Service Bus) with idempotent workers.
- Per-source progress (Ready, Processing, Transcribing, Extracting,
  Completed, Failed), shown in the UI.
- Retries with backoff, a dead-letter queue, cancellation, and a timeout per
  stage.
- Workers carry the OBO token only for downloads, and never store it. This
  requires downloads to happen at job start, or a refresh mechanism, which is
  a design point to settle.

## V. Temporary file / media storage strategy

- A private Blob container with a per-job prefix, encrypted at rest, a
  managed identity, and no public access.
- TTL deletion (for example 24–72 hours after the job completes), plus
  deletion when the user deletes the job.
- Store derived text segments in Postgres. Raw media is not kept beyond the
  TTL.
- No local disk persistence beyond the worker's scratch space.

## W. Microsoft Graph / API permissions required

These are **delegated** (OBO), with admin consent required:

- `Files.Read.All`
- `Sites.Read.All`
- `User.Read`

Ask over chats or meetings would also need `OnlineMeetingTranscript.Read.All`
or similar (later, and separately reviewed).

**No new application permissions are needed.** The existing app-only
permissions stay for governance only.

An API scope must also be exposed on the API app registration (for example
`access_as_user`) so the browser can request a token for the API.

## X. Azure permissions / resources required

- The resources in item I.
- RBAC for the API and worker managed identities:
  - Cognitive Services User on OpenAI, Document Intelligence and Speech;
  - Storage Blob Data Contributor on the temporary container;
  - Queue Data Contributor;
  - Key Vault Secrets User.
- Network: private endpoints where policy requires them.
- Data residency: deploy the AI resources in the tenant's region.

## Y. Security risks

| Risk | Mitigation |
|---|---|
| Identity spoofing through the `X-Polaris-User` header | token validation (prerequisite) |
| App-only token used for retrieval (access widens) | AI code path can only obtain OBO tokens; tested |
| Prompt injection inside source documents | sources are treated as data; schema-constrained output; no tools or actions; quotes verified against segments |
| Hallucinated values | evidence required for every value; quote verification; human review before export |
| Leakage between users | owner checks on every job, document and conversation; per-job indexes |
| Stale permissions | etag and access re-check at download time and on reopen |
| Sensitive data in logs | log ids and etags only, never content |
| Retention of media | TTL deletion; no re-hosting |
| Model data use | Azure OpenAI with no training on customer data; in-region |
| Cost and denial of service from large media | size and duration limits; quotas per user |

## Z. Estimated implementation phases

| Phase | Scope | Rough size |
|---|---|---|
| 0 | Token validation and OBO in the API; AI router skeleton; audit table | 1–2 weeks |
| 1 | Documents (PDF, DOCX, PPTX, XLSX) → Investment Memo extraction → review UI wired to real data | 3–4 weeks |
| 2 | OCR (images and scans) and the confidence model | 1–2 weeks |
| 3 | Audio, video and transcripts (Speech, ffmpeg, timestamps, speakers) | 2–3 weeks |
| 4 | DOCX/PDF rendering, evidence appendix, export rules | 2 weeks |
| 5 | Ask (Graph search as the user, citations) | 2–3 weeks |
| 6 | More templates; template administration | ongoing |

## AA. Exact files / components

**Created in this preview:**

- `app/platform/ai/page.tsx`
- `components/platform/ai/ai-module.tsx`
- `components/platform/ai/ai-workflows.tsx`
- `lib/platform/ai-sample.ts`
- `docs/design/renorisx-ai-architecture.md`

**Changed in this preview** (platform POC files only, all uncommitted):

- `components/platform/platform-chrome.tsx` (adds the `ai` section and the
  sidebar link)
- `components/platform/policies/policies-module.tsx` (one class: a fix for
  horizontal overflow at phone width)
- `components/platform/platform-home.tsx` (the AI card links to the preview)

**Proposed later:**

- `services/api/app/ai/` (`router.py`, `schemas.py`, `jobs.py`, `extraction.py`,
  `generation.py`, `providers/*.py`)
- `services/api/app/auth/token.py` (validation and OBO)
- an Alembic migration `00xx_ai_core`
- `lib/api/ai.ts`
- `services/ai-worker/` (or Functions)
- `templates/investment-memo/{schema.json,template.docx}`

## AB. What can run locally

- The whole UI preview.
- The API's `/v1/ai` routes with the in-memory store.
- Document parsing with open-source libraries.
- Fake providers for OCR, speech and LLM (deterministic fixtures).
- ffmpeg.
- DOCX rendering and LibreOffice PDF conversion.
- Postgres via `DATABASE_URL`.

## AC. What requires real Azure resources

- Entra token validation and OBO (an app registration with an exposed scope
  and admin consent).
- Delegated Graph retrieval.
- Azure OpenAI, Document Intelligence and Speech.
- Blob storage and queues (Azurite can emulate these locally).
- Key Vault.

## AD. Existing modules remain untouched

Confirmed. Workspace Governance (`/`, both themes), Policies, Migration,
Archive & Restore, the API, migration-manager, the database schema,
Entra/Graph/M365/Azure configuration and deployment workflows are **not
modified**. The only edits outside the new AI files are two lines in the
uncommitted RenOrisX platform POC (the sidebar link and the Home card). Nothing
is committed or pushed.
