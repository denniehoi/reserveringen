// Publieke gegevens van het Supabase-project Kassa: reserveringen en kassa delen één database
// en één login. De publishable key is bedoeld om in de browser te staan; de toegang wordt
// afgeschermd door Row Level Security in de database.
export const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://xvwkvwecezbokbmstpjk.supabase.co";
export const SUPABASE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "sb_publishable_SKWvwOGXdzqnbPcWFCyTZA_xZvlG8Tr";

// Het reserveringssysteem draait onder kassaog.horecagroepteylingen.nl/reserveringen, naast het kassabeheer.
export const BASE_PATH = "/reserveringen";
// Inloggen gebeurt in het kassabeheer; de sessie wordt gedeeld (zelfde adres, zelfde opslag).
export const LOGIN_URL = "/beheer/";
export const SESSION_KEY = "kassa-beheer-sessie";
