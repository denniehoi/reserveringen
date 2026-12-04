"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase, useSetup } from "@/lib/data";
import { addDays, dayRange, formatDayLong, hhmm, isoWeekday, today } from "@/lib/time";
import { SOURCE_LABEL, type Source, type Status } from "@/lib/types";

interface Row {
  starts_at: string;
  party_size: number;
  status: Status;
  source: Source;
  service_id: string | null;
}

const WEEKDAYS = ["Maandag", "Dinsdag", "Woensdag", "Donderdag", "Vrijdag", "Zaterdag", "Zondag"];

function monthStart(d: string) {
  return d.slice(0, 8) + "01";
}
function monthEnd(d: string) {
  const [y, m] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

export default function ReportPage() {
  const { location, services } = useSetup();
  const tz = location?.timezone;
  const t = today(tz);
  const [from, setFrom] = useState(monthStart(t));
  const [to, setTo] = useState(monthEnd(t));
  const [rows, setRows] = useState<Row[] | null>(null);
  const [loadedFor, setLoadedFor] = useState("");
  const key = `${location?.id}|${from}|${to}`;

  useEffect(() => {
    if (!location || !from || !to || from > to) return;
    let cancelled = false;
    (async () => {
      const start = dayRange(from, location.timezone)[0];
      const end = dayRange(to, location.timezone)[1];
      const all: Row[] = [];
      for (let page = 0; page < 50; page++) {
        const { data } = await supabase
          .from("reservations")
          .select("starts_at,party_size,status,source,service_id")
          .eq("location_id", location.id)
          .is("deleted_at", null)
          .gte("starts_at", start)
          .lt("starts_at", end)
          .order("starts_at")
          .range(page * 1000, page * 1000 + 999);
        all.push(...((data ?? []) as Row[]));
        if (!data || data.length < 1000) break;
      }
      if (!cancelled) {
        setRows(all);
        setLoadedFor(`${location.id}|${from}|${to}`);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [location, from, to]);

  const stats = useMemo(() => {
    if (!rows) return null;
    const came = rows.filter((r) => ["bevestigd", "aan_tafel", "vertrokken", "aanvraag"].includes(r.status));
    const guests = came.reduce((n, r) => n + r.party_size, 0);
    const noShow = rows.filter((r) => r.status === "no_show");
    const cancelled = rows.filter((r) => r.status === "geannuleerd");
    const group = <K extends string>(list: Row[], f: (r: Row) => K) => {
      const m = new Map<K, { n: number; g: number }>();
      for (const r of list) {
        const k = f(r);
        const v = m.get(k) ?? { n: 0, g: 0 };
        v.n++;
        v.g += r.party_size;
        m.set(k, v);
      }
      return m;
    };
    const localDay = (r: Row) => new Date(r.starts_at).toLocaleDateString("sv-SE", { timeZone: tz });
    const bySource = group(came, (r) => SOURCE_LABEL[r.source] ?? r.source);
    const byService = group(came, (r) => services.find((s) => s.id === r.service_id)?.name ?? "Geen arrangement");
    const byWeekday = group(came, (r) => WEEKDAYS[isoWeekday(localDay(r)) - 1]);
    const byHour = group(came, (r) => hhmm(r.starts_at, tz).slice(0, 2) + ":00");
    const byDay = group(came, localDay);
    const busiest = [...byDay.entries()].sort((a, b) => b[1].g - a[1].g)[0];
    return {
      res: came.length,
      guests,
      avg: came.length ? guests / came.length : 0,
      noShow: noShow.length,
      noShowGuests: noShow.reduce((n, r) => n + r.party_size, 0),
      noShowPct: came.length + noShow.length ? (noShow.length / (came.length + noShow.length)) * 100 : 0,
      cancelled: cancelled.length,
      online: came.filter((r) => r.source === "online").length,
      bySource,
      byService,
      byWeekday: new Map(WEEKDAYS.map((w) => [w, byWeekday.get(w) ?? { n: 0, g: 0 }])),
      byHour: new Map([...byHour.entries()].sort((a, b) => a[0].localeCompare(b[0]))),
      busiest,
    };
  }, [rows, services, tz]);

  function shiftMonth(n: number) {
    const [y, m] = from.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10);
    setFrom(d);
    setTo(monthEnd(d));
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button onClick={() => shiftMonth(-1)} className="rounded-md px-2 py-1 hover:bg-stone-200" aria-label="Vorige maand">
          ‹
        </button>
        <input type="date" className="input w-40" value={from} onChange={(e) => setFrom(e.target.value)} />
        <span className="text-stone-500">t/m</span>
        <input type="date" className="input w-40" value={to} onChange={(e) => setTo(e.target.value)} />
        <button onClick={() => shiftMonth(1)} className="rounded-md px-2 py-1 hover:bg-stone-200" aria-label="Volgende maand">
          ›
        </button>
        <button onClick={() => { setFrom(addDays(t, -6)); setTo(t); }} className="rounded-md px-2 py-1 text-sm hover:bg-stone-200">
          Afgelopen 7 dagen
        </button>
      </div>

      {(!stats || loadedFor !== key) && <p className="text-stone-500">Laden...</p>}
      {stats && loadedFor === key && (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Tile label="Reserveringen" value={stats.res} />
            <Tile label="Gasten" value={stats.guests} />
            <Tile label="Gem. groep" value={stats.avg.toFixed(1)} />
            <Tile label="Online geboekt" value={stats.res ? `${Math.round((stats.online / stats.res) * 100)}%` : "-"} />
            <Tile label="No-shows" value={`${stats.noShow} (${stats.noShowPct.toFixed(1)}%)`} sub={`${stats.noShowGuests} gasten`} />
            <Tile label="Geannuleerd" value={stats.cancelled} />
          </div>
          {stats.busiest && (
            <p className="mb-4 text-sm text-stone-600">
              Drukste dag: <strong>{formatDayLong(stats.busiest[0])}</strong> met {stats.busiest[1].g} gasten.
            </p>
          )}
          <div className="grid gap-4 lg:grid-cols-2">
            <Bars title="Gasten per weekdag" data={stats.byWeekday} />
            <Bars title="Gasten per aanvangsuur" data={stats.byHour} />
            <Bars title="Per bron" data={stats.bySource} sort />
            <Bars title="Per arrangement" data={stats.byService} sort />
          </div>
        </>
      )}
    </div>
  );
}

function Tile({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="rounded-xl bg-white px-4 py-3 ring-1 ring-stone-200">
      <div className="text-xs uppercase tracking-wide text-stone-500">{label}</div>
      <div className="text-2xl font-semibold tabular-nums">{value}</div>
      {sub && <div className="text-xs text-stone-500">{sub}</div>}
    </div>
  );
}

function Bars({ title, data, sort }: { title: string; data: Map<string, { n: number; g: number }>; sort?: boolean }) {
  const entries = [...data.entries()];
  if (sort) entries.sort((a, b) => b[1].g - a[1].g);
  const max = Math.max(1, ...entries.map(([, v]) => v.g));
  return (
    <section className="rounded-xl bg-white p-4 ring-1 ring-stone-200">
      <h2 className="mb-3 text-sm font-semibold text-stone-700">{title}</h2>
      {entries.length === 0 && <p className="text-sm text-stone-400">Geen gegevens.</p>}
      <div className="space-y-1.5">
        {entries.map(([k, v]) => (
          <div key={k} className="grid grid-cols-[140px_1fr_90px] items-center gap-2 text-sm">
            <span className="truncate text-stone-700">{k}</span>
            <span className="h-3 rounded-sm bg-stone-100">
              <span className="block h-3 rounded-sm bg-emerald-600" style={{ width: `${(v.g / max) * 100}%` }} />
            </span>
            <span className="text-right tabular-nums text-stone-600">
              {v.g} <span className="text-xs text-stone-400">({v.n} res.)</span>
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
