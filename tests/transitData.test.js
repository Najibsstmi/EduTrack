import test from 'node:test'
import assert from 'node:assert/strict'
import { createTransitData } from '../transit-pbd/server/data.js'

const school = '00000000-0000-4000-8000-000000000001'
const other = '00000000-0000-4000-8000-000000000002'
const userId = '10000000-0000-4000-8000-000000000001'
const cls = '20000000-0000-4000-8000-000000000001'
const subject = '30000000-0000-4000-8000-000000000001'
const assignment = '40000000-0000-4000-8000-000000000001'
const version = '50000000-0000-4000-8000-000000000001'
const area = '60000000-0000-4000-8000-000000000001'
const standard = '70000000-0000-4000-8000-000000000001'
const student = '80000000-0000-4000-8000-000000000001'
const enrollment = '90000000-0000-4000-8000-000000000001'

function mockDb() {
  const tables = {
    teacher_assignments: [{ id: assignment, school_id: school, teacher_id: userId, class_id: cls, subject_id: subject, academic_year: 2027, is_active: true }],
    classes: [{ id: cls, school_id: school, academic_year: 2027, is_active: true, tingkatan: '2', class_name: 'Ujian' }],
    subjects: [{ id: subject, school_id: school, subject_name: 'SAINS', subject_type: 'core', is_active: true }],
    transit_curriculum_versions: [{ id: version, school_id: school, subject_id: subject, status: 'verified', form_level: 2 }],
    transit_learning_areas: [{ id: area, curriculum_version_id: version, code: '1', title: 'Ujian' }],
    transit_content_standards: [{ id: standard, learning_area_id: area, code: '1.1', title: 'Ujian' }],
    student_enrollments: [{ id: enrollment, school_id: school, academic_year: 2027, class_id: cls, student_profile_id: student, is_active: true }, { id: 'other', school_id: other, academic_year: 2027, class_id: cls, student_profile_id: 'other', is_active: true }],
    student_profiles: [{ id: student, school_id: school, full_name: 'Murid Ujian' }, { id: 'other', school_id: other, full_name: 'Sekolah Lain' }],
    transit_assessments: [], transit_assessment_results: [], student_subject_enrollments: [],
  }
  return { tables, from(name) {
    const filters = []
    return {
      select() { return this }, eq(k, v) { filters.push((r) => r[k] === v); return this },
      in(k, values) { filters.push((r) => values.includes(r[k])); return this }, order() { return this },
      rows() { return tables[name].filter((r) => filters.every((f) => f(r))) },
      maybeSingle() { return Promise.resolve({ data: this.rows()[0] || null, error: null }) },
      then(resolve, reject) { return Promise.resolve({ data: this.rows(), error: null }).then(resolve, reject) },
    }
  }, rpc: async () => ({ data: { id: 'test', version: 2, status: 'draft' }, error: null }) }
}

test('senarai dan murid dihadkan kepada Sains, guru, kelas dan sekolah', async () => {
  const db = mockDb(); const data = createTransitData({ db, schoolId: school })
  const options = await data.getOptions({ id: userId }, 2027)
  assert.equal(options.assignments.length, 1)
  assert.equal(options.areas.length, 1)
  const result = await data.getAssessment({ id: userId }, assignment, standard, '2027-02-01')
  assert.deepEqual(result.students.map((s) => s.full_name), ['Murid Ujian'])
  await assert.rejects(data.getAssessment({ id: 'unauthorized' }, assignment, standard, '2027-02-01'), /tidak sah/)
  db.tables.subjects[0].subject_name = 'MATEMATIK'
  assert.deepEqual((await data.getOptions({ id: userId }, 2027)).assignments, [])
})

test('kurikulum draf tidak boleh dibaca sebagai pentaksiran aktif', async () => {
  const db = mockDb(); db.tables.transit_curriculum_versions[0].status = 'draft'
  const data = createTransitData({ db, schoolId: school })
  assert.deepEqual((await data.getOptions({ id: userId }, 2027)).areas, [])
  await assert.rejects(data.getAssessment({ id: userId }, assignment, standard, '2027-02-01'), /tidak sah/)
})

test('Sains memaparkan semua murid kelas walaupun jenis subjek ditanda selective', async () => {
  const db = mockDb(); db.tables.subjects[0].subject_type = 'selective'
  const data = createTransitData({ db, schoolId: school })
  const result = await data.getAssessment({ id: userId }, assignment, standard, '2027-02-01')
  assert.deepEqual(result.students.map((s) => s.full_name), ['Murid Ujian'])
})
