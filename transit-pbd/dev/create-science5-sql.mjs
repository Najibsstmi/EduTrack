import { readFile, writeFile } from 'node:fs/promises'
import { prepareScienceImport } from '../server/science-import.js'

const source = await readFile(new URL('../server/science-source.json', import.meta.url), 'utf8')
const areas = prepareScienceImport(source, 5)
if (areas.some((area) => area.standards.some((standard) => standard.sp_codes.length))) {
  throw new Error('Kod SP memerlukan sokongan import sebelum SQL dijana.')
}
const data = JSON.stringify(areas)
const sql = `-- Import draf Sains Tingkatan 5 daripada tapak yang dibekalkan.
-- Tidak mengaktifkan kurikulum atau mengenal pasti pentadbir secara palsu.
begin;
do $import$
declare
  v_school uuid; v_subject uuid; v_version uuid; v_area uuid;
  area jsonb; sk jsonb;
  data jsonb := $payload$${data}$payload$::jsonb;
begin
  select id into strict v_school from public.schools where school_code='JEA1091';
  select id into strict v_subject from public.subjects where school_id=v_school
    and is_active and upper(trim(subject_name))='SAINS' and substring(tingkatan from '[1-5]')='5';
  if exists(select 1 from public.transit_curriculum_versions where school_id=v_school
    and subject_id=v_subject and form_level=5 and name='KSSM Sains - semakan sumber') then
    raise exception 'Kurikulum Sains Tingkatan 5 sudah wujud. Tiada perubahan dibuat.';
  end if;
  insert into public.transit_curriculum_versions(school_id,subject_id,form_level,name)
    values(v_school,v_subject,5,'KSSM Sains - semakan sumber') returning id into v_version;
  for area in select * from jsonb_array_elements(data) loop
    insert into public.transit_learning_areas(curriculum_version_id,theme,code,title,sort_order,source_url,source_tab,source_range)
      values(v_version,area->>'theme',area->>'code',area->>'title',(area->>'sort_order')::integer,area->>'source_url',area->>'source_tab',area->>'source_range') returning id into v_area;
    for sk in select * from jsonb_array_elements(area->'standards') loop
      insert into public.transit_content_standards(learning_area_id,code,title,sort_order)
        values(v_area,sk->>'code',sk->>'title',(sk->>'sort_order')::integer);
    end loop;
  end loop;
end $import$;
commit;
select v.form_level as tingkatan,v.status,count(distinct a.id) as bidang,count(s.id) as sk
from public.transit_curriculum_versions v
join public.schools school on school.id=v.school_id
join public.transit_learning_areas a on a.curriculum_version_id=v.id
join public.transit_content_standards s on s.learning_area_id=a.id
where school.school_code='JEA1091' and v.form_level=5
  and v.name='KSSM Sains - semakan sumber'
group by v.id,v.form_level,v.status;
`
await writeFile(new URL('../../scripts/transit-kurikulum-sains-tingkatan5.sql', import.meta.url), sql)
console.log(`SQL disediakan: ${data.length} aksara data, ${JSON.parse(data).length} bidang.`)
