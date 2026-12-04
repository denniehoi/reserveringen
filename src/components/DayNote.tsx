"use client";

import { useEffect, useState } from "react";
import { supabase, useSetup } from "@/lib/data";

/** Notitie voor de hele dag, zichtbaar voor iedereen (bijv. "keuken dicht om 15:00"). */
export function DayNote({ day }: { day: string }) {
  const { location, employee } = useSetup();
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState("");
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const key = `${location?.id}|${day}`;

  useEffect(() => {
    if (!location) return;
    let cancelled = false;
    const load = () =>
      supabase
        .from("day_notes")
        .select("note")
        .eq("location_id", location.id)
        .eq("day", day)
        .maybeSingle()
        .then(({ data }) => {
          if (cancelled) return;
          const n = (data?.note as string | undefined) ?? "";
          setNote(n);
          setSaved(n);
          setLoadedFor(`${location.id}|${day}`);
        });
    load();
    const ch = supabase
      .channel(`note-${location.id}-${day}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "day_notes", filter: `location_id=eq.${location.id}` }, () => load())
      .subscribe();
    return () => {
      cancelled = true;
      supabase.removeChannel(ch);
    };
  }, [location, day]);

  async function save() {
    if (!location || note === saved) return;
    const { error } = await supabase
      .from("day_notes")
      .upsert({ location_id: location.id, day, note, updated_by: employee || null, updated_at: new Date().toISOString() });
    if (!error) setSaved(note);
  }

  if (loadedFor !== key) return null;
  return (
    <div className="mb-4 rounded-xl bg-amber-50 px-4 py-2 ring-1 ring-amber-200">
      <label className="block text-xs font-semibold uppercase tracking-wide text-amber-800">Dagnotitie</label>
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        onBlur={save}
        rows={note ? Math.min(4, note.split("\n").length) : 1}
        placeholder="Bijvoorbeeld: groep van 20 om 13:00 in de serre, keuken dicht om 15:00"
        className="mt-1 w-full resize-y bg-transparent text-sm outline-none placeholder:text-amber-700/50"
      />
      {note !== saved && <div className="text-xs text-amber-700">Wordt opgeslagen zodra je ergens anders klikt.</div>}
    </div>
  );
}
