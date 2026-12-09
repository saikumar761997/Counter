import { businessDate } from "./business-date";

/** The business day "tonight" belongs to: before 5 AM it's still the previous day's shift. */
export function tonightBusinessDate(now: Date = new Date()): string {
  return businessDate(new Date(now.getTime() - 5 * 3_600_000));
}

/** Monday 00:00 America/New_York of the week containing `now`, as an ISO instant. */
export function weekStartIso(now: Date = new Date()): string {
  const today = businessDate(now); // YYYY-MM-DD in NY
  const [y, m, d] = today.split("-").map(Number);
  const noonUtc = new Date(Date.UTC(y, m - 1, d, 12));
  const dow = (noonUtc.getUTCDay() + 6) % 7; // Monday = 0
  const monday = new Date(Date.UTC(y, m - 1, d - dow, 12));
  // Find the UTC instant of NY midnight on that Monday (EST = UTC-5, EDT = UTC-4).
  for (const offset of [5, 4]) {
    const candidate = new Date(Date.UTC(monday.getUTCFullYear(), monday.getUTCMonth(), monday.getUTCDate(), offset));
    if (businessDate(candidate) === businessDate(monday) && businessDate(new Date(candidate.getTime() - 1)) !== businessDate(monday)) {
      return candidate.toISOString();
    }
  }
  return new Date(Date.UTC(monday.getUTCFullYear(), monday.getUTCMonth(), monday.getUTCDate(), 5)).toISOString();
}

export type StoreStatus = "red" | "green" | "waiting";

export type StoreCardData = {
  storeId: string;
  name: string;
  number: string | null;
  status: StoreStatus;
  closes: number;
  overShortCents: number;
  openFlags: number;
  hoursThisWeek: number;
  draftOpen: boolean;
  /** The open close, if someone is closing right now. */
  draft?: { by: string; startedAt: string; step: string } | null;
};

export function sortCards(cards: StoreCardData[]): StoreCardData[] {
  const rank: Record<StoreStatus, number> = { red: 0, waiting: 1, green: 2 };
  return [...cards].sort((a, b) => rank[a.status] - rank[b.status] || a.name.localeCompare(b.name));
}

type Entry = { clock_in: string; clock_out: string | null };
export function hoursWorked(entries: Entry[], sinceIso: string, now: Date = new Date()): number {
  const since = new Date(sinceIso).getTime();
  let ms = 0;
  for (const e of entries) {
    const start = Math.max(new Date(e.clock_in).getTime(), since);
    const end = e.clock_out ? new Date(e.clock_out).getTime() : now.getTime();
    if (end > start) ms += end - start;
  }
  return Math.round((ms / 3_600_000) * 10) / 10;
}
