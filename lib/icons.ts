/**
 * One icon per concept, used everywhere (docs/design-system.md → Icons).
 *
 * Import icons for product concepts from here rather than from lucide
 * directly, so a certification is always the same shape wherever it appears.
 * Generic UI glyphs (chevrons, close, more, search) can come from lucide.
 */
import {
  Archive,
  ArchiveRestore,
  ArrowLeftRight,
  BadgeCheck,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleX,
  ClipboardCheck,
  File,
  FileStack,
  Folder,
  FolderTree,
  History,
  House,
  KeyRound,
  LayoutGrid,
  Library,
  Lock,
  Plus,
  RefreshCcw,
  ScanSearch,
  ScrollText,
  Settings,
  ShieldCheck,
  Server,
  SlidersHorizontal,
  TriangleAlert,
  Unlink,
  Users,
  type LucideIcon,
} from 'lucide-react'

export const ConceptIcon = {
  home: House,
  workspaces: LayoutGrid,
  create: Plus,
  manage: SlidersHorizontal,
  accessReview: ShieldCheck,
  certification: BadgeCheck,
  recertify: RefreshCcw,
  violation: TriangleAlert,
  approval: ClipboardCheck,
  migration: ArrowLeftRight,
  archive: Archive,
  /** Bringing archived content back into Microsoft 365. */
  restore: ArchiveRestore,
  template: FileStack,
  policy: ScrollText,
  accessGovernance: KeyRound,
  audit: History,
  settings: Settings,
  people: Users,
  sensitivity: Lock,
  /** A library, folder or file that doesn't inherit its parent's permissions. */
  brokenInheritance: Unlink,
  scan: ScanSearch,
  library: Library,
  folder: Folder,
  file: File,
  /** Migration sources. SharePoint uses its product mark, `SharePointLogo`. */
  fileShare: FolderTree,
  onPremises: Server,
} satisfies Record<string, LucideIcon>

/** Icons that *are* a status; always shown with a word (see StatusBadge). */
export const StatusIcon = {
  success: CircleCheck,
  warning: CircleAlert,
  danger: CircleX,
  info: CircleDashed,
  neutral: CircleDashed,
} satisfies Record<string, LucideIcon>
