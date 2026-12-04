alter table reservation_tables add column released boolean not null default false;

-- Tafelbezetting volgt tijd en status van de reservering (incl. schoonmaaktijd van de zaal)
create or replace function public.sync_reservation_tables() returns trigger
language plpgsql set search_path = public as $$
declare buf int;
begin
  select coalesce(a.buffer_minutes,0) into buf from areas a where a.id = new.area_id;
  update reservation_tables
     set during = tstzrange(new.starts_at, new.ends_at + make_interval(mins => coalesce(buf,0)), '[)'),
         blocking = (not released) and new.status not in ('geannuleerd','no_show','vertrokken')
   where reservation_id = new.id;
  new.updated_at := now();
  return new;
end $$;

-- Duur: regel per groepsgrootte/tijd, anders standaard van de zaal
create or replace function public.reservation_duration(p_area uuid, p_party int, p_time time)
returns int language sql stable set search_path = public as $$
  select coalesce(
    (select r.duration_minutes from duration_rules r
      where r.area_id = p_area
        and (r.min_party is null or p_party >= r.min_party)
        and (r.max_party is null or p_party <= r.max_party)
        and (r.from_time is null or p_time >= r.from_time)
        and (r.to_time is null or p_time <= r.to_time)
      order by r.min_party desc nulls last limit 1),
    (select default_duration_minutes from areas where id = p_area), 120);
$$;

-- Best passende vrije tafel, anders een tafelcombinatie
create or replace function public.find_free_tables(p_area uuid, p_starts timestamptz, p_ends timestamptz, p_party int, p_online_only boolean default false, p_exclude_res uuid default null)
returns uuid[] language plpgsql stable set search_path = public as $$
declare buf int; maxempty int; rng tstzrange; res uuid[];
begin
  select a.buffer_minutes, l.max_empty_seats into buf, maxempty
    from areas a join locations l on l.id = a.location_id where a.id = p_area;
  rng := tstzrange(p_starts, p_ends + make_interval(mins => coalesce(buf,0)), '[)');

  select array[t.id] into res from dining_tables t
   where t.area_id = p_area and t.seats_max >= p_party and t.seats_min <= p_party
     and t.seats_max - p_party <= coalesce(maxempty, 99)
     and (not p_online_only or t.online)
     and not exists (select 1 from reservation_tables rt where rt.table_id = t.id and rt.blocking and rt.during && rng
                       and rt.reservation_id is distinct from p_exclude_res)
   order by t.seats_max - p_party, t.sort limit 1;
  if res is not null then return res; end if;

  select array_agg(m.table_id) into res from table_combination_members m
   where m.combination_id = (
     select c.id from table_combinations c
      where c.area_id = p_area and c.preference >= 0 and c.seats_max >= p_party and c.seats_min <= p_party
        and c.seats_max - p_party <= coalesce(maxempty, 99)
        and (not p_online_only or c.online)
        and not exists (select 1 from table_combination_members m2 join reservation_tables rt on rt.table_id = m2.table_id
                         where m2.combination_id = c.id and rt.blocking and rt.during && rng
                           and rt.reservation_id is distinct from p_exclude_res)
      order by c.preference desc, c.seats_max - p_party limit 1);
  return res;
end $$;

create or replace function public.create_reservation(
  p_location uuid, p_area uuid, p_day date, p_time time, p_party int,
  p_last_name text, p_first_name text default null, p_email text default null, p_phone text default null,
  p_service uuid default null, p_guest_note text default null, p_internal_note text default null,
  p_source reservation_source default 'telefoon', p_tables uuid[] default null,
  p_employee text default null, p_duration int default null, p_status reservation_status default 'bevestigd')
