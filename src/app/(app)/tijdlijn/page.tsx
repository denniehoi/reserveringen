"use client";

import { useMemo, useRef, useState } from "react";
import { useDay } from "@/components/AppHeader";
import { ReservationDialog } from "@/components/ReservationDialog";
import { friendlyError, guestName, supabase, useDayReservations, useSetup } from "@/lib/data";
import { isoWeekday, localToDate, minutesOfDay, today } from "@/lib/time";
import type { Reservation } from "@/lib/types";

const PX_PER_MIN = 2; // 15 minuten = 30 px
const ROW_H = 40;
const LABEL_W = 72;

function toHHMM(min: number) {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

export default function TimelinePage() {
  const day = useDay();
  const { location, areas, tables, services, openingHours, employee } = useSetup();
  const { reservations, reload } = useDayReservations(day);
  const [open, setOpen] = useState<
    { res?: Reservation; time?: string; tableId?: string } | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const tz = location?.timezone;

  const svc = useMemo(() => new Map(services.map((s) => [s.id, s])), [services]);

  // Venster: een uur voor opening tot drie uur na laatste aanvangstijd
  const [startMin, endMin] = useMemo(() => {
    const oh = openingHours.filter((o) => o.weekday === isoWeekday(day));
    const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
    let s = oh.length ? Math.min(...oh.map((o) => toMin(o.opens))) - 60 : 8 * 60;
    let e = oh.length ? Math.max(...oh.map((o) => toMin(o.closes))) + 180 : 23 * 60;
    for (const r of reservations) {
      s = Math.min(s, minutesOfDay(r.starts_at, tz) - 30);
      e = Math.max(e, minutesOfDay(r.ends_at, tz) + 30);
    }
    return [Math.max(0, Math.floor(s / 60) * 60), Math.min(24 * 60, Math.ceil(e / 60) * 60)];
  }, [openingHours, day, reservations, tz]);

  const width = (endMin - startMin) * PX_PER_MIN;
  const hours = [];
  for (let m = startMin; m < endMin; m += 60) hours.push(m);

  const visible = reservations.filter((r) => !["geannuleerd", "no_show"].includes(r.status));
  const byTable = new Map<string, Reservation[]>();
  const unassigned: Reservation[] = [];
  const areasWithTables = new Set(tables.map((t) => t.area_id));
  const noTableAreas = areas.filter((a) => !areasWithTables.has(a.id));
  for (const r of visible) {
    if (!r.reservation_tables.length && (!r.area_id || areasWithTables.has(r.area_id))) unassigned.push(r);
    for (const t of r.reservation_tables) byTable.set(t.table_id, [...(byTable.get(t.table_id) ?? []), r]);
  }

  const nowMin = day === today(tz) ? minutesOfDay(new Date().toISOString(), tz) : null;

  // Slepen met muis, vinger of pen (werkt ook op iPad en telefoon)
  const drag = useRef<{ id: string; x: number; y: number; offset: number; moved: boolean } | null>(null);

  function onBarDown(e: React.PointerEvent<HTMLDivElement>, r: Reservation) {
    if (e.button !== 0) return;
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    drag.current = { id: r.id, x: e.clientX, y: e.clientY, offset: e.clientX - rect.left, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onBarMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 6) return;
    d.moved = true;
    e.currentTarget.style.transform = `translate(${dx}px, ${dy}px)`;
    e.currentTarget.style.zIndex = "40";
    e.currentTarget.style.opacity = "0.85";
  }

  function onBarUp(e: React.PointerEvent<HTMLDivElement>, r: Reservation) {
    const d = drag.current;
    drag.current = null;
    const el = e.currentTarget;
    el.style.transform = "";
    el.style.zIndex = "";
    el.style.opacity = "";
    if (!d) return;
    if (!d.moved) return setOpen({ res: r });
    el.style.visibility = "hidden";
    const under = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
    el.style.visibility = "";
    const row = under?.closest<HTMLElement>("[data-table-id]");
    if (row) moveTo(r, row.dataset.tableId!, row.getBoundingClientRect().left, e.clientX, d.offset);
  }

  function onBarCancel(e: React.PointerEvent<HTMLDivElement>) {
    drag.current = null;
    e.currentTarget.style.transform = "";
    e.currentTarget.style.zIndex = "";
    e.currentTarget.style.opacity = "";
  }

  async function moveTo(r: Reservation, tableId: string, rowLeft: number, clientX: number, grabOffset: number) {
    const x = clientX - rowLeft - grabOffset;
    const min = Math.round((startMin + x / PX_PER_MIN) / 15) * 15;
    const newStart = localToDate(day, toHHMM(min), tz);
    const sameTime = newStart.getTime() === new Date(r.starts_at).getTime();
    const current = r.reservation_tables.map((t) => t.table_id);
    const tablesArg = current.includes(tableId) && current.length === 1 ? null : [tableId];
    if (sameTime && !tablesArg) return;
    setError(null);
    const { error: err } = await supabase.rpc("move_reservation", {
      p_res: r.id,
      p_tables: tablesArg,
      p_starts: sameTime ? null : newStart.toISOString(),
      p_employee: employee || null,
    });
    if (err) setError(friendlyError(err.message));
    reload();
  }

  function clickRow(e: React.MouseEvent, tableId: string) {
    if (e.target !== e.currentTarget) return;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const min = Math.floor((startMin + (e.clientX - rect.left) / PX_PER_MIN) / 15) * 15;
    setOpen({ time: toHHMM(min), tableId });
  }

  function Bar({ r }: { r: Reservation }) {
    const s = minutesOfDay(r.starts_at, tz);
    const dur = (new Date(r.ends_at).getTime() - new Date(r.starts_at).getTime()) / 60000;
    const color = (r.service_id && svc.get(r.service_id)?.color) || "#2f6f5e";
    const seated = r.status === "aan_tafel";
    const done = r.status === "vertrokken";
    return (
      <div
        onPointerDown={(e) => onBarDown(e, r)}
        onPointerMove={onBarMove}
        onPointerUp={(e) => onBarUp(e, r)}
        onPointerCancel={onBarCancel}
        onClick={(e) => e.stopPropagation()}
        className={`absolute top-1 flex h-8 cursor-grab touch-none select-none items-center gap-1.5 overflow-hidden rounded-md px-2 text-xs text-white shadow-sm ${
          done ? "opacity-40" : ""
        } ${seated ? "ring-2 ring-emerald-300" : ""}`}
        style={{ left: (s - startMin) * PX_PER_MIN, width: Math.max(dur * PX_PER_MIN - 2, 24), backgroundColor: color }}
        title={`${guestName(r)} · ${r.party_size} p.`}
      >
        <span className="rounded bg-white/25 px-1 font-semibold">{r.party_size}</span>
        <span className="truncate font-medium">{guestName(r)}</span>
      </div>
    );
  }

  return (
    <div>
      {error && <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <p className="mb-2 text-sm text-stone-500">
        Klik op een lege plek voor een nieuwe reservering. Sleep een balk naar een andere tafel of tijd om te verplaatsen.
      </p>
      <div className="overflow-x-auto rounded-xl bg-white ring-1 ring-stone-200">
        <div style={{ width: width + LABEL_W }} className="relative">
          {/* tijdas */}
          <div className="sticky top-0 z-20 flex border-b border-stone-200 bg-white">
            <div style={{ width: LABEL_W }} className="shrink-0" />
            {hours.map((m) => (
              <div key={m} style={{ width: 60 * PX_PER_MIN }} className="border-l border-stone-200 px-1 py-1 text-xs text-stone-500">
                {toHHMM(m)}
              </div>
            ))}
          </div>

          {unassigned.length > 0 && (
            <div className="border-b border-red-200 bg-red-50/50">
              <div className="px-2 py-1 text-xs font-semibold text-red-700">Zonder tafel, sleep naar een tafel</div>
              {unassigned.map((r) => (
                <div key={r.id} className="relative flex" style={{ height: ROW_H }}>
                  <div style={{ width: LABEL_W }} className="shrink-0" />
                  <div className="relative flex-1">
                    <Bar r={r} />
                  </div>
                </div>
              ))}
            </div>
          )}

          {areas.map((area) => {
            const list = tables.filter((t) => t.area_id === area.id);
            if (!list.length) return null;
            return (
              <div key={area.id}>
                <div className="sticky left-0 bg-stone-100 px-2 py-1 text-xs font-semibold text-stone-700">{area.name}</div>
                {list.map((t) => (
                  <div key={t.id} className="flex border-t border-stone-100" style={{ height: ROW_H }}>
                    <div
                      style={{ width: LABEL_W }}
                      className="sticky left-0 z-10 flex shrink-0 items-center gap-1 border-r border-stone-200 bg-white px-2 text-sm"
                    >
                      <span className="font-semibold">{t.name}</span>
                      <span className="text-xs text-stone-400">{t.seats_max}p</span>
                    </div>
                    <div
                      className="relative flex-1"
                      style={{
                        backgroundImage: `repeating-linear-gradient(to right, #f5f5f4 0, #f5f5f4 1px, transparent 1px, transparent ${15 * PX_PER_MIN}px)`,
                      }}
                      data-table-id={t.id}
                      onClick={(e) => clickRow(e, t.id)}
                    >
                      {(byTable.get(t.id) ?? []).map((r) => (
                        <Bar key={r.id} r={r} />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            );
          })}

          {noTableAreas.map((area) => {
            const list = visible.filter((r) => r.area_id === area.id);
            if (!list.length) return null;
            return (
              <div key={area.id}>
                <div className="sticky left-0 bg-stone-100 px-2 py-1 text-xs font-semibold text-stone-700">{area.name} (zonder tafels)</div>
                {list.map((r) => (
                  <div key={r.id} className="relative flex border-t border-stone-100" style={{ height: ROW_H }}>
                    <div style={{ width: LABEL_W }} className="shrink-0" />
                    <div className="relative flex-1">
                      <Bar r={r} />
                    </div>
                  </div>
                ))}
              </div>
            );
          })}

          {nowMin !== null && nowMin >= startMin && nowMin <= endMin && (
            <div
              className="pointer-events-none absolute bottom-0 top-0 z-30 w-0.5 bg-red-500"
              style={{ left: LABEL_W + (nowMin - startMin) * PX_PER_MIN }}
            />
          )}
        </div>
      </div>

      {open && (
        <ReservationDialog
          day={day}
          reservation={open.res ?? null}
          initialTime={open.time}
          initialTableId={open.tableId}
          dayReservations={reservations}
          onClose={() => setOpen(null)}
          onSaved={reload}
        />
      )}
    </div>
  );
}
