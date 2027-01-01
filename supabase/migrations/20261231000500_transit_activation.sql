-- Controlled in-person activation/reset. Tokens are random, single-use and short-lived.
begin;
create table public.transit_activation_codes (
  access_id uuid primary key references public.transit_teacher_access(id) on delete restrict,
  token_hash text not null,
  expires_at timestamptz not null,
  issued_by uuid not null references public.profiles(id) on delete restrict,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create table public.transit_access_history (
  id bigint generated always as identity primary key,
  school_id uuid not null references public.schools(id) on delete restrict,
  access_id uuid not null references public.transit_teacher_access(id) on delete restrict,
  actor_id uuid not null references public.profiles(id) on delete restrict,
  action text not null,
  created_at timestamptz not null default now()
);
create trigger transit_access_history_immutable before update or delete on public.transit_access_history
for each row execute function public.transit_prevent_history_change();
create function public.transit_issue_activation(p_access_id uuid, p_admin_id uuid, p_hash text)
returns void language plpgsql security invoker set search_path=public as $$
declare a public.transit_teacher_access%rowtype;
begin
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then raise exception 'Kod tidak sah.'; end if;
  select * into a from public.transit_teacher_access where id=p_access_id and active for update;
  if not found or not exists(select 1 from public.profiles p where p.id=p_admin_id and p.school_id=a.school_id
    and p.is_active and p.approval_status='approved' and (p.is_school_admin or p.role in ('school_admin','admin'))) then
    raise exception 'Pentadbir atau guru tidak sah.';
  end if;
  update public.transit_teacher_access set pin_salt=null,pin_hash=null,activated_at=null,credential_version=credential_version+1 where id=a.id;
  update public.transit_teacher_sessions set revoked_at=now() where access_id=a.id and revoked_at is null;
  insert into public.transit_activation_codes(access_id,token_hash,expires_at,issued_by,consumed_at,created_at)
    values(a.id,p_hash,now()+interval '30 minutes',p_admin_id,null,now())
    on conflict(access_id) do update set token_hash=excluded.token_hash,expires_at=excluded.expires_at,
      issued_by=excluded.issued_by,consumed_at=null,created_at=now();
  insert into public.transit_access_history(school_id,access_id,actor_id,action) values(a.school_id,a.id,p_admin_id,'activation_issued');
end $$;
create function public.transit_redeem_activation(p_access_id uuid, p_hash text, p_salt text, p_pin_hash text)
returns boolean language plpgsql security invoker set search_path=public as $$
declare a public.transit_teacher_access%rowtype; c public.transit_activation_codes%rowtype;
begin
  if p_hash is null or p_salt is null or p_pin_hash is null or p_hash !~ '^[0-9a-f]{64}$' or p_salt !~ '^[0-9a-f]{32}$' or p_pin_hash !~ '^[0-9a-f]{64}$' then return false; end if;
  select * into a from public.transit_teacher_access where id=p_access_id and active for update;
  if not found then return false; end if;
  select * into c from public.transit_activation_codes where access_id=a.id for update;
  if not found or c.consumed_at is not null or c.expires_at <= now() or c.token_hash <> p_hash then return false; end if;
  if not exists(select 1 from public.profiles p where p.id=a.profile_id and p.school_id=a.school_id and p.is_active and p.approval_status='approved') then return false; end if;
  update public.transit_teacher_access set pin_salt=p_salt,pin_hash=p_pin_hash,activated_at=now() where id=a.id;
  update public.transit_activation_codes set consumed_at=now() where access_id=a.id;
  insert into public.transit_access_history(school_id,access_id,actor_id,action) values(a.school_id,a.id,a.profile_id,'activation_completed');
  return true;
end $$;
alter table public.transit_activation_codes enable row level security;
alter table public.transit_access_history enable row level security;
revoke all on public.transit_activation_codes,public.transit_access_history from anon,authenticated;
grant select,insert,update on public.transit_activation_codes to service_role;
grant select,insert on public.transit_access_history to service_role;
grant usage,select on sequence public.transit_access_history_id_seq to service_role;
revoke all on function public.transit_issue_activation(uuid,uuid,text),public.transit_redeem_activation(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.transit_issue_activation(uuid,uuid,text),public.transit_redeem_activation(uuid,text,text,text) to service_role;
commit;
