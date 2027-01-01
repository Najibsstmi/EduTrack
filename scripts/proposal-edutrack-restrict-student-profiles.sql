-- CADANGAN UNTUK SEMAKAN SAHAJA. JANGAN jalankan di production tanpa kelulusan.
-- Removes the permissive SELECT policy observed in the read-only audit.
-- The school-scoped and master-admin policies must remain present.
do $proposal$
begin
  if not exists (select 1 from pg_policies where schemaname='public'
    and tablename='student_profiles' and policyname='student_profiles_select'
    and cmd='SELECT' and roles=array['authenticated']::name[] and qual='true') then
    raise exception 'Polisi asal telah berubah; tiada perubahan dibuat.';
  end if;
  if (select count(*) from pg_policies where schemaname='public'
    and tablename='student_profiles' and cmd='SELECT'
    and policyname in ('student_profiles_by_school','student_profiles_select_own_school')
    and roles=array['authenticated']::name[]) <> 2 then
    raise exception 'Polisi sekolah atau pentadbir tidak lengkap; tiada perubahan dibuat.';
  end if;
  if exists (select 1 from pg_policies where schemaname='public'
    and tablename='student_profiles' and policyname<>'student_profiles_select'
    and cmd in ('SELECT','ALL') and (roles && array['authenticated','public']::name[])
    and trim(both '() ' from coalesce(qual,''))='true') then
    raise exception 'Terdapat polisi SELECT terbuka lain; tiada perubahan dibuat.';
  end if;
  execute 'drop policy student_profiles_select on public.student_profiles';
end $proposal$;
