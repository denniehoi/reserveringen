"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase, useSetup } from "@/lib/data";
import type { Prefill } from "@/components/ReservationDialog";

interface Entry {
  id: string;
  day: string;
  time_from: string | null;
  time_to: string | null;
  party_size: number;
  name: string;
  phone: string | null;
  email: string | null;
  note: string | null;
  service_id: string | null;
  status: "wachtend" | "geplaatst" | "vervallen";
  source: string;
  created_at: string;
}

/** Wachtlijst van één dag. "Plaatsen" opent een nieuwe reservering met de gegevens alvast ingevuld. */
export function Waitlist({ day, onPlace }: { day: string; onPlace: (p: Prefill, done: () => void) => void }) {
  const { location, services, employee } = useSetup();
  const [list, setList] = useState<Entry[]>([]);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: "", phone: "", party: 2, from: "", to: "", note: "" });
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!location) return;
    const { data } = await supabase
      .from("waitlist")
      .select("*")
      .eq("location_id", location.id)
      .eq("day", day)
      .order("created_at");
    setList((data ?? []) as Entry[]);
  }, [location, day]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    if (!location) return;
    const ch = supabase
      .channel(`wait-${location.id}-${day}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "waitlist", filter: `location_id=eq.${location.id}` }, () => load())
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [load, location, day]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!location) return;
    setError(null);
    const { error: err } = await supabase.from("waitlist").insert({
      location_id: location.id,
      day,
      name: form.name.trim(),
      phone: form.phone.trim() || null,
      party_size: form.party,
      time_from: form.from || null,
      time_to: form.to || null,
      note: form.note.trim() || null,
      created_by: employee || null,
    });
    if (err) return setError(err.message);
    setForm({ name: "", phone: "", party: 2, from: "", to: "", note: "" });
    setAdding(false);
    load();
  }

  async function setStatus(id: string, status: Entry["status"]) {
    await supabase.from("waitlist").update({ status }).eq("id", id);
    load();
  }

  const waiting = list.filter((w) => w.status === "wachtend");
  const other = list.filter((w) => w.status !== "wachtend");
  const svcName = (id: string | null) => services.find((s) => s.id === id)?.name;

  return (
    <section className="mt-6">
      <div className="mb-2 flex items-center gap-3">
        <h2 className="text-sm font-semibold text-stone-700">Wachtlijst {waiting.length > 0 && `(${waiting.length})`}</h2>
        <button onClick={() => setAdding(!adding)} className="rounded-md px-2 py-1 text-sm text-emerald-800 hover:bg-emerald-50">
          {adding ? "Sluiten" : "+ Toevoegen"}
        </button>
      </div>

      {adding && (
        <form onSubmit={add} className="mb-3 grid gap-2 rounded-xl bg-white p-3 ring-1 ring-stone-200 sm:grid-cols-6">
          <input required placeholder="Naam" className="input sm:col-span-2" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <input placeholder="Telefoon" type="tel" className="input sm:col-span-2" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <input type="number" min={1} className="input" value={form.party} onChange={(e) => setForm({ ...form, party: Number(e.target.value) })} aria-label="Personen" />
          <div className="flex gap-1">
            <input type="time" className="input" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} aria-label="Vanaf" />
          </div>
          <input placeholder="Notitie (bijv. liefst rond 12:30)" className="input sm:col-span-5" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          <button className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-800">Op wachtlijst</button>
          {error && <p className="text-sm text-red-700 sm:col-span-6">{error}</p>}
        </form>
      )}

      {list.length === 0 ? (
        <p className="text-sm text-stone-400">Niemand op de wachtlijst.</p>
      ) : (
        <div className="overflow-hidden rounded-xl bg-white ring-1 ring-stone-200">
          {[...waiting, ...other].map((w) => (
            <div key={w.id} className={`flex flex-wrap items-center gap-3 border-t border-stone-100 px-4 py-2 first:border-t-0 ${w.status !== "wachtend" ? "opacity-50" : ""}`}>
              <span className="w-8 text-center text-lg font-semibold">{w.party_size}</span>
              <div className="min-w-0 flex-1">
                <div className="font-medium">
                  {w.name}
                  {w.source === "online" && <span className="ml-2 rounded bg-sky-50 px-1.5 text-xs text-sky-700">Online</span>}
                </div>
                <div className="text-xs text-stone-500">
                  {[w.phone, w.email, w.time_from && `vanaf ${w.time_from.slice(0, 5)}`, svcName(w.service_id), w.note].filter(Boolean).join(" · ")}
                </div>
              </div>
              {w.status === "wachtend" ? (
                <>
                  <button
                    onClick={() =>
                      onPlace(
                        {
                          party: w.party_size,
                          lastName: w.name,
                          phone: w.phone ?? undefined,
                          email: w.email ?? undefined,
                          guestNote: w.note ?? undefined,
                          serviceId: w.service_id ?? undefined,
                          time: w.time_from?.slice(0, 5),
                        },
                        () => setStatus(w.id, "geplaatst"),
                      )
                    }
                    className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                  >
                    Plaatsen
                  </button>
                  <button onClick={() => setStatus(w.id, "vervallen")} className="rounded-lg px-2 py-1.5 text-xs text-stone-500 hover:bg-stone-100">
                    Vervallen
                  </button>
                </>
              ) : (
                <button onClick={() => setStatus(w.id, "wachtend")} className="text-xs text-stone-500 hover:underline">
                  {w.status === "geplaatst" ? "Geplaatst" : "Vervallen"} · terugzetten
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
