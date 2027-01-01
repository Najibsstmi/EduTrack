-- Privileged server RPC only; caller identity must be authenticated by the API.
-- Do not install in production until full Supabase staging tests are complete.
begin;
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
commit;
