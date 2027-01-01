-- UJIAN PEMBANGUNAN / STAGING SAHAJA. Bukan untuk production.
-- Tidak mendaftarkan guru, PIN, murid atau kurikulum.
BEGIN;
-- Transit PBD foundation. Apply only after development/staging validation.
-- No direct client access is granted; server authorization is required.

create table public.transit_curriculum_versions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  subject_id uuid not null references public.subjects(id) on delete restrict,
  form_level integer not null check (form_level between 1 and 5),
  name text not null check (length(trim(name)) between 1 and 200),
  revision integer not null default 1 check (revision > 0),
  status text not null default 'draft' check (status in ('draft', 'verified', 'retired')),
  verified_by uuid references public.profiles(id) on delete restrict,
  verified_at timestamptz,
  verification_reference text,
  created_at timestamptz not null default now(),
  check ((status <> 'verified') or (verified_by is not null and verified_at is not null and verification_reference is not null)),
  unique (school_id, subject_id, form_level, name),
  unique (id, school_id, subject_id)
);

create table public.transit_learning_areas (
  id uuid primary key default gen_random_uuid(),
  curriculum_version_id uuid not null references public.transit_curriculum_versions(id) on delete restrict,
  theme text not null,
  code text not null,
  title text not null,
  sort_order integer not null default 0,
  source_url text,
  source_tab text,
  source_range text,
  unique (curriculum_version_id, code),
  unique (id, curriculum_version_id)
);

create table public.transit_content_standards (
  id uuid primary key default gen_random_uuid(),
  learning_area_id uuid not null references public.transit_learning_areas(id) on delete restrict,
  code text not null,
  title text not null,
  sort_order integer not null default 0,
  unique (learning_area_id, code),
  unique (id, learning_area_id)
);

create table public.transit_learning_standards (
  id uuid primary key default gen_random_uuid(),
  content_standard_id uuid not null references public.transit_content_standards(id) on delete restrict,
  code text not null,
  description text,
  sort_order integer not null default 0,
  unique (content_standard_id, code)
);

create table public.transit_tp_descriptors (
  id uuid primary key default gen_random_uuid(),
  content_standard_id uuid not null references public.transit_content_standards(id) on delete restrict,
  tp integer not null check (tp between 1 and 6),
  description text not null,
  unique (content_standard_id, tp)
);

create table public.transit_assessments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  academic_year integer not null check (academic_year between 2000 and 2200),
  class_id uuid not null references public.classes(id) on delete restrict,
  subject_id uuid not null references public.subjects(id) on delete restrict,
  curriculum_version_id uuid not null,
  learning_area_id uuid not null,
  content_standard_id uuid not null,
  assessment_date date not null,
  teacher_id uuid not null references public.profiles(id) on delete restrict,
  status text not null default 'draft' check (status in ('draft', 'confirmed')),
  confirmed_by uuid references public.profiles(id) on delete restrict,
  confirmed_at timestamptz,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (curriculum_version_id, school_id, subject_id) references public.transit_curriculum_versions(id, school_id, subject_id) on delete restrict,
  foreign key (learning_area_id, curriculum_version_id) references public.transit_learning_areas(id, curriculum_version_id) on delete restrict,
  foreign key (content_standard_id, learning_area_id) references public.transit_content_standards(id, learning_area_id) on delete restrict,
  check ((status = 'draft' and confirmed_by is null and confirmed_at is null) or (status = 'confirmed' and confirmed_by is not null and confirmed_at is not null)),
  unique (school_id, academic_year, class_id, subject_id, content_standard_id, assessment_date),
  unique (id, school_id)
);

