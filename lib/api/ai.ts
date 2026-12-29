/**
 * AI Document Generator API (services/api/app/api/routes/ai.py).
 *
 * Sources are what the AI works from; drafts are generated documents and
 * summaries. Everything is per user. Downloads go through `downloadDraft`,
 * which fetches the file with the acting user's header and hands it to the
 * browser — `request` only speaks JSON.
 */

import { API_BASE_URL, ApiError, authHeaders, noteIdentityRefusal, request, v1 } from '@/lib/api/client'

export type SourceKind =
  | 'upload-file'
  | 'paste-transcript'
  | 'upload-audio'
  | 'upload-video'
  | 'sharepoint-site'
  | 'sharepoint-library'
  | 'sharepoint-folder'
  | 'sharepoint-file'

export type SourceStatus = 'ready' | 'needs-transcription' | 'unreadable'
export type ExportFormat = 'docx' | 'pptx' | 'xlsx' | 'pdf'

export interface AiTemplate {
  id: string
  name: string
  description: string
  fields: string[]
}

export interface AiEngineInfo {
  engine: string
  isModel: boolean
  templates: AiTemplate[]
  summarySections: string[]
  classifications: string[]
  formats: { id: ExportFormat; label: string }[]
  sample: string | null
}

export interface AiAction {
  id: string
  label: string
  description: string
  available: boolean
  status: string
}

export interface AiSource {
  id: string
  kind: SourceKind
  name: string
  status: SourceStatus
  message: string
  url: string | null
  demo: boolean
  truncated: boolean
  chars: number
  preview: string
  createdAt: string
}

export interface AiSourceBody {
  kind?: SourceKind
  name?: string
  text?: string
  url?: string
  filename?: string
  contentBase64?: string
  sample?: boolean
}

export interface DraftField {
  name: string
  value: string
  evidence: string | null
}

export interface AiDraft {
  id: string
  template: string
  templateName: string
  title: string
  sourceId: string
  fields: DraftField[]
  engine: string
  classification: string
  note: string | null
  createdAt: string
  updatedAt: string
}

export interface AiAnswer {
  answer: string
  evidence: string[]
  engine: string
}

export interface AiSearchResult {
  passages: string[]
  workspaces: { id: string; displayName: string; siteUrl: string | null }[]
  total: number
}

export interface SaveResult {
  workspaceId: string
  workspaceName: string
  dms: boolean
  message: string
  itemId?: string | null
  itemName?: string | null
  library?: string | null
  contentType?: string | null
  outputId?: string | null
}

export const SOURCE_KIND_LABEL: Record<SourceKind, string> = {
  'upload-file': 'Uploaded file',
  'paste-transcript': 'Pasted transcript',
  'upload-audio': 'Audio',
  'upload-video': 'Video',
  'sharepoint-site': 'SharePoint site',
  'sharepoint-library': 'SharePoint library',
  'sharepoint-folder': 'SharePoint folder',
  'sharepoint-file': 'SharePoint file',
}

export const getAiEngine = (signal?: AbortSignal) => request<AiEngineInfo>(v1('/ai/engine'), { signal })

export const getAiActions = (signal?: AbortSignal) => request<AiAction[]>(v1('/ai/actions'), { signal })

export const listAiSources = (signal?: AbortSignal) => request<AiSource[]>(v1('/ai/sources'), { signal })

export const addAiSource = (body: AiSourceBody) =>
  request<AiSource>(v1('/ai/sources'), { method: 'POST', body })

export const deleteAiSource = (id: string) => request<void>(v1(`/ai/sources/${id}`), { method: 'DELETE' })

export const askAiSource = (id: string, question: string) =>
  request<AiAnswer>(v1(`/ai/sources/${id}/answer`), { method: 'POST', body: { question } })

export const searchAiSource = (id: string, query: string) =>
  request<AiSearchResult>(v1(`/ai/sources/${id}/search`), { method: 'POST', body: { query } })

export const createAiDraft = (body: {
  sourceId: string
  template: string
  customSections?: string[]
  include?: string[]
  classification?: string
}) => request<AiDraft>(v1('/ai/drafts'), { method: 'POST', body })

export const summariseAiSource = (sourceId: string, classification?: string) =>
  request<AiDraft>(v1('/ai/summaries'), { method: 'POST', body: { sourceId, classification } })

export const updateAiDraft = (
  id: string,
  body: { fields?: { name: string; value: string }[]; title?: string; classification?: string },
) => request<AiDraft>(v1(`/ai/drafts/${id}`), { method: 'PATCH', body })

export const regenerateAiDraft = (id: string) =>
  request<AiDraft>(v1(`/ai/drafts/${id}/regenerate`), { method: 'POST' })

export const refineAiDraft = (id: string, instruction: string, field?: string) =>
  request<{ draft: AiDraft; changed: boolean; note: string }>(v1(`/ai/drafts/${id}/refine`), {
    method: 'POST',
    body: { instruction, field },
  })

export const saveAiDraft = (id: string, workspaceId: string, format: ExportFormat = 'docx') =>
  request<SaveResult>(v1(`/ai/drafts/${id}/save`), { method: 'POST', body: { workspaceId, format } })

/** Fetch an export and hand it to the browser as a download. */
export async function downloadDraft(id: string, format: ExportFormat): Promise<string> {
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${v1(`/ai/drafts/${id}/export?format=${format}`)}`, {
      headers: await authHeaders(),
      cache: 'no-store',
    })
  } catch (cause) {
    throw new ApiError('Could not reach the RENORYS API to download the file.', 0, String(cause))
  }
  if (!response.ok) {
    let detail: string | undefined
    try {
      const body = await response.json()
      noteIdentityRefusal(response.status, body)
      detail = body?.detail
    } catch {
      // not JSON
    }
    throw new ApiError(typeof detail === 'string' ? detail : 'The file could not be downloaded.', response.status)
  }
  const disposition = response.headers.get('content-disposition') ?? ''
  const filename = /filename="([^"]+)"/.exec(disposition)?.[1] ?? `AI output.${format}`
  const url = URL.createObjectURL(await response.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return filename
}

/** Read a picked file into the body `addAiSource` expects. */
export async function fileSourceBody(file: File): Promise<AiSourceBody> {
  const lower = file.name.toLowerCase()
  if (lower.endsWith('.docx')) {
    const buffer = await file.arrayBuffer()
    let binary = ''
    const bytes = new Uint8Array(buffer)
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    }
    return { kind: 'upload-file', filename: file.name, contentBase64: btoa(binary) }
  }
  return { kind: 'upload-file', filename: file.name, text: await file.text() }
}

/** True when the text looks like a URL rather than pasted content. */
export const looksLikeUrl = (text: string) => /^https?:\/\/\S+$/i.test(text.trim())
