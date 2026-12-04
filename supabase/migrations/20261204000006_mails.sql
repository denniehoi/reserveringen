-- E-mails naar gasten: bevestiging, annulering en herinnering.
-- Verzenden gaat via Resend. De API-sleutel staat in Supabase Vault onder de naam 'resend_api_key'
-- en wordt door de eigenaar zelf ingevuld. Zolang mail_enabled uit staat, wordt er niets verstuurd.
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

alter table locations add column if not exists mail_enabled boolean not null default false;
alter table locations add column if not exists mail_from text;
alter table locations add column if not exists public_base_url text not null default 'https://reserveringen-two.vercel.app';
alter table message_log add column if not exists request_id bigint;

insert into message_templates(location_id, kind, channel, language, subject, body)
select l.id, k.kind, 'email', 'nl', k.subject, k.body from locations l
cross join (values
 ('bevestiging', 'Je reservering bij {zaak} op {datum}',
  E'Hoi {voornaam},\n\nLeuk dat je komt! Je reservering staat vast:\n\n{datum} om {tijd}\n{personen} personen\n{arrangement}\n\nWil je je reservering bekijken of annuleren? Dat kan hier:\n{link}\n\nTot dan!\n{zaak}\n{adres}\n{telefoon}'),
 ('herinnering', 'Morgen zien we je bij {zaak}',
  E'Hoi {voornaam},\n\nEen kleine herinnering: morgen, {datum} om {tijd}, heb je een tafel voor {personen} personen bij ons.\n\nKun je toch niet komen? Laat het ons even weten via:\n{link}\n\nTot morgen!\n{zaak}\n{telefoon}'),
 ('annulering', 'Je reservering bij {zaak} is geannuleerd',
  E'Hoi {voornaam},\n\nJe reservering van {datum} om {tijd} voor {personen} personen is geannuleerd.\n\nJammer dat je niet kunt komen. Je bent altijd welkom om een nieuwe reservering te maken.\n\nGroet,\n{zaak}\n{telefoon}')
) as k(kind, subject, body)
on conflict (location_id, kind, channel, language) do nothing;

-- Dagnaam in het Nederlands, los van de taalinstelling van de database
create or replace function private.dutch_weekday(d date) returns text language sql immutable set search_path = pg_catalog as $$
  select (array['Maandag','Dinsdag','Woensdag','Donderdag','Vrijdag','Zaterdag','Zondag'])[extract(isodow from d)::int];
$$;

create or replace function private.fill_template(p_text text, p_res uuid)
returns text language sql stable set search_path = public as $$
  select replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(p_text,
    '{voornaam}', coalesce(nullif(g.first_name,''), g.last_name, '')),
    '{naam}', concat_ws(' ', g.first_name, g.last_name)),
    '{zaak}', l.name),
    '{datum}', lower(private.dutch_weekday((r.starts_at at time zone l.timezone)::date)) || ' ' ||
               to_char(r.starts_at at time zone l.timezone, 'FMDD') || ' ' ||
               (array['januari','februari','maart','april','mei','juni','juli','augustus','september','oktober','november','december'])
                 [extract(month from r.starts_at at time zone l.timezone)::int]),
    '{tijd}', to_char(r.starts_at at time zone l.timezone, 'HH24:MI')),
    '{personen}', r.party_size::text),
    '{arrangement}', coalesce(s.name, '')),
    '{adres}', coalesce(l.address, '')),
    '{telefoon}', coalesce(l.phone, '')),
    '{link}', l.public_base_url || '/reservering/' || r.manage_token)
  from reservations r join locations l on l.id = r.location_id
  left join guests g on g.id = r.guest_id left join services s on s.id = r.service_id
  where r.id = p_res;
$$;

create or replace function private.send_mail(p_res uuid, p_kind text)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare
  r reservations; l locations; g guests; tpl message_templates; key text; subj text; body text; req bigint; st text;
begin
  select * into r from reservations where id = p_res;
  select * into l from locations where id = r.location_id;
  select * into g from guests where id = r.guest_id;
  if coalesce(g.email, '') = '' then return 'geen e-mailadres'; end if;
  select * into tpl from message_templates
   where location_id = l.id and kind = p_kind and channel = 'email' and active limit 1;
  if tpl.id is null then return 'geen sjabloon'; end if;

  subj := private.fill_template(tpl.subject, p_res);
  body := private.fill_template(tpl.body, p_res);
  body := regexp_replace(body, E'\n{3,}', E'\n\n', 'g');

  if not l.mail_enabled then
    st := 'uit';
  else
    select decrypted_secret into key from vault.decrypted_secrets where name = 'resend_api_key' limit 1;
    if key is null or coalesce(l.mail_from, '') = '' then
      st := 'niet ingesteld';
    else
      select net.http_post(
        url := 'https://api.resend.com/emails',
        headers := jsonb_build_object('Authorization', 'Bearer ' || key, 'Content-Type', 'application/json'),
        body := jsonb_strip_nulls(jsonb_build_object('from', l.mail_from, 'to', jsonb_build_array(g.email),
                                   'subject', subj, 'text', body, 'reply_to', nullif(l.email, '')))
      ) into req;
      st := 'verzonden';
    end if;
  end if;

  insert into message_log(location_id, reservation_id, kind, channel, recipient, status, request_id)
  values (l.id, p_res, p_kind, 'email', g.email, st, req);
  return st;
end $$;
revoke execute on function private.send_mail(uuid, text) from public, anon, authenticated;

-- Bevestiging bij een nieuwe reservering, annulering bij annuleren
create or replace function private.mail_on_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.external_ref is null and new.status in ('aanvraag','bevestigd') and new.starts_at > now() then
      perform private.send_mail(new.id, 'bevestiging');
    end if;
  elsif new.status = 'geannuleerd' and old.status is distinct from 'geannuleerd' and new.starts_at > now()
        and new.deleted_at is null then
    perform private.send_mail(new.id, 'annulering');
  end if;
  return null;
end $$;

-- Bij een nieuwe reservering bestaat de koppeling met de gast al bij het invoegen
create trigger reservations_mail after insert or update of status on reservations
for each row execute function private.mail_on_change();

-- Herinneringen: de dag ervoor, vanaf het ingestelde tijdstip
create or replace function private.send_due_reminders() returns int
language plpgsql security definer set search_path = public as $$
declare rec record; n int := 0;
begin
  for rec in
    select r.id from reservations r join locations l on l.id = r.location_id
     where l.mail_enabled
       and (now() at time zone l.timezone)::time >= coalesce(l.reminder_send_time, '12:00')
       and (r.starts_at at time zone l.timezone)::date = (now() at time zone l.timezone)::date + 1
       and r.status in ('aanvraag','bevestigd') and r.deleted_at is null
       and not exists (select 1 from message_log m where m.reservation_id = r.id and m.kind = 'herinnering')
  loop
    perform private.send_mail(rec.id, 'herinnering');
    n := n + 1;
  end loop;
  return n;
end $$;

select cron.schedule('herinneringen', '*/15 * * * *', 'select private.send_due_reminders()');
