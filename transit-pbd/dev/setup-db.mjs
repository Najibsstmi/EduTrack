import { mkdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'

// Lokasi tetap, tidak membaca URL atau kunci Supabase daripada persekitaran.
const path = fileURLToPath(new URL('../.local-dev/db/', import.meta.url))
await mkdir(path, { recursive: true })
const db = await PGlite.create(path)
try {
  await db.exec(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'))
  await db.exec(`
    insert into schools(id,school_name) values ('00000000-0000-4000-8000-000000000001', 'Sekolah Ujian A'), ('00000000-0000-4000-8000-000000000002', 'Sekolah Ujian B') on conflict do nothing;
    insert into profiles (id, school_id, full_name) values ('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Guru Ujian A'), ('10000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000002', 'Guru Ujian B') on conflict do nothing;
    insert into classes (id, school_id, academic_year, tingkatan, class_name) values ('20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 2027, '2', 'Kelas Ujian A'), ('20000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000002', 2027, '2', 'Kelas Ujian B') on conflict do nothing;
    insert into subjects (id, school_id, subject_name) values ('30000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Sains'), ('30000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000002', 'Sains') on conflict do nothing;
    insert into student_profiles values ('40000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Murid Ujian A'), ('40000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000002', 'Murid Ujian B') on conflict do nothing;
    insert into student_enrollments (id, school_id, student_profile_id, class_id, academic_year) values ('50000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 2027), ('50000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 2027) on conflict do nothing;
    insert into teacher_assignments (id, school_id, teacher_id, class_id, subject_id, academic_year) values ('60000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 2027), ('60000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000002', 2027) on conflict do nothing;
  `)
  console.log('Pangkalan data setempat tersedia dengan dua sekolah dan data rekaan.')
} finally { await db.close() }
