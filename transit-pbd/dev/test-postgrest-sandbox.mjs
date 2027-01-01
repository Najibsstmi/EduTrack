import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { createHandler } from '../server/handler.js'

// Disposable local sandbox only. Uses synthetic records; not a production test.
const url = process.env.LOCAL_SUPABASE_URL
if (!['http://127.0.0.1:54321', 'http://127.0.0.1:55421'].includes(url)) throw new Error('Ujian hanya dibenarkan pada sandbox tempatan')
const serviceKey = process.env.LOCAL_SUPABASE_SERVICE_KEY
const anonKey = process.env.LOCAL_SUPABASE_ANON_KEY
if (!serviceKey || !anonKey) throw new Error('Kunci sandbox tempatan diperlukan')
if (execFileSync('docker', ['inspect', '-f', '{{.State.Running}}', 'supabase_db_transit-supabase-test'], { encoding: 'utf8' }).trim() !== 'true') throw new Error('Kontena sandbox tidak aktif')
const options = { auth: { persistSession: false, autoRefreshToken: false } }
const db = createClient(url, serviceKey, options)
const anon = createClient(url, anonKey, options)
const email = `transit-${randomUUID()}@example.test`
const password = `Test-${randomUUID()}!`
const created = await db.auth.admin.createUser({ email, password, email_confirm: true })
if (created.error) throw created.error
import { execFileSync } from 'node:child_process'
try {
  const signed = await anon.auth.signInWithPassword({ email, password })
  if (signed.error) throw signed.error
  const token = signed.data.session.access_token
  const ids = Object.fromEntries('school teacher access cls subject student enrollment assignment version area standard'.split(' ').map(k => [k, randomUUID()]))
  ids.admin = created.data.user.id
  const target = 'supabase_db_transit-supabase-test'
  db.exec = sql => execFileSync('docker', ['exec', '-i', target, 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'], { input: sql })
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
  const handler = createHandler({ db: db, schoolId: ids.school, pepper: 'p'.repeat(40), origin, adminProfileIds: [ids.admin] })
  async function send(route, method = 'GET', body, headers = {}) {
    return handler(new Request(`${origin}/api/transit?${route}`, { method, headers: { ...(body ? { 'content-type':'application/json', origin } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) }))
  }
  const issued = await send('route=issue-activation', 'POST', { teacher_id: ids.access }, { authorization:'Bearer ' + token })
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
  assert.equal((await confirmed.json()).assessment.status, 'confirmed')
  const out = await send('route=logout', 'POST', {}, { cookie }); assert.equal(out.status, 200)
  assert.equal((await send('route=options&year=2027', 'GET', null, { cookie })).status, 401)
  console.log('Lulus aliran setempat: aktivasi, login, kelas, murid, draf, konflik, pengesahan dan logout.')
} finally {
  const removed = await db.auth.admin.deleteUser(created.data.user.id)
  if (removed.error) throw removed.error
}
