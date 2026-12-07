"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { LOGIN_URL } from "@/lib/supabase/config";

// Laat de pagina pas zien als er iemand is ingelogd; anders naar het inloggen in het kassabeheer.
export function LoginGuard({ children }: { children: React.ReactNode }) {
  const [ok, setOk] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) setOk(true);
      else window.location.replace(LOGIN_URL);
    });
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || !session) window.location.replace(LOGIN_URL);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  if (!ok) return <main className="p-8 text-sm text-stone-500">Even laden...</main>;
  return <>{children}</>;
}
