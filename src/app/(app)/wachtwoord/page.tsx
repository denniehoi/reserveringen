"use client";

import { useState } from "react";
import { supabase } from "@/lib/data";

export default function NewPasswordPage() {
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) return setMsg("Kies een wachtwoord van minstens 8 tekens.");
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    setMsg(error ? error.message : "Je nieuwe wachtwoord is opgeslagen.");
  }

  return (
    <form onSubmit={submit} className="mx-auto mt-10 max-w-sm rounded-2xl bg-white p-6 ring-1 ring-stone-200">
      <h1 className="mb-4 text-lg font-semibold">Nieuw wachtwoord kiezen</h1>
      <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="input" autoComplete="new-password" />
      <button disabled={busy} className="mt-4 w-full rounded-lg bg-emerald-700 py-2 font-medium text-white disabled:opacity-50">
        Opslaan
      </button>
      {msg && <p className="mt-3 text-sm text-stone-700">{msg}</p>}
    </form>
  );
}
