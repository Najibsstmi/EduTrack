-- Owner-approved science source; executed via CLI on behalf of school administrator.
begin;
do $$
declare item record; n integer;
begin
  select count(*) into n from public.transit_curriculum_versions v
  join public.schools s on s.id=v.school_id
  where s.school_code='JEA1091' and v.form_level=5
    and v.name='KSSM Sains - semakan sumber' and v.status='draft';
  if n <> 1 then raise exception 'Versi draf tidak unik atau telah berubah'; end if;
  select v.* into strict item from public.transit_curriculum_versions v
  join public.schools s on s.id=v.school_id
  where s.school_code='JEA1091' and v.form_level=5
    and v.name='KSSM Sains - semakan sumber' and v.status='draft';
  if (select count(distinct a.id) from public.transit_learning_areas a where a.curriculum_version_id=item.id) <> 9
     or (select count(*) from public.transit_content_standards cs join public.transit_learning_areas a on a.id=cs.learning_area_id where a.curriculum_version_id=item.id) <> 27 then
    raise exception 'Bilangan kurikulum berubah';
  end if;
  perform public.transit_verify_science_draft(item.id,'dda86fa3-f55f-4170-b2ff-d6dddf753c3b',
    'Tapak Sains Tingkatan 5 diluluskan pemilik projek melalui perbualan; diaktifkan melalui CLI bagi pihak pentadbir sekolah.',item.revision);
end $$;
commit;
