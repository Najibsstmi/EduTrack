-- Server-only PIN identity and session storage; no credentials are seeded.
begin;
create table public.transit_teacher_access (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  profile_id uuid not null references public.profiles(id) on delete restrict,
  display_name text not null check (length(trim(display_name)) between 1 and 100),
  role text not null check (role in ('coordinator','head','secretary')),
  pin_salt text,
  pin_hash text,
  active boolean not null default true,
  credential_version integer not null default 1 check (credential_version > 0),
  activated_at timestamptz,
  created_at timestamptz not null default now(),
  check ((pin_salt is null and pin_hash is null and activated_at is null) or (pin_salt is not null and pin_hash is not null and activated_at is not null)),
  unique (school_id,profile_id)
);
create table public.transit_teacher_sessions (
  id uuid primary key default gen_random_uuid(),
  access_id uuid not null references public.transit_teacher_access(id) on delete restrict,
  token_hash text not null unique,
  credential_version integer not null check (credential_version > 0),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create table public.transit_login_limits (
  bucket text primary key,
  window_started_at timestamptz not null default now(),
  attempts integer not null default 0 check (attempts >= 0)
);
create function public.transit_reserve_login(p_access_id uuid) returns boolean
language plpgsql security invoker set search_path = public as $$
declare b text; n integer; limit_count integer;
begin
  if p_access_id is null then return false; end if;
  -- Fixed order means concurrent requests serialize without deadlocks.
  foreach b in array array['global', 'teacher:' || p_access_id::text] loop
    limit_count := case when b='global' then 500 else 5 end;
    insert into public.transit_login_limits(bucket,window_started_at,attempts) values(b,now(),1)
    on conflict(bucket) do update set
      attempts=case when transit_login_limits.window_started_at < now()-interval '15 minutes' then 1 else transit_login_limits.attempts+1 end,
      window_started_at=case when transit_login_limits.window_started_at < now()-interval '15 minutes' then now() else transit_login_limits.window_started_at end
    returning attempts into n;
    if n > limit_count then return false; end if;
  end loop;
  return true;
end $$;
alter table public.transit_teacher_access enable row level security;
alter table public.transit_teacher_sessions enable row level security;
alter table public.transit_login_limits enable row level security;
revoke all on public.transit_teacher_access, public.transit_teacher_sessions, public.transit_login_limits from anon, authenticated;
grant select,insert,update on public.transit_teacher_access, public.transit_teacher_sessions, public.transit_login_limits to service_role;
revoke all on function public.transit_reserve_login(uuid) from public, anon, authenticated;
grant execute on function public.transit_reserve_login(uuid) to service_role;
commit;
