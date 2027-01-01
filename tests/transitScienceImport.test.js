import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { prepareScienceImport } from '../transit-pbd/server/science-import.js'

test('ekstrak Sains disediakan sebagai draf dengan rujukan sumber dan pembetulan bidang 8', async () => {
  const text = await readFile(new URL('../outputs/transit-science-unverified.json', import.meta.url), 'utf8')
  const result = prepareScienceImport(text, 2)
  assert.equal(result.length, 13)
  assert.deepEqual(result.find((area) => area.code === '8').standards.map((s) => s.code), ['8.1', '8.2'])
  assert.deepEqual(result[0].standards[0].sp_codes, ['1.1.1', '1.1.2'])
  assert.equal(result[0].source_tab, 'Bidang 1')
})
