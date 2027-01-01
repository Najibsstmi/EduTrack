-- Run only with `supabase db query --remote --read-only` after verifying project ref.
-- Metadata and aggregate counts only: no student names, credentials, or writes.
with expected(version) as (values
  ('20261231000100'),('20261231000200'),('20261231000300'),('20261231000400'),
  ('20261231000500'),('20261231000600'),('20261231000700'),('20261231000800')
), school as (select id from public.schools where school_code='JEA1091')
select jsonb_build_object(
  'core_security', (select coalesce(jsonb_agg(jsonb_build_object('name',c.relname,'rls',c.relrowsecurity,
    'anon_select',has_table_privilege('anon',c.oid,'SELECT'),
    'auth_select',has_table_privilege('authenticated',c.oid,'SELECT'),
    'auth_insert',has_table_privilege('authenticated',c.oid,'INSERT'),
    'auth_update',has_table_privilege('authenticated',c.oid,'UPDATE'),
    'auth_delete',has_table_privilege('authenticated',c.oid,'DELETE')) order by c.relname),'[]'::jsonb)
    from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r'
      and c.relname in ('profiles','classes','subjects','student_profiles','student_enrollments','student_subject_enrollments','teacher_assignments')),
  'transit_tables', (select coalesce(jsonb_agg(jsonb_build_object(
    'name',c.relname,'rls',c.relrowsecurity,
    'anon_select',has_table_privilege('anon',c.oid,'SELECT'),
    'anon_insert',has_table_privilege('anon',c.oid,'INSERT'),
    'anon_update',has_table_privilege('anon',c.oid,'UPDATE'),
    'anon_delete',has_table_privilege('anon',c.oid,'DELETE'),
    'auth_select',has_table_privilege('authenticated',c.oid,'SELECT'),
    'auth_insert',has_table_privilege('authenticated',c.oid,'INSERT'),
    'auth_update',has_table_privilege('authenticated',c.oid,'UPDATE'),
    'auth_delete',has_table_privilege('authenticated',c.oid,'DELETE')) order by c.relname),'[]'::jsonb)
    from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind='r' and c.relname like 'transit\_%' escape '\'),
  'transit_functions', (select coalesce(jsonb_agg(jsonb_build_object(
    'name',p.proname,'arguments',pg_get_function_identity_arguments(p.oid),'definition_hash',md5(replace(pg_get_functiondef(p.oid),chr(13),'')),
    'security_definer',p.prosecdef,'anon_execute',has_function_privilege('anon',p.oid,'EXECUTE'),
    'auth_execute',has_function_privilege('authenticated',p.oid,'EXECUTE')) order by p.proname),'[]'::jsonb)
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname like 'transit\_%' escape '\'),
  'recorded_migrations', (select jsonb_agg(jsonb_build_object('version',e.version,
    'recorded',exists(select 1 from supabase_migrations.schema_migrations m where m.version=e.version)) order by e.version) from expected e),
  'policies', (select coalesce(jsonb_agg(jsonb_build_object('table',p.tablename,'name',p.policyname,
    'roles',p.roles,'command',p.cmd,'using',p.qual,'check',p.with_check) order by p.tablename,p.policyname),'[]'::jsonb)
    from pg_policies p where p.schemaname='public' and (p.tablename in ('profiles','classes','subjects','student_profiles','student_enrollments','student_subject_enrollments','teacher_assignments') or p.tablename like 'transit\_%' escape '\')),
  'constraints', (select coalesce(jsonb_agg(jsonb_build_object('table',c.relname,'name',con.conname,
    'definition',pg_get_constraintdef(con.oid)) order by c.relname,con.conname),'[]'::jsonb)
    from pg_constraint con join pg_class c on c.oid=con.conrelid join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and (c.relname in ('profiles','classes','subjects','student_profiles','student_enrollments','student_subject_enrollments','teacher_assignments') or c.relname like 'transit\_%' escape '\')),
  'triggers', (select coalesce(jsonb_agg(jsonb_build_object('table',c.relname,'name',t.tgname,
    'definition',pg_get_triggerdef(t.oid)) order by c.relname,t.tgname),'[]'::jsonb)
    from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and not t.tgisinternal and (c.relname in ('profiles','student_profiles') or c.relname like 'transit\_%' escape '\')),
  'profile_privilege_columns', (select coalesce(jsonb_agg(jsonb_build_object('column',c.column_name,
    'auth_update',has_column_privilege('authenticated','public.profiles',c.column_name,'UPDATE')) order by c.ordinal_position),'[]'::jsonb)
    from information_schema.columns c where c.table_schema='public' and c.table_name='profiles'
      and c.column_name in ('school_id','is_school_admin','is_master_admin','role','approval_status','is_active')),
  'schema_columns', (select coalesce(jsonb_agg(jsonb_build_object('table',c.table_name,'column',c.column_name,
    'type',c.data_type,'nullable',c.is_nullable) order by c.table_name,c.ordinal_position),'[]'::jsonb)
    from information_schema.columns c where c.table_schema='public'
      and (c.table_name in ('schools','profiles','classes','subjects','student_profiles','student_enrollments','student_subject_enrollments','teacher_assignments')
        or c.table_name like 'transit\_%' escape '\')),
  'teacher_access', (select coalesce(jsonb_agg(jsonb_build_object('name',a.display_name,'active',a.active,
    'activated',a.activated_at is not null,'role',a.role) order by a.display_name),'[]'::jsonb)
    from public.transit_teacher_access a where a.school_id in (select id from school)),
  'class_assignments_2027', (select coalesce(jsonb_agg(jsonb_build_object(
    'teacher',p.full_name,'class',c.class_name,'form',c.tingkatan,'subject',s.subject_name) order by c.class_name,p.full_name),'[]'::jsonb)
    from public.teacher_assignments a join public.profiles p on p.id=a.teacher_id and p.school_id=a.school_id
    join public.classes c on c.id=a.class_id and c.school_id=a.school_id
    join public.subjects s on s.id=a.subject_id and s.school_id=a.school_id
    where a.school_id in (select id from school) and a.academic_year=2027 and a.is_active
      and upper(trim(s.subject_name))='SAINS'),
  'classes_2027', (select coalesce(jsonb_agg(jsonb_build_object('class',q.class_name,'form',q.tingkatan,'enrollments',q.enrollments) order by q.tingkatan,q.class_name),'[]'::jsonb)
    from (select c.id,c.class_name,c.tingkatan,count(e.id) filter(where e.is_active) as enrollments
      from public.classes c left join public.student_enrollments e on e.school_id=c.school_id and e.class_id=c.id and e.academic_year=c.academic_year
      where c.school_id in (select id from school) and c.academic_year=2027 and c.is_active
      group by c.id,c.class_name,c.tingkatan) q),
  'curriculum', (select coalesce(jsonb_agg(jsonb_build_object('form',v.form_level,'status',v.status,
    'areas',(select count(*) from public.transit_learning_areas a where a.curriculum_version_id=v.id),
    'standards',(select count(*) from public.transit_content_standards s join public.transit_learning_areas a on a.id=s.learning_area_id where a.curriculum_version_id=v.id)) order by v.form_level),'[]'::jsonb)
    from public.transit_curriculum_versions v where v.school_id in (select id from school))
) as audit;
