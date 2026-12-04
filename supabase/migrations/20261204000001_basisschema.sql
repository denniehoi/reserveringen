-- Eigen reserveringssysteem: basisschema
create extension if not exists btree_gist;

create type reservation_status as enum ('aanvraag','bevestigd','aan_tafel','vertrokken','no_show','geannuleerd');
create type reservation_source as enum ('online','telefoon','walk_in','email','partner','intern');
create type staff_role as enum ('eigenaar','manager','medewerker');

create table locations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  timezone text not null default 'Europe/Amsterdam',
  email text,
  phone text,
  address text,
  slot_minutes int not null default 15,
  online_min_party int not null default 1,
  online_max_party int not null default 8,
  online_min_lead_minutes int not null default 60,
  online_max_days_ahead int not null default 90,
  online_change_cutoff_minutes int not null default 60,
  max_guests_per_start int,
  max_reservations_per_start int,
  max_empty_seats int not null default 2,
  created_at timestamptz not null default now()
);

create table location_staff (
  location_id uuid not null references locations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role staff_role not null default 'medewerker',
  display_name text,
  primary key (location_id, user_id)
);

create table employees (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references locations(id) on delete cascade,
  name text not null,
  active boolean not null default true
);

create table areas (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references locations(id) on delete cascade,
  name text not null,
  online boolean not null default false,
  online_capacity int,
  default_duration_minutes int not null default 120,
  min_duration_minutes int not null default 90,
  buffer_minutes int not null default 15,
  sort int not null default 0
);

-- Afwijkende duur per groepsgrootte of tijdstip (bijv. grote groepen langer)
create table duration_rules (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references locations(id) on delete cascade,
  area_id uuid not null references areas(id) on delete cascade,
  min_party int,
  max_party int,
  from_time time,
  to_time time,
  duration_minutes int not null
);

create table dining_tables (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references locations(id) on delete cascade,
  area_id uuid not null references areas(id) on delete cascade,
  name text not null,
  seats_min int not null default 1,
  seats_max int not null,
  online boolean not null default true,
  sort int not null default 0,
  pos_x numeric, pos_y numeric, shape text default 'vierkant',
  unique (area_id, name)
);

create table table_combinations (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references locations(id) on delete cascade,
  area_id uuid not null references areas(id) on delete cascade,
  name text not null,
  seats_min int not null default 1,
  seats_max int not null,
  online boolean not null default true,
  preference int not null default 0 -- hoger = eerder kiezen, negatief = ongewenst
);

create table table_combination_members (
  combination_id uuid not null references table_combinations(id) on delete cascade,
  table_id uuid not null references dining_tables(id) on delete cascade,
  primary key (combination_id, table_id)
);

-- weekday: 1 = maandag ... 7 = zondag (ISO)
create table opening_hours (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references locations(id) on delete cascade,
  weekday int not null check (weekday between 1 and 7),
  opens time not null,
  closes time not null,
  check (closes > opens)
);

create table special_days (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references locations(id) on delete cascade,
  day date not null,
  closed boolean not null default true,
  opens time,
  closes time,
  note text,
  unique (location_id, day)
);

create table services (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references locations(id) on delete cascade,
  name text not null,
  description text,
  color text default '#2f6f5e',
  time_from time not null,
  time_to time not null,
  duration_minutes int not null default 120,
  weekdays int[] not null default '{1,2,3,4,5,6,7}',
  date_from date,
  date_to date,
  min_party int,
  max_party int,
  price_cents int,
  deposit_cents int,
  area_ids uuid[],
  online boolean not null default true,
  active boolean not null default true,
  sort int not null default 0
);

create table guests (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references locations(id) on delete cascade,
  first_name text,
  last_name text not null,
  email text,
  phone text,
  company text,
  notes text,
  allergies text,
  marketing_opt_in boolean not null default false,
  created_at timestamptz not null default now()
);
create index on guests (location_id, lower(email));
create index on guests (location_id, phone);

