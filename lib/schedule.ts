// Schedule by location. Pure functions: who is on each store shift on a date, gaps, who can fill.
import { addDays, shiftMinutes, weekdayOf } from "./pay";

export type StoreShift = {
  id: string;
  store_id: string;
  name: string;
  starts_at: string; // "06:00:00"
  ends_at: string;
  needed: number;
  sort: number;
};
export type Assignment = { id: string; shift_id: string; user_id: string; weekday: number };
export type ShiftChange = { id: string; shift_id: string; user_id: string; day: string; kind: "add" | "remove" };
export type Leave = { id: string; user_id: string; first_day: string; last_day: string; note: string | null };

/** Someone actually clocked in at a store: `day` is the NY date, `min` minutes after midnight. */
export type ClockIn = { user_id: string; store_id: string; clock_in: string; day: string; min: number };
/** clockedIn = when they clocked in for this shift (they're covering it, scheduled or not). */
export type Slotted = { user_id: string; onLeave: boolean; oneDay: boolean; weekly: boolean; clockedIn: string | null };
export type ShiftDay = { shift: StoreShift; people: Slotted[]; filled: number; gaps: number };

export type ScheduleData = {
  shifts: StoreShift[];
  assignments: Assignment[];
  changes: ShiftChange[];
  leaves: Leave[];
  /** Real clock-ins: someone clocked in during a shift covers it, even if the schedule says nobody. */
  clockIns?: ClockIn[];
};

export function onLeave(leaves: Leave[], userId: string, day: string): Leave | undefined {
  return leaves.find((l) => l.user_id === userId && l.first_day <= day && day <= l.last_day);
}

/**
 * The shift a clock-in covers: the store's shift that is running (or starts within the hour)
 * when they clocked in, the one whose start is nearest if two fit. Null if none fits.
 */
export function shiftForClockIn(shifts: StoreShift[], c: { store_id: string; min: number }): StoreShift | null {
  let best: StoreShift | null = null;
  let bestDist = Infinity;
  for (const s of shifts) {
    if (s.store_id !== c.store_id) continue;
    const [start, end] = shiftRange(s);
    if (c.min < start - 60 || c.min >= end) continue;
    const dist = Math.abs(c.min - start);
    if (dist < bestDist) {
      best = s;
      bestDist = dist;
    }
  }
  return best;
}

/** Everyone on each shift on `day`: the weekly pattern, minus one-day removals, plus one-day adds, plus who clocked in. */
export function dayRoster(day: string, d: ScheduleData): ShiftDay[] {
  const wd = weekdayOf(day);
  const changes = d.changes.filter((c) => c.day === day);
  const clocked = new Map<string, { user_id: string; clock_in: string }[]>();
  const nextDay = addDays(day, 1);
  for (const c of d.clockIns ?? []) {
    let s: StoreShift | null = null;
    if (c.day === day) s = shiftForClockIn(d.shifts, c);
    // Late for an overnight shift: clocked in after midnight, so the clock-in is dated the next
    // day. It still covers tonight's overnight shift (unless it fits a shift of its own day).
    else if (c.day === nextDay && !shiftForClockIn(d.shifts, c)) s = shiftForClockIn(d.shifts, { store_id: c.store_id, min: c.min + 24 * 60 });
    if (s) clocked.set(s.id, [...(clocked.get(s.id) ?? []), c]);
  }
  return d.shifts.map((shift) => {
    const removed = new Set(changes.filter((c) => c.shift_id === shift.id && c.kind === "remove").map((c) => c.user_id));
    const people = new Map<string, Slotted>();
    for (const a of d.assignments) {
      if (a.shift_id !== shift.id || a.weekday !== wd || removed.has(a.user_id)) continue;
      people.set(a.user_id, { user_id: a.user_id, onLeave: false, oneDay: false, weekly: true, clockedIn: null });
    }
    for (const c of changes) {
      if (c.shift_id !== shift.id || c.kind !== "add" || people.has(c.user_id)) continue;
      people.set(c.user_id, { user_id: c.user_id, onLeave: false, oneDay: true, weekly: false, clockedIn: null });
    }
    const list = [...people.values()].map((p) => ({ ...p, onLeave: !!onLeave(d.leaves, p.user_id, day) }));
    for (const c of (clocked.get(shift.id) ?? []).sort((a, b) => a.clock_in.localeCompare(b.clock_in))) {
      const p = list.find((x) => x.user_id === c.user_id);
      if (p) {
        // Working, so not on leave for this shift.
        p.clockedIn ??= c.clock_in;
        p.onLeave = false;
      } else if (!list.some((x) => x.user_id === c.user_id)) {
        list.push({ user_id: c.user_id, onLeave: false, oneDay: false, weekly: false, clockedIn: c.clock_in });
      }
    }
    const filled = list.filter((p) => !p.onLeave).length;
    return { shift, people: list, filled, gaps: Math.max(0, shift.needed - filled) };
  });
}

