-- ============================================================================
-- SportSpot database schema (v2.1, with court photos) for Supabase / PostgreSQL 15+
-- Run the whole file ONCE on a NEW project (SQL Editor), or apply it as a migration.
--
-- Booking flow
--   player sends a request  -> status 'pending'   (time slots stay OPEN)
--   court owner confirms    -> status 'confirmed' (time slots are CLOSED automatically;
--                                                  overlapping pending requests are declined)
--   owner declines          -> status 'declined'
--   player/owner cancels    -> status 'cancelled' (time slots reopen)
-- A database exclusion constraint guarantees two confirmed bookings can never overlap.
-- ============================================================================

create extension if not exists btree_gist with schema extensions;
create schema if not exists private;

-- ---------- 1. Types ---------------------------------------------------------
do $$ begin
  create type public.account_role as enum ('player','owner','admin');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.booking_status as enum ('pending','confirmed','cancelled','declined');
exception when duplicate_object then null; end $$;

-- ---------- 2. Validation helpers (mirror validation.js) ---------------------
create or replace function public.is_valid_email(p text) returns boolean
language sql immutable set search_path = '' as $$
  select p is not null
     and char_length(p) <= 254
     and p ~* '^[a-z0-9._%+-]+@([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$'
     and p !~ '\.\.'
     and p !~ '^\.'
     and p !~ '\.@';
$$;

-- E.164 mobile numbers, validated per country (calling code + national number pattern).
create or replace function public.is_valid_phone(p text) returns boolean
language sql immutable set search_path = '' as $$
  select p is not null and exists (
    select 1 from (values
      ('63','9[0-9]{9}'),
      ('61','4[0-9]{8}'),
      ('86','1[3-9][0-9]{9}'),
      ('33','[67][0-9]{8}'),
      ('49','1[567][0-9]{8,9}'),
      ('852','[569][0-9]{7}'),
      ('91','[6-9][0-9]{9}'),
      ('62','8[0-9]{8,11}'),
      ('39','3[0-9]{8,9}'),
      ('81','[789]0[0-9]{8}'),
      ('60','1[0-9]{8,9}'),
      ('64','2[0-9]{7,9}'),
      ('966','5[0-9]{8}'),
      ('65','[89][0-9]{7}'),
      ('82','1[0-9]{8,9}'),
      ('34','[67][0-9]{8}'),
      ('886','9[0-9]{8}'),
      ('66','[689][0-9]{8}'),
      ('971','5[0-9]{8}'),
      ('44','7[1-57-9][0-9]{8}'),
      ('1','[2-9][0-9]{2}[2-9][0-9]{6}'),
      ('84','[35789][0-9]{8}')
    ) as r(dial, pat)
    where p ~ ('^\+' || r.dial || '(' || r.pat || ')$')
  );
$$;

-- ---------- 3. Tables --------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  phone text,
  role public.account_role not null default 'player',
  created_at timestamptz not null default now(),
  constraint profiles_display_name_len check (char_length(display_name) <= 80),
  constraint profiles_phone_valid check (phone is null or public.is_valid_phone(phone))
);

create table if not exists public.courts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id),
  name text not null check (char_length(name) between 2 and 120),
  sport text not null check (sport in ('Basketball','Badminton','Pickleball','Volleyball','Other')),
  address text not null check (char_length(address) between 2 and 250),
  description text not null default '' check (char_length(description) <= 2000),
  hourly_rate numeric(10,2) not null check (hourly_rate > 0),
  discounted_rate numeric(10,2) check (discounted_rate is null or (discounted_rate > 0 and discounted_rate < hourly_rate)),
  opening_time time not null default '06:00',
  closing_time time not null default '22:00',
  timezone text not null default 'Asia/Manila',
  verification_status text not null default 'pending' check (verification_status in ('pending','verified','rejected')),
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (closing_time > opening_time)
);
create index if not exists courts_owner_idx on public.courts(owner_id);

