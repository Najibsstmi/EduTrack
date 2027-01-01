import test from 'node:test'
import assert from 'node:assert/strict'
import { hashPin, hashToken, newSalt, newToken, verifyPin } from '../transit-pbd/server/crypto.js'

test('PIN dihash dengan salt dan pepper serta disemak tanpa teks asal', async () => {
  const pepper = 'p'.repeat(40)
  const salt = newSalt()
  const hash = await hashPin('PIN-UJIAN-123', salt, pepper)
  assert.notEqual(hash, 'PIN-UJIAN-123')
  assert.equal(await verifyPin('PIN-UJIAN-123', salt, hash, pepper), true)
  assert.equal(await verifyPin('PIN-SALAH-123', salt, hash, pepper), false)
  assert.notEqual(await hashPin('PIN-UJIAN-123', newSalt(), pepper), hash)
  assert.notEqual(hashToken(newToken()), hashToken(newToken()))
})
