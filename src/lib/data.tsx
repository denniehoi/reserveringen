"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { dayRange } from "@/lib/time";
import type { Area, DiningTable, Location, Reservation, Service } from "@/lib/types";

const supabase = createClient();
export { supabase };

interface Setup {
  locations: Location[];
  location: Location | null;
  setLocationId: (id: string) => void;
  areas: Area[];
  tables: DiningTable[];
  services: Service[];
  openingHours: { weekday: number; opens: string; closes: string }[];
  employee: string;
  setEmployee: (n: string) => void;
  employees: string[];
  loading: boolean;
}

const SetupContext = createContext<Setup | null>(null);

function readStore(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeStore(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* geen opslag beschikbaar */
  }
}

export function SetupProvider({ children }: { children: React.ReactNode }) {
  const [locations, setLocations] = useState<Location[]>([]);
  const [locationId, setLocationIdState] = useState<string | null>(null);
  const [areas, setAreas] = useState<Area[]>([]);
  const [tables, setTables] = useState<DiningTable[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [openingHours, setOpeningHours] = useState<Setup["openingHours"]>([]);
  const [employees, setEmployees] = useState<string[]>([]);
  const [employee, setEmployeeState] = useState("");
  const [locationsLoaded, setLocationsLoaded] = useState(false);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const loading = !locationsLoaded || (locationId !== null && locationId !== loadedFor);

  useEffect(() => {
    supabase
      .from("locations")
      .select("id,name,timezone,slot_minutes,slug")
      .order("name")
      .then(({ data }) => {
        setEmployeeState(readStore("medewerker") ?? "");
        const locs = (data ?? []) as Location[];
        setLocations(locs);
        const saved = readStore("locatie");
        setLocationIdState(locs.find((l) => l.id === saved)?.id ?? locs[0]?.id ?? null);
        setLocationsLoaded(true);
      });
  }, []);

  useEffect(() => {
    if (!locationId) return;
    Promise.all([
      supabase.from("areas").select("*").eq("location_id", locationId).order("sort"),
      supabase.from("dining_tables").select("*").eq("location_id", locationId).order("sort"),
      supabase.from("services").select("*").eq("location_id", locationId).order("sort"),
      supabase.from("opening_hours").select("weekday,opens,closes").eq("location_id", locationId),
      supabase.from("employees").select("name").eq("location_id", locationId).eq("active", true).order("name"),
    ]).then(([a, t, s, o, e]) => {
      setAreas((a.data ?? []) as Area[]);
      setTables((t.data ?? []) as DiningTable[]);
      setServices((s.data ?? []) as Service[]);
      setOpeningHours((o.data ?? []) as Setup["openingHours"]);
      setEmployees(((e.data ?? []) as { name: string }[]).map((x) => x.name));
      setLoadedFor(locationId);
    });
  }, [locationId]);

  const value = useMemo<Setup>(
    () => ({
      locations,
      location: locations.find((l) => l.id === locationId) ?? null,
      setLocationId: (id) => {
        writeStore("locatie", id);
        setLocationIdState(id);
      },
      areas,
      tables,
      services,
      openingHours,
      employee,
      setEmployee: (n) => {
        writeStore("medewerker", n);
        setEmployeeState(n);
      },
      employees,
      loading,
    }),
    [locations, locationId, areas, tables, services, openingHours, employee, employees, loading],
  );

  return <SetupContext.Provider value={value}>{children}</SetupContext.Provider>;
}

export function useSetup(): Setup {
  const ctx = useContext(SetupContext);
  if (!ctx) throw new Error("useSetup buiten SetupProvider");
  return ctx;
}

const RES_SELECT =
  "id,area_id,service_id,starts_at,ends_at,party_size,status,source,guest_note,internal_note,created_by_employee," +
  "guest:guests(id,first_name,last_name,email,phone,allergies,notes)," +
  "reservation_tables(table_id,released)";

/** Reserveringen van één dag, live bijgewerkt. */
export function useDayReservations(day: string) {
  const { location } = useSetup();
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const key = `${location?.id}|${day}`;
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const loading = loadedKey !== key;

  const load = useCallback(async () => {
    if (!location) return;
    const [from, to] = dayRange(day, location.timezone);
    const { data } = await supabase
      .from("reservations")
      .select(RES_SELECT)
      .eq("location_id", location.id)
      .is("deleted_at", null)
      .gte("starts_at", from)
      .lt("starts_at", to)
      .order("starts_at");
    const rows = ((data ?? []) as unknown as Reservation[]).map((r) => ({
      ...r,
      reservation_tables: r.reservation_tables.filter((rt) => !rt.released),
    }));
    setReservations(rows);
    setLoadedKey(`${location.id}|${day}`);
  }, [day, location]);

  useEffect(() => {
    // load() is asynchroon: de state wordt pas na het ophalen gezet.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  useEffect(() => {
    if (!location) return;
    const channel = supabase
      .channel(`res-${location.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "reservations", filter: `location_id=eq.${location.id}` },
        () => load(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "reservation_tables", filter: `location_id=eq.${location.id}` },
        () => load(),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [location, load]);

  return { reservations, loading, reload: load };
}

export function guestName(r: Reservation): string {
  if (!r.guest) return "Walk-in";
  return [r.guest.first_name, r.guest.last_name].filter(Boolean).join(" ");
}

/** Vertaal bekende databasefouten naar begrijpelijke taal. */
export function friendlyError(message: string): string {
  if (message.includes("exclusion") || message.includes("conflicting key value"))
    return "Deze tafel is op dat moment al bezet.";
  return message;
}
