-- REVIEW ONLY. Do not execute until all identity mappings are confirmed and
-- the migrations and activation flow have passed Supabase staging tests.
-- Does not create EduTrack profiles or assign a PIN.
begin;
do $$
declare
  v_school uuid;
  v_count integer;
begin
  select id into strict v_school from public.schools where school_code='JEA1091';
  with proposed(edutrack_name,display_name,transit_role) as (values
    ('Mohd Najib bin Jaafar','Najib','head'),
    ('MAZLITA BINTI MD SALLEH KPM-Guru','Mazlita','secretary'),
    ('NURJANNAH BINTI BERHANNUDIN','Nur Jannah','coordinator'),
    ('Nuremelia Rawan','NUREMELIA BINTI RAWAN','coordinator')
  ), matched as (
    select proposed.*,p.id as profile_id
    from proposed join public.profiles p on p.school_id=v_school
      and lower(trim(p.full_name))=lower(trim(proposed.edutrack_name))
      and p.is_active and p.approval_status='approved'
  )
  select count(*) into v_count from matched;
  if v_count <> 4 then raise exception 'Empat profil unik dan aktif mesti dipastikan dahulu.'; end if;
  if exists(select 1 from public.profiles p where p.school_id=v_school and p.is_active and p.approval_status='approved'
    and lower(trim(p.full_name)) in (lower('Mohd Najib bin Jaafar'),lower('MAZLITA BINTI MD SALLEH KPM-Guru'),lower('NURJANNAH BINTI BERHANNUDIN'),lower('Nuremelia Rawan'))
    group by lower(trim(p.full_name)) having count(*) <> 1) then raise exception 'Padanan profil tidak unik.'; end if;
  insert into public.transit_teacher_access(school_id,profile_id,display_name,role)
  select v_school,p.id,x.display_name,x.transit_role from (values
    ('Mohd Najib bin Jaafar','Najib','head'),
    ('MAZLITA BINTI MD SALLEH KPM-Guru','Mazlita','secretary'),
    ('NURJANNAH BINTI BERHANNUDIN','Nur Jannah','coordinator'),
    ('Nuremelia Rawan','NUREMELIA BINTI RAWAN','coordinator')
  ) as x(edutrack_name,display_name,transit_role)
  join public.profiles p on p.school_id=v_school and lower(trim(p.full_name))=lower(trim(x.edutrack_name))
    and p.is_active and p.approval_status='approved'
  on conflict(school_id,profile_id) do nothing;
  insert into public.transit_supervision(access_id,school_id,form_level)
  select a.id,v_school,x.form_level from (values
    ('Mohd Najib bin Jaafar',1),('Mohd Najib bin Jaafar',2),
    ('NURJANNAH BINTI BERHANNUDIN',1),('NURJANNAH BINTI BERHANNUDIN',3),
    ('Nuremelia Rawan',4),('MAZLITA BINTI MD SALLEH KPM-Guru',5)
  ) as x(edutrack_name,form_level)
  join public.profiles p on p.school_id=v_school and lower(trim(p.full_name))=lower(trim(x.edutrack_name))
  join public.transit_teacher_access a on a.school_id=v_school and a.profile_id=p.id
  on conflict(access_id,form_level) do nothing;
end $$;
commit;
