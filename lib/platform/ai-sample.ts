/**
 * SAMPLE DATA for the RenOrisX AI UI preview.
 *
 * No model, search index, OCR, transcription or document generation is
 * connected. These records exist so the screens can be designed and reviewed,
 * and every screen that shows them says so. They follow the acceptance
 * scenario: an Investment Memo for "Project Apollo" from 11 sources.
 *
 * The types are the proposed provenance model (see
 * docs/design/renorisx-ai-architecture.md): every extracted value carries
 * where it came from, and source fact is kept apart from AI analysis.
 */

export type SourceKind = 'pdf' | 'pptx' | 'xlsx' | 'docx' | 'image' | 'audio' | 'video' | 'transcript'
export type ProcessingStatus = 'Ready' | 'Processing' | 'Transcribing' | 'Extracting' | 'Completed' | 'Failed'

export interface AiSource {
  id: string
  name: string
  kind: SourceKind
  origin: 'SharePoint' | 'Upload'
  size: string
  modified: string
  status: ProcessingStatus
}

/** Where a value came from: a page, a sheet cell, or a moment in a recording. */
export interface Evidence {
  sourceId: string
  page?: number
  sheet?: string
  cell?: string
  timestamp?: string
  speaker?: string
  quote: string
}

export type FieldState = 'Verified' | 'Source supported' | 'Multiple sources' | 'Conflict' | 'Missing' | 'Review required'

export interface ExtractedField {
  section: string
  label: string
  value: string | null
  state: FieldState
  evidence: Evidence[]
  /** When sources disagree: each candidate value and its evidence. */
  candidates?: { value: string; evidence: Evidence }[]
}

export const SAMPLE_SOURCES: AiSource[] = [
  { id: 's1', name: 'FY2025 Annual Report.pdf', kind: 'pdf', origin: 'SharePoint', size: '8.4 MB', modified: '12 Mar 2026', status: 'Completed' },
  { id: 's2', name: 'FY2024 Annual Report.pdf', kind: 'pdf', origin: 'SharePoint', size: '7.9 MB', modified: '14 Mar 2025', status: 'Completed' },
  { id: 's3', name: 'Information Memorandum.pdf', kind: 'pdf', origin: 'SharePoint', size: '5.1 MB', modified: '02 Sep 2026', status: 'Completed' },
  { id: 's4', name: 'Market Study — Wealth Platforms.pdf', kind: 'pdf', origin: 'Upload', size: '3.6 MB', modified: '20 Aug 2026', status: 'Completed' },
  { id: 's5', name: 'Legal Due Diligence Summary.pdf', kind: 'pdf', origin: 'SharePoint', size: '1.2 MB', modified: '25 Sep 2026', status: 'Completed' },
  { id: 's6', name: 'Management Presentation.pptx', kind: 'pptx', origin: 'SharePoint', size: '12.7 MB', modified: '18 Sep 2026', status: 'Completed' },
  { id: 's7', name: 'Board Update Q3.pptx', kind: 'pptx', origin: 'SharePoint', size: '4.3 MB', modified: '28 Sep 2026', status: 'Completed' },
  { id: 's8', name: 'Financial Model v7.xlsx', kind: 'xlsx', origin: 'SharePoint', size: '2.2 MB', modified: '30 Sep 2026', status: 'Completed' },
  { id: 's9', name: 'Org Chart Scan.png', kind: 'image', origin: 'Upload', size: '1.8 MB', modified: '01 Oct 2026', status: 'Completed' },
  { id: 's10', name: 'Management Meeting.mp4', kind: 'video', origin: 'SharePoint', size: '842 MB', modified: '29 Sep 2026', status: 'Completed' },
  { id: 's11', name: 'Management Meeting Transcript.docx', kind: 'transcript', origin: 'SharePoint', size: '96 KB', modified: '29 Sep 2026', status: 'Completed' },
]

