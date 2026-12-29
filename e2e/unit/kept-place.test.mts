/**
 * Keeping the person's place across a full-page sign-in (lib/auth/kept-place.ts): restored for the
 * same identity only, never for someone else, and never when stale.
 * Run: node --test e2e/unit/kept-place.test.mts
 */
import { beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'

// A browser tab's sessionStorage and window, enough for the module.
const store = new Map<string, string>()
const sessionStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
}
const listeners = new Map<string, () => void>()
;(globalThis as unknown as { window: unknown }).window = {
  sessionStorage,
  addEventListener: (name: string, fn: () => void) => listeners.set(name, fn),
  location: { hash: '', pathname: '/', search: '' },
  history: { state: null, replaceState() {} },
}

const kept = await import('../../lib/auth/kept-place.ts')

beforeEach(() => {
  store.clear()
  kept.restorePlace(null)
})

test('the same identity gets its page back', () => {
  kept.setCurrentView('archive-restore')
  kept.savePlace('OID-AISHA')
  kept.restorePlace('oid-aisha')
  assert.equal(kept.restoredView(), 'archive-restore')
  assert.equal(store.size, 0, 'taken out of storage once read')
})

test("another identity never sees it, and it is gone afterwards", () => {
  kept.setCurrentView('archive-restore')
  kept.savePlace('OID-AISHA')
  kept.restorePlace('oid-john')
  assert.equal(kept.restoredView(), null)
  assert.equal(kept.restoredPart('file-archive-form'), undefined)
  kept.restorePlace('oid-aisha') // too late: it was dropped unread
  assert.equal(kept.restoredView(), null)
})

test('a place older than 30 minutes is not restored', () => {
  kept.setCurrentView('reports')
  kept.savePlace('OID-AISHA')
  kept.restorePlace('OID-AISHA', Date.now() + 31 * 60 * 1000)
  assert.equal(kept.restoredView(), null)
})

test('no identity (a fresh sign-in from the start) restores nothing', () => {
  kept.setCurrentView('reports')
  kept.savePlace('OID-AISHA')
  kept.restorePlace(null)
  assert.equal(kept.restoredView(), null)
  assert.equal(store.size, 0)
})

test('moving to another page ends the restored place', () => {
  kept.setCurrentView('archive-restore')
  kept.savePlace('OID-AISHA')
  kept.restorePlace('OID-AISHA')
  listeners.get('renorys:navigate')?.()
  assert.equal(kept.restoredView(), null)
})

test('forgetPlace (sign-out, sign in again) removes it', () => {
  kept.savePlace('OID-AISHA')
  kept.forgetPlace()
  kept.restorePlace('OID-AISHA')
  assert.equal(kept.restoredView(), null)
})
