import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'

// Reproduce the observed production SELECT policies in a disposable schema.
// Only the named local Docker container is accessed; the transaction rolls back.
const container = 'supabase_db_transit-supabase-test'
if (execFileSync('docker', ['inspect', '-f', '{{.State.Running}}', container], { encoding:'utf8' }).trim() !== 'true') throw new Error('Sandbox setempat tidak aktif.')
const ids = Object.fromEntries('schoolA schoolB teacherA teacherB master studentA studentB studentUnenrolled'.split(' ').map(k => [k,randomUUID()]))
const proposal = (await readFile(new URL('../../scripts/proposal-edutrack-restrict-student-profiles.sql',import.meta.url),'utf8'))
  .replaceAll("schemaname='public'", "schemaname='transit_policy_fixture'")
  .replaceAll('public.student_profiles','transit_policy_fixture.student_profiles')
const sql = `
begin;
create schema transit_policy_fixture;
create table transit_policy_fixture.profiles (id uuid primary key,school_id uuid,is_active boolean,is_master_admin boolean,role text);
create table transit_policy_fixture.student_profiles (id uuid primary key,school_id uuid);
create table transit_policy_fixture.student_enrollments (student_profile_id uuid,school_id uuid);
insert into transit_policy_fixture.profiles values
  ('${ids.teacherA}','${ids.schoolA}',true,false,'teacher'),
  ('${ids.teacherB}','${ids.schoolB}',true,false,'teacher'),
  ('${ids.master}','${ids.schoolA}',true,true,'master_admin');
insert into transit_policy_fixture.student_profiles values
  ('${ids.studentA}','${ids.schoolA}'),('${ids.studentB}','${ids.schoolB}'),('${ids.studentUnenrolled}','${ids.schoolA}');
insert into transit_policy_fixture.student_enrollments values ('${ids.studentA}','${ids.schoolA}'),('${ids.studentB}','${ids.schoolB}');
create function transit_policy_fixture.current_user_school_id() returns uuid language sql stable security definer set search_path=pg_catalog as $$
  select school_id from transit_policy_fixture.profiles where id=auth.uid() limit 1
$$;
create function transit_policy_fixture.is_master_admin() returns boolean language sql stable security definer set search_path=pg_catalog as $$
  select exists(select 1 from transit_policy_fixture.profiles p where p.id=auth.uid() and p.is_active and (p.is_master_admin or p.role='master_admin'))
$$;
alter table transit_policy_fixture.student_profiles enable row level security;
alter table transit_policy_fixture.student_enrollments enable row level security;
grant usage on schema transit_policy_fixture to authenticated,anon;
grant select on transit_policy_fixture.student_profiles,transit_policy_fixture.student_enrollments to authenticated,anon;
create policy enrollment_by_school on transit_policy_fixture.student_enrollments for select to authenticated using (school_id=transit_policy_fixture.current_user_school_id());
create policy student_profiles_by_school on transit_policy_fixture.student_profiles for select to authenticated using
  (transit_policy_fixture.is_master_admin() or exists(select 1 from transit_policy_fixture.student_enrollments se where se.student_profile_id=student_profiles.id and se.school_id=transit_policy_fixture.current_user_school_id()));
create policy student_profiles_select on transit_policy_fixture.student_profiles for select to authenticated using (true);
create policy student_profiles_select_own_school on transit_policy_fixture.student_profiles for select to authenticated using (school_id=transit_policy_fixture.current_user_school_id());
set local role authenticated;
select set_config('request.jwt.claim.sub','${ids.teacherA}',true);
do $$ begin if (select count(*) from transit_policy_fixture.student_profiles) <> 3 then raise exception 'Polisi asal tidak dihasilkan semula.'; end if; end $$;
reset role;
${proposal}
set local role authenticated;
select set_config('request.jwt.claim.sub','${ids.teacherA}',true);
do $$ begin if (select count(*) from transit_policy_fixture.student_profiles) <> 2 then raise exception 'Akses sekolah A tidak tepat.'; end if; end $$;
select set_config('request.jwt.claim.sub','${ids.teacherB}',true);
do $$ begin if (select count(*) from transit_policy_fixture.student_profiles) <> 1 then raise exception 'Akses sekolah B tidak tepat.'; end if; end $$;
select set_config('request.jwt.claim.sub','${ids.master}',true);
do $$ begin if (select count(*) from transit_policy_fixture.student_profiles) <> 3 then raise exception 'Akses master admin tidak dikekalkan.'; end if; end $$;
reset role;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
do $$ begin if (select count(*) from transit_policy_fixture.student_profiles) <> 0 then raise exception 'Akses tanpa login tidak disekat.'; end if; end $$;
rollback;
`
execFileSync('docker', ['exec','-i',container,'psql','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1'], {input:sql,stdio:['pipe','ignore','pipe']})
console.log('Lulus: polisi asal membenarkan rentas sekolah; cadangan setempat mengekalkan sekolah sendiri dan akses master admin.')
