// Hulpjes voor datum/tijd in de tijdzone van de zaak (standaard Europe/Amsterdam).

export const TZ = "Europe/Amsterdam";

/** Vandaag als YYYY-MM-DD in de tijdzone van de zaak. */
export function today(tz = TZ): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
}

/** Verschil (minuten) tussen tijdzone en UTC op een bepaald moment. */
function offsetMinutes(at: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(at);
  const v = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(v("year"), v("month") - 1, v("day"), v("hour"), v("minute"), v("second"));
  return Math.round((asUtc - at.getTime()) / 60000);
}

/** Lokale datum + tijd (HH:MM) in de zaak omzetten naar een echt moment. */
export function localToDate(day: string, time: string, tz = TZ): Date {
  const [y, m, d] = day.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d, hh, mm));
  const off = offsetMinutes(guess, tz);
  return new Date(guess.getTime() - off * 60000);
}

/** Begin en einde van een dag als ISO-strings, voor queries. */
export function dayRange(day: string, tz = TZ): [string, string] {
  const start = localToDate(day, "00:00", tz);
  const next = addDays(day, 1);
  const end = localToDate(next, "00:00", tz);
  return [start.toISOString(), end.toISOString()];
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

/** HH:MM van een moment in de tijdzone van de zaak. */
export function hhmm(iso: string, tz = TZ): string {
  return new Intl.DateTimeFormat("nl-NL", {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));
}

/** Minuten sinds middernacht (lokaal) van een moment. */
export function minutesOfDay(iso: string, tz = TZ): number {
  const [h, m] = hhmm(iso, tz).split(":").map(Number);
  return h * 60 + m;
}

export function formatDayLong(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Intl.DateTimeFormat("nl-NL", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  })
    .format(new Date(Date.UTC(y, m - 1, d)))
    .replace(/^./, (c) => c.toUpperCase());
}

/** ISO-weekdag (1 = maandag ... 7 = zondag) van een YYYY-MM-DD. */
export function isoWeekday(day: string): number {
  const [y, m, d] = day.split("-").map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return wd === 0 ? 7 : wd;
}

/** Alle tijdsloten (HH:MM) tussen twee tijden, inclusief einde. */
export function slots(from: string, to: string, step = 15): string[] {
  const toMin = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return h * 60 + m;
  };
  const out: string[] = [];
  for (let t = toMin(from); t <= toMin(to); t += step) {
    out.push(`${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`);
  }
  return out;
}
