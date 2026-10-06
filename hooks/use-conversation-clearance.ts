'use client'

import { useCallback, useEffect, useLayoutEffect, useState, type RefObject } from 'react'

/** Always-present space under the last message, so it can scroll above the answer bar. */
const BASE_SPACER = 48
/** Gap between the question being asked and an open answer list. */
const MIN_SAFE = 48
const MAX_SAFE = 220

/**
 * Keeps the question being answered visible while an answer list is open.
 *
 * The create flow's answer list (`ChoicePicker`) floats above the answer bar,
 * over the end of the conversation. While it is open the conversation is
 * given that much extra bottom space plus a safe gap — a share of whatever
 * height is left, so small screens still fit — and is scrolled, smoothly and
 * on its own (never the page), so the latest question sits clear of the list.
 *
 * `contentRef` is the conversation's content element inside a `ScrollArea`;
 * the scrolling element is that area's viewport. `trigger` changes whenever
 * the conversation does (a new message, typing, a phase change).
 */
export function useConversationClearance(contentRef: RefObject<HTMLElement | null>, trigger: unknown) {
  const [popup, setPopup] = useState(0)
  const [safe, setSafe] = useState(0)
  const [viewportHeight, setViewportHeight] = useState(0)

  const viewport = useCallback(
    () => contentRef.current?.closest<HTMLElement>('[data-slot="scroll-area-viewport"]') ?? null,
    [contentRef],
  )

  // Track the visible height, so the gap is worked out from the screen in use.
  useEffect(() => {
    const vp = viewport()
    if (!vp) return
    const observer = new ResizeObserver(() => setViewportHeight(vp.clientHeight))
    observer.observe(vp)
    setViewportHeight(vp.clientHeight)
    return () => observer.disconnect()
  }, [viewport])

  useLayoutEffect(() => {
    if (popup === 0) {
      setSafe(0)
      return
    }
    const free = viewportHeight - popup
    setSafe(Math.max(MIN_SAFE, Math.min(MAX_SAFE, Math.round(free * 0.45))))
  }, [popup, viewportHeight])

  useEffect(() => {
    const vp = viewport()
    if (!vp) return
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const frame = requestAnimationFrame(() =>
      vp.scrollTo({ top: vp.scrollHeight, behavior: reduce ? 'auto' : 'smooth' }),
    )
    return () => cancelAnimationFrame(frame)
  }, [viewport, popup, safe, trigger])

  return {
    /** Pass to `ChoicePicker`: the open list's height in px, 0 when closed. */
    onPopupChange: setPopup,
    /** Put on the conversation's content element. */
    spacerStyle: { paddingBottom: popup ? popup + safe : BASE_SPACER },
  }
}
