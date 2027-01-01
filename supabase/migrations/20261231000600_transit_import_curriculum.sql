-- Only imports draft curriculum; validation/official verification is separate.
begin;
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
commit;
