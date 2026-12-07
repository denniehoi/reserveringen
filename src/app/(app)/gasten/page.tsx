"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase, useSetup } from "@/lib/data";
import { formatDayLong, hhmm } from "@/lib/time";
import { BASE_PATH } from "@/lib/supabase/config";
import { STATUS_LABEL, type Status } from "@/lib/types";

interface GuestRow {
  id: string;
  first_name: string | null;
  last_name: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  notes: string | null;
  allergies: string | null;
  marketing_opt_in: boolean;
  created_at: string;
  reservations: { id: string; starts_at: string; status: Status; party_size: number; deleted_at: string | null }[];
}

export default function GuestsPage() {
  const { location } = useSetup();
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<GuestRow[]>([]);
  const [selected, setSelected] = useState<GuestRow | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!location) return;
    let query = supabase
      .from("guests")
      .select("*, reservations(id,starts_at,status,party_size,deleted_at)")
      .eq("location_id", location.id)
      .order("last_name")
      .limit(100);
    const term = q.trim().replace(/[,()%]/g, " ");
    if (term) {
      const like = `%${term}%`;
      query = query.or(`last_name.ilike.${like},first_name.ilike.${like},email.ilike.${like},phone.ilike.${like},company.ilike.${like}`);
    }
    const { data } = await query;
    setRows(((data ?? []) as GuestRow[]).map((g) => ({ ...g, reservations: g.reservations.filter((r) => !r.deleted_at) })));
    setLoading(false);
  }, [location, q]);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  const tz = location?.timezone;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_420px]">
      <div>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Zoek op naam, telefoon, e-mail of bedrijf" className="input mb-3 max-w-md" />
        <div className="overflow-hidden rounded-xl bg-white ring-1 ring-stone-200">
          <div className="grid grid-cols-[1fr_1fr_70px_70px] gap-2 bg-stone-100 px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-stone-500">
            <span>Gast</span>
            <span>Contact</span>
            <span className="text-right">Bezoeken</span>
            <span className="text-right">No-show</span>
          </div>
          {loading && <p className="px-4 py-3 text-sm text-stone-500">Laden...</p>}
          {!loading && rows.length === 0 && <p className="px-4 py-3 text-sm text-stone-500">Geen gasten gevonden.</p>}
          {rows.map((g) => {
            const visits = g.reservations.filter((r) => ["bevestigd", "aan_tafel", "vertrokken"].includes(r.status)).length;
            const noShows = g.reservations.filter((r) => r.status === "no_show").length;
            return (
              <button
                key={g.id}
                onClick={() => setSelected(g)}
                className={`grid w-full grid-cols-[1fr_1fr_70px_70px] gap-2 border-t border-stone-100 px-4 py-2 text-left text-sm hover:bg-stone-50 ${
                  selected?.id === g.id ? "bg-emerald-50" : ""
                }`}
              >
                <span className="min-w-0">
                  <span className="font-medium">{[g.first_name, g.last_name].filter(Boolean).join(" ")}</span>
                  {g.allergies && <span className="ml-2 rounded bg-red-50 px-1.5 text-xs text-red-700">allergie</span>}
                  {g.company && <span className="block truncate text-xs text-stone-500">{g.company}</span>}
                </span>
                <span className="min-w-0 truncate text-stone-600">{g.phone || g.email || "-"}</span>
                <span className="text-right">{visits}</span>
                <span className={`text-right ${noShows ? "font-semibold text-red-600" : "text-stone-400"}`}>{noShows}</span>
              </button>
            );
          })}
        </div>
        {rows.length === 100 && <p className="mt-2 text-xs text-stone-500">De eerste 100 gasten worden getoond. Zoek om verder te filteren.</p>}
      </div>

      {selected && (
        <GuestDetail
          key={selected.id}
          guest={selected}
          tz={tz}
          onSaved={(g) => {
            setRows((rs) => rs.map((r) => (r.id === g.id ? { ...r, ...g } : r)));
            setSelected({ ...selected, ...g });
          }}
        />
      )}
    </div>
  );
}

