"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { supabase, useSetup } from "@/lib/data";
import { addDays, formatDayLong, today } from "@/lib/time";
import { BASE_PATH, LOGIN_URL } from "@/lib/supabase/config";
import { useSyncExternalStore } from "react";

// In het kassabeheer staat deze pagina in een tabblad (iframe); dan zijn naam en uitloggen al zichtbaar.
function isIngebed(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}
function useIngebed(): boolean {
  return useSyncExternalStore(() => () => {}, isIngebed, () => false);
}

export function useDay(): string {
  const params = useSearchParams();
  return params.get("d") ?? today();
}

export function AppHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const day = useDay();
  const { locations, location, setLocationId } = useSetup();
  const ingebed = useIngebed();

  const go = (d: string) => router.push(`${pathname}?d=${d}`);
  const nav = [
    { href: "/dag", label: "Dagoverzicht" },
    { href: "/tijdlijn", label: "Tijdlijn" },
    { href: "/plattegrond", label: "Plattegrond" },
    { href: "/gasten", label: "Gasten" },
    { href: "/rapport", label: "Rapportage" },
  ];

  async function logout() {
    await supabase.auth.signOut();
    window.location.href = LOGIN_URL;
  }

  return (
    <header className="sticky top-0 z-40 border-b border-stone-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2">
        <div className="flex items-center gap-2">
          {!ingebed && <a href={LOGIN_URL} className="text-sm text-stone-500 hover:underline">← Kassabeheer</a>}
          <span className="text-lg font-semibold tracking-tight text-emerald-800">Reserveringen</span>
          {locations.length > 1 ? (
            <select
              value={location?.id ?? ""}
              onChange={(e) => setLocationId(e.target.value)}
              className="rounded-md border border-stone-200 bg-white px-2 py-1 text-sm"
            >
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          ) : (
            <span className="text-sm text-stone-500">{location?.name}</span>
          )}
        </div>

        <nav className="flex gap-1">
          {nav.map((n) => (
            <Link
              key={n.href}
              href={`${n.href}?d=${day}`}
              className={`rounded-md px-3 py-1.5 text-sm ${
                pathname.startsWith(n.href) ? "bg-emerald-50 font-medium text-emerald-800" : "text-stone-600 hover:bg-stone-100"
              }`}
            >
              {n.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-1">
          <button onClick={() => go(addDays(day, -1))} className="rounded-md px-2 py-1 hover:bg-stone-100" aria-label="Vorige dag">
            ‹
          </button>
          <button onClick={() => go(today())} className="rounded-md px-2 py-1 text-sm hover:bg-stone-100">
            Vandaag
          </button>
          <span className="min-w-48 text-center text-sm font-medium">{formatDayLong(day)}</span>
          <button onClick={() => go(addDays(day, 1))} className="rounded-md px-2 py-1 hover:bg-stone-100" aria-label="Volgende dag">
            ›
          </button>
          <input
            type="date"
            value={day}
            onChange={(e) => e.target.value && go(e.target.value)}
            className="ml-1 rounded-md border border-stone-200 px-2 py-1 text-sm"
          />
          {location && (
            <a
              href={`${BASE_PATH}/boek/${location.slug}`}
              target="_blank"
              rel="noreferrer"
              className="ml-2 rounded-md px-2 py-1 text-sm text-emerald-800 hover:bg-emerald-50"
            >
              Boekingspagina
            </a>
          )}
          {!ingebed && (
            <button onClick={logout} className="ml-2 rounded-md px-2 py-1 text-sm text-stone-500 hover:bg-stone-100">
              Uitloggen
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
