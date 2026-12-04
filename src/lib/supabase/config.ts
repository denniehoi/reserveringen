// Publieke gegevens van het Supabase-project. De publishable key is bedoeld om in de browser te staan;
// de toegang wordt afgeschermd door Row Level Security in de database.
export const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://xgdbnkhwairzmrbjtiki.supabase.co";
export const SUPABASE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "sb_publishable__F_tiygkS7S2iukkAmepPA_7G_Rn__b";
