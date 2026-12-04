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
