import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = await PGlite.create()
try {
  await db.exec('create role anon; create role authenticated; create role service_role;')
  await db.exec(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'))
  await db.exec(await readFile(new URL('../../supabase/migrations/20261231000100_transit_pbd_foundation.sql', import.meta.url), 'utf8'))
  await db.exec(await readFile(new URL('../../supabase/migrations/20261231000200_transit_pbd_save_draft.sql', import.meta.url), 'utf8'))
  await db.exec(await readFile(new URL('../../supabase/migrations/20261231000300_transit_pbd_submit.sql', import.meta.url), 'utf8'))
  await db.exec(await readFile(new URL('../../supabase/migrations/20261231000400_transit_teacher_access.sql', import.meta.url), 'utf8'))
  await db.exec(await readFile(new URL('../../supabase/migrations/20261231000500_transit_activation.sql', import.meta.url), 'utf8'))
  await db.exec(await readFile(new URL('../../supabase/migrations/20261231000600_transit_import_curriculum.sql', import.meta.url), 'utf8'))
  await db.exec(await readFile(new URL('../../supabase/migrations/20261231000700_transit_curriculum_review.sql', import.meta.url), 'utf8'))
  await db.exec(await readFile(new URL('../../supabase/migrations/20261231000800_transit_analysis.sql', import.meta.url), 'utf8'))
  await db.exec(`
    insert into schools(id,school_name) values ('00000000-0000-4000-8000-000000000001','Ujian A'), ('00000000-0000-4000-8000-000000000002','Ujian B');
    insert into profiles(id,school_id,full_name,is_school_admin) values ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','Guru A',true);
    insert into classes(id,school_id,academic_year,tingkatan,class_name) values ('20000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001',2027,'2','A');
    insert into subjects (id,school_id,subject_name) values ('30000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','Sains');
    insert into student_profiles values ('40000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','Murid A'), ('40000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000002','Murid B');
    insert into student_enrollments(id,school_id,student_profile_id,class_id,academic_year) values ('50000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',2027);
    insert into teacher_assignments(id,school_id,teacher_id,class_id,subject_id,academic_year) values ('60000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001',2027);
    insert into transit_curriculum_versions(id,school_id,subject_id,form_level,name) values ('70000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001',2,'Ujian');
    insert into transit_learning_areas(id,curriculum_version_id,theme,code,title) values ('80000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000001','Tema ujian','1','Bidang ujian');
    insert into transit_content_standards(id,learning_area_id,code,title) values ('90000000-0000-4000-8000-000000000001','80000000-0000-4000-8000-000000000001','1.1','Standard ujian');
  `)
  const insert = `insert into transit_assessments(id,school_id,academic_year,class_id,subject_id,curriculum_version_id,learning_area_id,content_standard_id,assessment_date,teacher_id) values ('a0000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001',2027,'20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000001','80000000-0000-4000-8000-000000000001','90000000-0000-4000-8000-000000000001','2027-02-01','10000000-0000-4000-8000-000000000001')`
  await assert.rejects(db.exec(insert), /belum disahkan/)
  await db.exec(`update transit_curriculum_versions set status='verified', verified_by='10000000-0000-4000-8000-000000000001', verified_at=now(), verification_reference='Dokumen ujian'`)
  await db.exec(insert)
  await assert.rejects(db.exec(insert), /duplicate key/)
  const result = `insert into transit_assessment_results(assessment_id,school_id,student_profile_id,student_enrollment_id,tp) values ('a0000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001',3)`
  await db.exec(result)
  await assert.rejects(db.exec(result), /duplicate key/)
  await assert.rejects(db.exec(result.replaceAll('40000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000002')), /Enrolmen murid/)
  const security = await db.query("select has_table_privilege('anon','public.transit_assessment_results','select') as allowed, relrowsecurity as rls from pg_class where oid='public.transit_assessment_results'::regclass")
  assert.deepEqual(security.rows, [{ allowed: false, rls: true }])
  const save = `select transit_save_assessment('a0000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001',$1,$2::jsonb,$3) as result`
  const payload = JSON.stringify([{ student_profile_id:'40000000-0000-4000-8000-000000000001', student_enrollment_id:'50000000-0000-4000-8000-000000000001', tp:4 }])
  const draft = await db.query(save, [1, payload, false])
  assert.equal(draft.rows[0].result.status, 'draft')
  assert.equal(draft.rows[0].result.version, 2)
  await assert.rejects(db.query(save, [1, payload, false]), /Konflik/)
  await assert.rejects(db.query(save, [2, '[]', true]), /Semua murid/)
  const confirmed = await db.query(save, [2, payload, true])
  assert.equal(confirmed.rows[0].result.status, 'confirmed')
  await assert.rejects(db.query(save, [3, payload, false]), /tidak boleh diubah/)
  const history = await db.query('select count(*)::int as total from transit_assessment_history')
  assert.equal(history.rows[0].total, 2)
  await assert.rejects(db.exec('delete from transit_assessment_history'), /tidak boleh diubah/)
  const submit = `select transit_submit_assessment('60000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','90000000-0000-4000-8000-000000000001','2027-02-02',$1,$2::jsonb,$3) as result`
  const created = await db.query(submit, [0, payload, false])
  assert.equal(created.rows[0].result.version, 2)
  await assert.rejects(db.query(submit, [0, payload, false]), /Konflik/)
  const confirmNew = await db.query(submit, [2, payload, true])
  assert.equal(confirmNew.rows[0].result.status, 'confirmed')
  await db.exec("update subjects set subject_type='selective' where id='30000000-0000-4000-8000-000000000001'")
  const selectiveSubmit = submit.replace('2027-02-02', '2027-02-03')
  assert.equal((await db.query(selectiveSubmit, [0, payload, false])).rows[0].result.status, 'draft')
  const afterFailure = await db.query("select count(*)::int as total from transit_assessments where assessment_date='2027-02-03'")
  assert.equal(afterFailure.rows[0].total, 1)
  await db.exec("insert into student_subject_enrollments(id,school_id,student_enrollment_id,subject_id,academic_year) values ('a1000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001',2027)")
  const sharedSubmit = submit.replace('2027-02-02', '2027-02-04')
  const shared = (await db.query(sharedSubmit, [0, payload, false])).rows[0].result
  await db.exec("insert into profiles(id,school_id,full_name) values ('10000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001','Guru B'); insert into teacher_assignments(id,school_id,teacher_id,class_id,subject_id,academic_year) values ('60000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001',2027); update teacher_assignments set is_active=false where id='60000000-0000-4000-8000-000000000001';")
  const sharedSave = await db.query('select transit_save_assessment($1,$2,$3,$4::jsonb,$5) as result', [shared.id,'10000000-0000-4000-8000-000000000002',shared.version,payload,false])
  assert.equal(sharedSave.rows[0].result.version, 3)
  for (let i = 0; i < 5; i++) {
    const limit = await db.query("select transit_reserve_login('f0000000-0000-4000-8000-000000000001') as allowed")
    assert.equal(limit.rows[0].allowed, true)
  }
  const locked = await db.query("select transit_reserve_login('f0000000-0000-4000-8000-000000000001') as allowed")
  assert.equal(locked.rows[0].allowed, false)
  await db.exec("insert into transit_teacher_access(id,school_id,profile_id,display_name,role) values ('f0000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Guru A','head')")
  await db.query("select transit_issue_activation($1,$2,$3)", ['f0000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'a'.repeat(64)])
  const activate = "select transit_redeem_activation($1,$2,$3,$4) as ok"
  const args = ['f0000000-0000-4000-8000-000000000001', 'a'.repeat(64), 'b'.repeat(32), 'c'.repeat(64)]
  assert.equal((await db.query(activate, args)).rows[0].ok, true)
  assert.equal((await db.query(activate, args)).rows[0].ok, false)
  const report = await db.query("select transit_analysis('00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001',2027) as rows")
  assert.equal(report.rows[0].rows.length, 2)
  await db.exec("update transit_teacher_access set role='coordinator' where id='f0000000-0000-4000-8000-000000000001'")
  assert.equal((await db.query("select transit_analysis('00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001',2027) as rows")).rows[0].rows.length, 0)
  await db.exec("insert into transit_supervision values ('f0000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001',2)")
  assert.equal((await db.query("select transit_analysis('00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001',2027) as rows")).rows[0].rows.length, 2)
  const importSql = "select transit_import_science_draft($1,$2,$3,$4,$5::jsonb) as result"
  const importArgs = ['00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001',2,'10000000-0000-4000-8000-000000000001', JSON.stringify([{ code:'1', title:'Bidang ujian', theme:'Tema ujian', standards:[{ code:'1.1',title:'SK ujian',sp_codes:['1.1.1'] }] }])]
  const imported = await db.query(importSql, importArgs)
  assert.equal(imported.rows[0].result.status, 'draft')
  const repeated = await db.query(importSql, importArgs)
  assert.equal(repeated.rows[0].result.version_id, imported.rows[0].result.version_id)
  const revision = (await db.query('select revision from transit_curriculum_versions where id=$1',[imported.rows[0].result.version_id])).rows[0].revision
  await assert.rejects(db.query('select transit_verify_science_draft($1,$2,$3,$4)', [imported.rows[0].result.version_id,importArgs[3],'Dokumen ujian',revision-1]), /berubah/)
  await db.query('select transit_verify_science_draft($1,$2,$3,$4)', [imported.rows[0].result.version_id,importArgs[3],'Dokumen ujian',revision])
  await assert.rejects(db.query(importSql, importArgs), /tidak boleh ditindih/)
  console.log('Lulus: pengasingan asas, cipta dan simpan, konflik versi, pengesahan, sejarah dan had cubaan login.')
} finally { await db.close() }