export const sourceName = (id: string) => SAMPLE_SOURCES.find((s) => s.id === id)?.name ?? id

export const SAMPLE_FIELDS: ExtractedField[] = [
  { section: 'Company', label: 'Company name', value: 'RenOris Holdings', state: 'Multiple sources', evidence: [{ sourceId: 's1', page: 1, quote: 'RenOris Holdings plc — Annual Report 2025' }, { sourceId: 's3', page: 3, quote: 'RenOris Holdings (the “Company”)' }] },
  { section: 'Company', label: 'Industry', value: 'Financial Services', state: 'Source supported', evidence: [{ sourceId: 's3', page: 4, quote: 'a UK financial services group' }] },
  { section: 'Company', label: 'Jurisdiction', value: 'United Kingdom', state: 'Verified', evidence: [{ sourceId: 's1', page: 2, quote: 'Registered in England and Wales' }] },
  {
    section: 'Financial',
    label: 'Revenue (FY2025)',
    value: null,
    state: 'Conflict',
    evidence: [],
    candidates: [
      { value: '£480m', evidence: { sourceId: 's1', page: 47, quote: 'Revenue for the year was £480m' } },
      { value: '£492m', evidence: { sourceId: 's8', sheet: 'P&L', cell: 'D14', quote: 'Revenue FY25: 492.0' } },
    ],
  },
  { section: 'Financial', label: 'EBITDA (FY2025)', value: '£82m', state: 'Source supported', evidence: [{ sourceId: 's1', page: 49, quote: 'Adjusted EBITDA of £82m' }] },
  { section: 'Financial', label: 'Enterprise value', value: '£1.1bn', state: 'Source supported', evidence: [{ sourceId: 's3', page: 12, quote: 'implied enterprise value of c.£1.1bn' }] },
  { section: 'Financial', label: 'Net debt', value: null, state: 'Missing', evidence: [] },
  { section: 'Transaction', label: 'Transaction type', value: 'Majority acquisition (75%)', state: 'Source supported', evidence: [{ sourceId: 's3', page: 9, quote: 'the acquisition of a 75% interest' }] },
  { section: 'Transaction', label: 'Counterparty', value: 'Apollo Capital Partners', state: 'Review required', evidence: [{ sourceId: 's7', page: 6, quote: 'Apollo (preferred bidder)' }] },
  { section: 'Management', label: 'Integration timeline concern', value: 'Integration may take 18–24 months', state: 'Source supported', evidence: [{ sourceId: 's10', timestamp: '00:38:14', speaker: 'CFO', quote: 'We expect integration to take eighteen to twenty-four months.' }] },
  { section: 'Meeting', label: 'Decision', value: 'Proceed to Phase 2 due diligence', state: 'Multiple sources', evidence: [{ sourceId: 's10', timestamp: '00:52:40', speaker: 'CEO', quote: 'So we are agreed — we proceed to phase two.' }, { sourceId: 's11', page: 6, quote: 'DECISION: Proceed to Phase 2' }] },
  { section: 'Meeting', label: 'Action', value: 'CFO to share revised debt schedule', state: 'Source supported', evidence: [{ sourceId: 's11', page: 7, quote: 'ACTION (CFO): revised debt schedule by 10 Oct' }] },
]

/** AI analysis: derived, never presented as source fact. */
export const SAMPLE_ANALYSIS = [
  { title: 'Regulatory exposure', kind: 'Risk', basis: ['s5', 's3'] },
  { title: 'Client concentration (top 10 clients ≈ 41% of revenue)', kind: 'Risk', basis: ['s1', 's8'] },
  { title: 'Integration risk (18–24 month timeline)', kind: 'Risk', basis: ['s10'] },
  { title: 'Cross-sell into existing wealth platform', kind: 'Opportunity', basis: ['s4', 's6'] },
]

export type TemplateStatus = 'First template' | 'Coming next'

export interface AiTemplate {
  id: string
  name: string
  description: string
  category: string
  output: string
  updated: string
  approval: 'Approved' | 'Draft'
  owner: string
  status: TemplateStatus
}

