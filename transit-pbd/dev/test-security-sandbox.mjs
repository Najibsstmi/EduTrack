import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { createHandler } from '../server/handler.js'
import { hashPin, newSalt } from '../server/crypto.js'

// Only synthetic identities in the explicitly named, loopback-only sandbox.
const url = process.env.LOCAL_SUPABASE_URL
if (!['http://127.0.0.1:54321', 'http://127.0.0.1:55421'].includes(url)) throw new Error('Ujian mesti menggunakan sandbox setempat.')
if (execFileSync('docker', ['inspect', '-f', '{{.State.Running}}', 'supabase_db_transit-supabase-test'], { encoding: 'utf8' }).trim() !== 'true') throw new Error('Kontena sandbox tidak aktif.')
const serviceKey = process.env.LOCAL_SUPABASE_SERVICE_KEY
const anonKey = process.env.LOCAL_SUPABASE_ANON_KEY
if (!serviceKey || !anonKey) throw new Error('Kunci sandbox diperlukan.')
const options = { auth: { persistSession: false, autoRefreshToken: false } }
const db = createClient(url, serviceKey, options)
const anon = createClient(url, anonKey, options)
const email = `transit-security-${randomUUID()}@example.test`
const password = `Test-${randomUUID()}!`
const created = await db.auth.admin.createUser({ email, password, email_confirm: true })
if (created.error) throw created.error
try {
  const signed = await anon.auth.signInWithPassword({ email, password })
  if (signed.error) throw signed.error
  const authenticated = createClient(url, anonKey, { ...options, global: { headers: { Authorization: `Bearer ${signed.data.session.access_token}` } } })
  const tables = ['transit_curriculum_versions','transit_learning_areas','transit_content_standards','transit_learning_standards','transit_tp_descriptors','transit_assessments','transit_assessment_results','transit_assessment_history','transit_teacher_access','transit_teacher_sessions','transit_login_limits','transit_activation_codes','transit_access_history','transit_supervision']
  const metadata = execFileSync('docker', ['exec', '-i', 'supabase_db_transit-supabase-test', 'psql', '-U', 'postgres', '-d', 'postgres', '-At', '-v', 'ON_ERROR_STOP=1'], { input: `select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname = any(array[${tables.map(t => `'${t}'`).join(',')}]) and c.relrowsecurity and not exists (select 1 from (values ('anon'),('authenticated')) r(role_name) cross join (values ('SELECT'),('INSERT'),('UPDATE'),('DELETE')) p(privilege_name) where has_table_privilege(r.role_name,c.oid,p.privilege_name));`, encoding:'utf8' }).trim()
  assert.equal(Number(metadata), tables.length, 'RLS atau grants jadual tidak sepadan')
  for (const table of tables) {
    for (const client of [anon, authenticated]) {
      const result = await client.from(table).select('*').limit(1)
      assert.ok(result.error, `${table}: akses terus tidak disekat`)
    }
  }
  for (const client of [anon, authenticated]) {
    assert.ok((await client.from('transit_teacher_sessions').insert({})).error)
    assert.ok((await client.rpc('transit_reserve_login', { p_access_id: randomUUID() })).error)
    for (const trigger of ['transit_check_assessment_integrity','transit_check_result_integrity','transit_prevent_history_change']) {
      assert.ok((await client.rpc(trigger)).error, `${trigger}: fungsi trigger boleh dipanggil terus`)
    }
  }

  const ids = Object.fromEntries('schoolA schoolB teacherA teacherB teacherC accessA accessB accessC classA classB subjectA subjectB studentA studentB enrollmentA enrollmentB assignmentA assignmentB versionA versionB areaA areaB standardA standardB'.split(' ').map(k => [k, randomUUID()]))
  const pepper = 'p'.repeat(40), salt = newSalt(), pin = 'contoh-PIN-2027'
  const hash = await hashPin(pin, salt, pepper)
  execFileSync('docker', ['exec', '-i', 'supabase_db_transit-supabase-test', 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'], { input: `
    insert into schools(id,school_name) values ('${ids.schoolA}','Sekolah A Ujian'),('${ids.schoolB}','Sekolah B Ujian');
    insert into profiles(id,school_id,full_name) values ('${ids.teacherA}','${ids.schoolA}','Guru A Ujian'),('${ids.teacherB}','${ids.schoolB}','Guru B Ujian'),('${ids.teacherC}','${ids.schoolA}','Guru C Ujian');
    insert into transit_teacher_access(id,school_id,profile_id,display_name,role,pin_salt,pin_hash,activated_at) values
      ('${ids.accessA}','${ids.schoolA}','${ids.teacherA}','Guru A Ujian','coordinator','${salt}','${hash}',now()),
      ('${ids.accessB}','${ids.schoolB}','${ids.teacherB}','Guru B Ujian','coordinator','${salt}','${hash}',now()),
      ('${ids.accessC}','${ids.schoolA}','${ids.teacherC}','Guru C Ujian','coordinator','${salt}','${hash}',now());
    insert into classes(id,school_id,academic_year,tingkatan,class_name) values ('${ids.classA}','${ids.schoolA}',2027,'2','A Ujian'),('${ids.classB}','${ids.schoolB}',2027,'2','B Ujian');
    insert into subjects(id,school_id,subject_name,subject_type,tingkatan) values ('${ids.subjectA}','${ids.schoolA}','SAINS','core','2'),('${ids.subjectB}','${ids.schoolB}','SAINS','core','2');
    insert into student_profiles values ('${ids.studentA}','${ids.schoolA}','Murid A Ujian'),('${ids.studentB}','${ids.schoolB}','Murid B Ujian');
    insert into student_enrollments(id,school_id,student_profile_id,class_id,academic_year) values ('${ids.enrollmentA}','${ids.schoolA}','${ids.studentA}','${ids.classA}',2027),('${ids.enrollmentB}','${ids.schoolB}','${ids.studentB}','${ids.classB}',2027);
    insert into teacher_assignments(id,school_id,teacher_id,class_id,subject_id,academic_year) values ('${ids.assignmentA}','${ids.schoolA}','${ids.teacherA}','${ids.classA}','${ids.subjectA}',2027),('${ids.assignmentB}','${ids.schoolB}','${ids.teacherB}','${ids.classB}','${ids.subjectB}',2027);
    insert into transit_curriculum_versions(id,school_id,subject_id,form_level,name,status,verified_by,verified_at,verification_reference) values ('${ids.versionA}','${ids.schoolA}','${ids.subjectA}',2,'Ujian A','verified','${ids.teacherA}',now(),'Dokumen ujian'),('${ids.versionB}','${ids.schoolB}','${ids.subjectB}',2,'Ujian B','verified','${ids.teacherB}',now(),'Dokumen ujian');
    insert into transit_learning_areas(id,curriculum_version_id,theme,code,title) values ('${ids.areaA}','${ids.versionA}','Tema A','1','Bidang A'),('${ids.areaB}','${ids.versionB}','Tema B','1','Bidang B');
    insert into transit_content_standards(id,learning_area_id,code,title) values ('${ids.standardA}','${ids.areaA}','1.1','SK A'),('${ids.standardB}','${ids.areaB}','1.1','SK B');
  `, stdio: ['pipe', 'ignore', 'pipe'] })
  const origin = 'https://transit.example.test'
  const handler = createHandler({ db, schoolId: ids.schoolA, pepper, origin })
  const send = (route, method = 'GET', body, headers = {}) => handler(new Request(`${origin}/api/transit?${route}`, { method, headers: { ...(body ? { 'content-type':'application/json', origin } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) }))
  assert.equal((await send('route=options&year=2027')).status, 401)
  assert.equal((await send('route=login', 'POST', { teacher_id:ids.accessB, pin, remember:false })).status, 401)
  assert.equal((await send('route=login', 'POST', { teacher_id:ids.accessA, pin:'PIN-salah', remember:false })).status, 401)
  const login = await send('route=login', 'POST', { teacher_id:ids.accessA, pin, remember:false })
  assert.equal(login.status, 200)
  assert.match(login.headers.get('set-cookie'), /HttpOnly; Secure; SameSite=Strict/)
  const cookie = login.headers.get('set-cookie').split(';')[0]
  const allowed = await send('route=options&year=2027','GET',null,{cookie})
  const optionData = await allowed.json()
  assert.deepEqual(optionData.assignments.map((a) => a.id), [ids.assignmentA])
  const query = (a,s) => `route=assessment&assignment_id=${a}&standard_id=${s}&date=2027-03-01`
  assert.equal((await send(query(ids.assignmentB, ids.standardB),'GET',null,{cookie})).status,403)
  assert.equal((await send(query(ids.assignmentA, ids.standardB),'GET',null,{cookie})).status,403)
  const own = await send(query(ids.assignmentA,ids.standardA),'GET',null,{cookie})
  assert.deepEqual((await own.json()).students.map(s => s.student_profile_id), [ids.studentA])
  const otherLogin = await send('route=login', 'POST', { teacher_id:ids.accessC, pin, remember:false })
  assert.equal(otherLogin.status,200)
  const otherCookie = otherLogin.headers.get('set-cookie').split(';')[0]
  assert.deepEqual((await (await send('route=options&year=2027','GET',null,{cookie:otherCookie})).json()).assignments,[])
  assert.equal((await send(query(ids.assignmentA,ids.standardA),'GET',null,{cookie:otherCookie})).status,403)
  assert.equal((await send(`route=area-report&year=2027&assignment_id=${ids.assignmentA}&area_id=${ids.areaA}`,'GET',null,{cookie:otherCookie})).status,403)
  assert.equal((await send(`route=area-report&year=2027&assignment_id=${ids.assignmentB}&area_id=${ids.areaB}`,'GET',null,{cookie})).status,403)
  assert.deepEqual((await (await send('route=history&year=2027','GET',null,{cookie:otherCookie})).json()).rows,[])
  for (let attempt = 0; attempt < 4; attempt++) {
    assert.equal((await send('route=login','POST',{teacher_id:ids.accessC,pin:'PIN-salah',remember:false})).status,401)
  }
  assert.equal((await send('route=login','POST',{teacher_id:ids.accessC,pin,remember:false})).status,429)
  const payload = { assignment_id:ids.assignmentA,standard_id:ids.standardA,date:'2027-03-01',expected_version:0,confirm:false,results:[{student_profile_id:ids.studentB,student_enrollment_id:ids.enrollmentB,tp:3}] }
  assert.equal((await send('route=assessment','POST',payload,{cookie})).status,400)
  const after = await send(query(ids.assignmentA,ids.standardA),'GET',null,{cookie})
  assert.equal((await after.json()).assessment,null)
  const valid = { ...payload, results:[{student_profile_id:ids.studentA,student_enrollment_id:ids.enrollmentA,tp:3}] }
  const draftResponse = await send('route=assessment','POST',valid,{cookie})
  assert.equal(draftResponse.status,200)
  const draft = (await draftResponse.json()).assessment
  assert.equal(draft.status,'draft')
  const confirmResponse = await send('route=assessment','POST',{...valid,expected_version:draft.version,confirm:true},{cookie})
  assert.equal(confirmResponse.status,200)
  const confirmed = (await confirmResponse.json()).assessment
  assert.equal(confirmed.status,'confirmed')
  const revision = await send('route=assessment','POST',{...valid,expected_version:confirmed.version,confirm:true,results:valid.results.map(r=>({...r,tp:4}))},{cookie})
  assert.equal(revision.status,200)
  const report = await send(`route=area-report&year=2027&assignment_id=${ids.assignmentA}&area_id=${ids.areaA}`,'GET',null,{cookie})
  assert.equal(report.status,200); assert.equal((await report.json()).students[0].tp[ids.standardA],4)
  const ownHistory = await send('route=history&year=2027','GET',null,{cookie})
  assert.equal(ownHistory.status,200); assert.equal((await ownHistory.json()).rows.length,1)
  assert.equal((await send('route=assessment','POST',{...valid,expected_version:confirmed.version},{cookie})).status,409)
  const history = await db.from('transit_assessment_history').select('id,action').eq('assessment_id',confirmed.id).order('id')
  assert.ifError(history.error)
  assert.deepEqual(history.data.map(row => row.action),['saved_draft','confirmed','confirmed'])
  assert.ok((await db.from('transit_assessment_history').update({action:'changed'}).eq('assessment_id',confirmed.id)).error)
  const forbiddenOrigin = await handler(new Request(`${origin}/api/transit?route=logout`,{method:'POST',headers:{'content-type':'application/json',origin:'https://other.example.test',cookie},body:'{}'}))
  assert.equal(forbiddenOrigin.status,403)
  const reset = await db.from('transit_teacher_access').update({credential_version:2}).eq('id',ids.accessA)
  assert.ifError(reset.error)
  assert.equal((await send('route=options&year=2027','GET',null,{cookie})).status,401)
  console.log('Lulus: RLS, grants, had PIN, pembatalan sesi, pengasingan sekolah, tugasan, rekod, sejarah dan Origin.')
} finally {
  const removed = await db.auth.admin.deleteUser(created.data.user.id)
  if (removed.error) throw removed.error
}
