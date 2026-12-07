# Tafelwerk

Eigen reserverings- en tafelplanningssysteem voor de horecazaken. Eerste zaak: Ons Genoegen.

## Wat er nu in zit

- **Dagoverzicht** (`/dag`): reserveringen per aanvangstijd, tellers, zoeken, status met één tik (verwacht, aan tafel, vertrokken).
- **Tijdlijn** (`/tijdlijn`): tafels onder elkaar, tijd van links naar rechts. Klik op een lege plek voor een nieuwe reservering, sleep een balk naar een andere tafel of tijd.
- **Reservering invoeren/bewerken**: gast, service, bron, notities, tafel(s) zelf kiezen of automatisch laten kiezen, status, medewerkernaam.
- **Live**: wijzigingen verschijnen direct op alle schermen.
- **Database**: Supabase (EU). De database weigert zelf dubbele boekingen op dezelfde tafel.

## Lokaal draaien

```bash
cp .env.example .env.local
npm install
npm run dev
```

## Database

Migraties staan in `supabase/migrations`. Medewerkers krijgen toegang via `location_staff`; een e-mailadres in `staff_invites`
krijgt bij het aanmaken van een account automatisch toegang tot die zaak.

## Hosting

Gehost op Vercel (project `reserveringen`). Elke push naar `main` wordt automatisch online gezet.
De publieke Supabase-gegevens staan als standaard in `src/lib/supabase/config.ts`; extra instellingen in Vercel zijn niet nodig.

## Voor gasten

- Boekingspagina: `/boek/<slug>` (voor Ons Genoegen: `/boek/ons-genoegen`). Is een dag vol, dan kan de gast zich op de wachtlijst zetten.
- Zit een dag vol, dan biedt de boekingspagina meteen de buurzaak aan (tabel `location_neighbors`).
  Draait de buur ook op dit systeem (`neighbor_id`), dan ziet de gast daar de vrije tijden en gaat met dag, aantal personen en tijd
  al ingevuld naar `/boek/<slug-van-de-buur>`. Draait de buur nog op een ander systeem, vul dan `name` en `booking_url` in: de gast krijgt een knop naar die pagina.
- Elke reservering heeft een eigen link (`/reservering/<code>`) om te bekijken of te annuleren.

## E-mails

Bevestiging, annulering en herinnering (de dag ervoor, vanaf `reminder_send_time`) worden vanuit de database verstuurd via Resend.
Ze gaan pas de deur uit als:

1. de Resend API-sleutel in Supabase Vault staat onder de naam `resend_api_key`;
2. bij de zaak `mail_from` is ingevuld met een afzender op een domein dat in Resend is geverifieerd;
3. bij de zaak `mail_enabled` op `true` staat.

Zolang de zaak nog op het oude systeem draait, laat `mail_enabled` uit: anders krijgen gasten dubbele mails.
Alle berichten (ook niet-verzonden) staan in `message_log`. Teksten staan in `message_templates`.