create table if not exists public.court_hours (
  id uuid primary key default gen_random_uuid(),
  court_id uuid not null references public.courts(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  opens_at time not null,
  closes_at time not null,
  is_closed boolean not null default false,
  unique (court_id, weekday),
  check (closes_at > opens_at)
);

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique default ('SS-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))),
  court_id uuid not null references public.courts(id),
  player_id uuid not null references public.profiles(id),
  -- snapshots, so booking history stays readable if a court is renamed or unpublished
  court_name text not null,
  court_address text not null,
  contact_name text not null check (char_length(contact_name) between 2 and 80),
  contact_phone text not null check (public.is_valid_phone(contact_phone)),
  contact_email text not null check (public.is_valid_email(contact_email)),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  hourly_rate numeric(10,2) not null check (hourly_rate > 0),
  total numeric(10,2) not null check (total > 0),
  status public.booking_status not null default 'pending',
  player_note text,
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  responded_by uuid references public.profiles(id),
  check (ends_at > starts_at),
  -- Final concurrency guard: no two CONFIRMED bookings may overlap on one court.
  constraint bookings_no_overlap exclude using gist
    (court_id with =, tstzrange(starts_at, ends_at, '[)') with &&) where (status = 'confirmed')
);
create index if not exists bookings_player_idx on public.bookings(player_id, starts_at desc);
create index if not exists bookings_court_idx on public.bookings(court_id, starts_at);
create index if not exists bookings_responded_by_idx on public.bookings(responded_by);

-- ---------- 4. Triggers ------------------------------------------------------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name, role)
  values (new.id,
          left(btrim(coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', '')), 80),
          'player')
  on conflict (id) do nothing;
  return new;
end; $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end; $$;
drop trigger if exists courts_set_updated_at on public.courts;
create trigger courts_set_updated_at before update on public.courts
  for each row execute function public.set_updated_at();

-- Only an administrator (or the SQL editor / service role) may verify or publish a court.
create or replace function public.protect_court_verification() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_role public.account_role;
begin
  select role into v_role from public.profiles where id = auth.uid();
  if auth.uid() is not null and coalesce(v_role, 'player') <> 'admin' then
    if tg_op = 'INSERT' and (new.verification_status <> 'pending' or new.is_active) then
      raise exception 'New court listings must be submitted for administrator verification.';
    end if;
    if tg_op = 'UPDATE' and (new.verification_status is distinct from old.verification_status
                             or new.is_active is distinct from old.is_active) then
      raise exception 'Only an administrator can verify or publish a court.';
    end if;
  end if;
  return new;
end; $$;
drop trigger if exists protect_court_verification_trigger on public.courts;
create trigger protect_court_verification_trigger before insert or update on public.courts
  for each row execute function public.protect_court_verification();

revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.set_updated_at() from public, anon, authenticated;
revoke all on function public.protect_court_verification() from public, anon, authenticated;

-- ---------- 5. Booking functions --------------------------------------------
-- A player sends a booking REQUEST. It does not block the slots; only the owner's confirmation does.
create or replace function public.create_booking(
  p_court_id uuid,
  p_booking_date date,
  p_start_times time[],
  p_contact_name text,
  p_contact_phone text,
  p_contact_email text default null,
  p_player_note text default null
) returns public.bookings
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_court public.courts;
  v_hours public.court_hours;
  v_first timestamptz;
  v_last timestamptz;
  v_count integer;
  v_rate numeric(10,2);
  v_open time; v_close time; v_closed boolean := false;
  v_name text := btrim(coalesce(p_contact_name, ''));
  v_phone text := btrim(coalesce(p_contact_phone, ''));
  v_email text;
  v_booking public.bookings;
begin
  if v_user is null then raise exception 'Sign in is required.' using errcode = '28000'; end if;

  -- The account e-mail always wins; a typed e-mail is only used when the account has none.
  v_email := lower(btrim(coalesce(nullif(auth.jwt() ->> 'email', ''), p_contact_email, '')));
  if char_length(v_name) not between 2 and 80 then
    raise exception 'Enter your name (2 to 80 characters).' using errcode = '22023';
  end if;
  if not public.is_valid_email(v_email) then
    raise exception 'Enter a valid email address, such as example@example.com.' using errcode = '22023';
  end if;
  if not public.is_valid_phone(v_phone) then
    raise exception 'Enter a valid mobile number for the selected country.' using errcode = '22023';
  end if;

  select * into v_court from public.courts
   where id = p_court_id and is_active = true and verification_status = 'verified';
  if not found then raise exception 'This court is not verified or is unavailable.'; end if;

  if coalesce(array_length(p_start_times, 1), 0) = 0 then raise exception 'Select at least one time slot.'; end if;
  if exists (select 1 from unnest(p_start_times) t where t is null) then raise exception 'Invalid time slot.'; end if;
  if (select count(distinct t) from unnest(p_start_times) t) <> array_length(p_start_times, 1) then
    raise exception 'Duplicate time slots are not allowed.';
  end if;
  if exists (select 1 from unnest(p_start_times) t where (extract(epoch from t)::integer % 1800) <> 0) then
    raise exception 'Time slots must start on the hour or half hour.';
  end if;

  v_count := array_length(p_start_times, 1);
  v_first := (p_booking_date + (select min(t) from unnest(p_start_times) t)) at time zone v_court.timezone;
  v_last  := (p_booking_date + (select max(t) from unnest(p_start_times) t) + interval '30 minutes') at time zone v_court.timezone;
  if (extract(epoch from (v_last - v_first)) / 1800)::integer <> v_count then
    raise exception 'Slots must be consecutive 30-minute intervals.';
  end if;
  if p_booking_date < (now() at time zone v_court.timezone)::date then raise exception 'Booking date is in the past.'; end if;

  select * into v_hours from public.court_hours
   where court_id = p_court_id and weekday = extract(dow from p_booking_date)::smallint;
  if found then v_open := v_hours.opens_at; v_close := v_hours.closes_at; v_closed := v_hours.is_closed;
  else v_open := v_court.opening_time; v_close := v_court.closing_time; end if;
  if v_closed then raise exception 'This court is closed on the selected date.'; end if;
  if exists (select 1 from unnest(p_start_times) t
              where t < v_open or extract(epoch from t) + 1800 > extract(epoch from v_close)) then
    raise exception 'Selected time is outside court operating hours.';
  end if;
  if v_first <= now() then raise exception 'Selected time is in the past.'; end if;

  if exists (select 1 from public.bookings b
              where b.court_id = p_court_id and b.status = 'confirmed'
                and tstzrange(b.starts_at, b.ends_at, '[)') && tstzrange(v_first, v_last, '[)')) then
    raise exception 'That time is already booked. Please choose another slot.' using errcode = '23P01';
  end if;
  if exists (select 1 from public.bookings b
              where b.court_id = p_court_id and b.player_id = v_user and b.status in ('pending', 'confirmed')
                and tstzrange(b.starts_at, b.ends_at, '[)') && tstzrange(v_first, v_last, '[)')) then
    raise exception 'You already have a booking request for this time.';
  end if;

  v_rate := coalesce(v_court.discounted_rate, v_court.hourly_rate);
  insert into public.bookings (court_id, player_id, court_name, court_address, contact_name, contact_phone,
                               contact_email, starts_at, ends_at, hourly_rate, total, player_note)
  values (p_court_id, v_user, v_court.name, v_court.address, v_name, v_phone,
          v_email, v_first, v_last, v_rate, v_rate * (v_count::numeric / 2), left(btrim(p_player_note), 500))
  returning * into v_booking;
  return v_booking;
exception
  when exclusion_violation then
    raise exception 'That time is already booked. Please choose another slot.' using errcode = '23P01';
  when unique_violation then
    raise exception 'Could not create the booking. Please try again.';
end; $$;

-- The court owner confirms or declines a pending request.
-- Confirming closes the slots (exclusion constraint) and declines overlapping pending requests.
create or replace function public.respond_to_booking(p_booking_id uuid, p_action text)
returns public.bookings
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_role public.account_role;
  v_court_id uuid;
  v_b public.bookings;
  v_court public.courts;
begin
  if v_user is null then raise exception 'Sign in is required.' using errcode = '28000'; end if;
  if p_action is null or p_action not in ('confirm', 'decline') then
    raise exception 'Unknown action.' using errcode = '22023';
  end if;

  select court_id into v_court_id from public.bookings where id = p_booking_id;
  if not found then raise exception 'Booking not found.'; end if;
  -- one confirmation at a time per court (prevents deadlocks between overlapping requests)
  perform pg_advisory_xact_lock(hashtextextended(v_court_id::text, 0));

  select * into v_b from public.bookings where id = p_booking_id for update;
  select * into v_court from public.courts where id = v_b.court_id;
  select role into v_role from public.profiles where id = v_user;
  if v_court.owner_id is distinct from v_user or v_role is null or v_role not in ('owner', 'admin') then
    raise exception 'Only the owner of this court can respond to the request.' using errcode = '42501';
  end if;
  if v_b.status <> 'pending' then
    raise exception 'This request was already %.', v_b.status;
  end if;

  if p_action = 'confirm' then
    if v_b.starts_at <= now() then
      raise exception 'This time has already started. Decline the request instead.';
    end if;
    update public.bookings set status = 'confirmed', responded_at = now(), responded_by = v_user
     where id = v_b.id;
    update public.bookings set status = 'declined', responded_at = now(), responded_by = v_user
     where court_id = v_b.court_id and id <> v_b.id and status = 'pending'
       and tstzrange(starts_at, ends_at, '[)') && tstzrange(v_b.starts_at, v_b.ends_at, '[)');
  else
    update public.bookings set status = 'declined', responded_at = now(), responded_by = v_user
     where id = v_b.id;
  end if;

  select * into v_b from public.bookings where id = v_b.id;
  return v_b;
exception
  when exclusion_violation then
    raise exception 'Another booking is already confirmed for this time. Decline this request.' using errcode = '23P01';
end; $$;

-- Public availability: only CONFIRMED bookings close a slot. No player details are returned.
create or replace function public.get_court_day_availability(p_court_id uuid, p_booking_date date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_court public.courts; v_hours public.court_hours;
  v_open time; v_close time; v_closed boolean := false; v_busy time[];
begin
  select * into v_court from public.courts
   where id = p_court_id and is_active and verification_status = 'verified';
  if not found then raise exception 'Court is not available.'; end if;
  select * into v_hours from public.court_hours
   where court_id = p_court_id and weekday = extract(dow from p_booking_date)::smallint;
  if found then v_open := v_hours.opens_at; v_close := v_hours.closes_at; v_closed := v_hours.is_closed;
  else v_open := v_court.opening_time; v_close := v_court.closing_time; end if;
  select coalesce(array_agg((gs at time zone v_court.timezone)::time order by gs), '{}'::time[]) into v_busy
    from public.bookings b
   cross join lateral generate_series(b.starts_at, b.ends_at - interval '30 minutes', interval '30 minutes') gs
   where b.court_id = p_court_id and b.status = 'confirmed'
     and (b.starts_at at time zone v_court.timezone)::date = p_booking_date;
  return jsonb_build_object('opens_at', v_open, 'closes_at', v_close, 'is_closed', v_closed, 'booked_slots', v_busy);
end; $$;

-- ---------- 6. Row Level Security -------------------------------------------
-- Helper in a non-exposed schema (avoids policy recursion between profiles and courts).
create or replace function private.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p
                  where p.id = (select auth.uid()) and p.role in ('owner', 'admin'));
$$;

alter table public.profiles enable row level security;
alter table public.courts enable row level security;
alter table public.court_hours enable row level security;
alter table public.bookings enable row level security;

-- profiles: each user sees and edits only their own row (only display_name and phone are updatable)
drop policy if exists "Profiles visible to self" on public.profiles;
create policy "Profiles visible to self" on public.profiles for select to authenticated
  using (id = (select auth.uid()));
drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- courts: public sees verified+active; owners also see their own pending listings
drop policy if exists "Courts visible" on public.courts;
create policy "Courts visible" on public.courts for select to anon, authenticated
  using ((is_active and verification_status = 'verified') or owner_id = (select auth.uid()));
drop policy if exists "Owners add courts" on public.courts;
create policy "Owners add courts" on public.courts for insert to authenticated
  with check (owner_id = (select auth.uid()) and (select private.is_owner()));
drop policy if exists "Owners edit courts" on public.courts;
create policy "Owners edit courts" on public.courts for update to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_owner()))
  with check (owner_id = (select auth.uid()) and (select private.is_owner()));

