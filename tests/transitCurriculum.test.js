import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { parseCurriculum } from '../transit-pbd/src/curriculum.js'

test('ekstrak bidang boleh dipratonton dan kekal belum disahkan', async () => {
  const records = parseCurriculum(await readFile(new URL('../outputs/transit-science-unverified.json', import.meta.url), 'utf8'))
  assert.equal(records.length, 44)
  assert.deepEqual(records.find((r) => r.form === 2 && r.tab === 'Bidang 8').standards, ['8.1 Daya', '8.2 Kesan daya'])
})

test('import menolak rekod tambahan dan sumber yang tidak selamat', async () => {
  const text = await readFile(new URL('../outputs/transit-science-unverified.json', import.meta.url), 'utf8')
  const input = JSON.parse(text)
  input.records[0].student_name = 'Murid'
  assert.throws(() => parseCurriculum(JSON.stringify(input)), /Medan tidak dikenali/)
  delete input.records[0].student_name
  input.records[0].source = 'javascript:alert(1)'
  assert.throws(() => parseCurriculum(JSON.stringify(input)), /Pautan sumber/)
})
