-- Buur van Ons Genoegen: Cheers! Voorhout (draait nog op Guestplan, reserveren via de pop-up op hun site).
-- NOG NIET TOEPASSEN: pas uitvoeren als Ons Genoegen live gaat op dit systeem.
insert into location_neighbors(location_id, name, booking_url, note)
select id, 'Cheers! Voorhout', 'https://www.cheersvoorhout.nl/', 'Direct naast ons'
  from locations where slug = 'ons-genoegen'
   and not exists (select 1 from location_neighbors n join locations l on l.id = n.location_id
                    where l.slug = 'ons-genoegen' and n.name = 'Cheers! Voorhout');
