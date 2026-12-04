-- Reservering verwijderen zonder echte DELETE: ze verdwijnt uit beeld, blijft in de historie
alter table reservations add column if not exists deleted_at timestamptz;

create or replace function public.sync_reservation_tables() returns trigger
language plpgsql set search_path = public as $$
declare buf int;
begin
  select coalesce(a.buffer_minutes,0) into buf from areas a where a.id = new.area_id;
  update reservation_tables
     set during = tstzrange(new.starts_at, new.ends_at + make_interval(mins => coalesce(buf,0)), '[)'),
         blocking = (not released) and new.deleted_at is null and new.status not in ('geannuleerd','no_show','vertrokken')
   where reservation_id = new.id;
  new.updated_at := now();
  return new;
end $$;

create or replace function public.log_reservation_change() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status is distinct from old.status then
    insert into reservation_events(reservation_id, location_id, actor, action, details)
    values (new.id, new.location_id, new.created_by_employee, 'status', jsonb_build_object('van', old.status, 'naar', new.status));
  end if;
  if new.deleted_at is not null and old.deleted_at is null then
    insert into reservation_events(reservation_id, location_id, actor, action, details)
    values (new.id, new.location_id, new.created_by_employee, 'verwijderd', '{}'::jsonb);
  end if;
  return new;
end $$;