returns uuid language plpgsql set search_path = public as $$
declare tz text; st timestamptz; en timestamptz; g uuid; r uuid; tbls uuid[]; t uuid; buf int;
begin
  select timezone into tz from locations where id = p_location;
  st := (p_day + p_time) at time zone tz;
  en := st + make_interval(mins => coalesce(p_duration, reservation_duration(p_area, p_party, p_time)));

  if coalesce(p_email,'') <> '' then
    select id into g from guests where location_id = p_location and lower(email) = lower(p_email) limit 1;
  end if;
  if g is null and coalesce(p_phone,'') <> '' then
    select id into g from guests where location_id = p_location and phone = p_phone limit 1;
  end if;
  if g is null and coalesce(p_last_name,'') <> '' then
    insert into guests(location_id, first_name, last_name, email, phone)
    values (p_location, nullif(p_first_name,''), p_last_name, nullif(p_email,''), nullif(p_phone,'')) returning id into g;
  end if;

  insert into reservations(location_id, area_id, service_id, guest_id, starts_at, ends_at, party_size, status, source,
                           guest_note, internal_note, created_by_employee, read_at)
  values (p_location, p_area, p_service, g, st, en, p_party, p_status, p_source,
          nullif(p_guest_note,''), nullif(p_internal_note,''), p_employee, now())
  returning id into r;

  tbls := coalesce(p_tables, find_free_tables(p_area, st, en, p_party));
  select buffer_minutes into buf from areas where id = p_area;
  if tbls is not null then
    foreach t in array tbls loop
      insert into reservation_tables(reservation_id, table_id, location_id, during, blocking)
      values (r, t, p_location, tstzrange(st, en + make_interval(mins => coalesce(buf,0)), '[)'),
              p_status not in ('geannuleerd','no_show','vertrokken'));
    end loop;
  end if;

  insert into reservation_events(reservation_id, location_id, actor, action, details)
  values (r, p_location, p_employee, 'aangemaakt', jsonb_build_object('tafels', tbls, 'personen', p_party));
  return r;
end $$;

-- Verplaatsen: oude tafels worden 'vrijgegeven' (blijven in de historie), nieuwe gekoppeld
create or replace function public.move_reservation(p_res uuid, p_tables uuid[], p_starts timestamptz default null, p_employee text default null)
returns void language plpgsql set search_path = public as $$
declare rr reservations; dur interval; buf int; t uuid; active boolean;
begin
  select * into rr from reservations where id = p_res for update;
  if rr.id is null then raise exception 'Reservering niet gevonden'; end if;
  dur := rr.ends_at - rr.starts_at;
  if p_tables is not null then
    update reservation_tables set released = true, blocking = false
     where reservation_id = p_res and not (table_id = any(p_tables));
  end if;
  if p_starts is not null then
    update reservations set starts_at = p_starts, ends_at = p_starts + dur where id = p_res;
    select * into rr from reservations where id = p_res;
  end if;
  if p_tables is not null then
    select buffer_minutes into buf from areas where id = rr.area_id;
    active := rr.status not in ('geannuleerd','no_show','vertrokken');
    foreach t in array p_tables loop
      insert into reservation_tables(reservation_id, table_id, location_id, during, blocking, released)
      values (p_res, t, rr.location_id, tstzrange(rr.starts_at, rr.ends_at + make_interval(mins => coalesce(buf,0)), '[)'), active, false)
      on conflict (reservation_id, table_id) do update
        set during = excluded.during, blocking = excluded.blocking, released = false;
    end loop;
  end if;
  insert into reservation_events(reservation_id, location_id, actor, action, details)
  values (p_res, rr.location_id, p_employee, 'verplaatst', jsonb_build_object('tafels', p_tables, 'start', p_starts));
end $$;

create or replace function public.log_reservation_change() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status is distinct from old.status then
    insert into reservation_events(reservation_id, location_id, actor, action, details)
    values (new.id, new.location_id, new.created_by_employee, 'status', jsonb_build_object('van', old.status, 'naar', new.status));
  end if;
  return new;
end $$;
create trigger reservations_log after update on reservations
for each row execute function public.log_reservation_change();
