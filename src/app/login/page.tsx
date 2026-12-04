"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await createClient().auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) return setError("Inloggen mislukt. Controleer je e-mailadres en wachtwoord.");
    window.location.href = "/dag";
  }

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-sm ring-1 ring-stone-200">
        <div className="mb-6">
          <div className="text-2xl font-semibold tracking-tight">Tafelwerk</div>
          <p className="text-sm text-stone-500">Log in om de reserveringen te bekijken.</p>
        </div>
        <label className="mb-3 block">
          <span className="mb-1 block text-xs font-medium text-stone-600">E-mailadres</span>
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="input" autoComplete="username" />
        </label>
        <label className="mb-4 block">
          <span className="mb-1 block text-xs font-medium text-stone-600">Wachtwoord</span>
          <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} className="input" autoComplete="current-password" />
        </label>
        <button disabled={busy} className="w-full rounded-lg bg-emerald-700 py-2 font-medium text-white hover:bg-emerald-800 disabled:opacity-50">
          {busy ? "Bezig..." : "Inloggen"}
        </button>
        {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
      </form>
    </main>
  );
}
