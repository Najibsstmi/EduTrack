-- Pendaftaran sementara 2027 daripada enrolmen aktif 2026.
-- Uji di development/staging dahulu. Tidak mengubah enrolmen 2026.
begin;
lock table public.classes, public.student_enrollments in share row exclusive mode;

do $$
declare
  v_school uuid;
  v_level text;
  v_source uuid;
  v_target uuid;
  v_count integer;
  v_distinct integer;
  r record;
begin
  select id, level into strict v_school, v_level
  from public.schools where school_code = 'JEA1091';

  for r in select * from (values
    ('CINDAI', 'BUDAYAWAN', 20),
    ('SONGKET', 'KARYAWAN', 17),
    ('SUTERA', 'SENIMAN', 14)
  ) as p(source_name, target_name, expected_count)
  loop
    if (select count(*) from public.classes c where c.school_id=v_school
      and c.academic_year=2026 and c.tingkatan='Tingkatan 4'
      and upper(trim(c.class_name))=r.source_name and c.is_active) <> 1 then
      raise exception 'Kelas asal % tidak ditemui atau berganda.', r.source_name;
    end if;
    select id into strict v_source from public.classes c where c.school_id=v_school
      and c.academic_year=2026 and c.tingkatan='Tingkatan 4'
      and upper(trim(c.class_name))=r.source_name and c.is_active;

    select count(*), count(distinct e.student_profile_id) into v_count, v_distinct
    from public.student_enrollments e where e.school_id=v_school and e.class_id=v_source
      and e.academic_year=2026 and e.is_active;
    if v_count <> r.expected_count or v_distinct <> v_count then
      raise exception 'Bilangan atau enrolmen murid % berubah/berganda. Tiada perubahan disimpan.', r.source_name;
    end if;

    select count(*) into v_count from public.classes c where c.school_id=v_school
      and c.academic_year=2027 and c.tingkatan='Tingkatan 5'
      and upper(trim(c.class_name))=r.target_name;
    if v_count > 1 then raise exception 'Kelas 2027 % berganda.', r.target_name; end if;
    if v_count = 0 then
      insert into public.classes(id,school_id,academic_year,level,tingkatan,class_name,is_active)
      values(gen_random_uuid(),v_school,2027,v_level,'Tingkatan 5',r.target_name,true)
      returning id into v_target;
    else
      select id into strict v_target from public.classes c where c.school_id=v_school
        and c.academic_year=2027 and c.tingkatan='Tingkatan 5'
        and upper(trim(c.class_name))=r.target_name and c.is_active;
    end if;

    if exists (select 1 from public.student_enrollments src
      join public.student_enrollments existing on existing.school_id=src.school_id
        and existing.student_profile_id=src.student_profile_id and existing.academic_year=2027
      where src.school_id=v_school and src.class_id=v_source and src.academic_year=2026 and src.is_active
        and (existing.class_id is distinct from v_target or not existing.is_active)) then
      raise exception 'Murid % sudah mempunyai enrolmen 2027 yang berbeza atau tidak aktif. Tiada perubahan disimpan.', r.source_name;
    end if;

    insert into public.student_enrollments(id,school_id,student_profile_id,class_id,academic_year,is_active)
    select gen_random_uuid(),v_school,src.student_profile_id,v_target,2027,true
    from public.student_enrollments src
    where src.school_id=v_school and src.class_id=v_source and src.academic_year=2026 and src.is_active
      and not exists (select 1 from public.student_enrollments existing
        where existing.school_id=v_school and existing.student_profile_id=src.student_profile_id
          and existing.academic_year=2027);
  end loop;
end $$;
commit;

select c.class_name as kelas_2027, count(e.id) filter (where e.is_active) as murid_aktif
from public.classes c join public.schools s on s.id=c.school_id
left join public.student_enrollments e on e.school_id=c.school_id and e.class_id=c.id and e.academic_year=2027
where s.school_code='JEA1091' and c.academic_year=2027 and c.tingkatan='Tingkatan 5'
  and upper(trim(c.class_name)) in ('BUDAYAWAN','KARYAWAN','SENIMAN')
group by c.id,c.class_name order by c.class_name;
