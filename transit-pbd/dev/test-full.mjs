import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { createTestAdapter } from './pglite-adapter.mjs'
import { createHandler } from '../server/handler.js'

const ids = {
  school: '00000000-0000-4000-8000-000000000001', admin: '10000000-0000-4000-8000-000000000001', teacher: '10000000-0000-4000-8000-000000000002',
  access: '11000000-0000-4000-8000-000000000001', cls: '20000000-0000-4000-8000-000000000001', subject: '30000000-0000-4000-8000-000000000001',
  student: '40000000-0000-4000-8000-000000000001', enrollment: '50000000-0000-4000-8000-000000000001', assignment: '60000000-0000-4000-8000-000000000001',
  version: '70000000-0000-4000-8000-000000000001', area: '80000000-0000-4000-8000-000000000001', standard: '90000000-0000-4000-8000-000000000001',
}
const db = await PGlite.create()
try {
  await db.exec('create role anon; create role authenticated; create role service_role;')
  await db.exec(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'))
  for (const file of ['20261231000100_transit_pbd_foundation.sql','20261231000200_transit_pbd_save_draft.sql','20261231000300_transit_pbd_submit.sql','20261231000400_transit_teacher_access.sql','20261231000500_transit_activation.sql','20261231000600_transit_import_curriculum.sql','20261231000700_transit_curriculum_review.sql','20261231000800_transit_analysis.sql']) {
    await db.exec(await readFile(new URL(`../../supabase/migrations/${file}`, import.meta.url), 'utf8'))
  }
  await db.exec(await readFile(new URL('../../supabase/migrations/20270102000100_transit_edit_confirmed.sql', import.meta.url), 'utf8'))
  await db.exec(`
    insert into schools(id,school_name) values ('${ids.school}', 'Sekolah Ujian');
    insert into profiles (id,school_id,full_name,is_school_admin,role) values ('${ids.admin}','${ids.school}','Admin Ujian',true,'admin'),('${ids.teacher}','${ids.school}','Guru Ujian',false,'teacher');
    insert into transit_teacher_access(id,school_id,profile_id,display_name,role) values ('${ids.access}','${ids.school}','${ids.teacher}','Guru Ujian','head');
    insert into classes(id,school_id,academic_year,tingkatan,class_name) values ('${ids.cls}','${ids.school}',2027,'2','Kelas Ujian');
    insert into subjects(id,school_id,subject_name,subject_type,tingkatan) values ('${ids.subject}','${ids.school}','SAINS','core','2');
    insert into student_profiles values ('${ids.student}','${ids.school}','Murid Ujian');
    insert into student_enrollments(id,school_id,student_profile_id,class_id,academic_year) values ('${ids.enrollment}','${ids.school}','${ids.student}','${ids.cls}',2027);
    insert into teacher_assignments(id,school_id,teacher_id,class_id,subject_id,academic_year) values ('${ids.assignment}','${ids.school}','${ids.teacher}','${ids.cls}','${ids.subject}',2027);
    insert into transit_curriculum_versions(id,school_id,subject_id,form_level,name,status,verified_by,verified_at,verification_reference) values ('${ids.version}','${ids.school}','${ids.subject}',2,'Dokumen Ujian','verified','${ids.admin}',now(),'Dokumen ujian');
    insert into transit_learning_areas(id,curriculum_version_id,theme,code,title) values ('${ids.area}','${ids.version}','Tema Ujian','1','Bidang Ujian');
    insert into transit_content_standards(id,learning_area_id,code,title) values ('${ids.standard}','${ids.area}','1.1','SK Ujian');
  `)
  const origin = 'https://transit.example.test'
  const handler = createHandler({ db: createTestAdapter(db, ids.admin), schoolId: ids.school, pepper: 'p'.repeat(40), origin, adminProfileIds: [ids.admin] })
  async function send(route, method = 'GET', body, headers = {}) {
    return handler(new Request(`${origin}/api/transit?${route}`, { method, headers: { ...(body ? { 'content-type':'application/json', origin } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) }))
  }
  const issued = await send('route=issue-activation', 'POST', { teacher_id: ids.access }, { authorization:'Bearer test-admin-token' })
  assert.equal(issued.status, 200); const code = (await issued.json()).code
  const activated = await send('route=activate', 'POST', { teacher_id: ids.access, code, pin:'ujian-PIN-2027' })
  assert.equal(activated.status, 200)
  const login = await send('route=login', 'POST', { teacher_id:ids.access, pin:'ujian-PIN-2027', remember:false })
  assert.equal(login.status, 200); const cookie = login.headers.get('set-cookie').split(';')[0]
  const options = await send('route=options&year=2027', 'GET', null, { cookie })
  assert.equal(options.status, 200); assert.equal((await options.json()).assignments.length, 1)
  const query = `route=assessment&assignment_id=${ids.assignment}&standard_id=${ids.standard}&date=2027-03-01`
  const get = await send(query, 'GET', null, { cookie }); assert.equal(get.status, 200)
  const initial = await get.json(); assert.equal(initial.students.length, 1); assert.equal(initial.assessment, null)
  const payload = { assignment_id: ids.assignment, standard_id: ids.standard, date:'2027-03-01', expected_version:0, confirm:false, results:[{ student_profile_id:ids.student,student_enrollment_id:ids.enrollment,tp:3 }] }
  const saved = await send('route=assessment', 'POST', payload, { cookie }); assert.equal(saved.status, 200)
  const version = (await saved.json()).assessment.version; assert.equal(version, 2)
  assert.equal((await send('route=assessment', 'POST', payload, { cookie })).status, 409)
  const reloaded = await send(query, 'GET', null, { cookie }); assert.equal((await reloaded.json()).results[0].tp, 3)
  const confirmed = await send('route=assessment', 'POST', { ...payload, expected_version:version,confirm:true }, { cookie }); assert.equal(confirmed.status, 200)
  const confirmedRecord = (await confirmed.json()).assessment; assert.equal(confirmedRecord.status, 'confirmed')
  const changed = await send('route=assessment', 'POST', { ...payload, expected_version:confirmedRecord.version, confirm:true, results:payload.results.map((r) => ({ ...r, tp:4 })) }, { cookie })
  assert.equal(changed.status, 200)
  assert.equal((await changed.json()).assessment.status, 'confirmed')
  assert.equal((await (await send(query, 'GET', null, { cookie })).json()).results[0].tp, 4)
  assert.equal((await send('route=assessment', 'POST', { ...payload, expected_version:confirmedRecord.version, confirm:true }, { cookie })).status, 409)
  const history = await db.query('select before_data,after_data from transit_assessment_history where assessment_id=$1 order by created_at desc limit 1', [confirmedRecord.id])
  assert.equal(history.rows[0].before_data[0].tp, 3); assert.equal(history.rows[0].after_data[0].tp, 4)
  const second = await send('route=assessment', 'POST', { ...payload, date:'2027-03-02', expected_version:0, confirm:true, results:payload.results.map(r=>({...r,tp:5})) }, { cookie })
  assert.equal(second.status,200)
  const draft = await send('route=assessment', 'POST', { ...payload, date:'2027-03-03', expected_version:0, confirm:false, results:payload.results.map(r=>({...r,tp:6})) }, { cookie })
  assert.equal(draft.status,200)
  const list = await send('route=history&year=2027', 'GET', null, { cookie })
  assert.equal(list.status,200); const historyRows = (await list.json()).rows; assert.equal(historyRows.length,3)
  assert.equal(historyRows.find(row => row.date === '2027-03-02').tp5,1)
  const areaReport = await send(`route=area-report&year=2027&assignment_id=${ids.assignment}&area_id=${ids.area}`, 'GET', null, { cookie })
  assert.equal(areaReport.status,200); const report = await areaReport.json()
  assert.equal(report.students.length,1); assert.equal(report.students[0].tp[ids.standard],5)
  assert.equal((await send(`route=area-report&year=2027&assignment_id=${ids.assignment}&area_id=00000000-0000-4000-8000-000000000099`, 'GET', null, { cookie })).status,403)
  const out = await send('route=logout', 'POST', {}, { cookie }); assert.equal(out.status, 200)
  assert.equal((await send('route=options&year=2027', 'GET', null, { cookie })).status, 401)
  console.log('Lulus aliran setempat: aktivasi, login, kelas, murid, draf, konflik, pengesahan dan logout.')
} finally { await db.close() }