create table reservations (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references locations(id) on delete cascade,
  area_id uuid references areas(id),
  service_id uuid references services(id),
  guest_id uuid references guests(id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  party_size int not null check (party_size > 0),
  status reservation_status not null default 'bevestigd',
  source reservation_source not null default 'intern',
  guest_note text,
  internal_note text,
  fixed_end boolean not null default false,
  manage_token uuid not null default gen_random_uuid() unique,
  read_at timestamptz,
  created_by_employee text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index on reservations (location_id, starts_at);

-- Welke tafel(s) een reservering bezet. De database weigert dubbele boekingen.
create table reservation_tables (
  reservation_id uuid not null references reservations(id) on delete cascade,
  table_id uuid not null references dining_tables(id) on delete cascade,
  location_id uuid not null references locations(id) on delete cascade,
  during tstzrange not null,
  blocking boolean not null default true,
  primary key (reservation_id, table_id),
  exclude using gist (table_id with =, during with &&) where (blocking)
);

create table reservation_events (
  id bigint generated always as identity primary key,
  reservation_id uuid not null references reservations(id) on delete cascade,
  location_id uuid not null references locations(id) on delete cascade,
  at timestamptz not null default now(),
  actor text,
  action text not null,
  details jsonb
);

create table message_templates (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references locations(id) on delete cascade,
  kind text not null, -- bevestiging, wijziging, annulering, herinnering, bedankt, no_show
  channel text not null default 'email',
  language text not null default 'nl',
  subject text,
  body text not null,
  active boolean not null default true,
  unique (location_id, kind, channel, language)
);

create table message_log (
  id bigint generated always as identity primary key,
  location_id uuid not null references locations(id) on delete cascade,
  reservation_id uuid references reservations(id) on delete set null,
  kind text not null,
  channel text not null,
  recipient text not null,
  sent_at timestamptz not null default now(),
  status text not null default 'verzonden',
  error text
);

-- Houd tafelbezetting en status synchroon
create or replace function sync_reservation_tables() returns trigger
language plpgsql set search_path = public as $$
begin
  update reservation_tables
     set during = tstzrange(new.starts_at, new.ends_at, '[)'),
         blocking = new.status not in ('geannuleerd','no_show','vertrokken')
   where reservation_id = new.id;
  new.updated_at := now();
  return new;
end $$;

create trigger reservations_sync before update on reservations
for each row execute function sync_reservation_tables();

-- Toegang: medewerkers zien alleen hun eigen locaties
create schema if not exists private;
grant usage on schema private to authenticated;
create or replace function private.is_staff(loc uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from location_staff where location_id = loc and user_id = auth.uid());
$$;
revoke execute on function private.is_staff(uuid) from public, anon;
grant execute on function private.is_staff(uuid) to authenticated;

do $$
declare t text;
begin
  foreach t in array array['employees','areas','duration_rules','dining_tables','table_combinations','opening_hours',
    'special_days','services','guests','reservations','reservation_tables','reservation_events',
    'message_templates','message_log']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy staff_all on %I for all to authenticated using (private.is_staff(location_id)) with check (private.is_staff(location_id))', t);
  end loop;
end $$;

alter table locations enable row level security;
create policy staff_read on locations for select to authenticated using (private.is_staff(id));
create policy staff_update on locations for update to authenticated using (private.is_staff(id)) with check (private.is_staff(id));

alter table location_staff enable row level security;
create policy own_rows on location_staff for select to authenticated using (user_id = auth.uid());

alter table table_combination_members enable row level security;
create policy staff_all on table_combination_members for all to authenticated
  using (exists (select 1 from table_combinations c where c.id = combination_id and private.is_staff(c.location_id)))
  with check (exists (select 1 from table_combinations c where c.id = combination_id and private.is_staff(c.location_id)));

alter publication supabase_realtime add table reservations, reservation_tables;
