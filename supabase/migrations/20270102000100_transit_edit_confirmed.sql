-- Allow an assigned teacher to revise a confirmed assessment; the existing
-- version check and append-only before/after history remain in force.
begin;
do $migration$
declare definition text; revised text;
begin
  select pg_get_functiondef('public.transit_save_assessment(uuid,uuid,integer,jsonb,boolean)'::regprocedure) into definition;
  revised := replace(definition, $guard$  if target.status <> 'draft' then raise exception 'Pentaksiran disahkan tidak boleh diubah.'; end if;$guard$, '');
  if revised = definition then raise exception 'Definisi fungsi tidak sepadan; tiada perubahan dibuat.'; end if;
  execute revised;
end $migration$;
commit;
