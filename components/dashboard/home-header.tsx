'use client'

import { useEffect, useState } from 'react'

import { useCurrentUser } from '@/hooks/use-current-user'

/**
 * The Home header: a shallow band with the greeting and one line of context,
 * on a pale sky tint towards the right. The greeting is the dominant element.
 */
export function HomeHeader() {
  // Set after mount: the server doesn't know the viewer's local hour, and a
  // mismatched greeting would fail hydration.
  const [greeting, setGreeting] = useState('Welcome back')
  useEffect(() => {
    const h = new Date().getHours()
    setGreeting(h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening')
  }, [])

  const { user } = useCurrentUser()
  // The signed-in user's own name, never an invented one: without a user the
  // greeting simply has no name.
  const firstName = user?.displayName.trim().split(/\s+/)[0] || null

  return (
    <div className="relative isolate overflow-hidden bg-linear-to-r from-canvas via-brand-muted/70 to-primary/15">
      <div className="mx-auto flex w-full max-w-[1600px] flex-col px-4 pt-4 pb-4 md:px-6 lg:px-8">
        <h1 className="text-[26px] leading-8 font-semibold tracking-tight text-foreground">
          {firstName ? `${greeting}, ${firstName}` : greeting}
        </h1>
        <p className="mt-0.5 text-[13px] text-foreground/75">
          Here&apos;s the status of your workspace governance.
        </p>
      </div>
    </div>
  )
}
