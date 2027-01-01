-- Read-only monitoring scopes are separate from teaching assignments.
begin;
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
commit;
