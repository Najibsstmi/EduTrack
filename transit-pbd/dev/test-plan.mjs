import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = await PGlite.create()
try {
  await db.exec(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'))
  const school = randomUUID()
  await db.query('insert into schools(id,school_name,school_code) values($1,$2,$3)', [school,'Sekolah Ujian','JEA1091'])
  const fixtureNames = ['Guru Ujian Satu','Guru Ujian Dua','Guru Ujian Tiga','Guru Ujian Empat']
  for (const name of fixtureNames) await db.query('insert into profiles(id,school_id,full_name) values($1,$2,$3)', [randomUUID(),school,name])
  const fixtures = [[1,'JAZZ'],[1,'BALADA'],[1,'TANGO'],[2,'INANG'],[2,'ZAPIN'],[2,'MASRI'],[3,'BANGSAWAN'],[3,'BONEKA'],[3,'MUZIKAL'],[4,'SUTERA'],[4,'SONGKET'],[4,'CINDAI'],[5,'KARYAWAN'],[5,'SENIMAN'],[5,'BUDAYAWAN']]
  for (const form of [1,2,3,4,5]) await db.query('insert into subjects(id,school_id,subject_name,tingkatan) values($1,$2,$3,$4)',[randomUUID(),school,'SAINS',`Tingkatan ${form}`])
  for (const [form,name] of fixtures) await db.query('insert into classes(id,school_id,academic_year,tingkatan,class_name) values($1,$2,$3,$4,$5)',[randomUUID(),school,2027,`Tingkatan ${form}`,name])
  const replacements = [['Nuremelia Rawan',fixtureNames[0]],['Mohd Najib bin Jaafar',fixtureNames[1]],['MAZLITA BINTI MD SALLEH KPM-Guru',fixtureNames[2]],['NURJANNAH BINTI BERHANNUDIN',fixtureNames[3]]]
  let formFive = await readFile(new URL('../../scripts/transit-seed-science-tingkatan5.sql', import.meta.url), 'utf8')
  for (const [original, substitute] of replacements) formFive = formFive.replaceAll(original,substitute)
  await db.exec(formFive)
  await db.exec(formFive)
  assert.equal((await db.query('select count(*)::int as total from teacher_assignments')).rows[0].total,5)
  let sql = await readFile(new URL('../../scripts/transit-seed-science-assignments.sql', import.meta.url), 'utf8')
  for (const [original, substitute] of replacements) sql = sql.replaceAll(original,substitute)
  await db.exec(sql)
  await db.exec(sql)
  assert.equal((await db.query('select count(*)::int as total from teacher_assignments')).rows[0].total,17)
  const shared = await db.query("select c.class_name,count(a.id)::int as total from teacher_assignments a join classes c on c.id=a.class_id where c.class_name in ('SENIMAN','KARYAWAN') group by c.class_name order by c.class_name")
  assert.deepEqual(shared.rows.map((r) => r.total),[2,2])
  assert.equal((await db.query('select count(*)::int as total from student_profiles')).rows[0].total,0)
  console.log('Lulus: 17 tugasan contoh, kelas dikongsi dan import berulang tanpa data murid.')
} finally { await db.close() }
