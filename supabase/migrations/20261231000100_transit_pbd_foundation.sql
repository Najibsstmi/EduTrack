-- Transit PBD foundation. Apply only after development/staging validation.
-- No direct client access is granted; server authorization is required.
begin;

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
commit;