drop policy if exists "Hours of listed courts" on public.court_hours;
create policy "Hours of listed courts" on public.court_hours for select to anon, authenticated
  using (exists (select 1 from public.courts c
                  where c.id = court_hours.court_id and c.is_active and c.verification_status = 'verified'));

-- bookings: players see their own; owners see bookings for their courts.
-- Rows are created only by create_booking() and answered only by respond_to_booking().
drop policy if exists "Players see own and owners see their bookings" on public.bookings;
drop policy if exists "Bookings visible" on public.bookings;
create policy "Bookings visible" on public.bookings for select to authenticated
  using (player_id = (select auth.uid())
         or exists (select 1 from public.courts c
                     where c.id = bookings.court_id and c.owner_id = (select auth.uid())));
drop policy if exists "Players cancel own bookings" on public.bookings;
drop policy if exists "Bookings cancellable" on public.bookings;
create policy "Bookings cancellable" on public.bookings for update to authenticated
  using (status in ('pending', 'confirmed')
         and (player_id = (select auth.uid())
              or exists (select 1 from public.courts c
                          where c.id = bookings.court_id and c.owner_id = (select auth.uid()))))
  with check (status = 'cancelled'
         and (player_id = (select auth.uid())
              or exists (select 1 from public.courts c
                          where c.id = bookings.court_id and c.owner_id = (select auth.uid()))));

