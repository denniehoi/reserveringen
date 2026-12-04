"use client";

import { useMemo, useRef, useState } from "react";
import { useDay } from "@/components/AppHeader";
import { ReservationDialog } from "@/components/ReservationDialog";
import { guestName, supabase, useDayReservations, useSetup } from "@/lib/data";
import { hhmm, isoWeekday, minutesOfDay, today } from "@/lib/time";
import type { DiningTable, Reservation } from "@/lib/types";

const W = 1200; // breedte van de plattegrond in eigen eenheden

function size(t: DiningTable) {
  if (t.seats_max >= 6) return { w: 120, h: 90 };
  if (t.seats_max >= 4) return { w: 96, h: 90 };
  return { w: 84, h: 80 };
}

function toHHMM(min: number) {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

export default function FloorPlanPage() {
  const day = useDay();
  const { location, areas, tables, openingHours } = useSetup();
  const { reservations, reload } = useDayReservations(day);
  const tz = location?.timezone;
  const [areaId, setAreaId] = useState<string | null>(null);
  const [edit, setEdit] = useState(false);
  const [moved, setMoved] = useState<Record<string, { x: number; y: number }>>({});
  const [open, setOpen] = useState<{ res?: Reservation; tableId?: string; time?: string } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string; sx: number; sy: number; ox: number; oy: number; scale: number } | null>(null);

  const areasWithTables = areas.filter((a) => tables.some((t) => t.area_id === a.id));
  const area = areasWithTables.find((a) => a.id === areaId) ?? areasWithTables[0];
  const list = tables.filter((t) => t.area_id === area?.id);

  // Tijdstip: nu (vandaag) of 12:00, te verschuiven met de schuifregelaar
  const oh = openingHours.filter((o) => o.weekday === isoWeekday(day));
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const minT = oh.length ? Math.min(...oh.map((o) => toMin(o.opens))) : 8 * 60;
  const maxT = oh.length ? Math.max(...oh.map((o) => toMin(o.closes))) + 120 : 22 * 60;
  const nowMin = day === today(tz) ? Math.floor(minutesOfDay(new Date().toISOString(), tz) / 15) * 15 : null;
  const [chosen, setChosen] = useState<number | null>(null);
  const t = chosen ?? Math.min(Math.max(nowMin ?? 12 * 60, minT), maxT);

  // Positie per tafel; tafels zonder positie onderaan in een rij
  const positions = useMemo(() => {
    const map: Record<string, { x: number; y: number }> = {};
    let nx = 20;
    let ny = 0;
    const maxY = Math.max(0, ...list.map((tb) => Number(tb.pos_y ?? 0)));
    for (const tb of list) {
      if (moved[tb.id]) map[tb.id] = moved[tb.id];
      else if (tb.pos_x != null && tb.pos_y != null) map[tb.id] = { x: Number(tb.pos_x), y: Number(tb.pos_y) };
      else {
        map[tb.id] = { x: nx, y: maxY + 140 + ny };
        nx += 120;
        if (nx > W - 100) {
          nx = 20;
          ny += 110;
        }
      }
    }
    return map;
  }, [list, moved]);
  const height = Math.max(400, ...Object.values(positions).map((p) => p.y + 120));

  // Welke reservering zit op welk moment aan welke tafel
  const at = useMemo(() => {
    const map = new Map<string, { r: Reservation; next: boolean }>();
    const active = reservations.filter((r) => !["geannuleerd", "no_show", "vertrokken"].includes(r.status));
    for (const r of active) {
      const s = minutesOfDay(r.starts_at, tz);
      const e = minutesOfDay(r.ends_at, tz);
      const now = s <= t && t < e;
      const soon = s > t && s - t <= 60;
      if (!now && !soon) continue;
      for (const rt of r.reservation_tables) {
        const cur = map.get(rt.table_id);
        if (!cur || (cur.next && now)) map.set(rt.table_id, { r, next: !now });
      }
    }
    return map;
  }, [reservations, t, tz]);

  function down(e: React.PointerEvent<HTMLDivElement>, tb: DiningTable) {
    if (!edit) return;
    const board = boardRef.current!.getBoundingClientRect();
    const p = positions[tb.id];
    drag.current = { id: tb.id, sx: e.clientX, sy: e.clientY, ox: p.x, oy: p.y, scale: W / board.width };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e: React.PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d) return;
    const x = Math.max(0, Math.min(W - 60, Math.round((d.ox + (e.clientX - d.sx) * d.scale) / 10) * 10));
    const y = Math.max(0, Math.round((d.oy + (e.clientY - d.sy) * d.scale) / 10) * 10);
    setMoved((m) => ({ ...m, [d.id]: { x, y } }));
  }
  function up() {
    drag.current = null;
  }

  async function savePositions() {
    setMsg(null);
    for (const [id, p] of Object.entries(moved)) {
      const { error } = await supabase.from("dining_tables").update({ pos_x: p.x, pos_y: p.y }).eq("id", id);
      if (error) return setMsg(error.message);
    }
    setMsg("Indeling opgeslagen.");
    setEdit(false);
  }

  function clickTable(tb: DiningTable) {
    if (edit) return;
    const occ = at.get(tb.id);
    if (occ) setOpen({ res: occ.r });
    else setOpen({ tableId: tb.id, time: toHHMM(t) });
  }

  if (!area) return <p className="text-stone-500">Nog geen tafels ingesteld.</p>;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        {areasWithTables.length > 1 &&
          areasWithTables.map((a) => (
            <button
              key={a.id}
              onClick={() => setAreaId(a.id)}
              className={`rounded-md px-3 py-1.5 text-sm ${a.id === area.id ? "bg-emerald-700 text-white" : "bg-white ring-1 ring-stone-200"}`}
            >
              {a.name}
            </button>
          ))}
        {!edit && (
          <label className="flex flex-1 items-center gap-3 text-sm">
            <span className="w-12 font-semibold">{toHHMM(t)}</span>
            <input type="range" min={minT} max={maxT} step={15} value={t} onChange={(e) => setChosen(Number(e.target.value))} className="max-w-md flex-1 accent-emerald-700" />
            {nowMin !== null && chosen !== null && (
              <button onClick={() => setChosen(null)} className="text-emerald-800 hover:underline">
                Nu
              </button>
            )}
          </label>
        )}
        <div className="ml-auto flex gap-2">
          {edit ? (
            <>
              <button onClick={() => { setMoved({}); setEdit(false); }} className="rounded-lg px-3 py-1.5 text-sm text-stone-600 hover:bg-stone-100">
                Annuleren
              </button>
              <button onClick={savePositions} className="rounded-lg bg-emerald-700 px-3 py-1.5 text-sm font-medium text-white">
                Indeling opslaan
              </button>
            </>
          ) : (
            <button onClick={() => setEdit(true)} className="rounded-lg px-3 py-1.5 text-sm text-stone-600 ring-1 ring-stone-200 hover:bg-white">
              Tafels verschuiven
            </button>
          )}
        </div>
      </div>
      {msg && <p className="mb-2 text-sm text-stone-600">{msg}</p>}
      {edit && <p className="mb-2 text-sm text-stone-500">Sleep de tafels naar hun plek en klik daarna op &ldquo;Indeling opslaan&rdquo;.</p>}

      <div className="mb-2 flex flex-wrap gap-4 text-xs text-stone-600">
        <Legend className="bg-white ring-1 ring-stone-300" label="Vrij" />
        <Legend className="bg-amber-100 ring-1 ring-amber-300" label="Komt binnen het uur" />
        <Legend className="bg-sky-100 ring-1 ring-sky-300" label="Gereserveerd" />
        <Legend className="bg-emerald-600" label="Aan tafel" />
      </div>

      <div ref={boardRef} className="relative w-full overflow-hidden rounded-xl bg-white ring-1 ring-stone-200" style={{ aspectRatio: `${W} / ${height}` }}>
        {list.map((tb) => {
          const p = positions[tb.id];
          const s = size(tb);
          const occ = at.get(tb.id);
          const seated = occ && !occ.next && occ.r.status === "aan_tafel";
          const cls = edit
            ? "bg-stone-50 border-2 border-dashed border-stone-400 cursor-move"
            : seated
              ? "bg-emerald-600 text-white"
              : occ && !occ.next
                ? "bg-sky-100 ring-1 ring-sky-300"
                : occ
                  ? "bg-amber-100 ring-1 ring-amber-300"
                  : "bg-white ring-1 ring-stone-300 hover:ring-emerald-600";
          return (
            <div
              key={tb.id}
              onPointerDown={(e) => down(e, tb)}
              onPointerMove={move}
              onPointerUp={up}
              onClick={() => clickTable(tb)}
              className={`absolute flex touch-none select-none flex-col items-center justify-center overflow-hidden rounded-lg p-1 text-center shadow-sm ${cls}`}
              style={{ left: `${(p.x / W) * 100}%`, top: `${(p.y / height) * 100}%`, width: `${(s.w / W) * 100}%`, height: `${(s.h / height) * 100}%` }}
            >
              <span className="text-sm font-bold leading-none">{tb.name}</span>
              {occ && !edit ? (
                <>
                  <span className="mt-0.5 w-full truncate text-[11px] leading-tight">{guestName(occ.r)}</span>
                  <span className="text-[10px] leading-tight opacity-80">
                    {occ.r.party_size}p · {hhmm(occ.r.starts_at, tz)}
                  </span>
                </>
              ) : (
                <span className="text-[10px] opacity-60">{tb.seats_max}p</span>
              )}
            </div>
          );
        })}
      </div>

      {open && (
        <ReservationDialog
          day={day}
          reservation={open.res ?? null}
          initialTableId={open.tableId}
          initialTime={open.time}
          dayReservations={reservations}
          onClose={() => setOpen(null)}
          onSaved={reload}
        />
      )}
    </div>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={`inline-block h-3 w-3 rounded ${className}`} />
      {label}
    </span>
  );
}

