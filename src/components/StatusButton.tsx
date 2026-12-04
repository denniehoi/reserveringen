"use client";

import { useState } from "react";
import { supabase, useSetup } from "@/lib/data";
import { STATUS_LABEL, type Reservation, type Status } from "@/lib/types";

const NEXT: Partial<Record<Status, Status>> = {
  aanvraag: "bevestigd",
  bevestigd: "aan_tafel",
  aan_tafel: "vertrokken",
};

const STYLE: Record<Status, string> = {
  aanvraag: "border-amber-400 text-amber-700",
  bevestigd: "border-stone-300 text-stone-700",
  aan_tafel: "border-emerald-700 bg-emerald-700 text-white",
  vertrokken: "border-stone-200 bg-stone-100 text-stone-500",
  no_show: "border-red-300 bg-red-50 text-red-700",
  geannuleerd: "border-stone-200 bg-stone-100 text-stone-400 line-through",
};

/** Eén tik zet de reservering een stap verder: verwacht, aan tafel, vertrokken. */
export function StatusButton({ reservation, onChanged }: { reservation: Reservation; onChanged: () => void }) {
  const { employee } = useSetup();
  const [busy, setBusy] = useState(false);
  const next = NEXT[reservation.status];

  async function advance(e: React.MouseEvent) {
    e.stopPropagation();
    if (!next) return;
    setBusy(true);
    await supabase
      .from("reservations")
      .update({ status: next, created_by_employee: employee || reservation.created_by_employee })
      .eq("id", reservation.id);
    setBusy(false);
    onChanged();
  }

  return (
    <button
      onClick={advance}
      disabled={busy || !next}
      title={next ? `Zet op: ${STATUS_LABEL[next]}` : undefined}
      className={`w-28 shrink-0 rounded-lg border px-2 py-1.5 text-xs font-semibold uppercase tracking-wide ${STYLE[reservation.status]} disabled:cursor-default`}
    >
      {STATUS_LABEL[reservation.status]}
    </button>
  );
}
