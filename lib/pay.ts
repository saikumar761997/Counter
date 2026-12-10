// Pay periods, overtime and pay. Pure functions; money in integer cents, time in minutes.
import { localToIso } from "./business-date";

export type PayPeriodKind = "weekly" | "biweekly";
export const OT_AFTER_MINUTES = 40 * 60; // over 40 hours in a Mon-Sun week
export const OT_MULTIPLIER = 1.5;

/** "2026-12-07" + 3 -> "2026-12-10" */
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n, 12)).toISOString().slice(0, 10);
}

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
}

export type Period = {
  /** First day, "YYYY-MM-DD". */
  start: string;
  /** Day after the last day. */
  end: string;
  /** Monday of each week in the period. */
  weeks: string[];
  kind: PayPeriodKind;
};

/** The pay period containing `day`, counted from `anchor` (a Monday that starts a period). */
export function periodFor(day: string, anchor: string, kind: PayPeriodKind): Period {
  const len = kind === "weekly" ? 7 : 14;
  const diff = daysBetween(anchor, day);
  const idx = Math.floor(diff / len);
  const start = addDays(anchor, idx * len);
  const end = addDays(start, len);
  const weeks = kind === "weekly" ? [start] : [start, addDays(start, 7)];
  return { start, end, weeks, kind };
}

/** Midnight in New York at the start of `day`, as an ISO instant. */
export function dayStartIso(day: string): string {
  return localToIso(day, "00:00")!;
}

type Entry = { clock_in: string; clock_out: string | null };

/** Worked minutes on one entry; an open entry counts up to now. */
export function entryMinutes(e: Entry, now: Date = new Date()): number {
  const end = e.clock_out ? Date.parse(e.clock_out) : now.getTime();
  return Math.max(0, Math.round((end - Date.parse(e.clock_in)) / 60_000));
}

export type Totals = { regMin: number; otMin: number; totalMin: number };

/** Regular and overtime minutes for one person's entries in a period. A shift counts in the week it started. */
export function splitOvertime(entries: Entry[], period: Period, now: Date = new Date()): Totals {
  const weekStarts = period.weeks.map((w) => Date.parse(dayStartIso(w)));
  const periodEnd = Date.parse(dayStartIso(period.end));
  const perWeek = weekStarts.map(() => 0);
  for (const e of entries) {
    const t = Date.parse(e.clock_in);
    if (t < weekStarts[0] || t >= periodEnd) continue;
    let w = 0;
    while (w + 1 < weekStarts.length && t >= weekStarts[w + 1]) w++;
    perWeek[w] += entryMinutes(e, now);
  }
  let regMin = 0;
  let otMin = 0;
  for (const m of perWeek) {
    regMin += Math.min(m, OT_AFTER_MINUTES);
    otMin += Math.max(0, m - OT_AFTER_MINUTES);
  }
  return { regMin, otMin, totalMin: regMin + otMin };
}

/** Pay in cents: regular at the rate, overtime at 1.5x. */
export function payCents(t: Totals, rateCents: number): number {
  return Math.round((t.regMin * rateCents + t.otMin * rateCents * OT_MULTIPLIER) / 60);
}

/** 375 -> "6.25" (decimal hours for payroll). */
export function decimalHours(min: number): string {
  return (min / 60).toFixed(2);
}

/** 375 -> "6h 15m" */
export function hm(min: number): string {
  return `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, "0")}m`;
}

/** Quote a CSV field when needed. */
export function csvField(v: string | number): string {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: (string | number)[][]): string {
  return rows.map((r) => r.map(csvField).join(",")).join("\r\n") + "\r\n";
}

// ------------------------------------------------------------- weekly shift plan

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

/** Monday = 0 for a "YYYY-MM-DD" day. */
export function weekdayOf(day: string): number {
  return (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;
}

/** "14:00:00" -> "2p", "06:30:00" -> "6:30a" */
export function shortTime(t: string): string {
  const [h, m] = t.split(":").map(Number);
  const suffix = h < 12 ? "a" : "p";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}${m ? `:${String(m).padStart(2, "0")}` : ""}${suffix}`;
}

export function shiftLabel(s: { starts_at: string; ends_at: string }): string {
  return `${shortTime(s.starts_at)}–${shortTime(s.ends_at)}`;
}

/** Planned minutes for a shift (overnight wraps). */
export function shiftMinutes(s: { starts_at: string; ends_at: string }): number {
  const toMin = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return h * 60 + m;
  };
  const d = toMin(s.ends_at) - toMin(s.starts_at);
  return d > 0 ? d : d + 24 * 60;
}