export function dayGaps(day: string, d: ScheduleData): number {
  return dayRoster(day, d).reduce((s, x) => s + x.gaps, 0);
}

/** Minutes after midnight for a shift's start and end (end past midnight adds a day). */
export function shiftRange(s: { starts_at: string; ends_at: string }): [number, number] {
  const [h, m] = s.starts_at.split(":").map(Number);
  const start = h * 60 + m;
  return [start, start + shiftMinutes(s)];
}

export function overlaps(a: { starts_at: string; ends_at: string }, b: { starts_at: string; ends_at: string }): boolean {
  const [as, ae] = shiftRange(a);
  const [bs, be] = shiftRange(b);
  return as < be && bs < ae;
}

/** Planned minutes per person for the Mon-Sun week starting `monday` (leave days don't count). */
export function weekMinutes(monday: string, d: ScheduleData): Map<string, number> {
  const out = new Map<string, number>();
  for (let i = 0; i < 7; i++) {
    for (const sd of dayRoster(addDays(monday, i), d)) {
      for (const p of sd.people) if (!p.onLeave) out.set(p.user_id, (out.get(p.user_id) ?? 0) + shiftMinutes(sd.shift));
    }
  }
  return out;
}

export type Person = { id: string; name: string; stores: Set<string> };

export type Candidate = {
  id: string;
  name: string;
  status: "free" | "busy" | "leave";
  /** Short reason, e.g. "Off Saturday" or "Derry Opening". */
  why: string;
  knowsStore: boolean;
  weekMin: number;
  overtime: boolean;
  best: boolean;
};

const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** Who can take `shift` on `day`: free people first, people who know the store, then fewest hours. */
export function candidates(
  shift: StoreShift,
  day: string,
  roster: ShiftDay[],
  people: Person[],
  weekMin: Map<string, number>,
  leaves: Leave[],
  storeName: Map<string, string>,
): Candidate[] {
  const onThis = new Set(roster.find((r) => r.shift.id === shift.id)?.people.map((p) => p.user_id) ?? []);
  const len = shiftMinutes(shift);
  const out: Candidate[] = [];
  for (const p of people) {
    if (onThis.has(p.id)) continue;
    const mins = weekMin.get(p.id) ?? 0;
    const base = { id: p.id, name: p.name, knowsStore: p.stores.has(shift.store_id), weekMin: mins, overtime: mins + len > 40 * 60, best: false };
    if (onLeave(leaves, p.id, day)) {
      out.push({ ...base, status: "leave", why: "On leave" });
      continue;
    }
    const working = roster.filter((r) => r.people.some((x) => x.user_id === p.id && !x.onLeave));
    const clash = working.find((r) => overlaps(r.shift, shift));
    if (clash) {
      out.push({ ...base, status: "busy", why: `${storeName.get(clash.shift.store_id) ?? "Store"} ${clash.shift.name}` });
      continue;
    }
    const why = working.length
      ? `Also on ${storeName.get(working[0].shift.store_id) ?? ""} ${working[0].shift.name}`.replace(/\s+/g, " ")
      : `Off ${DAY_NAMES[weekdayOf(day)]}`;
    out.push({ ...base, status: "free", why });
  }
  const rank = { free: 0, busy: 1, leave: 2 } as const;
  out.sort(
    (a, b) =>
      rank[a.status] - rank[b.status] ||
      Number(a.overtime) - Number(b.overtime) ||
      Number(b.knowsStore) - Number(a.knowsStore) ||
      a.weekMin - b.weekMin ||
      a.name.localeCompare(b.name),
  );
  if (out[0]?.status === "free" && !out[0].overtime) out[0].best = true;
  return out;
}

/** Ready-to-send text for asking someone to cover. */
export function coverText(firstName: string, storeName: string, shiftName: string, dayLabel: string, times: string): string {
  return `Hi ${firstName}, can you cover ${storeName} ${shiftName.toLowerCase()} on ${dayLabel}, ${times}?`;
}
