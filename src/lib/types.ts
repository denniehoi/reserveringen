export type Status =
  | "aanvraag"
  | "bevestigd"
  | "aan_tafel"
  | "vertrokken"
  | "no_show"
  | "geannuleerd";

export type Source = "online" | "telefoon" | "walk_in" | "email" | "partner" | "intern";

export interface Location {
  id: string;
  name: string;
  timezone: string;
  slot_minutes: number;
  slug: string;
}

export interface Area {
  id: string;
  name: string;
  online: boolean;
  default_duration_minutes: number;
  sort: number;
}

export interface DiningTable {
  id: string;
  area_id: string;
  name: string;
  seats_min: number;
  seats_max: number;
  sort: number;
  pos_x?: number | string | null;
  pos_y?: number | string | null;
  online?: boolean;
}

export interface Service {
  id: string;
  name: string;
  color: string | null;
  time_from: string;
  time_to: string;
  weekdays: number[];
  active: boolean;
  sort: number;
}

export interface Guest {
  id: string;
  first_name: string | null;
  last_name: string;
  email: string | null;
  phone: string | null;
  allergies: string | null;
  notes: string | null;
}

export interface Reservation {
  id: string;
  area_id: string | null;
  service_id: string | null;
  starts_at: string;
  ends_at: string;
  party_size: number;
  status: Status;
  source: Source;
  guest_note: string | null;
  internal_note: string | null;
  created_by_employee: string | null;
  guest: Guest | null;
  reservation_tables: { table_id: string; released: boolean }[];
}

export const STATUS_LABEL: Record<Status, string> = {
  aanvraag: "Aanvraag",
  bevestigd: "Verwacht",
  aan_tafel: "Aan tafel",
  vertrokken: "Vertrokken",
  no_show: "No-show",
  geannuleerd: "Geannuleerd",
};

export const SOURCE_LABEL: Record<Source, string> = {
  online: "Online",
  telefoon: "Telefoon",
  walk_in: "Walk-in",
  email: "E-mail",
  partner: "Partner",
  intern: "Intern",
};
