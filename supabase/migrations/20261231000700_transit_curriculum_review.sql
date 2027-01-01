-- Verification is an explicit school-admin attestation, not automatic import.
begin;
create function public.transit_verify_science_draft(p_version_id uuid,p_actor_id uuid,p_reference text,p_revision integer)
returns void language plpgsql security invoker set search_path=public as $$
declare v public.transit_curriculum_versions%rowtype;
begin
  if p_reference is null or length(trim(p_reference)) not between 8 and 1000 then raise exception 'Rujukan dokumen diperlukan.'; end if;
  select * into v from public.transit_curriculum_versions where id=p_version_id for update;
  if not found or v.status <> 'draft' or not exists(select 1 from public.profiles p where p.id=p_actor_id
    and p.school_id=v.school_id and p.is_active and p.approval_status='approved'
    and (p.is_school_admin or p.role in ('school_admin','admin'))) then raise exception 'Versi atau pentadbir tidak sah.'; end if;
  if p_revision is null or p_revision <> v.revision then raise exception 'Draf telah berubah. Sila semak semula.'; end if;
  if not exists(select 1 from public.transit_learning_areas a join public.transit_content_standards s on s.learning_area_id=a.id where a.curriculum_version_id=v.id) then
    raise exception 'Kurikulum draf kosong.';
  end if;
  update public.transit_curriculum_versions set status='verified',verified_by=p_actor_id,verified_at=now(),verification_reference=trim(p_reference) where id=v.id;
end $$;
revoke all on function public.transit_verify_science_draft(uuid,uuid,text,integer) from public,anon,authenticated;
grant execute on function public.transit_verify_science_draft(uuid,uuid,text,integer) to service_role;
commit;
