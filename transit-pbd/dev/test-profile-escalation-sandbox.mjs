import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'

// Reproduces the observed profile UPDATE policies only in a rolled-back fixture.
const container='supabase_db_transit-supabase-test'
if (execFileSync('docker',['inspect','-f','{{.State.Running}}',container],{encoding:'utf8'}).trim() !== 'true') throw new Error('Sandbox setempat tidak aktif.')
const school=randomUUID(), teacher=randomUUID(), colleague=randomUUID()
const sql=`
begin;
create schema transit_profile_fixture;
create table transit_profile_fixture.profiles(id uuid primary key,school_id uuid,is_active boolean,is_master_admin boolean,is_school_admin boolean,role text,approval_status text);
insert into transit_profile_fixture.profiles values
  ('${teacher}','${school}',true,false,false,'teacher','approved'),
  ('${colleague}','${school}',true,false,false,'teacher','approved');
alter table transit_profile_fixture.profiles enable row level security;
grant usage on schema transit_profile_fixture to authenticated;
grant select,update on transit_profile_fixture.profiles to authenticated;
create policy profiles_select_simple on transit_profile_fixture.profiles for select to authenticated using (auth.uid()=id);
create policy profiles_update_simple on transit_profile_fixture.profiles for update to authenticated using (auth.uid()=id) with check (auth.uid()=id);
create policy school_update on transit_profile_fixture.profiles for update to authenticated using
  (school_id=(select p.school_id from transit_profile_fixture.profiles p where p.id=auth.uid()))
  with check (school_id=(select p.school_id from transit_profile_fixture.profiles p where p.id=auth.uid()));
set local role authenticated;
select set_config('request.jwt.claim.sub','${teacher}',true);
update transit_profile_fixture.profiles set is_master_admin=true where id='${teacher}';
do $$ begin if not (select is_master_admin from transit_profile_fixture.profiles where id='${teacher}') then raise exception 'Perubahan peranan tidak dihasilkan semula.'; end if; end $$;
rollback;
`
execFileSync('docker',['exec','-i',container,'psql','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1'],{input:sql,stdio:['pipe','ignore','pipe']})
console.log('Lulus: polisi dan grants yang dimodelkan membenarkan perubahan hak master admin sendiri; fixture dibatalkan.')
