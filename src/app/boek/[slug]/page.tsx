"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { isoWeekdayOf, longDate, plusDays } from "@/lib/public/format";

interface PublicService {
  id: string;
  name: string;
  description: string | null;
  weekdays: number[];
  date_from: string | null;
  date_to: string | null;
  min_party: number | null;
  max_party: number | null;
}
interface PublicLocation {
  name: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  min_party: number;
  max_party: number;
  max_days_ahead: number;
  today: string;
  services: PublicService[];
}

const supabase = createClient();

interface Neighbor {
  name: string;
  slug: string | null;
  address: string | null;
  note: string | null;
  booking_url: string | null;
  slots: string[] | null;
}

export default function BookingPage() {
  return (
    <Suspense fallback={<Shell>Even laden...</Shell>}>
      <Booking />
    </Suspense>
  );
}

function Booking() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const params = useSearchParams();
  const [loc, setLoc] = useState<PublicLocation | null | undefined>(undefined);
  const [party, setParty] = useState(2);
  const [day, setDay] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [slots, setSlots] = useState<string[] | null>(null);
  const [time, setTime] = useState("");
  const [form, setForm] = useState({ first: "", last: "", email: "", phone: "", note: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    supabase.rpc("public_location", { p_slug: slug }).then(({ data }) => {
      const l = (data as PublicLocation | null) ?? null;
      setLoc(l);
      if (!l) return;
      // Doorverwezen vanaf de buren: dag en aantal personen alvast invullen
      const d = params.get("dag");
      const max = plusDays(l.today, l.max_days_ahead);
      setDay(d && /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= l.today && d <= max ? d : l.today);
      const p = Number(params.get("personen"));
      if (Number.isInteger(p) && p >= l.min_party && p <= l.max_party) setParty(p);
      const t = params.get("tijd");
      if (t && /^\d{2}:\d{2}$/.test(t)) setTime(t);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  const services = useMemo(() => {
    if (!loc || !day) return [];
    const wd = isoWeekdayOf(day);
    return loc.services.filter(
      (s) =>
        s.weekdays.includes(wd) &&
        (!s.date_from || day >= s.date_from) &&
        (!s.date_to || day <= s.date_to) &&
        (!s.min_party || party >= s.min_party) &&
        (!s.max_party || party <= s.max_party),
    );
  }, [loc, day, party]);

  const chosenService = services.some((s) => s.id === serviceId) ? serviceId : "";
  const needsService = services.length > 0;
  const ready = !!day && (!needsService || !!chosenService);
  const query = ready ? `${day}|${party}|${chosenService}` : null;
  const [slotsFor, setSlotsFor] = useState<string | null>(null);

  useEffect(() => {
    if (!query) return;
    let cancelled = false;
    supabase
      .rpc("public_availability", { p_slug: slug, p_day: day, p_party: party, p_service: chosenService || null })
      .then(({ data }) => {
        if (cancelled) return;
        setSlots(((data ?? []) as { slot: string }[]).map((r) => r.slot.slice(0, 5)));
        setSlotsFor(query);
      });
    return () => {
      cancelled = true;
    };
  }, [query, slug, day, party, chosenService]);

  const shownSlots = query && slotsFor === query ? slots : null;
  const chosenTime = shownSlots?.includes(time) ? time : "";

  async function book(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const { data, error: err } = await supabase.rpc("public_book", {
      p_slug: slug,
      p_day: day,
      p_time: chosenTime,
      p_party: party,
      p_service: chosenService || null,
      p_first_name: form.first,
      p_last_name: form.last,
      p_email: form.email,
      p_phone: form.phone,
      p_note: form.note || null,
    });
    if (err) {
      setBusy(false);
      return setError(err.message);
    }
    const token = (data as { token: string }).token;
    router.push(`/reservering/${token}?nieuw=1`);
  }

  if (loc === undefined) return <Shell>Even laden...</Shell>;
  if (loc === null) return <Shell>Deze zaak is niet gevonden.</Shell>;

  const parties = Array.from({ length: loc.max_party - loc.min_party + 1 }, (_, i) => loc.min_party + i);

  return (
    <Shell title={loc.name} subtitle="Reserveer een tafel">
      <Step n={1} label="Met hoeveel personen kom je?">
        <div className="flex flex-wrap gap-2">
          {parties.map((p) => (
            <Choice key={p} active={p === party} onClick={() => setParty(p)}>
              {p}
            </Choice>
          ))}
        </div>
        {loc.phone && (
          <p className="mt-2 text-xs text-stone-500">
            Met meer dan {loc.max_party} personen? Bel ons op {loc.phone}.
          </p>
        )}
      </Step>

      <Step n={2} label="Welke dag?">
        <input
          type="date"
          className="input max-w-52"
          value={day}
          min={loc.today}
          max={plusDays(loc.today, loc.max_days_ahead)}
          onChange={(e) => setDay(e.target.value)}
        />
        {day && <p className="mt-1 text-sm text-stone-600">{longDate(day)}</p>}
      </Step>

      {needsService && (
        <Step n={3} label="Waarvoor kom je?">
          <div className="grid gap-2 sm:grid-cols-2">
            {services.map((s) => (
              <button
                type="button"
                key={s.id}
                onClick={() => setServiceId(s.id)}
                className={`rounded-xl border px-3 py-2 text-left text-sm ${
                  s.id === chosenService ? "border-emerald-700 bg-emerald-50 ring-1 ring-emerald-700" : "border-stone-300 bg-white hover:border-emerald-600"
                }`}
              >
                <span className="font-medium">{s.name}</span>
                {s.description && <span className="mt-0.5 block text-xs text-stone-500">{s.description}</span>}
              </button>
            ))}
          </div>
        </Step>
      )}

      {ready && (
        <Step n={needsService ? 4 : 3} label="Hoe laat?">
          {!shownSlots && <p className="text-sm text-stone-500">Beschikbaarheid ophalen...</p>}
          {shownSlots && shownSlots.length === 0 && (
            <>
              <p className="text-sm text-stone-600">
                Op deze dag is helaas geen plek meer voor {party} personen. Probeer een andere dag
                {loc.phone ? ` of bel ons op ${loc.phone}` : ""}.
              </p>
              <NeighborOffer slug={slug} day={day} party={party} />
              <WaitlistForm slug={slug} day={day} party={party} serviceId={chosenService || null} />
            </>
          )}
          {shownSlots && shownSlots.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {shownSlots.map((t) => (
                <Choice key={t} active={t === chosenTime} onClick={() => setTime(t)}>
                  {t}
                </Choice>
              ))}
            </div>
          )}
        </Step>
      )}

      {chosenTime && (
        <form onSubmit={book}>
          <Step n={needsService ? 5 : 4} label="Je gegevens">
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Voornaam" value={form.first} onChange={(v) => setForm({ ...form, first: v })} autoComplete="given-name" />
              <Input label="Achternaam" value={form.last} onChange={(v) => setForm({ ...form, last: v })} autoComplete="family-name" required />
              <Input label="E-mailadres" type="email" value={form.email} onChange={(v) => setForm({ ...form, email: v })} autoComplete="email" required />
              <Input label="Telefoonnummer" type="tel" value={form.phone} onChange={(v) => setForm({ ...form, phone: v })} autoComplete="tel" required />
            </div>
            <label className="mt-3 block">
              <span className="mb-1 block text-xs font-medium text-stone-600">Opmerking of allergieën (niet verplicht)</span>
              <textarea className="input" rows={3} maxLength={1000} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
            </label>
          </Step>
          <div className="rounded-xl bg-white p-4 text-sm ring-1 ring-stone-200">
            <div className="font-medium">
              {longDate(day)} om {chosenTime}, {party} {party === 1 ? "persoon" : "personen"}
            </div>
            {chosenService && <div className="text-stone-600">{services.find((s) => s.id === chosenService)?.name}</div>}
            <button
              disabled={busy}
              className="mt-3 w-full rounded-lg bg-emerald-700 py-2.5 font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              {busy ? "Bezig met reserveren..." : "Reservering bevestigen"}
            </button>
            {error && <p className="mt-2 text-red-700">{error}</p>}
            <p className="mt-2 text-xs text-stone-500">We gebruiken je gegevens alleen voor deze reservering.</p>
          </div>
        </form>
      )}
    </Shell>
  );
}

function Shell({ title, subtitle, children }: { title?: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-xl px-4 py-8">
      {title && (
        <header className="mb-6">
          <h1 className="text-2xl font-semibold tracking-tight text-emerald-900">{title}</h1>
          {subtitle && <p className="text-stone-500">{subtitle}</p>}
        </header>
      )}
      <div className="space-y-5">{children}</div>
    </main>
  );
}

function Step({ n, label, children }: { n: number; label: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-stone-800">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-700 text-xs text-white">{n}</span>
        {label}
      </h2>
      {children}
    </section>
  );
}

function Choice({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`min-w-12 rounded-lg border px-3 py-2 text-sm font-medium ${
        active ? "border-emerald-700 bg-emerald-700 text-white" : "border-stone-300 bg-white hover:border-emerald-600"
      }`}
    >
      {children}
    </button>
  );
}

function Input(props: { label: string; value: string; onChange: (v: string) => void; type?: string; required?: boolean; autoComplete?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-stone-600">
        {props.label}
        {props.required && " *"}
      </span>
      <input
        className="input"
        type={props.type ?? "text"}
        required={props.required}
        value={props.value}
        autoComplete={props.autoComplete}
        onChange={(e) => props.onChange(e.target.value)}
      />
    </label>
  );
}

function WaitlistForm({ slug, day, party, serviceId }: { slug: string; day: string; party: number; serviceId: string | null }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: "", email: "", phone: "", note: "" });
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const { error: err } = await supabase.rpc("public_waitlist", {
      p_slug: slug,
      p_day: day,
      p_party: party,
      p_service: serviceId,
      p_name: f.name,
      p_email: f.email,
      p_phone: f.phone,
      p_note: f.note || null,
    });
    if (err) return setError(err.message);
    setDone(true);
  }

  if (done)
    return (
      <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
        Je staat op de wachtlijst. Komt er een plek vrij, dan nemen we contact met je op.
      </p>
    );
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-3 text-sm font-medium text-emerald-800 hover:underline">
        Zet me op de wachtlijst voor deze dag
      </button>
    );
  return (
    <form onSubmit={submit} className="mt-3 grid gap-3 rounded-xl bg-white p-4 ring-1 ring-stone-200 sm:grid-cols-2">
      <Input label="Naam" value={f.name} onChange={(v) => setF({ ...f, name: v })} required autoComplete="name" />
      <Input label="Telefoonnummer" type="tel" value={f.phone} onChange={(v) => setF({ ...f, phone: v })} required autoComplete="tel" />
      <Input label="E-mailadres" type="email" value={f.email} onChange={(v) => setF({ ...f, email: v })} autoComplete="email" />
      <Input label="Voorkeurstijd of opmerking" value={f.note} onChange={(v) => setF({ ...f, note: v })} />
      <button className="rounded-lg bg-emerald-700 py-2 text-sm font-medium text-white hover:bg-emerald-800 sm:col-span-2">Op de wachtlijst</button>
      {error && <p className="text-sm text-red-700 sm:col-span-2">{error}</p>}
    </form>
  );
}

