/**
 * Identity isolation rules for a browser window (lib/auth/window-identity.ts).
 * Run: node --test e2e/unit/window-identity.test.mts   (Node 22.6+ strips the types itself)
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  identityInterruption,
  identityOf,
  sameIdentity,
  setIdentityInterruption,
  settleIdentity,
  type AccountLike,
} from '../../lib/auth/window-identity.ts'

const aisha: AccountLike = {
  homeAccountId: 'oid-aisha.tenant',
  localAccountId: 'oid-aisha',
  username: 'aisha@cloudaventa.example',
  name: 'Aisha Khan',
  idTokenClaims: { oid: 'OID-AISHA' },
}
const john: AccountLike = {
  homeAccountId: 'oid-john.tenant',
  localAccountId: 'oid-john',
  username: 'john@cloudaventa.example',
  name: 'John Smith',
}
const none = () => null
const cachedAll = (id: string) => [aisha, john].find((a) => a.homeAccountId === id) ?? null

test('the object id decides, from the token claim when there is one, case-insensitively', () => {
  assert.equal(identityOf(aisha).oid, 'OID-AISHA')
  assert.equal(identityOf(john).oid, 'oid-john')
  assert.ok(sameIdentity(identityOf(aisha), { ...identityOf(aisha), oid: 'oid-aisha', username: 'renamed@x' }))
  assert.ok(!sameIdentity(identityOf(aisha), identityOf(john)))
  assert.ok(!sameIdentity(null, identityOf(john)))
})

test('a new window takes the account it signed in with, or the shared one', () => {
  assert.deepEqual(settleIdentity(aisha, null, none, john), { kind: 'pinned', identity: identityOf(aisha) })
  assert.deepEqual(settleIdentity(null, null, none, john), { kind: 'pinned', identity: identityOf(john) })
  assert.deepEqual(settleIdentity(null, null, none, null), { kind: 'none' })
})

test("an existing window never follows the shared account to someone else", () => {
  // Another window signed in as John and made him MSAL's active account: Aisha's window stays Aisha.
  const out = settleIdentity(null, identityOf(aisha), cachedAll, john)
  assert.deepEqual(out, { kind: 'pinned', identity: identityOf(aisha) })
})

test('a sign-in in this window that returns someone else is refused, not adopted', () => {
  const out = settleIdentity(john, identityOf(aisha), cachedAll, john)
  assert.equal(out.kind, 'interrupted')
  assert.equal(out.kind === 'interrupted' && out.reason, 'other-account')
  assert.equal(out.kind === 'interrupted' && out.identity.oid, 'OID-AISHA')
  assert.equal(out.kind === 'interrupted' && out.other, john.username)
})

test('the same person returning keeps the window (a renewal), even under a new cache key', () => {
  const back = { ...aisha, homeAccountId: 'renewed-key' }
  const out = settleIdentity(back, identityOf(aisha), cachedAll, null)
  assert.equal(out.kind, 'pinned')
  assert.equal(out.kind === 'pinned' && out.identity.homeAccountId, 'renewed-key')
})

test("a window whose account has gone (signed out elsewhere) is interrupted", () => {
  const out = settleIdentity(null, identityOf(aisha), (id) => (id === john.homeAccountId ? john : null), john)
  assert.deepEqual(out, { kind: 'interrupted', identity: identityOf(aisha), reason: 'signed-out' })
})

test('an interruption keeps its first reason until it is cleared', () => {
  setIdentityInterruption({ reason: 'signed-out' })
  setIdentityInterruption({ reason: 'refused' })
  assert.deepEqual(identityInterruption(), { reason: 'signed-out' })
  setIdentityInterruption(null)
  assert.equal(identityInterruption(), null)
})