-- ---------- 7. Privileges (explicit, independent of project defaults) --------
revoke all on public.profiles, public.courts, public.court_hours, public.bookings from anon, authenticated;
grant select on public.courts, public.court_hours to anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, phone) on public.profiles to authenticated;
grant insert (owner_id, name, sport, address, description, hourly_rate, discounted_rate, opening_time, closing_time)
  on public.courts to authenticated;
grant update (owner_id, name, sport, address, description, hourly_rate, discounted_rate, opening_time, closing_time)
  on public.courts to authenticated;
grant select on public.bookings to authenticated;
grant update (status) on public.bookings to authenticated;

grant usage on schema private to authenticated;
revoke all on function private.is_owner() from public, anon;
grant execute on function private.is_owner() to authenticated;

revoke all on function public.create_booking(uuid, date, time[], text, text, text, text) from public, anon, authenticated;
grant execute on function public.create_booking(uuid, date, time[], text, text, text, text) to authenticated;
revoke all on function public.respond_to_booking(uuid, text) from public, anon, authenticated;
grant execute on function public.respond_to_booking(uuid, text) to authenticated;
revoke all on function public.get_court_day_availability(uuid, date) from public, anon, authenticated;
grant execute on function public.get_court_day_availability(uuid, date) to anon, authenticated;

