-- Nieuwe gebruikers met een e-mailadres uit staff_invites krijgen automatisch toegang tot de zaak
create table if not exists staff_invites (
  email text not null,
  location_id uuid not null references locations(id) on delete cascade,
  role staff_role not null default 'medewerker',
  primary key (email, location_id)
);
alter table staff_invites enable row level security;

create or replace function private.accept_staff_invites() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.location_staff(location_id, user_id, role, display_name)
  select i.location_id, new.id, i.role, new.email from public.staff_invites i where lower(i.email) = lower(new.email)
  on conflict do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function private.accept_staff_invites();
