"use client";

import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useEmbedEscape } from "@/lib/public/embed";
import { longDate } from "@/lib/public/format";

interface Info {
  location: string;
  address: string | null;
  phone: string | null;
  slug: string;
  day: string;
  time: string;
  party: number;
  service: string | null;
  status: string;
  name: string;
  note: string | null;
  can_cancel: boolean;
}

const supabase = createClient();

export default function ManageReservation() {
  const { token } = useParams<{ token: string }>();
  const params = useSearchParams();
  const isNew = params.get("nieuw") === "1";
  const embed = params.get("embed") === "1";
  useEmbedEscape(embed);
  const [info, setInfo] = useState<Info | null | undefined>(undefined);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // In de pop-up: laat de website weten dat er net geboekt is
  useEffect(() => {
    if (embed && isNew && window.parent !== window) window.parent.postMessage({ type: "tafelwerk:geboekt" }, "*");
  }, [embed, isNew]);

  useEffect(() => {
    supabase.rpc("public_reservation", { p_token: token }).then(({ data }) => setInfo((data as Info | null) ?? null));
  }, [token]);

  async function cancel() {
    if (!confirm) return setConfirm(true);
    setBusy(true);
    const { data, error: err } = await supabase.rpc("public_cancel", { p_token: token });
    setBusy(false);
    if (err) return setError(err.message);
    setInfo(data as Info);
  }

  if (info === undefined) return <Wrap>Even laden...</Wrap>;
  if (info === null) return <Wrap>Deze reservering is niet gevonden.</Wrap>;
  const cancelled = info.status === "geannuleerd";

  return (
    <Wrap>
      <h1 className="text-2xl font-semibold tracking-tight text-emerald-900">{info.location}</h1>
      {isNew && !cancelled && (
        <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          Bedankt, je reservering staat vast. Je ontvangt een bevestiging per e-mail.
        </p>
      )}
      {cancelled && <p className="mt-3 rounded-lg bg-stone-100 px-3 py-2 text-sm">Deze reservering is geannuleerd.</p>}
      <dl className="mt-4 space-y-2 rounded-xl bg-white p-4 text-sm ring-1 ring-stone-200">
        <Row k="Naam" v={info.name} />
        <Row k="Datum" v={longDate(info.day)} />
        <Row k="Tijd" v={info.time} />
        <Row k="Personen" v={String(info.party)} />
        {info.service && <Row k="Arrangement" v={info.service} />}
        {info.note && <Row k="Opmerking" v={info.note} />}
        {info.address && <Row k="Adres" v={info.address} />}
      </dl>
      {info.can_cancel && (
        <button
          onClick={cancel}
          disabled={busy}
          className={`mt-4 w-full rounded-lg py-2.5 text-sm font-medium disabled:opacity-50 ${
            confirm ? "bg-red-700 text-white" : "bg-white text-red-700 ring-1 ring-red-200"
          }`}
        >
          {confirm ? "Ja, annuleer mijn reservering" : "Reservering annuleren"}
        </button>
      )}
      {!info.can_cancel && !cancelled && info.phone && (
        <p className="mt-4 text-sm text-stone-600">Wil je iets wijzigen? Bel ons op {info.phone}.</p>
      )}
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
      <a href={`/boek/${info.slug}${embed ? "?embed=1" : ""}`} className="mt-6 block text-center text-sm text-emerald-800 hover:underline">
        Nieuwe reservering maken
      </a>
    </Wrap>
  );
}

function Wrap({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto max-w-md px-4 py-8">{children}</main>;
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex gap-3">
      <dt className="w-28 shrink-0 text-stone-500">{k}</dt>
      <dd className="font-medium">{v}</dd>
    </div>
  );
}
