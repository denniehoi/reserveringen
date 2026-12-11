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

De oude migraties staan in `supabase/migrations` (geschiedenis); de huidige database staat in KassaOG. Medewerkers krijgen toegang via `location_staff`; een e-mailadres in `staff_invites`
krijgt bij het aanmaken van een account automatisch toegang tot die zaak.

## Samen met de kassa (sinds 7 december 2026)

- **Eén adres:** het reserveringssysteem staat op `kassaog.horecagroepteylingen.nl/reserveringen` en als tabblad in het
  kassabeheer (`/beheer`). De kassa-site op Netlify stuurt `/reserveringen/*` door naar deze app (Next.js `basePath`).
- **Eén database:** de tabellen staan in het Supabase-project **Kassa** (`xvwkvwecezbokbmstpjk`), schema `public`, naast de
  kassa (schema `kassa`). Het oude project `reserveringen` wordt niet meer gebruikt.
  **Databasewijzigingen horen nu in de repo KassaOG** (`supabase/migrations/`), niet meer in `supabase/migrations` hier.
- **Eén login:** inloggen gebeurt in het kassabeheer; deze app deelt die sessie (zelfde adres, opslagsleutel `kassa-beheer-sessie`).
- **Rollen:** eigenaar en leidinggevende (uit de kassa) en medewerker (alleen reserveringen). Toegang geven gaat in het kassabeheer.
- **Schakelaar per zaak** (`kassa.zaken.reserveringen_aan`, alleen de eigenaar): uit = gasten kunnen niet online boeken,
  er gaan geen mails uit en de kassa-app toont geen reserveringen. Medewerkers kunnen wel alles voorbereiden.
- **Tafels:** `dining_tables.kassa_tafel_id` koppelt een reserveringstafel aan een kassatafel.

## Hosting

Gehost op Netlify (site `bite-reserveringen`, instellingen in `netlify.toml`; tot december 2026 op Vercel).
Elke push naar `main` wordt automatisch online gezet. De publieke Supabase-gegevens staan als standaard in
`src/lib/supabase/config.ts`; extra instellingen in Netlify zijn niet nodig.

## Voor gasten

- Boekingspagina: `/reserveringen/boek/<slug>` (voor Ons Genoegen: `kassaog.horecagroepteylingen.nl/reserveringen/boek/ons-genoegen`). Is een dag vol, dan kan de gast zich op de wachtlijst zetten.
- Elke reservering heeft een eigen link (`/reserveringen/reservering/<code>`) om te bekijken of te annuleren.

## E-mails

Bevestiging, annulering en herinnering (de dag ervoor, vanaf `reminder_send_time`) worden vanuit de database verstuurd via Resend.
Ze gaan pas de deur uit als:

1. de Resend API-sleutel in Supabase Vault staat onder de naam `resend_api_key`;
2. bij de zaak `mail_from` is ingevuld met een afzender op een domein dat in Resend is geverifieerd;
3. bij de zaak `mail_enabled` op `true` staat.

Zolang de zaak nog op het oude systeem draait, laat `mail_enabled` uit: anders krijgen gasten dubbele mails.
Alle berichten (ook niet-verzonden) staan in `message_log`. Teksten staan in `message_templates`.
