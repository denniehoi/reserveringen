-- Buurzaken: zit een zaak vol, dan bieden we de gast meteen de buren aan.
-- Een buur is óf een zaak in dit systeem (neighbor_id, dan tonen we de vrije tijden),
-- óf een zaak die nog op een ander systeem draait (alleen naam + boekingslink).
create table if not exists location_neighbors (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references locations(id) on delete cascade,
  neighbor_id uuid references locations(id) on delete cascade,
  name text,
  booking_url text,
  note text,
  sort int not null default 0,
  active boolean not null default true,
  check (neighbor_id is not null or (name is not null and booking_url is not null)),
  check (neighbor_id is null or neighbor_id <> location_id),
  check (booking_url is null or booking_url ~* '^https://')
);
create unique index if not exists location_neighbors_uniq on location_neighbors(location_id, neighbor_id) where neighbor_id is not null;
alter table location_neighbors enable row level security;
create policy staff_all on location_neighbors for all to authenticated
  using (private.is_staff(location_id)) with check (private.is_staff(location_id));

-- Buren met (waar mogelijk) hun vrije aanvangstijden op dezelfde dag voor dezelfde groepsgrootte.
-- slots = null betekent: andere zaak, beschikbaarheid onbekend, alleen doorlinken.
create or replace function public.public_neighbors(p_slug text, p_day date, p_party int)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x.j order by x.sort), '[]'::jsonb) from (
    select n.sort, jsonb_build_object(
      'name', coalesce(nl.name, n.name),
      'slug', nl.slug,
      'address', nl.address,
      'note', n.note,
      'booking_url', n.booking_url,
      'slots', case when nl.id is null then null else
        coalesce((select jsonb_agg(to_char(a.slot, 'HH24:MI') order by a.slot)
                    from public_availability(nl.slug, p_day, p_party, null) a), '[]'::jsonb) end
    ) as j
    from locations l
    join location_neighbors n on n.location_id = l.id and n.active
    left join locations nl on nl.id = n.neighbor_id
    where l.slug = p_slug
  ) x
  -- een buur in dit systeem die zelf ook vol is, laten we weg
  where case jsonb_typeof(x.j->'slots') when 'array' then jsonb_array_length(x.j->'slots') > 0 else true end;
$$;
revoke execute on function public.public_neighbors(text, date, int) from public;
grant execute on function public.public_neighbors(text, date, int) to anon, authenticated;
