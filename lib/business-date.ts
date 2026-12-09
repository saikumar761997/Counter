// A close belongs to the business day the shift STARTED, in the store's time zone.
export const STORE_TZ = "America/New_York";

/** ISO instant -> "YYYY-MM-DD" in America/New_York. */
export function businessDate(shiftStart: Date | string, timeZone: string = STORE_TZ): string {
  const d = typeof shiftStart === "string" ? new Date(shiftStart) : shiftStart;
  if (Number.isNaN(d.getTime())) throw new Error(`Invalid shift start: ${String(shiftStart)}`);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Hours between two instants (for the 14-hour shift flag later). */
export function hoursBetween(start: Date | string, end: Date | string): number {
  return (new Date(end).getTime() - new Date(start).getTime()) / 3_600_000;
}

function nyClock(d: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
}

/** "YYYY-MM-DD" + "HH:MM" wall-clock time in the store's zone -> ISO instant (null if invalid). */
export function localToIso(date: string, time: string, timeZone: string = STORE_TZ): string | null {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const tm = /^(\d{1,2}):(\d{2})$/.exec(time);
  if (!dm || !tm) return null;
  const [y, m, d] = [Number(dm[1]), Number(dm[2]), Number(dm[3])];
  const [hh, mm] = [Number(tm[1]), Number(tm[2])];
  if (hh > 23 || mm > 59) return null;
  const want = `${String(hh).padStart(2, "0")}:${tm[2]}`;
  for (const offset of [5, 4]) {
    const c = new Date(Date.UTC(y, m - 1, d, hh + offset, mm));
    if (businessDate(c, timeZone) === date && nyClock(c, timeZone) === want) return c.toISOString();
  }
  return null;
}

/** "9:05 PM" in the store's zone. */
export function formatTime(iso: string, timeZone: string = STORE_TZ): string {
  return new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

/** "Mon Dec 7" in the store's zone. */
export function formatDay(isoOrDate: string, timeZone: string = STORE_TZ): string {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(isoOrDate) ? new Date(`${isoOrDate}T12:00:00Z`) : new Date(isoOrDate);
  const tz = /^\d{4}-\d{2}-\d{2}$/.test(isoOrDate) ? "UTC" : timeZone;
  return new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric" }).format(d);
}
