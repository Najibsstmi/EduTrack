import assert from 'node:assert/strict'
import test from 'node:test'
import { applyBulkTp, buildTransitDraft, summarizeTransit } from '../transit-pbd/src/transitDraft.js'

test('TP3 hanya dipratetapkan untuk enrolmen tanpa rekod', () => {
  const students = [{ student_profile_id: 'a', student_enrollment_id: '1' }, { student_profile_id: 'b', student_enrollment_id: '2' }, { student_profile_id: 'c', student_enrollment_id: '3' }]
  const saved = [{ student_enrollment_id: '2', tp: 5, status: 'confirmed' }, { student_enrollment_id: '3', tp: null, status: 'draft' }]
  const result = buildTransitDraft(students, saved)
  assert.equal(result[0].tp, 3)
  assert.equal(result[0].status, 'draft')
  assert.deepEqual(result.slice(1), [{ ...students[1], ...saved[0] }, { ...students[2], ...saved[1] }])
  assert.deepEqual(summarizeTransit(result), { 1: 0, 2: 0, 3: 1, 4: 0, 5: 1, 6: 0, belum: 1 })
})

test('ringkasan menolak nilai TP yang tidak sah', () => {
  assert.throws(() => summarizeTransit([{ tp: 7 }]))
  assert.throws(() => summarizeTransit([{ tp: undefined }]))
})

test('murid baharu tidak dipaparkan sebagai TP3 dalam pentaksiran yang sudah disahkan', () => {
  const rows = buildTransitDraft([{ student_profile_id: 'new', student_enrollment_id: 'new-enrollment' }], [], 'confirmed')
  assert.equal(rows[0].tp, null)
  assert.equal(rows[0].status, 'unassessed')
})

test('pengisian pukal mengubah murid dipilih sahaja dan membenarkan belum ditaksir', () => {
  const rows = [{ student_enrollment_id: '1', tp: 3 }, { student_enrollment_id: '2', tp: 5 }]
  assert.deepEqual(applyBulkTp(rows, ['1'], null), [{ student_enrollment_id: '1', tp: null }, { student_enrollment_id: '2', tp: 5 }])
  assert.equal(rows[0].tp, 3)
  assert.throws(() => applyBulkTp(rows, ['missing'], 3))
  assert.throws(() => applyBulkTp(rows, ['1'], 7))
})

test('data enrolmen atau rekod berganda ditolak', () => {
  const student = { student_profile_id: 'a', student_enrollment_id: '1' }
  assert.throws(() => buildTransitDraft([student, student], []))
  assert.throws(() => buildTransitDraft([student], [{ student_enrollment_id: '1' }, { student_enrollment_id: '1' }]))
  assert.throws(() => buildTransitDraft([student], [{ student_enrollment_id: '1', student_profile_id: 'b' }]))
})
