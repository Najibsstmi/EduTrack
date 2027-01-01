import test from 'node:test'
import assert from 'node:assert/strict'
import { buildTransitCsv } from '../transit-pbd/src/export.js'

test('CSV merangkumi status dan mengelakkan nama murid ditafsir sebagai formula', () => {
  const result = buildTransitCsv({ school: 'Sekolah Ujian', year: 2027, teacher: 'Guru Ujian', className: 'A', subject: 'Sains', area: 'Bidang', standard: '1.1', date: '2027-01-01', status: 'Draf', rows: [{ full_name: '=1+1', tp: null, evidence_note: '"Nota", ujian' }] })
  assert.match(result, /"'=1\+1"/)
  assert.match(result, /"Belum ditaksir"/)
  assert.match(result, /""Nota"", ujian/)
  assert.match(result, /"Status","Draf"/)
})
