import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'

const db = await PGlite.create(fileURLToPath(new URL('../.local-dev/db/', import.meta.url)))
try {
  const result = await db.query(`select p.full_name from student_enrollments e
    join student_profiles p on p.id=e.student_profile_id and p.school_id=e.school_id
    join teacher_assignments a on a.school_id=e.school_id and a.class_id=e.class_id and a.academic_year=e.academic_year
    where a.teacher_id=$1 and a.subject_id=$2 and a.is_active and e.is_active order by p.full_name`,
  ['10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001'])
  assert.deepEqual(result.rows, [{ full_name: 'Murid Ujian A' }])
  console.log('Lulus: pertanyaan tugasan ujian memulangkan murid sekolah dan kelas yang sepadan sahaja.')
} finally { await db.close() }
