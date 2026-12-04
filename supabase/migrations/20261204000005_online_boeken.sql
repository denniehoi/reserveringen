-- Online boeken door gasten. Alle functies hieronder zijn bedoeld voor de publieke boekingspagina
-- en geven alleen terug wat een gast mag zien.

create or replace function private.online_area(p_location uuid, p_service uuid)
returns uuid language sql stable set search_path = public as $$
  select a.id from areas a left join services s on s.id = p_service
   where a.location_id = p_location and a.online
     and (s.id is null or coalesce(cardinality(s.area_ids), 0) = 0 or a.id = any(s.area_ids))
   order by a.sort limit 1;
$$;

-- Vrije aanvangstijden voor een dag, groepsgrootte en (optioneel) service
create or replace function public.public_availability(p_slug text, p_day date, p_party int, p_service uuid default null)
returns table(slot time) language plpgsql stable security definer set search_path = public as $$
declare
  l locations; s services; ar uuid; o time; c time; t time; st timestamptz; en timestamptz;
  local_today date; dur int; sp special_days; g int; n int; cap int; busy int;
begin
  select * into l from locations where slug = p_slug;
  if l.id is null then return; end if;
  if p_party < coalesce(l.online_min_party,1) or p_party > coalesce(l.online_max_party,99) then return; end if;
  local_today := (now() at time zone l.timezone)::date;
  if p_day < local_today or p_day > local_today + coalesce(l.online_max_days_ahead, 90) then return; end if;

  if p_service is not null then
    select * into s from services where id = p_service and location_id = l.id and active and online;
    if s.id is null then return; end if;
    if not (extract(isodow from p_day)::int = any(s.weekdays)) then return; end if;
    if s.date_from is not null and p_day < s.date_from then return; end if;
    if s.date_to is not null and p_day > s.date_to then return; end if;
    if s.min_party is not null and p_party < s.min_party then return; end if;
    if s.max_party is not null and p_party > s.max_party then return; end if;
  end if;

  ar := private.online_area(l.id, p_service);
  if ar is null then return; end if;
  select online_capacity into cap from areas where id = ar;

  select * into sp from special_days where location_id = l.id and day = p_day;
  if sp.id is not null and sp.closed then return; end if;
  if sp.id is not null and sp.opens is not null then
    o := sp.opens; c := sp.closes;
  else
    select oh.opens, oh.closes into o, c from opening_hours oh
     where oh.location_id = l.id and oh.weekday = extract(isodow from p_day)::int
     order by oh.opens limit 1;
  end if;
  if o is null then return; end if;
  if p_service is not null then
    o := greatest(o, coalesce(s.time_from, o));
    c := least(c, coalesce(s.time_to, c));
  end if;
  if p_day = local_today and l.online_last_start_today is not null then c := least(c, l.online_last_start_today); end if;

  t := o;
  while t <= c loop
    st := (p_day + t) at time zone l.timezone;
    if st >= now() + make_interval(mins => coalesce(l.online_min_lead_minutes, 0)) then
      dur := reservation_duration(ar, p_party, t);
      en := st + make_interval(mins => dur);
      select coalesce(sum(r.party_size),0), count(*) into g, n from reservations r
       where r.location_id = l.id and r.starts_at = st and r.deleted_at is null
         and r.status not in ('geannuleerd','no_show');
      select coalesce(sum(r.party_size),0) into busy from reservations r
       where r.area_id = ar and r.deleted_at is null and r.status not in ('geannuleerd','no_show','vertrokken')
         and r.starts_at < en and r.ends_at > st;
      if (l.max_guests_per_start is null or g + p_party <= l.max_guests_per_start)
         and (l.max_reservations_per_start is null or n + 1 <= l.max_reservations_per_start)
         and (cap is null or busy + p_party <= cap)
         and find_free_tables(ar, st, en, p_party, true) is not null then
        slot := t; return next;
      end if;
    end if;
    t := t + make_interval(mins => coalesce(l.slot_minutes, 15));
    exit when t < o; -- over middernacht
  end loop;
end $$;

-- Gegevens van de zaak voor de boekingspagina
create or replace function public.public_location(p_slug text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'name', l.name, 'address', l.address, 'phone', l.phone, 'email', l.email, 'timezone', l.timezone,
    'min_party', l.online_min_party, 'max_party', l.online_max_party, 'max_days_ahead', l.online_max_days_ahead,
    'today', (now() at time zone l.timezone)::date,
    'services', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'description', s.description,
        'weekdays', s.weekdays, 'date_from', s.date_from, 'date_to', s.date_to, 'min_party', s.min_party,
        'max_party', s.max_party, 'price_cents', s.price_cents) order by s.sort, s.name)
      from services s where s.location_id = l.id and s.active and s.online), '[]'::jsonb))
  from locations l where l.slug = p_slug;
$$;

