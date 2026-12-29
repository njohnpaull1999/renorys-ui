'use client'

/**
 * Classic theme: the same Unique Permissions panel as Modern (Part 6, addendum C), drawn with the
 * Classic badges and plain icons. One implementation, so both themes read the stored inventory the
 * same way.
 */

import type { ComponentProps } from 'react'

import { UniquePermissions as Shared, formatScanTime } from '@/components/workspace/unique-permissions'

export { formatScanTime }

export function UniquePermissions(props: Omit<ComponentProps<typeof Shared>, 'theme' | 'heading'>) {
  return <Shared {...props} theme="classic" />
}