function NeighborOffer({ slug, day, party }: { slug: string; day: string; party: number }) {
  const key = `${slug}|${day}|${party}`;
  const [result, setResult] = useState<{ key: string; list: Neighbor[] } | null>(null);

  useEffect(() => {
    let cancelled = false;
    supabase.rpc("public_neighbors", { p_slug: slug, p_day: day, p_party: party }).then(({ data }) => {
      if (!cancelled) setResult({ key, list: (data ?? []) as Neighbor[] });
    });
    return () => {
      cancelled = true;
    };
  }, [key, slug, day, party]);

  const list = result?.key === key ? result.list : [];
  if (list.length === 0) return null;

  const link = (n: Neighbor, time?: string) => {
    if (!n.slug) return n.booking_url ?? "#";
    const q = new URLSearchParams({ dag: day, personen: String(party) });
    if (time) q.set("tijd", time);
    return `/boek/${n.slug}?${q}`;
  };

  return (
    <div className="mt-3 space-y-3">
      {list.map((n) => (
        <div key={n.name} className="rounded-xl bg-amber-50 p-4 text-sm ring-1 ring-amber-200">
          <p className="font-medium text-stone-800">
            {n.slots ? `Bij onze buren ${n.name} is nog plek!` : `Probeer het bij onze buren ${n.name}`}
          </p>
          {(n.note || n.address) && <p className="mt-0.5 text-xs text-stone-600">{n.note || n.address}</p>}
          {n.slots ? (
            <div className="mt-2 flex flex-wrap gap-2">
              {n.slots.map((t) => (
                <a key={t} href={link(n, t)} className="min-w-12 rounded-lg border border-stone-300 bg-white px-3 py-2 text-center font-medium hover:border-emerald-600">
                  {t}
                </a>
              ))}
            </div>
          ) : (
            <a
              href={link(n)}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-block rounded-lg bg-emerald-700 px-3 py-2 font-medium text-white hover:bg-emerald-800"
            >
              Reserveer bij {n.name}
            </a>
          )}
        </div>
      ))}
    </div>
  );
}
