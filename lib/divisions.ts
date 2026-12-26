// Divisions and their naming short-codes.
//
// NOTE: In the production application this list is sourced from a SharePoint
// list so governance can maintain it without a redeploy. It is hard-coded here
// as dummy data for the prototype — the shape (name + code) mirrors the columns
// the SharePoint list will expose.

export interface Division {
  name: string
  code: string
}

export const divisions: Division[] = [
  { name: 'Information Technology', code: 'IT' },
  { name: 'Global Advisory', code: 'GA' },
  { name: 'Wealth Management', code: 'WM' },
  { name: 'Five Arrows', code: 'FA' },
  { name: 'Finance', code: 'FIN' },
  { name: 'Human Resources', code: 'HR' },
  { name: 'Compliance', code: 'COMP' },
  { name: 'RBN', code: 'RBN' },
  // …many more to follow, fed from the SharePoint list.
]

// Sensitivity classification short-codes applied as the name suffix.
export const sensitivityCodes: Record<string, string> = {
  Internal: 'INT',
  Confidential: 'CONF',
  'Strictly Confidential': 'SCONF',
  'External Limited': 'EXT',
}

// Strip spaces / punctuation so the middle segment is a valid SharePoint-style
// site name (e.g. "My test SP site" -> "MytestSPsite").
export function sanitizeWorkspaceName(name: string): string {
  return name.replace(/[^a-zA-Z0-9]/g, '')
}

export interface WorkspaceNameSegments {
  divisionCode: string
  name: string
  sensitivityCode: string
}

// Compose the final workspace name, e.g. GA-MytestSPsite-CONF.
// Missing segments are returned empty so callers can show live placeholders.
export function composeWorkspaceName({
  divisionCode,
  name,
  sensitivityCode,
}: Partial<WorkspaceNameSegments>): string {
  return [
    divisionCode ?? '',
    name ? sanitizeWorkspaceName(name) : '',
    sensitivityCode ?? '',
  ]
    .filter(Boolean)
    .join('-')
}
