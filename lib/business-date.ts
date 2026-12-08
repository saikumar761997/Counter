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