-- ---------- 8. Court photos --------------------------------------------------
-- Up to 5 JPEG photos per court, stored in the public "court-images" bucket under "<court_id>/<name>.jpg".
-- Only the court's owner can upload or delete in that court's folder; anyone can view (public bucket).
create or replace function public.court_images_valid(p_court uuid, p_images text[])
returns boolean language sql immutable set search_path = '' as $$
  select p_images is not null
     and coalesce(cardinality(p_images), 0) <= 5
     and not exists (select 1 from unnest(p_images) p
                      where p !~ ('^' || p_court::text || '/[A-Za-z0-9_-]{8,64}\.jpg$'));
$$;

alter table public.courts add column if not exists images text[] not null default '{}';
alter table public.courts drop constraint if exists courts_images_valid;
alter table public.courts add constraint courts_images_valid check (public.court_images_valid(id, images));
grant update (images) on public.courts to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('court-images', 'court-images', true, 2097152, array['image/jpeg'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace function private.owns_court_folder(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[A-Za-z0-9_-]{8,64}\.jpg$'
    then exists (select 1 from public.courts c join public.profiles pr on pr.id = c.owner_id
                  where c.id = split_part(p_name, '/', 1)::uuid
                    and c.owner_id = (select auth.uid())
                    and pr.role in ('owner', 'admin'))
    else false
  end;
$$;
revoke all on function private.owns_court_folder(text) from public, anon;
grant execute on function private.owns_court_folder(text) to authenticated;

drop policy if exists "Court photos: owners upload" on storage.objects;
create policy "Court photos: owners upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'court-images' and private.owns_court_folder(name));
drop policy if exists "Court photos: owners read own" on storage.objects;
create policy "Court photos: owners read own" on storage.objects for select to authenticated
  using (bucket_id = 'court-images' and private.owns_court_folder(name));
drop policy if exists "Court photos: owners delete" on storage.objects;
create policy "Court photos: owners delete" on storage.objects for delete to authenticated
  using (bucket_id = 'court-images' and private.owns_court_folder(name));

-- ---------- 9. Issue reports ("Report an issue" button) -----------------------
-- Visitors and players submit through submit_issue_report(); nobody can read the table from the website.
-- Read and manage reports in the Supabase dashboard: Table Editor -> issue_reports.
create table if not exists public.issue_reports (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  report_type text not null check (report_type in ('Incorrect court information','Availability or schedule issue','Booking problem','Website bug','Other')),
  message text not null check (char_length(message) between 5 and 2000),
  contact text check (contact is null or char_length(contact) <= 200),
  user_id uuid references auth.users(id) on delete set null,
  user_email text check (user_email is null or char_length(user_email) <= 254),
  page_url text check (page_url is null or char_length(page_url) <= 500),
  user_agent text check (user_agent is null or char_length(user_agent) <= 400),
  status text not null default 'new' check (status in ('new','in_progress','resolved','dismissed')),
  admin_notes text check (admin_notes is null or char_length(admin_notes) <= 2000)
);
create index if not exists issue_reports_created_idx on public.issue_reports (created_at desc);
create index if not exists issue_reports_user_idx on public.issue_reports (user_id);
alter table public.issue_reports enable row level security;
revoke all on public.issue_reports from anon, authenticated;

create or replace function public.submit_issue_report(
  p_type text,
  p_message text,
  p_contact text default null,
  p_page_url text default null,
  p_user_agent text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_msg text := btrim(coalesce(p_message, ''));
  v_contact text := nullif(btrim(coalesce(p_contact, '')), '');
  v_id uuid;
begin
  if p_type is null or p_type not in ('Incorrect court information','Availability or schedule issue','Booking problem','Website bug','Other') then
    raise exception 'Choose a report type.' using errcode = '22023';
  end if;
  if char_length(v_msg) < 5 then raise exception 'Please describe the issue in a little more detail.' using errcode = '22023'; end if;
  if char_length(v_msg) > 2000 then raise exception 'Please keep the message under 2000 characters.' using errcode = '22023'; end if;
  if v_contact is not null and char_length(v_contact) > 200 then raise exception 'The contact detail is too long.' using errcode = '22023'; end if;

  -- simple flood protection
  if v_user is not null then
    if (select count(*) from public.issue_reports where user_id = v_user and created_at > now() - interval '1 hour') >= 10 then
      raise exception 'You have sent several reports recently. Please try again later.';
    end if;
  elsif (select count(*) from public.issue_reports where user_id is null and created_at > now() - interval '1 hour') >= 60 then
    raise exception 'Too many reports right now. Please try again later.';
  end if;

  insert into public.issue_reports (report_type, message, contact, user_id, user_email, page_url, user_agent)
  values (p_type, v_msg, v_contact, v_user, left(nullif(auth.jwt() ->> 'email', ''), 254), left(p_page_url, 500), left(p_user_agent, 400))
  returning id into v_id;
  return v_id;
end; $$;

revoke all on function public.submit_issue_report(text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.submit_issue_report(text, text, text, text, text) to anon, authenticated;
