-- Menyediakan tugasan Sains Tingkatan 5 berdasarkan jadual yang diberikan.
-- Ini menambah tugasan pada EduTrack yang juga digunakan Transit.
begin;
create temporary table transit_plan_check (
  profile_name text not null, form_level integer not null, class_name text not null
) on commit drop;
insert into transit_plan_check values
  ('Nuremelia Rawan',5,'KARYAWAN'),
  ('Nuremelia Rawan',5,'SENIMAN'),
  ('Mohd Najib bin Jaafar',5,'BUDAYAWAN'),
  ('MAZLITA BINTI MD SALLEH KPM-Guru',5,'KARYAWAN'),
  ('MAZLITA BINTI MD SALLEH KPM-Guru',5,'SENIMAN');

do $$
declare v_school uuid;
begin
  select id into strict v_school from public.schools where school_code='JEA1091';
  if exists(select 1 from transit_plan_check t where
    (select count(*) from public.profiles p where p.school_id=v_school and p.is_active and p.approval_status='approved' and lower(trim(p.full_name))=lower(trim(t.profile_name))) <> 1
    or (select count(*) from public.classes c where c.school_id=v_school and c.academic_year=2027 and c.is_active and substring(c.tingkatan from '[1-5]')=t.form_level::text and upper(trim(c.class_name))=t.class_name) <> 1
    or (select count(*) from public.subjects s where s.school_id=v_school and s.is_active and upper(trim(s.subject_name))='SAINS' and substring(s.tingkatan from '[1-5]')=t.form_level::text) <> 1
  ) then raise exception 'Padanan guru, kelas atau subjek belum lengkap/unik. Tiada tugasan ditulis.'; end if;

  if exists(select 1 from transit_plan_check t
    join public.profiles p on p.school_id=v_school and lower(trim(p.full_name))=lower(trim(t.profile_name))
    join public.classes c on c.school_id=v_school and c.academic_year=2027 and substring(c.tingkatan from '[1-5]')=t.form_level::text and upper(trim(c.class_name))=t.class_name
    join public.subjects s on s.school_id=v_school and upper(trim(s.subject_name))='SAINS' and substring(s.tingkatan from '[1-5]')=t.form_level::text
    join public.teacher_assignments a on a.school_id=v_school and a.academic_year=2027 and a.teacher_id=p.id and a.class_id=c.id and a.subject_id=s.id
    where not a.is_active) then raise exception 'Tugasan tidak aktif sedia ada perlu disemak dahulu.'; end if;

  insert into public.teacher_assignments(school_id,teacher_id,class_id,subject_id,academic_year,is_active)
  select v_school,p.id,c.id,s.id,2027,true from transit_plan_check t
    join public.profiles p on p.school_id=v_school and lower(trim(p.full_name))=lower(trim(t.profile_name)) and p.is_active and p.approval_status='approved'
    join public.classes c on c.school_id=v_school and c.academic_year=2027 and c.is_active and substring(c.tingkatan from '[1-5]')=t.form_level::text and upper(trim(c.class_name))=t.class_name
    join public.subjects s on s.school_id=v_school and s.is_active and upper(trim(s.subject_name))='SAINS' and substring(s.tingkatan from '[1-5]')=t.form_level::text
    where not exists(select 1 from public.teacher_assignments a where a.school_id=v_school and a.academic_year=2027 and a.teacher_id=p.id and a.class_id=c.id and a.subject_id=s.id);
end $$;
commit;