-- Boeking plaatsen. Controleert opnieuw of de tijd nog vrij is.
create or replace function public.public_book(
  p_slug text, p_day date, p_time time, p_party int, p_service uuid,
  p_first_name text, p_last_name text, p_email text, p_phone text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare l locations; ar uuid; st timestamptz; en timestamptz; tbls uuid[]; r uuid; tok uuid;
begin
  select * into l from locations where slug = p_slug;
  if l.id is null then raise exception 'Onbekende zaak'; end if;
  if coalesce(trim(p_last_name),'') = '' or coalesce(trim(p_email),'') = '' or coalesce(trim(p_phone),'') = '' then
    raise exception 'Vul je naam, e-mailadres en telefoonnummer in.';
  end if;
  if p_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Dit e-mailadres klopt niet.'; end if;
  if length(coalesce(p_note,'')) > 1000 then raise exception 'De opmerking is te lang.'; end if;

  -- één boeking tegelijk per zaak, zodat twee gasten niet dezelfde laatste tafel krijgen
  perform pg_advisory_xact_lock(hashtext('boek:' || l.id::text));

  if not exists (select 1 from public_availability(p_slug, p_day, p_party, p_service) a where a.slot = p_time) then
    raise exception 'Deze tijd is helaas niet meer beschikbaar. Kies een andere tijd.';
  end if;

  ar := private.online_area(l.id, p_service);
  st := (p_day + p_time) at time zone l.timezone;
  en := st + make_interval(mins => reservation_duration(ar, p_party, p_time));
  tbls := find_free_tables(ar, st, en, p_party, true);

  r := create_reservation(l.id, ar, p_day, p_time, p_party, trim(p_last_name), trim(p_first_name),
         lower(trim(p_email)), trim(p_phone), p_service, p_note, null, 'online', tbls, 'Online', null, 'bevestigd');
  update reservations set read_at = null where id = r returning manage_token into tok;
  return jsonb_build_object('token', tok);
end $$;

-- Reservering bekijken via de persoonlijke link
create or replace function public.public_reservation(p_token uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'location', l.name, 'address', l.address, 'phone', l.phone, 'slug', l.slug,
    'day', (r.starts_at at time zone l.timezone)::date, 'time', to_char(r.starts_at at time zone l.timezone, 'HH24:MI'),
    'party', r.party_size, 'service', s.name, 'status', r.status,
    'name', concat_ws(' ', g.first_name, g.last_name), 'note', r.guest_note,
    'can_cancel', r.status in ('aanvraag','bevestigd') and r.deleted_at is null
                  and r.starts_at - make_interval(mins => coalesce(l.online_change_cutoff_minutes,0)) > now())
  from reservations r join locations l on l.id = r.location_id
  left join services s on s.id = r.service_id left join guests g on g.id = r.guest_id
  where r.manage_token = p_token and r.deleted_at is null;
$$;

create or replace function public.public_cancel(p_token uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare info jsonb; rid uuid;
begin
  info := public_reservation(p_token);
  if info is null then raise exception 'Reservering niet gevonden'; end if;
  if not (info->>'can_cancel')::boolean then
    raise exception 'Annuleren kan niet meer online. Bel ons even.';
  end if;
  update reservations set status = 'geannuleerd', created_by_employee = 'Gast (online)', read_at = null
   where manage_token = p_token returning id into rid;
  return public_reservation(p_token);
end $$;

revoke execute on function public.public_availability(text, date, int, uuid) from public;
revoke execute on function public.public_location(text) from public;
revoke execute on function public.public_book(text, date, time, int, uuid, text, text, text, text, text) from public;
revoke execute on function public.public_reservation(uuid) from public;
revoke execute on function public.public_cancel(uuid) from public;
grant execute on function public.public_availability(text, date, int, uuid) to anon, authenticated;
grant execute on function public.public_location(text) to anon, authenticated;
grant execute on function public.public_book(text, date, time, int, uuid, text, text, text, text, text) to anon, authenticated;
grant execute on function public.public_reservation(uuid) to anon, authenticated;
grant execute on function public.public_cancel(uuid) to anon, authenticated;

-- Interne functies alleen voor ingelogde medewerkers
revoke execute on function public.create_reservation(uuid, uuid, date, time, int, text, text, text, text, uuid, text, text, reservation_source, uuid[], text, int, reservation_status) from public, anon;
revoke execute on function public.move_reservation(uuid, uuid[], timestamptz, text) from public, anon;
revoke execute on function public.find_free_tables(uuid, timestamptz, timestamptz, int, boolean, uuid) from public, anon;
grant execute on function public.create_reservation(uuid, uuid, date, time, int, text, text, text, text, uuid, text, text, reservation_source, uuid[], text, int, reservation_status) to authenticated;
grant execute on function public.move_reservation(uuid, uuid[], timestamptz, text) to authenticated;
grant execute on function public.find_free_tables(uuid, timestamptz, timestamptz, int, boolean, uuid) to authenticated;
