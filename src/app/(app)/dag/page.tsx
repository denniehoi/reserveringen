"use client";

import { useMemo, useState } from "react";
import { useDay } from "@/components/AppHeader";
import { ReservationDialog, type Prefill } from "@/components/ReservationDialog";
import { DayNote } from "@/components/DayNote";
import { Waitlist } from "@/components/Waitlist";
import { StatusButton } from "@/components/StatusButton";
import { guestName, useDayReservations, useSetup } from "@/lib/data";
import { hhmm } from "@/lib/time";
import { SOURCE_LABEL, type Reservation } from "@/lib/types";

const INACTIVE = ["geannuleerd", "no_show"];

export default function DayPage() {
  const day = useDay();
  const { location, areas, tables, services, loading: setupLoading } = useSetup();
  const { reservations, loading, reload } = useDayReservations(day);
  const [open, setOpen] = useState<Reservation | "new" | null>(null);
  const [fromWaitlist, setFromWaitlist] = useState<{ prefill: Prefill; done: () => void } | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  const [query, setQuery] = useState("");
  const tz = location?.timezone;

  const tableName = useMemo(() => new Map(tables.map((t) => [t.id, t.name])), [tables]);
  const tableSort = useMemo(() => new Map(tables.map((t, i) => [t.id, i])), [tables]);
  const serviceById = useMemo(() => new Map(services.map((s) => [s.id, s])), [services]);
  // Zalen zonder tafels (bijv. catering) hebben geen tafel nodig
  const areasWithTables = useMemo(() => new Set(tables.map((t) => t.area_id)), [tables]);
  const areaName = useMemo(() => new Map(areas.map((a) => [a.id, a.name])), [areas]);
  const needsTable = (r: Reservation) => (!r.area_id || areasWithTables.has(r.area_id)) && r.reservation_tables.length === 0;

  const active = reservations.filter((r) => !INACTIVE.includes(r.status));
  const stats = {
    res: active.length,
    guests: active.reduce((n, r) => n + r.party_size, 0),
    seated: active.filter((r) => r.status === "aan_tafel").reduce((n, r) => n + r.party_size, 0),
    noTable: active.filter(needsTable).length,
    cancelled: reservations.filter((r) => INACTIVE.includes(r.status)).length,
  };

  const visible = reservations.filter((r) => {
    if (!showInactive && INACTIVE.includes(r.status)) return false;
    if (!query) return true;
    const q = query.toLowerCase();
    return (
      guestName(r).toLowerCase().includes(q) ||
      (r.guest?.phone ?? "").includes(q) ||
      r.reservation_tables.some((t) => tableName.get(t.table_id)?.toLowerCase() === q)
    );
  });

  const groups = useMemo(() => {
    const map = new Map<string, Reservation[]>();
    for (const r of visible) {
      const t = hhmm(r.starts_at, tz);
      map.set(t, [...(map.get(t) ?? []), r]);
    }
    return [...map.entries()];
  }, [visible, tz]);

  if (setupLoading && !location) return <p className="text-stone-500">Laden...</p>;
  if (!location)
    return (
      <p className="rounded-lg bg-amber-50 p-4 text-amber-800">
        Je account is nog niet gekoppeld aan een zaak. Vraag de beheerder om je toe te voegen.
      </p>
    );

  return (
    <div className="pb-20">
      <DayNote day={day} />
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Stat label="Reserveringen" value={stats.res} />
        <Stat label="Gasten" value={stats.guests} />
        <Stat label="Nu aan tafel" value={stats.seated} />
        <Stat label="Zonder tafel" value={stats.noTable} warn={stats.noTable > 0} />
        <Stat label="Geannuleerd / no-show" value={stats.cancelled} />
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-3">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Zoek op naam, telefoon of tafel"
          className="input max-w-xs"
        />
        <label className="flex items-center gap-2 text-sm text-stone-600">
          <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
          Toon geannuleerd en no-show
        </label>
      </div>

      {loading ? (
        <p className="text-stone-500">Laden...</p>
      ) : groups.length === 0 ? (
        <div className="rounded-xl border border-dashed border-stone-300 p-10 text-center text-stone-500">
          Geen reserveringen op deze dag.
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl bg-white ring-1 ring-stone-200">
          {groups.map(([time, list]) => (
            <section key={time}>
              <div className="flex items-center justify-between bg-stone-100 px-4 py-1.5 text-sm font-semibold text-stone-700">
                <span>{time}</span>
                <span className="text-xs font-normal text-stone-500">
                  {list.length} res. · {list.reduce((n, r) => n + r.party_size, 0)} gasten
                </span>
              </div>
              {list.map((r) => {
                const svc = r.service_id ? serviceById.get(r.service_id) : undefined;
                const tbl = [...r.reservation_tables]
                  .sort((a, b) => (tableSort.get(a.table_id) ?? 0) - (tableSort.get(b.table_id) ?? 0))
                  .map((t) => tableName.get(t.table_id)).filter(Boolean).join(" + ");
                return (
                  <div
                    key={r.id}
                    onClick={() => setOpen(r)}
                    className={`flex cursor-pointer items-center gap-3 border-t border-stone-100 px-4 py-2.5 hover:bg-stone-50 ${
                      INACTIVE.includes(r.status) ? "opacity-50" : ""
                    }`}
                  >
                    <div className="w-8 text-center text-lg font-semibold">{r.party_size}</div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{guestName(r)}</span>
                        {svc && (
                          <span
                            className="rounded px-1.5 py-0.5 text-xs text-white"
                            style={{ backgroundColor: svc.color ?? "#2f6f5e" }}
                          >
                            {svc.name}
                          </span>
                        )}
                        {r.source !== "telefoon" && (
                          <span className="rounded bg-stone-100 px-1.5 py-0.5 text-xs text-stone-600">
                            {SOURCE_LABEL[r.source]}
                          </span>
                        )}
                        {r.guest?.allergies && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800">Allergie</span>
                        )}
                      </div>
                      {(r.guest_note || r.internal_note) && (
                        <div className="mt-0.5 truncate text-sm text-stone-500">
                          {r.guest_note && <span className="italic">&ldquo;{r.guest_note}&rdquo;</span>}
                          {r.guest_note && r.internal_note && " · "}
                          {r.internal_note}
                        </div>
                      )}
                    </div>
                    <div className={`w-20 text-right text-sm ${tbl ? "font-medium" : needsTable(r) ? "text-red-600" : "text-stone-500"}`}>
                      {tbl || (needsTable(r) ? "geen tafel" : areaName.get(r.area_id ?? ""))}
                    </div>
                    <StatusButton reservation={r} onChanged={reload} />
                  </div>
                );
              })}
            </section>
          ))}
        </div>
      )}

      <Waitlist
        day={day}
        onPlace={(prefill, done) => {
          setFromWaitlist({ prefill, done });
          setOpen("new");
        }}
      />

      <button
        onClick={() => setOpen("new")}
        className="fixed bottom-6 right-6 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-700 text-3xl text-white shadow-lg hover:bg-emerald-800"
        aria-label="Nieuwe reservering"
      >
        +
      </button>

      {open && (
        <ReservationDialog
          day={day}
          reservation={open === "new" ? null : open}
          dayReservations={reservations}
          prefill={open === "new" ? fromWaitlist?.prefill : undefined}
          onClose={() => {
            setOpen(null);
            setFromWaitlist(null);
          }}
          onSaved={() => {
            reload();
            if (open === "new") fromWaitlist?.done();
          }}
        />
      )}
    </div>
  );
}

function Stat({ label, value, warn }: { label: string; value: number; warn?: boolean }) {
  return (
    <div className={`rounded-xl bg-white px-4 py-3 ring-1 ${warn ? "ring-red-300" : "ring-stone-200"}`}>
      <div className="text-xs uppercase tracking-wide text-stone-500">{label}</div>
      <div className={`text-2xl font-semibold ${warn ? "text-red-600" : ""}`}>{value}</div>
    </div>
  );
}
