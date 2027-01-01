-- Import draf Sains Tingkatan 5 daripada tapak yang dibekalkan.
-- Tidak mengaktifkan kurikulum atau mengenal pasti pentadbir secara palsu.
begin;
do $import$
declare
  v_school uuid; v_subject uuid; v_version uuid; v_area uuid;
  area jsonb; sk jsonb;
  data jsonb := $payload$[{"code":"1","title":"1.0  MIKROORGANISMA","theme":"PENYENGGARAAN DAN KESINAMBUNGAN HIDUP","source_url":"https://docs.google.com/spreadsheets/d/1o4deq-d72nPOKYk8ZAu8krjTEf39T9KBuxd4YKmOmxk/edit","source_tab":"Bidang 1","source_range":"C9:AM11","sort_order":0,"standards":[{"code":"1.1","title":"Dunia mikroorganisma","sort_order":0,"sp_codes":[]},{"code":"1.2","title":"Mikroorganisma berfaedah","sort_order":1,"sp_codes":[]},{"code":"1.3","title":"Pencegahan dan rawatan mikroorganisma berbahaya","sort_order":2,"sp_codes":[]}]},{"code":"2","title":"2.0  NUTRISI DAN TEKNOLOGI MAKANAN","theme":"PENYENGGARAAN DAN KESINAMBUNGAN HIDUP","source_url":"https://docs.google.com/spreadsheets/d/1o4deq-d72nPOKYk8ZAu8krjTEf39T9KBuxd4YKmOmxk/edit","source_tab":"Bidang 2","source_range":"C9:AM11","sort_order":1,"standards":[{"code":"2.1","title":"Gizi Seimbang dan Nilai Kalori","sort_order":0,"sp_codes":[]},{"code":"2.2","title":"Keperluan Nutrien oleh Tumbuhan","sort_order":1,"sp_codes":[]},{"code":"2.3","title":"Kitar Nitrogen","sort_order":2,"sp_codes":[]},{"code":"2.4","title":"Teknologi Pengeluaran Makanan","sort_order":3,"sp_codes":[]},{"code":"2.5","title":"Teknologi Pemprosesan Makanan","sort_order":4,"sp_codes":[]},{"code":"2.6","title":"Makanan dan Suplemen Kesihatan","sort_order":5,"sp_codes":[]}]},{"code":"3","title":"3.0 KELESTARIAN ALAM","theme":"PENYENGGARAAN DAN KESINAMBUNGAN HIDUP","source_url":"https://docs.google.com/spreadsheets/d/1o4deq-d72nPOKYk8ZAu8krjTEf39T9KBuxd4YKmOmxk/edit","source_tab":"Bidang 3","source_range":"C9:AM11","sort_order":2,"standards":[{"code":"3.1","title":"Kitaran Hayat Produk","sort_order":0,"sp_codes":[]},{"code":"3.2","title":"Pencemaran Alam Sekitar","sort_order":1,"sp_codes":[]},{"code":"3.3","title":"Pemeliharaan dan Pemuliharaan Alam Sekitar","sort_order":2,"sp_codes":[]}]},{"code":"4","title":"4.0 KADAR TINDAK BALAS","theme":"PENEROKAAN UNSUR  DALAM ALAM","source_url":"https://docs.google.com/spreadsheets/d/1o4deq-d72nPOKYk8ZAu8krjTEf39T9KBuxd4YKmOmxk/edit","source_tab":"Bidang 4","source_range":"C9:AM11","sort_order":3,"standards":[{"code":"4.1","title":"Pengenalan kadar tindak balas","sort_order":0,"sp_codes":[]},{"code":"4.2","title":"Faktor-faktor yang mempengaruhi kadar tindak balas","sort_order":1,"sp_codes":[]},{"code":"4.3","title":"Aplikasi kadar tindak balas","sort_order":2,"sp_codes":[]}]},{"code":"5","title":"5.0 SEBATIAN KARBON","theme":"PENEROKAAN UNSUR DALAM ALAM","source_url":"https://docs.google.com/spreadsheets/d/1o4deq-d72nPOKYk8ZAu8krjTEf39T9KBuxd4YKmOmxk/edit","source_tab":"Bidang 5","source_range":"C9:AM11","sort_order":4,"standards":[{"code":"5.1","title":"Pengenalan Sebatian Karbon","sort_order":0,"sp_codes":[]},{"code":"5.2","title":"Hidrokarbon","sort_order":1,"sp_codes":[]},{"code":"5.3","title":"Alkohol","sort_order":2,"sp_codes":[]},{"code":"5.4","title":"Lemak","sort_order":3,"sp_codes":[]},{"code":"5.5","title":"Minyak Sawit","sort_order":4,"sp_codes":[]}]},{"code":"6","title":"6.0 ELEKTROKIMIA","theme":"PENEROKAAN UNSUR DALAM ALAM","source_url":"https://docs.google.com/spreadsheets/d/1o4deq-d72nPOKYk8ZAu8krjTEf39T9KBuxd4YKmOmxk/edit","source_tab":"Bidang 6","source_range":"C9:AM11","sort_order":5,"standards":[{"code":"6.1","title":"Sel Elektrolitik","sort_order":0,"sp_codes":[]},{"code":"6.2","title":"Sel Kimia","sort_order":1,"sp_codes":[]}]},{"code":"7","title":"7.0 CAHAYA DAN OPTIK","theme":"TENAGA DAN KELESTARIAN HIDUP","source_url":"https://docs.google.com/spreadsheets/d/1o4deq-d72nPOKYk8ZAu8krjTEf39T9KBuxd4YKmOmxk/edit","source_tab":"Bidang 7","source_range":"C9:AM11","sort_order":6,"standards":[{"code":"7.1","title":"Pembentukan Imej oleh Kanta","sort_order":0,"sp_codes":[]},{"code":"7.2","title":"Peralatan Optik","sort_order":1,"sp_codes":[]}]},{"code":"8","title":"8.0 DAYA DAN TEKANAN","theme":"TENAGA DAN KELESTARIAN HIDUP","source_url":"https://docs.google.com/spreadsheets/d/1o4deq-d72nPOKYk8ZAu8krjTEf39T9KBuxd4YKmOmxk/edit","source_tab":"Bidang 8","source_range":"C9:AM11","sort_order":7,"standards":[{"code":"8.1","title":"Tekanan dalam Bendalir","sort_order":0,"sp_codes":[]}]},{"code":"9","title":"9.0 TEKNOLOGI ANGKASA LEPAS","theme":"PENEROKAAN  BUMI DAN  ANGKASA LEPAS","source_url":"https://docs.google.com/spreadsheets/d/1o4deq-d72nPOKYk8ZAu8krjTEf39T9KBuxd4YKmOmxk/edit","source_tab":"Bidang 9","source_range":"C9:AM11","sort_order":8,"standards":[{"code":"9.1","title":"Satelit","sort_order":0,"sp_codes":[]},{"code":"9.2","title":"Sistem Penentu Sejagat","sort_order":1,"sp_codes":[]}]}]$payload$::jsonb;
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
