import { businessDate } from "./business-date";
import { tonightBusinessDate } from "./tonight";

/** Cartons at or below this count show as low stock. */
export const LOW_CARTONS = 5;
/** An open shift past this many hours shows as a long shift. */
export const LONG_OPEN_HOURS = 12;
/** Employee time edits bigger than this many minutes show to the owner as an FYI. */
export const BIG_EDIT_MINUTES = 120;

/** Hour of day (0-23) in New York. */
export function nyHour(now: Date): number {
  return Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: "America/New_York", hour: "2-digit", hourCycle: "h23" }).format(now),
  );
}

/** The business day before `day` ("YYYY-MM-DD"). */
export function dayBefore(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1, 12)).toISOString().slice(0, 10);
}

/**
 * Which nights the Now screen talks about. Until noon the default view is last night's
 * results; after noon it's the live view of tonight.
 */
export function nowDates(now: Date = new Date()) {
  const live = tonightBusinessDate(now);
  const hour = nyHour(now);
  // From 5 AM the new business day has started, so "last night" is the day before.
  const lastNight = hour >= 5 ? dayBefore(businessDate(now)) : dayBefore(live);
  const morning = hour >= 5 && hour < 12;
  return { live, lastNight, morning };
}

export function greeting(now: Date = new Date()): string {
  const h = nyHour(now);
  return h >= 5 && h < 12 ? "Good morning" : h >= 12 && h < 17 ? "Good afternoon" : "Good evening";
}

