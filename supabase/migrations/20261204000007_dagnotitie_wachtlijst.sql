-- Dagnotitie: één notitie per zaak per dag
create table if not exists day_notes (
  location_id uuid not null references locations(id) on delete cascade,
  day date not null,
  note text not null default '',
  updated_by text,
  updated_at timestamptz not null default now(),
  primary key (location_id, day)
);
alter table day_notes enable row level security;
create policy staff_all on day_notes for all to authenticated
  using (private.is_staff(location_id)) with check (private.is_staff(location_id));

-- Wachtlijst
create table if not exists waitlist (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references locations(id) on delete cascade,
  day date not null,
  time_from time,
  time_to time,
  party_size int not null check (party_size > 0),
  name text not null,
  phone text,
  email text,
  note text,
  service_id uuid references services(id),
  status text not null default 'wachtend' check (status in ('wachtend','geplaatst','vervallen')),
  source text not null default 'telefoon',
  created_by text,
  created_at timestamptz not null default now()
);
create index if not exists waitlist_day on waitlist(location_id, day);
alter table waitlist enable row level security;
create policy staff_all on waitlist for all to authenticated
  using (private.is_staff(location_id)) with check (private.is_staff(location_id));
alter publication supabase_realtime add table waitlist, day_notes;

-- Gasten kunnen zich online op de wachtlijst zetten als een dag vol is
create or replace function public.public_waitlist(p_slug text, p_day date, p_party int, p_service uuid,
  p_name text, p_email text, p_phone text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare l locations;
begin
  select * into l from locations where slug = p_slug;
  if l.id is null then raise exception 'Onbekende zaak'; end if;
  if coalesce(trim(p_name),'') = '' or coalesce(trim(p_phone),'') = '' then
    raise exception 'Vul je naam en telefoonnummer in.';
  end if;
  if p_day < (now() at time zone l.timezone)::date then raise exception 'Deze datum is al voorbij.'; end if;
  if p_party < 1 or p_party > 50 then raise exception 'Aantal personen klopt niet.'; end if;
  if (select count(*) from waitlist where location_id = l.id and day = p_day and status = 'wachtend') >= 100 then
    raise exception 'De wachtlijst voor deze dag is vol.';
  end if;
  insert into waitlist(location_id, day, party_size, name, email, phone, note, service_id, source, created_by)
  values (l.id, p_day, p_party, trim(p_name), nullif(lower(trim(p_email)),''), trim(p_phone), left(p_note, 1000),
          p_service, 'online', 'Gast (online)');
end $$;
revoke execute on function public.public_waitlist(text, date, int, uuid, text, text, text, text) from public;
grant execute on function public.public_waitlist(text, date, int, uuid, text, text, text, text) to anon, authenticated;
