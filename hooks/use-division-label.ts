'use client'

/**
 * "Information Technology (IT)" for a division name, from Taxonomy (deprecated divisions included,
 * so existing workspaces and reports keep showing theirs). Read once per page load and shared; a
 * name Taxonomy doesn't know is shown as it is.
 */

import { useEffect, useState } from 'react'

import { getDivisions } from '@/lib/api/client'
import { divisionLabel, type Division } from '@/lib/api/types'

let loaded: Promise<Division[]> | null = null

function load(): Promise<Division[]> {
  loaded ??= getDivisions(undefined, 'all').catch(() => {
    loaded = null // try again on the next page
    return []
  })
  return loaded
}

export function useDivisionLabel(): (nameOrCode: string | null | undefined) => string {
  const [divisions, setDivisions] = useState<Division[]>([])
  useEffect(() => {
    let live = true
    void load().then((d) => live && setDivisions(d))
    return () => {
      live = false
    }
  }, [])
  return (value) => {
    if (!value) return ''
    const key = value.toLocaleLowerCase()
    const d = divisions.find((x) => x.name.toLocaleLowerCase() === key || x.code.toLocaleLowerCase() === key)
    return d ? divisionLabel(d.name, d.code) : value
  }
}
