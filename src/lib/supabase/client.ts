import { createClient as maakClient, type SupabaseClient } from "@supabase/supabase-js";
import { SESSION_KEY, SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase/config";

// Eén client voor de hele pagina. De sessie staat onder dezelfde sleutel als die van het
// kassabeheer, dus wie daar is ingelogd is hier ook ingelogd (en andersom).
let client: SupabaseClient | null = null;

export function createClient(): SupabaseClient {
  if (!client) {
    client = maakClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: SESSION_KEY },
    });
  }
  return client;
}
