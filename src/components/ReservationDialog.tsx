"use client";

import { useMemo, useState } from "react";
import { friendlyError, supabase, useSetup } from "@/lib/data";
import { hhmm, isoWeekday, localToDate, minutesOfDay, slots } from "@/lib/time";
import { SOURCE_LABEL, STATUS_LABEL, type Reservation, type Source, type Status } from "@/lib/types";

export interface Prefill {
  party?: number;
  lastName?: string;
  firstName?: string;
  phone?: string;
  email?: string;
  guestNote?: string;
  serviceId?: string;
  time?: string;
}

interface Props {
  day: string;
  reservation?: Reservation | null;
  dayReservations: Reservation[];
  initialTime?: string;
  initialTableId?: string;
  prefill?: Prefill;
  onClose: () => void;
  onSaved: () => void;
}

export function ReservationDialog({
  day,
  reservation,
  dayReservations,
  initialTime,
  initialTableId,
  prefill,
  onClose,
  onSaved,
}: Props) {
  const { location, areas, tables, services, openingHours, employee, setEmployee, employees } = useSetup();
  const tz = location?.timezone ?? "Europe/Amsterdam";
  const editing = !!reservation;

  const defaultArea = areas.find((a) => a.online) ?? areas[0];
  const [date, setDate] = useState(day);
  const [time, setTime] = useState(reservation ? hhmm(reservation.starts_at, tz) : prefill?.time ?? initialTime ?? "12:00");
  const [party, setParty] = useState(reservation?.party_size ?? prefill?.party ?? 2);
  const [areaId, setAreaId] = useState(reservation?.area_id ?? defaultArea?.id ?? "");
  const [serviceId, setServiceId] = useState(reservation?.service_id ?? prefill?.serviceId ?? "");
  const [lastName, setLastName] = useState(reservation?.guest?.last_name ?? prefill?.lastName ?? "");
  const [firstName, setFirstName] = useState(reservation?.guest?.first_name ?? prefill?.firstName ?? "");
  const [phone, setPhone] = useState(reservation?.guest?.phone ?? prefill?.phone ?? "");
  const [email, setEmail] = useState(reservation?.guest?.email ?? prefill?.email ?? "");
  const [guestNote, setGuestNote] = useState(reservation?.guest_note ?? prefill?.guestNote ?? "");
  const [internalNote, setInternalNote] = useState(reservation?.internal_note ?? "");
  const [source, setSource] = useState<Source>(reservation?.source ?? "telefoon");
  const [status, setStatus] = useState<Status>(reservation?.status ?? "bevestigd");
  const [tableIds, setTableIds] = useState<string[]>(
    reservation?.reservation_tables.map((t) => t.table_id) ?? (initialTableId ? [initialTableId] : []),
  );
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const area = areas.find((a) => a.id === areaId);
  const duration = reservation
    ? Math.round((new Date(reservation.ends_at).getTime() - new Date(reservation.starts_at).getTime()) / 60000)
    : area?.default_duration_minutes ?? 120;

  const timeOptions = useMemo(() => {
    const oh = openingHours.filter((o) => o.weekday === isoWeekday(date));
    const list = oh.flatMap((o) => slots(o.opens.slice(0, 5), o.closes.slice(0, 5), location?.slot_minutes ?? 15));
    if (!list.includes(time)) list.push(time);
    return Array.from(new Set(list)).sort();
  }, [openingHours, date, time, location]);

  const serviceOptions = services.filter(
    (s) =>
      (s.active || s.id === serviceId) &&
      s.weekdays.includes(isoWeekday(date)) &&
      time >= s.time_from.slice(0, 5) &&
      time <= s.time_to.slice(0, 5),
  );

  // Welke tafels zijn vrij in het gekozen tijdvak (op basis van de dag in beeld)?
  const busyTables = useMemo(() => {
    if (date !== day) return new Set<string>();
    const start = minutesOfDay(localToDate(date, time, tz).toISOString(), tz);
    const end = start + duration;
    const set = new Set<string>();
    for (const r of dayReservations) {
      if (r.id === reservation?.id) continue;
      if (["geannuleerd", "no_show", "vertrokken"].includes(r.status)) continue;
      const rs = minutesOfDay(r.starts_at, tz);
      const re = rs + (new Date(r.ends_at).getTime() - new Date(r.starts_at).getTime()) / 60000 + 15;
      if (rs < end + 15 && re > start) r.reservation_tables.forEach((t) => set.add(t.table_id));
    }
    return set;
  }, [date, day, time, duration, dayReservations, reservation, tz]);

  const areaTables = tables.filter((t) => t.area_id === areaId);

  function toggleTable(id: string) {
    setTableIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  }

  async function remove() {
    setError(null);
    if (!employee.trim()) return setError("Vul je naam in bij 'Medewerker'.");
    if (!confirmDelete) return setConfirmDelete(true);
    setBusy(true);
    const { error: err } = await supabase
      .from("reservations")
      .update({ deleted_at: new Date().toISOString(), created_by_employee: employee.trim() })
      .eq("id", reservation!.id);
    setBusy(false);
    if (err) return setError(friendlyError(err.message));
    onSaved();
    onClose();
  }

  async function save() {
    setError(null);
    if (!employee.trim()) return setError("Vul je naam in bij 'Medewerker'.");
    if (!lastName.trim() && source !== "walk_in") return setError("Vul een achternaam in.");
    if (party < 1) return setError("Aantal personen klopt niet.");
    setBusy(true);
    try {
      if (!editing) {
        const { error: err } = await supabase.rpc("create_reservation", {
          p_location: location!.id,
          p_area: areaId,
          p_day: date,
          p_time: time,
          p_party: party,
          p_last_name: lastName.trim() || "Walk-in",
          p_first_name: firstName.trim() || null,
          p_email: email.trim() || null,
          p_phone: phone.trim() || null,
          p_service: serviceId || null,
          p_guest_note: guestNote,
          p_internal_note: internalNote,
          p_source: source,
          p_tables: tableIds.length ? tableIds : null,
          p_employee: employee.trim(),
          p_status: source === "walk_in" ? "aan_tafel" : "bevestigd",
        });
        if (err) throw err;
      } else {
        const r = reservation!;
        const newStart = localToDate(date, time, tz);
        const timeChanged = newStart.getTime() !== new Date(r.starts_at).getTime();
        const oldTables = r.reservation_tables.map((t) => t.table_id).sort().join(",");
        const tablesChanged = [...tableIds].sort().join(",") !== oldTables;

        const { error: e1 } = await supabase
          .from("reservations")
          .update({
            party_size: party,
            service_id: serviceId || null,
            guest_note: guestNote || null,
            internal_note: internalNote || null,
            source,
            status,
            created_by_employee: employee.trim(),
          })
          .eq("id", r.id);
        if (e1) throw e1;

        if (r.guest) {
          const { error: e2 } = await supabase
            .from("guests")
            .update({
              first_name: firstName.trim() || null,
              last_name: lastName.trim() || r.guest.last_name,
              phone: phone.trim() || null,
              email: email.trim() || null,
            })
            .eq("id", r.guest.id);
          if (e2) throw e2;
        }

        if (timeChanged || tablesChanged) {
          const { error: e3 } = await supabase.rpc("move_reservation", {
            p_res: r.id,
            p_tables: tablesChanged ? tableIds : null,
            p_starts: timeChanged ? newStart.toISOString() : null,
            p_employee: employee.trim(),
          });
          if (e3) throw e3;
        }
      }
      onSaved();
      onClose();
    } catch (e) {
      setError(friendlyError((e as { message?: string }).message ?? String(e)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{editing ? "Reservering bewerken" : "Nieuwe reservering"}</h2>
          <button onClick={onClose} className="rounded-lg px-3 py-1 text-stone-500 hover:bg-stone-100" aria-label="Sluiten">
            ✕
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field label="Datum">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input" />
          </Field>
          <Field label="Tijd">
            <select value={time} onChange={(e) => setTime(e.target.value)} className="input">
              {timeOptions.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </Field>
          <Field label="Personen">
            <input
              type="number"
              min={1}
              value={party}
              onChange={(e) => setParty(Number(e.target.value))}
              className="input"
            />
          </Field>
          <Field label="Zaal">
            <select value={areaId} onChange={(e) => setAreaId(e.target.value)} className="input" disabled={editing}>
              {areas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3">
          <Field label="Service">
            <select value={serviceId} onChange={(e) => setServiceId(e.target.value)} className="input">
              <option value="">Geen</option>
              {serviceOptions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Bron">
            <select value={source} onChange={(e) => setSource(e.target.value as Source)} className="input">
              {(Object.keys(SOURCE_LABEL) as Source[]).map((s) => (
                <option key={s} value={s}>
                  {SOURCE_LABEL[s]}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3">
          <Field label="Achternaam">
            <input value={lastName} onChange={(e) => setLastName(e.target.value)} className="input" />
          </Field>
          <Field label="Voornaam">
            <input value={firstName} onChange={(e) => setFirstName(e.target.value)} className="input" />
          </Field>
          <Field label="Telefoon">
            <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="input" />
          </Field>
          <Field label="E-mail">
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="input" />
          </Field>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="Opmerking van de gast">
            <textarea rows={2} value={guestNote} onChange={(e) => setGuestNote(e.target.value)} className="input" />
          </Field>
          <Field label="Interne notitie">
            <textarea rows={2} value={internalNote} onChange={(e) => setInternalNote(e.target.value)} className="input" />
          </Field>
        </div>

        <div className="mt-4">
          <div className="mb-1 flex items-center justify-between">
            <span className="text-sm font-medium text-stone-700">Tafel</span>
            <span className="text-xs text-stone-500">
              {tableIds.length ? `${tableIds.length} gekozen` : "Niets gekozen: het systeem kiest zelf"}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {areaTables.map((t) => {
              const chosen = tableIds.includes(t.id);
              const taken = busyTables.has(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => toggleTable(t.id)}
                  className={`min-w-14 rounded-lg border px-2 py-1.5 text-sm ${
                    chosen
                      ? "border-emerald-700 bg-emerald-700 text-white"
                      : taken
                        ? "border-stone-200 bg-stone-100 text-stone-400 line-through"
                        : "border-stone-300 bg-white hover:border-emerald-600"
                  }`}
                  title={taken ? "Bezet in dit tijdvak" : `${t.seats_max} stoelen`}
                >
                  {t.name}
                  <span className="ml-1 text-xs opacity-70">({t.seats_max})</span>
                </button>
              );
            })}
          </div>
        </div>

        {editing && (
          <div className="mt-4">
            <span className="mb-1 block text-sm font-medium text-stone-700">Status</span>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(STATUS_LABEL) as Status[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatus(s)}
                  className={`rounded-lg border px-3 py-1.5 text-sm ${
                    status === s ? "border-stone-800 bg-stone-800 text-white" : "border-stone-300 hover:bg-stone-50"
                  }`}
                >
                  {STATUS_LABEL[s]}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="mt-5 flex flex-col gap-3 border-t border-stone-200 pt-4 sm:flex-row sm:items-end">
          <Field label="Medewerker">
            <input
              list="medewerkers"
              value={employee}
              onChange={(e) => setEmployee(e.target.value)}
              className="input"
              placeholder="Je naam"
            />
            <datalist id="medewerkers">
              {employees.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          </Field>
          <div className="flex-1" />
          {editing && (
            <button
              onClick={remove}
              disabled={busy}
              className={`rounded-lg px-4 py-2 disabled:opacity-50 ${confirmDelete ? "bg-red-700 font-medium text-white hover:bg-red-800" : "text-red-700 hover:bg-red-50"}`}
            >
              {confirmDelete ? "Zeker weten? Verwijder" : "Verwijderen"}
            </button>
          )}
          <button onClick={onClose} className="rounded-lg px-4 py-2 text-stone-600 hover:bg-stone-100">
            Annuleren
          </button>
          <button
            onClick={save}
            disabled={busy}
            className="rounded-lg bg-emerald-700 px-5 py-2 font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            {busy ? "Opslaan..." : "Opslaan"}
          </button>
        </div>
        {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-stone-600">{label}</span>
      {children}
    </label>
  );
}
