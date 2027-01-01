-- Display-name correction explicitly requested by the school owner.
begin;
with desired(id,full_name) as (values
  ('0ad05c1b-3568-432f-8a7f-66407b12b26a'::uuid,'NUREMELIA BINTI RAWAN'),
  ('2104723d-65dc-43a9-990e-4aa598d958e4'::uuid,'MOHD NAJIB BIN JAAFAR'),
  ('23e25e57-ce4a-4a80-ae45-f4f35ee5a553'::uuid,'MAZLITA BINTI MD SALLEH'),
  ('21c297cc-95f2-461f-91d6-9a5f763906c2'::uuid,'NUR JANNAH BINTI BERHANUDDIN')
)
update public.transit_teacher_access a set display_name=d.full_name
from desired d,public.schools s
where a.id=d.id and a.school_id=s.id and s.school_code='JEA1091' and a.active;
commit;
select a.display_name from public.transit_teacher_access a
join public.schools s on s.id=a.school_id
where s.school_code='JEA1091' and a.active order by a.display_name;
