-- Read-only inspection for a staging database. Does not access student rows.
-- Review output before sharing: function definitions and table data are excluded.
begin read only;

select c.table_name, c.column_name, c.data_type, c.udt_name, c.is_nullable
from information_schema.columns c
where c.table_schema = 'public'
  and (c.table_name in ('schools', 'profiles', 'classes', 'subjects',
    'student_profiles', 'student_enrollments', 'student_subject_enrollments',
    'school_setup_configs', 'pbd_windows', 'student_pbd_current', 'student_pbd_snapshots')
    or c.table_name ilike '%teacher%' or c.table_name ilike '%assignment%')
order by c.table_name, c.ordinal_position;

select c.relname as table_name, c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as rls_forced
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p')
  and (c.relname in ('profiles', 'classes', 'subjects', 'student_profiles',
    'student_enrollments', 'student_subject_enrollments', 'student_pbd_current',
    'student_pbd_snapshots', 'pbd_windows')
    or c.relname ilike '%teacher%' or c.relname ilike '%assignment%')
order by c.relname;

select tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
  and (tablename in ('profiles', 'classes', 'subjects', 'student_profiles',
    'student_enrollments', 'student_subject_enrollments', 'student_pbd_current',
    'student_pbd_snapshots', 'pbd_windows')
    or tablename ilike '%teacher%' or tablename ilike '%assignment%')
order by tablename, policyname;

select c.relname as table_name, con.conname as constraint_name,
       pg_get_constraintdef(con.oid) as definition
from pg_constraint con
join pg_class c on c.oid = con.conrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and (c.relname in ('student_enrollments', 'student_subject_enrollments',
    'student_pbd_current', 'student_pbd_snapshots')
    or c.relname ilike '%teacher%' or c.relname ilike '%assignment%')
order by c.relname, con.conname;

select p.proname, pg_get_function_identity_arguments(p.oid) as arguments,
       p.prosecdef as security_definer, p.proconfig as configuration
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and (p.proname ilike '%pbd%' or p.proname ilike '%school%'
  or p.proname ilike '%teacher%' or p.proname ilike '%assignment%')
order by p.proname, arguments;

rollback;