create table public.transit_assessment_results (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null,
  school_id uuid not null,
  student_profile_id uuid not null references public.student_profiles(id) on delete restrict,
  student_enrollment_id uuid not null references public.student_enrollments(id) on delete restrict,
  tp integer check (tp between 1 and 6),
  evidence_note text check (length(evidence_note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (assessment_id, school_id) references public.transit_assessments(id, school_id) on delete restrict,
  unique (assessment_id, student_enrollment_id),
  unique (assessment_id, student_profile_id)
);

create table public.transit_assessment_history (
  id bigint generated always as identity primary key,
  assessment_id uuid not null references public.transit_assessments(id) on delete restrict,
  school_id uuid not null references public.schools(id) on delete restrict,
  actor_id uuid not null references public.profiles(id) on delete restrict,
  action text not null,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz not null default now(),
  foreign key (assessment_id, school_id) references public.transit_assessments(id, school_id) on delete restrict
);

create index transit_assessments_school_year_class_idx on public.transit_assessments (school_id, academic_year, class_id, subject_id);
create index transit_results_student_idx on public.transit_assessment_results (school_id, student_profile_id);
create index transit_history_assessment_idx on public.transit_assessment_history (assessment_id, created_at);

-- Cross-table checks protect data integrity; the API must still authenticate the
-- caller and authorize every action before using a privileged database role.
create function public.transit_check_assessment_integrity() returns trigger
language plpgsql set search_path = public as $$
begin
  if not exists (select 1 from public.transit_curriculum_versions v
    where v.id = new.curriculum_version_id and v.status = 'verified') then
    raise exception 'Versi kurikulum belum disahkan.';
  end if;
  if (tg_op = 'INSERT' or (new.school_id,new.academic_year,new.class_id,new.subject_id,new.teacher_id)
      is distinct from (old.school_id,old.academic_year,old.class_id,old.subject_id,old.teacher_id))
    and not exists (select 1 from public.classes c join public.subjects s on s.school_id = c.school_id
    join public.profiles p on p.school_id = c.school_id
    join public.teacher_assignments a on a.school_id = c.school_id and a.class_id = c.id
      and a.subject_id = s.id and a.teacher_id = p.id and a.academic_year = c.academic_year and a.is_active
    where c.id = new.class_id and c.school_id = new.school_id and c.academic_year = new.academic_year
      and c.is_active and s.id = new.subject_id and p.id = new.teacher_id and p.is_active) then
    raise exception 'Tugasan guru, kelas atau subjek tidak sah.';
  end if;
  return new;
end $$;

create trigger transit_assessment_integrity before insert or update on public.transit_assessments
for each row execute function public.transit_check_assessment_integrity();

create function public.transit_check_result_integrity() returns trigger
language plpgsql set search_path = public as $$
begin
  if not exists (select 1 from public.transit_assessments a
    join public.student_enrollments e on e.id = new.student_enrollment_id
      and e.school_id = a.school_id and e.class_id = a.class_id and e.academic_year = a.academic_year
      and e.student_profile_id = new.student_profile_id and e.is_active
    join public.student_profiles p on p.id = e.student_profile_id and p.school_id = e.school_id
    join public.subjects s on s.id = a.subject_id and s.school_id = a.school_id
    where a.id = new.assessment_id and a.school_id = new.school_id
      and (lower(trim(coalesce(s.subject_name, ''))) = 'sains' or lower(trim(coalesce(s.subject_type, ''))) <> 'selective'
        or exists (select 1 from public.student_subject_enrollments ss
          where ss.school_id = a.school_id and ss.academic_year = a.academic_year
            and ss.subject_id = a.subject_id and ss.student_enrollment_id = e.id and ss.is_active))) then
    raise exception 'Enrolmen murid tidak sepadan dengan pentaksiran.';
  end if;
  return new;
end $$;

create trigger transit_result_integrity before insert or update on public.transit_assessment_results
for each row execute function public.transit_check_result_integrity();

create function public.transit_prevent_history_change() returns trigger
language plpgsql as $$ begin raise exception 'Sejarah pentaksiran tidak boleh diubah.'; end $$;
create trigger transit_history_immutable before update or delete on public.transit_assessment_history
for each row execute function public.transit_prevent_history_change();

alter table public.transit_curriculum_versions enable row level security;
alter table public.transit_learning_areas enable row level security;
alter table public.transit_content_standards enable row level security;
alter table public.transit_learning_standards enable row level security;
alter table public.transit_tp_descriptors enable row level security;
alter table public.transit_assessments enable row level security;
alter table public.transit_assessment_results enable row level security;
alter table public.transit_assessment_history enable row level security;

revoke all on public.transit_curriculum_versions, public.transit_learning_areas, public.transit_content_standards, public.transit_learning_standards, public.transit_tp_descriptors, public.transit_assessments, public.transit_assessment_results, public.transit_assessment_history from anon, authenticated;
grant select,insert,update on public.transit_curriculum_versions, public.transit_learning_areas, public.transit_content_standards, public.transit_learning_standards, public.transit_tp_descriptors, public.transit_assessments, public.transit_assessment_results to service_role;
grant select,insert on public.transit_assessment_history to service_role;
grant usage,select on sequence public.transit_assessment_history_id_seq to service_role;

-- Privileged server RPC only; caller identity must be authenticated by the API.
-- Do not install in production until full Supabase staging tests are complete.

create function public.transit_save_assessment(
  p_assessment_id uuid, p_actor_id uuid, p_expected_version integer,
  p_results jsonb, p_confirm boolean default false
) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  target public.transit_assessments%rowtype;
  item jsonb;
  before_state jsonb;
  after_state jsonb;
begin
  if p_actor_id is null or p_expected_version is null or p_confirm is null
    or jsonb_typeof(p_results) is distinct from 'array' or jsonb_array_length(p_results) > 500 then
    raise exception 'Permintaan pentaksiran tidak sah.';
  end if;
  select * into target from public.transit_assessments where id = p_assessment_id for update;
  if not found then raise exception 'Pentaksiran tidak ditemui.'; end if;
  if target.status <> 'draft' then raise exception 'Pentaksiran disahkan tidak boleh diubah.'; end if;
  if target.version <> p_expected_version then raise exception 'Konflik: rekod telah dikemas kini. Muat semula.'; end if;
  if not exists (select 1 from public.teacher_assignments a
    join public.profiles p on p.id=a.teacher_id and p.school_id=a.school_id and p.is_active
    where a.school_id=target.school_id and a.teacher_id=p_actor_id and a.class_id=target.class_id
      and a.subject_id=target.subject_id and a.academic_year=target.academic_year and a.is_active) then
    raise exception 'Guru tidak ditugaskan kepada kelas dan subjek ini.';
  end if;
  if exists (select 1 from jsonb_array_elements(p_results) r
    group by r->>'student_enrollment_id' having count(*) > 1) then
    raise exception 'Enrolmen berganda dalam permintaan.';
  end if;
  if p_confirm and (jsonb_array_length(p_results) = 0 or exists (
    select 1 from public.student_enrollments e
    join public.subjects s on s.id = target.subject_id and s.school_id = target.school_id
    where e.school_id = target.school_id and e.class_id = target.class_id
      and e.academic_year = target.academic_year and e.is_active
      and (lower(trim(coalesce(s.subject_name, ''))) = 'sains' or lower(trim(coalesce(s.subject_type, ''))) <> 'selective' or exists (
        select 1 from public.student_subject_enrollments ss where ss.school_id = target.school_id
          and ss.academic_year = target.academic_year and ss.subject_id = target.subject_id
          and ss.student_enrollment_id = e.id and ss.is_active))
      and not exists (select 1 from jsonb_array_elements(p_results) r where r->>'student_enrollment_id' = e.id::text)
  )) then raise exception 'Semua murid aktif perlu disemak sebelum pengesahan.'; end if;
  select coalesce(jsonb_agg(to_jsonb(r) order by r.student_enrollment_id), '[]'::jsonb) into before_state
    from public.transit_assessment_results r where r.assessment_id = target.id;
  for item in select * from jsonb_array_elements(p_results) loop
    if jsonb_typeof(item) <> 'object' or not (item ? 'student_enrollment_id' and item ? 'student_profile_id' and item ? 'tp')
      or (item->>'tp' is not null and item->>'tp' !~ '^[1-6]$') then
      raise exception 'Butiran murid atau TP tidak sah.';
    end if;
    insert into public.transit_assessment_results(assessment_id,school_id,student_profile_id,student_enrollment_id,tp,evidence_note)
    values(target.id,target.school_id,(item->>'student_profile_id')::uuid,(item->>'student_enrollment_id')::uuid,(item->>'tp')::integer,nullif(item->>'evidence_note',''))
    on conflict (assessment_id,student_enrollment_id) do update
      set tp=excluded.tp, evidence_note=excluded.evidence_note, student_profile_id=excluded.student_profile_id, updated_at=now();
  end loop;
  update public.transit_assessments set version=version+1, updated_at=now(),
    status=case when p_confirm then 'confirmed' else 'draft' end,
    confirmed_by=case when p_confirm then p_actor_id else null end,
    confirmed_at=case when p_confirm then now() else null end
    where id=target.id returning * into target;
  select coalesce(jsonb_agg(to_jsonb(r) order by r.student_enrollment_id), '[]'::jsonb) into after_state
    from public.transit_assessment_results r where r.assessment_id = target.id;
  insert into public.transit_assessment_history(assessment_id,school_id,actor_id,action,before_data,after_data)
    values(target.id,target.school_id,p_actor_id,case when p_confirm then 'confirmed' else 'saved_draft' end,before_state,after_state);
  return jsonb_build_object('id',target.id,'status',target.status,'version',target.version,'confirmed_at',target.confirmed_at);
end $$;
revoke all on function public.transit_save_assessment(uuid,uuid,integer,jsonb,boolean) from public, anon, authenticated;
grant execute on function public.transit_save_assessment(uuid,uuid,integer,jsonb,boolean) to service_role;

-- Server-only transactional create-or-save; no direct browser execution.

create function public.transit_submit_assessment(
  p_assignment_id uuid, p_actor_id uuid, p_standard_id uuid, p_date date,
  p_expected_version integer, p_results jsonb, p_confirm boolean default false
) returns jsonb language plpgsql security invoker set search_path = public as $$
declare
  assignment public.teacher_assignments%rowtype;
  version_id uuid;
  area_id uuid;
  target_id uuid;
  form_text text;
begin
  if p_actor_id is null or p_date is null or p_expected_version is null or p_expected_version < 0 then
    raise exception 'Permintaan tidak sah.';
  end if;
  select a.* into assignment from public.teacher_assignments a
    join public.profiles p on p.id=a.teacher_id and p.school_id=a.school_id and p.is_active
    join public.classes c on c.id=a.class_id and c.school_id=a.school_id and c.academic_year=a.academic_year and c.is_active
    where a.id=p_assignment_id and a.teacher_id=p_actor_id and a.is_active;
  if not found then raise exception 'Tugasan tidak sah.'; end if;
  select c.tingkatan into form_text from public.classes c where c.id=assignment.class_id and c.school_id=assignment.school_id;
  select v.id, l.id into version_id, area_id from public.transit_content_standards s
    join public.transit_learning_areas l on l.id=s.learning_area_id
    join public.transit_curriculum_versions v on v.id=l.curriculum_version_id
    where s.id=p_standard_id and v.school_id=assignment.school_id and v.subject_id=assignment.subject_id
      and v.status='verified' and substring(form_text from '[1-5]')=v.form_level::text;
  if not found then raise exception 'Standard atau versi kurikulum tidak sah.'; end if;
  if p_expected_version=0 then
    insert into public.transit_assessments(school_id,academic_year,class_id,subject_id,curriculum_version_id,learning_area_id,content_standard_id,assessment_date,teacher_id)
    values(assignment.school_id,assignment.academic_year,assignment.class_id,assignment.subject_id,version_id,area_id,p_standard_id,p_date,p_actor_id)
    on conflict (school_id,academic_year,class_id,subject_id,content_standard_id,assessment_date) do nothing
    returning id into target_id;
    if target_id is null then raise exception 'Konflik: rekod telah diwujudkan. Muat semula.'; end if;
    p_expected_version := 1;
  else
    select id into target_id from public.transit_assessments
      where school_id=assignment.school_id and academic_year=assignment.academic_year and class_id=assignment.class_id
        and subject_id=assignment.subject_id and content_standard_id=p_standard_id and assessment_date=p_date;
    if target_id is null then raise exception 'Pentaksiran tidak ditemui. Muat semula.'; end if;
  end if;
  return public.transit_save_assessment(target_id,p_actor_id,p_expected_version,p_results,p_confirm);
end $$;
revoke all on function public.transit_submit_assessment(uuid,uuid,uuid,date,integer,jsonb,boolean) from public, anon, authenticated;
grant execute on function public.transit_submit_assessment(uuid,uuid,uuid,date,integer,jsonb,boolean) to service_role;

-- Server-only PIN identity and session storage; no credentials are seeded.

create table public.transit_teacher_access (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  profile_id uuid not null references public.profiles(id) on delete restrict,
  display_name text not null check (length(trim(display_name)) between 1 and 100),
  role text not null check (role in ('coordinator','head','secretary')),
  pin_salt text,
  pin_hash text,
  active boolean not null default true,
  credential_version integer not null default 1 check (credential_version > 0),
  activated_at timestamptz,
  created_at timestamptz not null default now(),
  check ((pin_salt is null and pin_hash is null and activated_at is null) or (pin_salt is not null and pin_hash is not null and activated_at is not null)),
  unique (school_id,profile_id)
);
create table public.transit_teacher_sessions (
  id uuid primary key default gen_random_uuid(),
  access_id uuid not null references public.transit_teacher_access(id) on delete restrict,
  token_hash text not null unique,
  credential_version integer not null check (credential_version > 0),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create table public.transit_login_limits (
  bucket text primary key,
  window_started_at timestamptz not null default now(),
  attempts integer not null default 0 check (attempts >= 0)
);
create function public.transit_reserve_login(p_access_id uuid) returns boolean
language plpgsql security invoker set search_path = public as $$
declare b text; n integer; limit_count integer;
begin
  if p_access_id is null then return false; end if;
  -- Fixed order means concurrent requests serialize without deadlocks.
  foreach b in array array['global', 'teacher:' || p_access_id::text] loop
    limit_count := case when b='global' then 500 else 5 end;
    insert into public.transit_login_limits(bucket,window_started_at,attempts) values(b,now(),1)
    on conflict(bucket) do update set
      attempts=case when transit_login_limits.window_started_at < now()-interval '15 minutes' then 1 else transit_login_limits.attempts+1 end,
      window_started_at=case when transit_login_limits.window_started_at < now()-interval '15 minutes' then now() else transit_login_limits.window_started_at end
    returning attempts into n;
    if n > limit_count then return false; end if;
  end loop;
  return true;
end $$;
alter table public.transit_teacher_access enable row level security;
alter table public.transit_teacher_sessions enable row level security;
alter table public.transit_login_limits enable row level security;
revoke all on public.transit_teacher_access, public.transit_teacher_sessions, public.transit_login_limits from anon, authenticated;
grant select,insert,update on public.transit_teacher_access, public.transit_teacher_sessions, public.transit_login_limits to service_role;
revoke all on function public.transit_reserve_login(uuid) from public, anon, authenticated;
grant execute on function public.transit_reserve_login(uuid) to service_role;

-- Controlled in-person activation/reset. Tokens are random, single-use and short-lived.

create table public.transit_activation_codes (
  access_id uuid primary key references public.transit_teacher_access(id) on delete restrict,
  token_hash text not null,
  expires_at timestamptz not null,
  issued_by uuid not null references public.profiles(id) on delete restrict,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create table public.transit_access_history (
  id bigint generated always as identity primary key,
  school_id uuid not null references public.schools(id) on delete restrict,
  access_id uuid not null references public.transit_teacher_access(id) on delete restrict,
  actor_id uuid not null references public.profiles(id) on delete restrict,
  action text not null,
  created_at timestamptz not null default now()
);
create trigger transit_access_history_immutable before update or delete on public.transit_access_history
for each row execute function public.transit_prevent_history_change();
create function public.transit_issue_activation(p_access_id uuid, p_admin_id uuid, p_hash text)
returns void language plpgsql security invoker set search_path=public as $$
declare a public.transit_teacher_access%rowtype;
begin
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then raise exception 'Kod tidak sah.'; end if;
  select * into a from public.transit_teacher_access where id=p_access_id and active for update;
  if not found or not exists(select 1 from public.profiles p where p.id=p_admin_id and p.school_id=a.school_id
    and p.is_active and p.approval_status='approved' and (p.is_school_admin or p.role in ('school_admin','admin'))) then
    raise exception 'Pentadbir atau guru tidak sah.';
  end if;
  update public.transit_teacher_access set pin_salt=null,pin_hash=null,activated_at=null,credential_version=credential_version+1 where id=a.id;
  update public.transit_teacher_sessions set revoked_at=now() where access_id=a.id and revoked_at is null;
  insert into public.transit_activation_codes(access_id,token_hash,expires_at,issued_by,consumed_at,created_at)
    values(a.id,p_hash,now()+interval '30 minutes',p_admin_id,null,now())
    on conflict(access_id) do update set token_hash=excluded.token_hash,expires_at=excluded.expires_at,
      issued_by=excluded.issued_by,consumed_at=null,created_at=now();
  insert into public.transit_access_history(school_id,access_id,actor_id,action) values(a.school_id,a.id,p_admin_id,'activation_issued');
end $$;
create function public.transit_redeem_activation(p_access_id uuid, p_hash text, p_salt text, p_pin_hash text)
returns boolean language plpgsql security invoker set search_path=public as $$
declare a public.transit_teacher_access%rowtype; c public.transit_activation_codes%rowtype;
begin
  if p_hash is null or p_salt is null or p_pin_hash is null or p_hash !~ '^[0-9a-f]{64}$' or p_salt !~ '^[0-9a-f]{32}$' or p_pin_hash !~ '^[0-9a-f]{64}$' then return false; end if;
  select * into a from public.transit_teacher_access where id=p_access_id and active for update;
  if not found then return false; end if;
  select * into c from public.transit_activation_codes where access_id=a.id for update;
  if not found or c.consumed_at is not null or c.expires_at <= now() or c.token_hash <> p_hash then return false; end if;
  if not exists(select 1 from public.profiles p where p.id=a.profile_id and p.school_id=a.school_id and p.is_active and p.approval_status='approved') then return false; end if;
  update public.transit_teacher_access set pin_salt=p_salt,pin_hash=p_pin_hash,activated_at=now() where id=a.id;
  update public.transit_activation_codes set consumed_at=now() where access_id=a.id;
  insert into public.transit_access_history(school_id,access_id,actor_id,action) values(a.school_id,a.id,a.profile_id,'activation_completed');
  return true;
end $$;
alter table public.transit_activation_codes enable row level security;
alter table public.transit_access_history enable row level security;
revoke all on public.transit_activation_codes,public.transit_access_history from anon,authenticated;
grant select,insert,update on public.transit_activation_codes to service_role;
grant select,insert on public.transit_access_history to service_role;
grant usage,select on sequence public.transit_access_history_id_seq to service_role;
revoke all on function public.transit_issue_activation(uuid,uuid,text),public.transit_redeem_activation(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.transit_issue_activation(uuid,uuid,text),public.transit_redeem_activation(uuid,text,text,text) to service_role;

-- Only imports draft curriculum; validation/official verification is separate.

create function public.transit_import_science_draft(
  p_school_id uuid, p_subject_id uuid, p_form integer, p_actor_id uuid, p_areas jsonb
) returns jsonb language plpgsql security invoker set search_path=public as $$
declare
  version_id uuid; current_status text; area_id uuid; sk_id uuid;
  area jsonb; standard jsonb; sp jsonb; total integer := 0;
begin
  if p_form not between 2 and 5 or jsonb_typeof(p_areas) is distinct from 'array' or jsonb_array_length(p_areas) not between 1 and 50 then
    raise exception 'Data kurikulum tidak sah.';
  end if;
  if not exists(select 1 from public.profiles p where p.id=p_actor_id and p.school_id=p_school_id
    and p.is_active and p.approval_status='approved' and (p.is_school_admin or p.role in ('school_admin','admin'))) then
    raise exception 'Pentadbir sekolah diperlukan.';
  end if;
  if not exists(select 1 from public.subjects s where s.id=p_subject_id and s.school_id=p_school_id and upper(trim(s.subject_name))='SAINS') then
    raise exception 'Subjek Sains tidak sah.';
  end if;
  insert into public.transit_curriculum_versions(school_id,subject_id,form_level,name)
    values(p_school_id,p_subject_id,p_form,'KSSM Sains - semakan sumber')
    on conflict (school_id,subject_id,form_level,name) do nothing;
  select id,status into version_id,current_status from public.transit_curriculum_versions
    where school_id=p_school_id and subject_id=p_subject_id and form_level=p_form and name='KSSM Sains - semakan sumber' for update;
  if current_status <> 'draft' then raise exception 'Versi yang disahkan tidak boleh ditindih.'; end if;
  if exists(select 1 from jsonb_array_elements(p_areas) a group by a->>'code' having count(*)>1) then raise exception 'Kod bidang berganda.'; end if;
  for area in select * from jsonb_array_elements(p_areas) loop
    if coalesce(area->>'code','') !~ '^\d{1,2}$' or coalesce(area->>'title','')='' or coalesce(area->>'theme','')=''
      or jsonb_typeof(area->'standards') is distinct from 'array' or jsonb_array_length(area->'standards') not between 1 and 30 then
      raise exception 'Butiran bidang tidak sah.';
    end if;
    if exists(select 1 from jsonb_array_elements(area->'standards') s group by s->>'code' having count(*)>1) then raise exception 'Kod SK berganda.'; end if;
    insert into public.transit_learning_areas(curriculum_version_id,theme,code,title,sort_order,source_url,source_tab,source_range)
      values(version_id,area->>'theme',area->>'code',area->>'title',coalesce((area->>'sort_order')::integer,0),area->>'source_url',area->>'source_tab',area->>'source_range')
      on conflict(curriculum_version_id,code) do update set theme=excluded.theme,title=excluded.title,sort_order=excluded.sort_order,
        source_url=excluded.source_url,source_tab=excluded.source_tab,source_range=excluded.source_range returning id into area_id;
    for standard in select * from jsonb_array_elements(area->'standards') loop
      if coalesce(standard->>'code','') !~ '^\d{1,2}\.\d{1,2}$' or coalesce(standard->>'title','')='' or jsonb_typeof(standard->'sp_codes') is distinct from 'array' then
        raise exception 'Butiran SK tidak sah.';
      end if;
      insert into public.transit_content_standards(learning_area_id,code,title,sort_order)
        values(area_id,standard->>'code',standard->>'title',coalesce((standard->>'sort_order')::integer,0))
        on conflict(learning_area_id,code) do update set title=excluded.title,sort_order=excluded.sort_order returning id into sk_id;
      for sp in select * from jsonb_array_elements(standard->'sp_codes') loop
        if jsonb_typeof(sp) <> 'string' or trim(both '"' from sp::text) !~ '^\d{1,2}\.\d{1,2}\.\d{1,2}$'
          or left(sp #>> '{}',length(standard->>'code')+1) <> (standard->>'code') || '.' then raise exception 'Kod SP tidak sah.'; end if;
        insert into public.transit_learning_standards(content_standard_id,code)
          values(sk_id,sp #>> '{}') on conflict(content_standard_id,code) do nothing;
      end loop;
      total := total + 1;
    end loop;
  end loop;
  -- Do not silently retain a removed source item on repeat import.
  if exists(select 1 from public.transit_learning_areas a where a.curriculum_version_id=version_id
    and not exists(select 1 from jsonb_array_elements(p_areas) source where source->>'code'=a.code))
    or exists(select 1 from public.transit_content_standards s join public.transit_learning_areas a on a.id=s.learning_area_id
      where a.curriculum_version_id=version_id and not exists(select 1 from jsonb_array_elements(p_areas) source,
        lateral jsonb_array_elements(source->'standards') source_sk where source->>'code'=a.code and source_sk->>'code'=s.code))
    or exists(select 1 from public.transit_learning_standards sp join public.transit_content_standards s on s.id=sp.content_standard_id
      join public.transit_learning_areas a on a.id=s.learning_area_id where a.curriculum_version_id=version_id
      and not exists(select 1 from jsonb_array_elements(p_areas) source,
        lateral jsonb_array_elements(source->'standards') source_sk, lateral jsonb_array_elements_text(source_sk->'sp_codes') source_sp
        where source->>'code'=a.code and source_sk->>'code'=s.code and source_sp=sp.code)) then
    raise exception 'Kandungan lama tidak sepadan; semak draf secara manual.';
  end if;
  update public.transit_curriculum_versions set revision=revision+1 where id=version_id;
  return jsonb_build_object('version_id',version_id,'status','draft','standards_imported',total);
end $$;
revoke all on function public.transit_import_science_draft(uuid,uuid,integer,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.transit_import_science_draft(uuid,uuid,integer,uuid,jsonb) to service_role;

-- Verification is an explicit school-admin attestation, not automatic import.

create function public.transit_verify_science_draft(p_version_id uuid,p_actor_id uuid,p_reference text,p_revision integer)
returns void language plpgsql security invoker set search_path=public as $$
declare v public.transit_curriculum_versions%rowtype;
begin
  if p_reference is null or length(trim(p_reference)) not between 8 and 1000 then raise exception 'Rujukan dokumen diperlukan.'; end if;
  select * into v from public.transit_curriculum_versions where id=p_version_id for update;
  if not found or v.status <> 'draft' or not exists(select 1 from public.profiles p where p.id=p_actor_id
    and p.school_id=v.school_id and p.is_active and p.approval_status='approved'
    and (p.is_school_admin or p.role in ('school_admin','admin'))) then raise exception 'Versi atau pentadbir tidak sah.'; end if;
  if p_revision is null or p_revision <> v.revision then raise exception 'Draf telah berubah. Sila semak semula.'; end if;
  if not exists(select 1 from public.transit_learning_areas a join public.transit_content_standards s on s.learning_area_id=a.id where a.curriculum_version_id=v.id) then
    raise exception 'Kurikulum draf kosong.';
  end if;
  update public.transit_curriculum_versions set status='verified',verified_by=p_actor_id,verified_at=now(),verification_reference=trim(p_reference) where id=v.id;
end $$;
revoke all on function public.transit_verify_science_draft(uuid,uuid,text,integer) from public,anon,authenticated;
grant execute on function public.transit_verify_science_draft(uuid,uuid,text,integer) to service_role;

-- Read-only monitoring scopes are separate from teaching assignments.

create table public.transit_supervision (
  access_id uuid not null references public.transit_teacher_access(id) on delete restrict,
  school_id uuid not null references public.schools(id) on delete restrict,
  form_level integer not null check (form_level between 1 and 5),
  primary key(access_id,form_level)
);
alter table public.transit_supervision enable row level security;
revoke all on public.transit_supervision from anon,authenticated;
grant select,insert,update on public.transit_supervision to service_role;

create function public.transit_analysis(p_school_id uuid,p_actor_id uuid,p_year integer)
returns jsonb language plpgsql stable security invoker set search_path=public as $$
declare teacher public.transit_teacher_access%rowtype; output jsonb;
begin
  select a.* into teacher from public.transit_teacher_access a join public.profiles p
    on p.id=a.profile_id and p.school_id=a.school_id and p.is_active and p.approval_status='approved'
    where a.school_id=p_school_id and a.profile_id=p_actor_id and a.active and a.activated_at is not null;
  if not found then raise exception 'Akses tidak sah.'; end if;
  select coalesce(jsonb_agg(to_jsonb(result) order by result.form_level,result.class_name,result.assessment_date,result.standard_code),'[]'::jsonb) into output
  from (
    select v.form_level,c.class_name,l.title as area_title,s.code as standard_code,s.title as standard_title,
      a.assessment_date,count(r.id)::integer as total,
      count(r.id) filter(where r.tp=1)::integer as tp1,count(r.id) filter(where r.tp=2)::integer as tp2,
      count(r.id) filter(where r.tp=3)::integer as tp3,count(r.id) filter(where r.tp=4)::integer as tp4,
      count(r.id) filter(where r.tp=5)::integer as tp5,count(r.id) filter(where r.tp=6)::integer as tp6,
      count(r.id) filter(where r.tp is null)::integer as belum
    from public.transit_assessments a
    join public.classes c on c.id=a.class_id and c.school_id=a.school_id
    join public.subjects subj on subj.id=a.subject_id and subj.school_id=a.school_id and upper(trim(subj.subject_name))='SAINS'
    join public.transit_curriculum_versions v on v.id=a.curriculum_version_id and v.school_id=a.school_id
    join public.transit_learning_areas l on l.id=a.learning_area_id
    join public.transit_content_standards s on s.id=a.content_standard_id
    left join public.transit_assessment_results r on r.assessment_id=a.id and r.school_id=a.school_id
    where a.school_id=p_school_id and a.academic_year=p_year and a.status='confirmed'
      and (teacher.role in ('head','secretary') or exists(select 1 from public.transit_supervision scope
        where scope.access_id=teacher.id and scope.school_id=p_school_id and scope.form_level=v.form_level))
    group by a.id,v.form_level,c.class_name,l.title,s.code,s.title,a.assessment_date
  ) result;
  return output;
end $$;
revoke all on function public.transit_analysis(uuid,uuid,integer) from public,anon,authenticated;
grant execute on function public.transit_analysis(uuid,uuid,integer) to service_role;

COMMIT;
