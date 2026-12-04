"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Mode = "login" | "signup" | "reset";

export default function LoginPage() {
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setInfo(null);
    const supabase = createClient();
    const redirect = `${window.location.origin}/dag`;

    if (mode === "login") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      setBusy(false);
      if (error) return setError("Inloggen mislukt. Controleer je e-mailadres en wachtwoord.");
      window.location.assign(redirect);
    } else if (mode === "signup") {
      if (password.length < 8) {
        setBusy(false);
        return setError("Kies een wachtwoord van minstens 8 tekens.");
      }
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=/dag` },
      });
      setBusy(false);
      if (error) return setError(error.message);
      if (data.session) return window.location.assign(redirect);
      setInfo("Bijna klaar. Klik op de bevestigingslink in je e-mail en log daarna in.");
    } else {
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/auth/callback?next=/wachtwoord` });
      setBusy(false);
      if (error) return setError(error.message);
      setInfo("Als dit adres bekend is, ontvang je een e-mail om een nieuw wachtwoord te kiezen.");
    }
  }

  const title = { login: "Inloggen", signup: "Account aanmaken", reset: "Wachtwoord vergeten" }[mode];

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-sm ring-1 ring-stone-200">
        <div className="mb-6">
          <div className="text-2xl font-semibold tracking-tight text-emerald-800">Tafelwerk</div>
          <p className="text-sm text-stone-500">{title}</p>
        </div>
        <label className="mb-3 block">
          <span className="mb-1 block text-xs font-medium text-stone-600">E-mailadres</span>
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="input" autoComplete="username" />
        </label>
        {mode !== "reset" && (
          <label className="mb-4 block">
            <span className="mb-1 block text-xs font-medium text-stone-600">Wachtwoord</span>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="input"
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
            />
          </label>
        )}
        <button disabled={busy} className="w-full rounded-lg bg-emerald-700 py-2 font-medium text-white hover:bg-emerald-800 disabled:opacity-50">
          {busy ? "Bezig..." : title}
        </button>
        {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
        {info && <p className="mt-3 text-sm text-emerald-800">{info}</p>}

        <div className="mt-5 flex flex-wrap justify-between gap-2 text-sm">
          {mode !== "login" && (
            <button type="button" onClick={() => setMode("login")} className="text-stone-600 hover:underline">
              Terug naar inloggen
            </button>
          )}
          {mode === "login" && (
            <>
              <button type="button" onClick={() => setMode("signup")} className="text-stone-600 hover:underline">
                Eerste keer? Account aanmaken
              </button>
              <button type="button" onClick={() => setMode("reset")} className="text-stone-600 hover:underline">
                Wachtwoord vergeten
              </button>
            </>
          )}
        </div>
        {mode === "signup" && (
          <p className="mt-3 text-xs text-stone-500">Alleen e-mailadressen die door de beheerder zijn toegevoegd krijgen toegang tot een zaak.</p>
        )}
      </form>
    </main>
  );
}