/** "13h 10m" */
export function duration(ms: number): string {
  const mins = Math.max(0, Math.floor(ms / 60_000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h ? `${h}h ${m}m` : `${m}m`;
}

/** "Maria J." */
export function shortName(full: string | undefined | null): string {
  const parts = (full ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "Someone";
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : parts[0];
}

export function initials(full: string | undefined | null): string {
  const parts = (full ?? "").trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

const AVATAR = [
  ["#f4f3ff", "#5925dc"],
  ["#fdf2fa", "#c11574"],
  ["#eff8ff", "#175cd3"],
  ["#ecfdf3", "#067647"],
  ["#fff6ed", "#c4320a"],
  ["#f0f9ff", "#026aa2"],
];
/** Stable soft background + text colour for a person. */
export function avatarColors(id: string): { bg: string; fg: string } {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const [bg, fg] = AVATAR[h % AVATAR.length];
  return { bg, fg };
}

/** Tickets left in a pack: tickets count down to 000 and we store the next one to sell. */
export function ticketsLeft(p: { last_counted_ticket: number }): number {
  return Math.max(0, p.last_counted_ticket + 1);
}

export function almostOut(p: { last_counted_ticket: number; pack_size: number }): boolean {
  const left = ticketsLeft(p);
  return left > 0 && left <= Math.max(5, Math.ceil(p.pack_size * 0.1));
}

// ---- Needs you ---------------------------------------------------------------------------

export type Tone = "red" | "amber" | "blue";

export type NeedItem =
  | { kind: "close"; key: string; tone: Tone; storeId: string; title: string; detail: string; amountCents: number | null }
  | { kind: "tasks"; key: string; tone: Tone; storeId: string; title: string; detail: string }
  | { kind: "long"; key: string; tone: Tone; storeId: string; title: string; detail: string; entryId: string; person: string; clockIn: string; suggestedOut: string }
  | { kind: "stock"; key: string; tone: Tone; storeId: string; title: string; detail: string }
  | { kind: "edit"; key: string; tone: Tone; storeId: string; title: string; detail: string; entryId: string }
  | { kind: "open"; key: string; tone: Tone; storeId: string; title: string; detail: string }
  | { kind: "message"; key: string; tone: Tone; storeId: string; title: string; detail: string };

/** Minutes since midnight in New York. */
export function nyMinutes(now: Date): number {
  const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .format(now)
    .split(":")
    .map(Number);
  return h * 60 + m;
}

/**
 * A store with the notice on hasn't opened: it's past opening + the owner's delay (and within
 * 8 hours of opening), and nobody at that store has clocked in since an hour before opening.
 */
export function notOpened(
  now: Date,
  store: { opens_at: string | null; open_alert_minutes: number | null },
  clockIns: string[],
): boolean {
  if (!store.opens_at || !store.open_alert_minutes) return false;
  const [h, m] = store.opens_at.split(":").map(Number);
  const open = h * 60 + m;
  const nowMin = nyMinutes(now);
  if (nowMin < open + store.open_alert_minutes || nowMin > open + 8 * 60) return false;
  const since = now.getTime() - (nowMin - open + 60) * 60_000;
  return !clockIns.some((c) => new Date(c).getTime() >= since);
}

export type NeedClose = {
  id: string;
  store_id: string;
  business_date: string;
  submitted_at: string;
  balanced: boolean;
  lottery_over_short_cents: number | null;
  cash_over_short_cents: number | null;
  counted_scratch_cents?: number | null;
};
export type NeedFlag = { close_id: string; bin_no: number | null; kind: string };
export type OpenEntry = { id: string; user_id: string; store_id: string; clock_in: string };
export type EditedEntry = {
  id: string;
  user_id: string;
  store_id: string;
  clock_in: string;
  clock_out: string | null;
  orig_clock_in: string | null;
  orig_clock_out: string | null;
  added_by_employee: boolean;
  edit_minutes: number;
};

const RANK: Record<Tone, number> = { red: 0, amber: 1, blue: 2 };

export function buildNeeds(input: {
  now: Date;
  storeName: Map<string, string>;
  personName: Map<string, string>;
  dates: { live: string; lastNight: string };
  closes: NeedClose[];
  openFlags: NeedFlag[];
  skippedByClose: Map<string, { skipped: number; total: number }>;
  openEntries: OpenEntry[];
  lastCloseAt: Map<string, string>;
  lowCartons: { store_id: string; name: string; remaining: number }[];
  emptyBins: { store_id: string; bin_no: number }[];
  edits: EditedEntry[];
  notOpenedStores?: { store_id: string; opens_at: string }[];
  /** Unseen messages from the counter tagged broken/urgent. */
  urgentMessages?: { id: string; store_id: string; author_id: string; body: string; created_at: string }[];
  formatTime: (iso: string) => string;
  formatDay: (iso: string) => string;
  money: (cents: number) => string;
}): NeedItem[] {
  const { now, storeName, personName, dates } = input;
  const name = (id: string) => storeName.get(id) ?? "Store";
  const items: NeedItem[] = [];
  const nightLabel = (d: string) => (d === dates.live ? "Tonight's close" : d === dates.lastNight ? "Last night's close" : "Close");

  // Closes with open flags: shorts first, then bins to check.
  for (const c of input.closes) {
    const flags = input.openFlags.filter((f) => f.close_id === c.id);
    if (!flags.length) continue;
    const bins = [...new Set(flags.map((f) => f.bin_no).filter((b): b is number => b != null))].sort((a, b) => a - b);
    const lot = Number(c.lottery_over_short_cents ?? 0);
    const cash = Number(c.cash_over_short_cents ?? 0);
    const binText = bins.length ? ` · Bin${bins.length > 1 ? "s" : ""} ${bins.join(", ")}` : "";
    if (!c.balanced) {
      const what = lot !== 0 && cash !== 0 ? "Lottery and cash" : lot !== 0 ? "Lottery" : "Cash";
      const total = lot + cash;
      items.push({
        kind: "close",
        key: `close-${c.id}`,
        tone: "red",
        storeId: c.store_id,
        title: `${what} ${total < 0 ? "short" : "over"} · ${name(c.store_id)}`,
        detail: `${nightLabel(c.business_date)}${binText}`,
        amountCents: total,
      });
    } else {
      items.push({
        kind: "close",
        key: `close-${c.id}`,
        tone: "amber",
        storeId: c.store_id,
        title: `${flags.length} thing${flags.length > 1 ? "s" : ""} to check · ${name(c.store_id)}`,
        detail: `${nightLabel(c.business_date)}${binText}`,
        amountCents: null,
      });
    }
  }

  for (const c of input.closes) {
    if (c.business_date !== dates.live && c.business_date !== dates.lastNight) continue;
    const s = input.skippedByClose.get(c.id);
    if (!s || s.skipped === 0) continue;
    items.push({
      kind: "tasks",
      key: `tasks-${c.id}`,
      tone: "amber",
      storeId: c.store_id,
      title: `Closing tasks skipped · ${name(c.store_id)}`,
      detail: `${s.skipped} of ${s.total} not done · ${nightLabel(c.business_date)}`,
    });
  }

  for (const e of input.openEntries) {
    const ms = now.getTime() - new Date(e.clock_in).getTime();
    if (ms <= LONG_OPEN_HOURS * 3_600_000) continue;
    const last = input.lastCloseAt.get(e.store_id);
    const suggestedOut = last && last > e.clock_in ? last : now.toISOString();
    items.push({
      kind: "long",
      key: `long-${e.id}`,
      tone: "amber",
      storeId: e.store_id,
      title: `Long shift · ${name(e.store_id)}`,
      detail: `Open ${duration(ms)} · since ${input.formatTime(e.clock_in)}`,
      entryId: e.id,
      person: personName.get(e.user_id) ?? "Employee",
      clockIn: e.clock_in,
      suggestedOut,
    });
  }

  const lowByStore = new Map<string, { name: string; remaining: number }[]>();
  for (const c of input.lowCartons) lowByStore.set(c.store_id, [...(lowByStore.get(c.store_id) ?? []), c]);
  for (const [storeId, list] of lowByStore) {
    const sorted = [...list].sort((a, b) => a.remaining - b.remaining);
    items.push({
      kind: "stock",
      key: `cartons-${storeId}`,
      tone: "amber",
      storeId,
      title: `Low cartons · ${name(storeId)}`,
      detail: sorted
        .slice(0, 3)
        .map((c) => `${c.name} ${c.remaining}`)
        .join(" · ") + (sorted.length > 3 ? ` · +${sorted.length - 3} more` : ""),
    });
  }
  const emptyByStore = new Map<string, number[]>();
  for (const b of input.emptyBins) emptyByStore.set(b.store_id, [...(emptyByStore.get(b.store_id) ?? []), b.bin_no]);
  for (const [storeId, bins] of emptyByStore) {
    bins.sort((a, b) => a - b);
    items.push({
      kind: "stock",
      key: `bins-${storeId}`,
      tone: "amber",
      storeId,
      title: `Empty scratch bin${bins.length > 1 ? "s" : ""} · ${name(storeId)}`,
      detail: `Bin${bins.length > 1 ? "s" : ""} ${bins.slice(0, 6).join(", ")}${bins.length > 6 ? "…" : ""} · needs a new pack`,
    });
  }

  for (const e of input.edits) {
    if (e.edit_minutes <= BIG_EDIT_MINUTES) continue;
    const who = shortName(personName.get(e.user_id));
    const detail = e.added_by_employee
      ? `${who} added ${input.formatDay(e.clock_in)}, ${input.formatTime(e.clock_in)} – ${e.clock_out ? input.formatTime(e.clock_out) : "now"}`
      : `${who} moved ${input.formatDay(e.clock_in)} by ${duration(e.edit_minutes * 60_000)}`;
    items.push({
      kind: "edit",
      key: `edit-${e.id}`,
      tone: "blue",
      storeId: e.store_id,
      title: `${e.added_by_employee ? "Shift added" : "Time edited"} · ${name(e.store_id)}`,
      detail,
      entryId: e.id,
    });
  }

  for (const o of input.notOpenedStores ?? []) {
    const [h, m] = o.opens_at.split(":").map(Number);
    const label = `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
    items.push({
      kind: "open",
      key: `open-${o.store_id}`,
      tone: "amber",
      storeId: o.store_id,
      title: `${name(o.store_id)} hasn't opened yet`,
      detail: `Opens ${label} · nobody clocked in`,
    });
  }

  for (const m of input.urgentMessages ?? []) {
    const text = m.body.trim().replace(/\s+/g, " ");
    items.push({
      kind: "message",
      key: `msg-${m.id}`,
      tone: "red",
      storeId: m.store_id,
      title: `Something's broken · ${name(m.store_id)}`,
      detail: `“${text.length > 60 ? `${text.slice(0, 57)}…` : text}” · ${shortName(personName.get(m.author_id))} ${input.formatTime(m.created_at)}`,
    });
  }

  return items.sort((a, b) => RANK[a.tone] - RANK[b.tone]);
}
