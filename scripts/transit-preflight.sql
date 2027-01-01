-- Read-only preflight. Review identities before running the seed script.
begin read only;
select s.school_name,s.school_code,s.is_active from public.schools s where s.school_code='JEA1091';

select p.full_name,p.is_active,p.approval_status,count(a.id) filter (
  where a.academic_year=2027 and a.is_active and upper(trim(subject.subject_name))='SAINS'
) as science_assignments_2027
from public.profiles p join public.schools school on school.id=p.school_id
left join public.teacher_assignments a on a.school_id=p.school_id and a.teacher_id=p.id
left join public.subjects subject on subject.id=a.subject_id and subject.school_id=p.school_id
where school.school_code='JEA1091' and lower(trim(p.full_name)) in (
  lower('Mohd Najib bin Jaafar'),lower('MAZLITA BINTI MD SALLEH KPM-Guru'),
  lower('NURJANNAH BINTI BERHANNUDIN'),lower('Nuremelia Rawan')
)
group by p.id,p.full_name,p.is_active,p.approval_status order by p.full_name;

select c.tingkatan,count(distinct c.id) as active_classes,count(e.id) as active_enrollments
from public.classes c join public.schools s on s.id=c.school_id
left join public.student_enrollments e on e.school_id=c.school_id and e.class_id=c.id and e.academic_year=c.academic_year and e.is_active
where s.school_code='JEA1091' and c.academic_year=2027 and c.is_active
group by c.tingkatan order by c.tingkatan;

select sub.subject_name,sub.tingkatan,sub.subject_type,sub.is_active,count(*) as count
from public.subjects sub join public.schools s on s.id=sub.school_id
where s.school_code='JEA1091' and upper(trim(sub.subject_name))='SAINS'
group by sub.subject_name,sub.tingkatan,sub.subject_type,sub.is_active order by sub.tingkatan;
rollback;
