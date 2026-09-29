import type { LucideIcon } from 'lucide-react'
import {
  AtSign,
  BadgeCheck,
  Building2,
  ClipboardList,
  FileText,
  Globe,
  Hash,
  LockKeyhole,
  ScrollText,
  ShieldCheck,
  ShieldHalf,
  TextCursorInput,
  UserCheck,
  UserRoundCog,
  UsersRound,
} from 'lucide-react'

import { cn } from '@/lib/utils'

/** What each policy rule is about, by the service's rule id. */
const ruleIcon: Record<string, LucideIcon> = {
  'name-present': TextCursorInput,
  'division-valid': Building2,
  'sensitivity-allowed': ShieldHalf,
  'two-owners': UsersRound,
  'owners-distinct': UserRoundCog,
  'approver-separate': UserCheck,
  'external-boundary': Globe,
  'sconf-internal-only': LockKeyhole,
  'guest-domains': AtSign,
  'deal-code': Hash,
  justification: FileText,
  retention: ClipboardList,
  certification: BadgeCheck,
  audit: ScrollText,
}

/** The icon for a policy rule; a shield for any rule it doesn't know. */
export function RuleIcon({ ruleId, className }: { ruleId: string; className?: string }) {
  const Icon = ruleIcon[ruleId] ?? ShieldCheck
  return <Icon className={cn('size-4 shrink-0 text-primary', className)} aria-hidden />
}
