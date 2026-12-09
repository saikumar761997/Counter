type Entry = { clock_in: string; clock_out: string | null };

export const LONG_SHIFT_HOURS = 14;

/** Hours on one entry; an open entry counts up to now. One decimal. */
export function entryHours(e: Entry, now: Date = new Date()): number {
  const end = e.clock_out ? new Date(e.clock_out).getTime() : now.getTime();
  const ms = Math.max(0, end - new Date(e.clock_in).getTime());
  return Math.round((ms / 3_600_000) * 10) / 10;
}

/** Over 14 hours usually means a missed clock-out. */
export function isLongShift(e: Entry, now: Date = new Date()): boolean {
  const end = e.clock_out ? new Date(e.clock_out).getTime() : now.getTime();
  return end - new Date(e.clock_in).getTime() > LONG_SHIFT_HOURS * 3_600_000;
}
