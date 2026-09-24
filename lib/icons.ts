/**
 * One icon per concept, used everywhere (docs/design-system.md → Icons).
 *
 * Import icons for product concepts from here rather than from lucide
 * directly, so a certification is always the same shape wherever it appears.
 * Generic UI glyphs (chevrons, close, more, search) can come from lucide.
 */
import {
  Archive,
  ArrowLeftRight,
  BadgeCheck,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleX,
  ClipboardCheck,
  FileStack,
  History,
  House,
  KeyRound,
  LayoutGrid,
  Lock,
  Plus,
  RefreshCcw,
  ScrollText,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  TriangleAlert,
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
  template: FileStack,
  policy: ScrollText,
  accessGovernance: KeyRound,
  audit: History,
  settings: Settings,
  people: Users,
  sensitivity: Lock,
} satisfies Record<string, LucideIcon>

/** Icons that *are* a status; always shown with a word (see StatusBadge). */
export const StatusIcon = {
  success: CircleCheck,
  warning: CircleAlert,
  danger: CircleX,
  info: CircleDashed,
  neutral: CircleDashed,
} satisfies Record<string, LucideIcon>