function GuestDetail({ guest, tz, onSaved }: { guest: GuestRow; tz?: string; onSaved: (g: Partial<GuestRow> & { id: string }) => void }) {
  const [f, setF] = useState({
    first_name: guest.first_name ?? "",
    last_name: guest.last_name,
    email: guest.email ?? "",
    phone: guest.phone ?? "",
    company: guest.company ?? "",
    allergies: guest.allergies ?? "",
    notes: guest.notes ?? "",
    marketing_opt_in: guest.marketing_opt_in,
  });
  const [msg, setMsg] = useState<string | null>(null);

  async function save() {
    setMsg(null);
    const patch = {
      first_name: f.first_name.trim() || null,
      last_name: f.last_name.trim() || guest.last_name,
      email: f.email.trim() || null,
      phone: f.phone.trim() || null,
      company: f.company.trim() || null,
      allergies: f.allergies.trim() || null,
      notes: f.notes.trim() || null,
      marketing_opt_in: f.marketing_opt_in,
    };
    const { error } = await supabase.from("guests").update(patch).eq("id", guest.id);
    if (error) return setMsg(error.message);
    onSaved({ id: guest.id, ...patch, last_name: patch.last_name });
    setMsg("Opgeslagen");
  }

  const history = [...guest.reservations].sort((a, b) => b.starts_at.localeCompare(a.starts_at));

  return (
    <aside className="h-fit rounded-xl bg-white p-4 ring-1 ring-stone-200 lg:sticky lg:top-20">
      <h2 className="mb-3 text-lg font-semibold">{[guest.first_name, guest.last_name].filter(Boolean).join(" ")}</h2>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Voornaam" value={f.first_name} onChange={(v) => setF({ ...f, first_name: v })} />
        <Field label="Achternaam" value={f.last_name} onChange={(v) => setF({ ...f, last_name: v })} />
        <Field label="Telefoon" value={f.phone} onChange={(v) => setF({ ...f, phone: v })} />
        <Field label="E-mail" value={f.email} onChange={(v) => setF({ ...f, email: v })} />
        <div className="col-span-2">
          <Field label="Bedrijf" value={f.company} onChange={(v) => setF({ ...f, company: v })} />
        </div>
        <div className="col-span-2">
          <Field label="Allergieën en dieetwensen" value={f.allergies} onChange={(v) => setF({ ...f, allergies: v })} />
        </div>
        <label className="col-span-2 block">
          <span className="mb-1 block text-xs font-medium text-stone-600">Vaste notitie over deze gast</span>
          <textarea className="input" rows={2} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
        </label>
        <label className="col-span-2 flex items-center gap-2 text-sm text-stone-600">
          <input type="checkbox" checked={f.marketing_opt_in} onChange={(e) => setF({ ...f, marketing_opt_in: e.target.checked })} />
          Wil de nieuwsbrief ontvangen
        </label>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <button onClick={save} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800">
          Opslaan
        </button>
        {msg && <span className="text-sm text-stone-500">{msg}</span>}
      </div>

      <h3 className="mb-1 mt-5 text-sm font-semibold text-stone-700">Reserveringen ({history.length})</h3>
      <ul className="divide-y divide-stone-100 text-sm">
        {history.map((r) => {
          const day = r.starts_at && tz ? new Date(r.starts_at).toLocaleDateString("sv-SE", { timeZone: tz }) : "";
          return (
            <li key={r.id} className="flex justify-between py-1.5">
              <a href={`${BASE_PATH}/dag?d=${day}`} className="hover:underline">
                {formatDayLong(day)} {hhmm(r.starts_at, tz)}
              </a>
              <span className="text-stone-500">
                {r.party_size}p · {STATUS_LABEL[r.status]}
              </span>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-stone-600">{label}</span>
      <input className="input" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}
