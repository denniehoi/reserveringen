"use client";

import { useEffect } from "react";
import { LOGIN_URL } from "@/lib/supabase/config";

// Inloggen gebeurt in het kassabeheer (één login voor kassa en reserveringen).
export default function LoginPage() {
  useEffect(() => {
    window.location.replace(LOGIN_URL);
  }, []);
  return <main className="p-8 text-sm text-stone-500">Even doorsturen naar inloggen...</main>;
}