export const TEMPLATES: AiTemplate[] = [
  { id: 'investment-memo', name: 'Investment Memo', description: 'Generate an investment memorandum from financial, commercial, management and transaction evidence.', category: 'Investment', output: 'DOCX · PDF', updated: '—', approval: 'Draft', owner: 'Investment Committee', status: 'First template' },
  { id: 'client-report', name: 'Client Report', description: 'Create a structured client overview from approved source material.', category: 'Client', output: 'DOCX · PDF', updated: '—', approval: 'Draft', owner: '—', status: 'Coming next' },
  { id: 'ddr', name: 'Due Diligence Report (DDR)', description: 'Produce a structured due diligence report with findings, evidence, risks and outstanding questions.', category: 'Diligence', output: 'DOCX · PDF', updated: '—', approval: 'Draft', owner: '—', status: 'Coming next' },
  { id: 'meeting-brief', name: 'Client Meeting Brief', description: 'Prepare a concise briefing before a client meeting.', category: 'Client', output: 'DOCX · PDF', updated: '—', approval: 'Draft', owner: '—', status: 'Coming next' },
  { id: 'meeting-summary', name: 'Meeting Summary', description: 'Create decisions, actions, risks and key discussion points from meeting recordings or transcripts.', category: 'Meetings', output: 'DOCX · PDF', updated: '—', approval: 'Draft', owner: '—', status: 'Coming next' },
  { id: 'research', name: 'Research Report', description: 'Generate a structured research report from approved evidence.', category: 'Research', output: 'DOCX · PDF', updated: '—', approval: 'Draft', owner: '—', status: 'Coming next' },
  { id: 'compliance', name: 'Compliance Review', description: 'Create a compliance assessment with evidence and exceptions.', category: 'Compliance', output: 'DOCX · PDF', updated: '—', approval: 'Draft', owner: '—', status: 'Coming next' },
  { id: 'risk', name: 'Risk Assessment', description: 'Generate a structured risk report and supporting evidence.', category: 'Risk', output: 'DOCX · PDF', updated: '—', approval: 'Draft', owner: '—', status: 'Coming next' },
  { id: 'deal', name: 'Deal Summary', description: 'Summarise transaction information, parties, financials and key issues.', category: 'Investment', output: 'DOCX · PDF', updated: '—', approval: 'Draft', owner: '—', status: 'Coming next' },
  { id: 'management', name: 'Management Summary', description: 'Create an executive management summary from multiple sources.', category: 'Executive', output: 'DOCX · PDF', updated: '—', approval: 'Draft', owner: '—', status: 'Coming next' },
  { id: 'custom', name: 'Custom Template', description: 'Create a document using an organisation-approved custom template.', category: 'Custom', output: 'DOCX · PDF', updated: '—', approval: 'Draft', owner: '—', status: 'Coming next' },
]

export const MEMO_SECTIONS: { name: string; state: 'Generated' | 'Review required' | 'Draft' | 'Not generated' }[] = [
  { name: 'Executive Summary', state: 'Draft' },
  { name: 'Investment Thesis', state: 'Draft' },
  { name: 'Company Overview', state: 'Draft' },
  { name: 'Transaction Overview', state: 'Draft' },
  { name: 'Market', state: 'Draft' },
  { name: 'Financial Performance', state: 'Review required' },
  { name: 'Valuation', state: 'Draft' },
  { name: 'Management', state: 'Draft' },
  { name: 'Key Strengths', state: 'Draft' },
  { name: 'Risks', state: 'Review required' },
  { name: 'Opportunities', state: 'Draft' },
  { name: 'Due Diligence Findings', state: 'Draft' },
  { name: 'Outstanding Questions', state: 'Draft' },
  { name: 'Recommendation', state: 'Not generated' },
  { name: 'Sources / Evidence', state: 'Draft' },
]

