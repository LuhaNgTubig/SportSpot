-- SportSpot production schema (run in Supabase SQL Editor)
create extension if not exists pgcrypto;
create extension if not exists btree_gist;

do $$ begin
  create type public.account_role as enum ('player','owner','admin');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.booking_status as enum ('confirmed','cancelled');
exception when duplicate_object then null; end $$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  phone text,
  role public.account_role not null default 'player',
  created_at timestamptz not null default now()
);

create table if not exists public.courts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id),
  name text not null,
  sport text not null check (sport in ('Basketball','Badminton','Pickleball','Volleyball','Other')),
  address text not null,
  description text not null default '',
  hourly_rate numeric(10,2) not null check (hourly_rate > 0),
  discounted_rate numeric(10,2) check (discounted_rate is null or (discounted_rate > 0 and discounted_rate < hourly_rate)),
  opening_time time not null default '06:00',
  closing_time time not null default '22:00',
  timezone text not null default 'Asia/Manila',
  verification_status text not null default 'pending' check (verification_status in ('pending','verified','rejected')),
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.court_hours (
  id uuid primary key default gen_random_uuid(),
  court_id uuid not null references public.courts(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  opens_at time not null,
  closes_at time not null,
  is_closed boolean not null default false,
  unique(court_id, weekday),
  check (closes_at > opens_at)
);

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique default ('SS-' || upper(substr(encode(gen_random_bytes(6),'hex'),1,10))),
  court_id uuid not null references public.courts(id),
  player_id uuid not null references public.profiles(id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  hourly_rate numeric(10,2) not null,
  total numeric(10,2) not null,
  status public.booking_status not null default 'confirmed',
  player_note text,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  -- Atomic database-level protection against overlapping active reservations.
  exclude using gist (court_id with =, tstzrange(starts_at, ends_at, '[)') with &&) where (status = 'confirmed')
);

create index if not exists bookings_player_idx on public.bookings(player_id, starts_at desc);
create index if not exists bookings_court_idx on public.bookings(court_id, starts_at);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles(id, display_name, role)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', ''), 'player')
  on conflict (id) do nothing;
  return new;
end; $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

create or replace function public.create_booking(
  p_court_id uuid,
  p_booking_date date,
  p_start_times time[],
  p_player_note text default null
) returns public.bookings
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_court public.courts;
  v_start time;
  v_first timestamptz;
  v_last timestamptz;
  v_count integer;
  v_rate numeric(10,2);
  v_open time; v_close time; v_closed boolean := false;
  v_hours public.court_hours;
  v_booking public.bookings;
begin
  if v_user is null then raise exception 'Sign in is required.' using errcode='28000'; end if;
  select * into v_court from public.courts
   where id=p_court_id and is_active=true and verification_status='verified';
  if not found then raise exception 'This court is not verified or is unavailable.'; end if;
  if coalesce(array_length(p_start_times,1),0)=0 then raise exception 'Select at least one time slot.'; end if;
  if (select count(distinct t) from unnest(p_start_times) t) <> array_length(p_start_times,1) then
    raise exception 'Duplicate time slots are not allowed.';
  end if;
  select min(t) into v_start from unnest(p_start_times) t;
  v_first := (p_booking_date + (select min(t) from unnest(p_start_times) t)) at time zone v_court.timezone;
  v_last := (p_booking_date + (select max(t) from unnest(p_start_times) t) + interval '30 minutes') at time zone v_court.timezone;
  select count(*) into v_count from unnest(p_start_times) t;
  if (extract(epoch from (v_last-v_first))/1800)::integer <> v_count then
    raise exception 'Slots must be consecutive 30-minute intervals.';
  end if;
  if p_booking_date < (now() at time zone v_court.timezone)::date then raise exception 'Booking date is in the past.'; end if;
  select * into v_hours from public.court_hours where court_id=p_court_id and weekday=extract(dow from p_booking_date)::smallint;
  if found then v_open:=v_hours.opens_at;v_close:=v_hours.closes_at;v_closed:=v_hours.is_closed;
  else v_open:=v_court.opening_time;v_close:=v_court.closing_time;end if;
  if v_closed then raise exception 'This court is closed on the selected date.'; end if;
  if exists(select 1 from unnest(p_start_times) t where t < v_open or t + interval '30 minutes' > v_close) then
    raise exception 'Selected time is outside court operating hours.';
  end if;
  if v_first <= now() then raise exception 'Selected time is in the past.'; end if;
  v_rate := coalesce(v_court.discounted_rate, v_court.hourly_rate);
  insert into public.bookings(court_id, player_id, starts_at, ends_at, hourly_rate, total, player_note)
  values(p_court_id, v_user, v_first, v_last, v_rate, v_rate * (v_count::numeric / 2), p_player_note)
  returning * into v_booking;
  return v_booking;
exception when exclusion_violation or unique_violation then
  raise exception 'That time was just booked. Please choose another slot.' using errcode='23P01';
end; $$;

alter table public.profiles enable row level security;
alter table public.courts enable row level security;
alter table public.court_hours enable row level security;
alter table public.bookings enable row level security;

drop policy if exists "Profiles visible to self" on public.profiles;
create policy "Profiles visible to self" on public.profiles for select to authenticated using (id=auth.uid());
drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile" on public.profiles for update to authenticated using (id=auth.uid()) with check (id=auth.uid() and role=(select p.role from public.profiles p where p.id=auth.uid()));
drop policy if exists "Public verified courts" on public.courts;
create policy "Public verified courts" on public.courts for select to anon, authenticated using (is_active=true and verification_status='verified');
drop policy if exists "Owners manage own courts" on public.courts;
create policy "Owners manage own courts" on public.courts for all to authenticated using (owner_id=auth.uid() and exists(select 1 from public.profiles p where p.id=auth.uid() and p.role in ('owner','admin'))) with check (owner_id=auth.uid() and exists(select 1 from public.profiles p where p.id=auth.uid() and p.role in ('owner','admin')));
drop policy if exists "Public hours for listed courts" on public.court_hours;
create policy "Public hours for listed courts" on public.court_hours for select to anon, authenticated using (exists(select 1 from public.courts c where c.id=court_id and c.is_active and c.verification_status='verified'));
drop policy if exists "Players see own and owners see their bookings" on public.bookings;
create policy "Players see own and owners see their bookings" on public.bookings for select to authenticated using (player_id=auth.uid() or exists(select 1 from public.courts c where c.id=court_id and c.owner_id=auth.uid()));
drop policy if exists "Players cancel own bookings" on public.bookings;
create policy "Players cancel own bookings" on public.bookings for update to authenticated using (player_id=auth.uid()) with check (player_id=auth.uid());
revoke all on function public.create_booking(uuid,date,time[],text) from public;
grant execute on function public.create_booking(uuid,date,time[],text) to authenticated;
grant select on public.courts, public.court_hours to anon, authenticated;
grant select, update on public.profiles to authenticated;
grant select, update on public.bookings to authenticated;

-- Only an administrator may approve a listing; owners cannot self-verify or publish it.
create or replace function public.protect_court_verification()
returns trigger language plpgsql security definer set search_path=public as $$
declare v_role public.account_role;
begin
  select role into v_role from public.profiles where id=auth.uid();
  if auth.uid() is not null and coalesce(v_role,'player') <> 'admin' then
    if TG_OP='INSERT' and (new.verification_status <> 'pending' or new.is_active) then
      raise exception 'New court listings must be submitted for administrator verification.';
    end if;
    if TG_OP='UPDATE' and (new.verification_status is distinct from old.verification_status or new.is_active is distinct from old.is_active) then
      raise exception 'Only an administrator can verify or publish a court.';
    end if;
  end if;
  return new;
end; $$;
drop trigger if exists protect_court_verification_trigger on public.courts;
create trigger protect_court_verification_trigger before insert or update on public.courts
for each row execute function public.protect_court_verification();

create or replace function public.get_court_day_availability(p_court_id uuid, p_booking_date date)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare v_court public.courts; v_hours public.court_hours; v_open time; v_close time; v_closed boolean := false; v_busy time[];
begin
  select * into v_court from public.courts where id=p_court_id and is_active and verification_status='verified';
  if not found then raise exception 'Court is not available.'; end if;
  select * into v_hours from public.court_hours where court_id=p_court_id and weekday=extract(dow from p_booking_date)::smallint;
  if found then v_open:=v_hours.opens_at;v_close:=v_hours.closes_at;v_closed:=v_hours.is_closed;
  else v_open:=v_court.opening_time;v_close:=v_court.closing_time;end if;
  select coalesce(array_agg((gs at time zone v_court.timezone)::time order by gs), '{}'::time[]) into v_busy
  from public.bookings b cross join lateral generate_series(b.starts_at,b.ends_at-interval '30 minutes',interval '30 minutes') gs
  where b.court_id=p_court_id and b.status='confirmed' and (b.starts_at at time zone v_court.timezone)::date=p_booking_date;
  return jsonb_build_object('opens_at',v_open,'closes_at',v_close,'is_closed',v_closed,'booked_slots',v_busy);
end; $$;
revoke all on function public.get_court_day_availability(uuid,date) from public;
grant execute on function public.get_court_day_availability(uuid,date) to anon, authenticated;

-- Narrow column grants: users cannot change their role or rewrite booking amounts/times.
revoke update on public.profiles from authenticated;
grant update(display_name, phone) on public.profiles to authenticated;
revoke update on public.bookings from authenticated;
grant update(status) on public.bookings to authenticated;
drop policy if exists "Players cancel own bookings" on public.bookings;
create policy "Players cancel own bookings" on public.bookings for update to authenticated
using (status='confirmed' and (player_id=auth.uid() or exists(select 1 from public.courts c where c.id=court_id and c.owner_id=auth.uid())))
with check (status='cancelled' and (player_id=auth.uid() or exists(select 1 from public.courts c where c.id=court_id and c.owner_id=auth.uid())));


drop policy if exists "Court owners can view player contact for own bookings" on public.profiles;
create policy "Court owners can view player contact for own bookings" on public.profiles for select to authenticated using (exists(select 1 from public.bookings b join public.courts c on c.id=b.court_id where b.player_id=profiles.id and c.owner_id=auth.uid()));
