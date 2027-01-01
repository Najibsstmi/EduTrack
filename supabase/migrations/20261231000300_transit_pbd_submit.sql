-- Server-only transactional create-or-save; no direct browser execution.
begin;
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
commit;
