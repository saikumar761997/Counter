import "server-only";
import { createClient } from "./supabase/server";
import { listEmployees, listStores, type Employee, type Store } from "./data";
import { businessDate } from "./business-date";
import { addDays, periodFor, type Period } from "./pay";
import { buildPayRows, getPaySettings, listEntries, listPayMethods, listPayouts, listRates, minutesByUser, type PayMethod } from "./people";
import { shortStoreName, sortStores, storeColors, type StoreColor } from "./store-colors";
import { isOffice } from "./roles";

export type OnNow = { userId: string; name: string; since: string };
export type TeamStore = { store: Store; short: string; color: StoreColor; people: Employee[]; onNow: OnNow[] };
export type PaydaySummary = {
  period: Period;
  totalCents: number;
  checks: { n: number; cents: number };
  cash: { n: number; cents: number };
  unset: number;
  people: number;
  paid: number;
};

export type HrData = {
  today: string;
  stores: TeamStore[];
  others: Employee[];
  staffCount: number;
  onNowCount: number;
  weekMin: Map<string, number>;
  rates: Map<string, number>;
  methods: Map<string, PayMethod>;
  payday: PaydaySummary | null;
};

/** Everything the HR screens need: who works where, who's on now, hours this week, and last period's payday. */
export async function loadHr(now: Date): Promise<HrData> {
  const supabase = await createClient();
  const today = businessDate(now);
  const settings = await getPaySettings();
  const current = periodFor(today, settings.anchor, settings.kind);
  const last = periodFor(addDays(current.start, -1), settings.anchor, settings.kind);
  const [allStores, employees, open, curEntries, lastEntries, rates, methods, payouts] = await Promise.all([
    listStores(),
    listEmployees(),
    supabase.from("time_entries").select("user_id, store_id, clock_in").is("clock_out", null).order("clock_in"),
    listEntries(current.start, current.end),
    listEntries(last.start, last.end),
    listRates(),
    listPayMethods(),
    listPayouts(last.start),
  ]);
  const staff = employees.filter((e) => e.active && !isOffice(e.role));
  const names = new Map(employees.map((e) => [e.id, e.full_name]));
  const active = sortStores(allStores.filter((s) => s.active));
  const colors = storeColors(active);
  const openRows = (open.data ?? []) as { user_id: string; store_id: string; clock_in: string }[];
  const stores: TeamStore[] = active.map((s) => ({
    store: s,
    short: shortStoreName(s.name),
    color: colors.get(s.id)!,
    people: staff.filter((e) => e.home_store_id === s.id).sort((a, b) => a.full_name.localeCompare(b.full_name)),
    onNow: openRows.filter((o) => o.store_id === s.id).map((o) => ({ userId: o.user_id, name: names.get(o.user_id) ?? "Someone", since: o.clock_in })),
  }));
  const homed = new Set(active.map((s) => s.id));
  const others = staff.filter((e) => !e.home_store_id || !homed.has(e.home_store_id));

  const rows = buildPayRows(employees, lastEntries, rates, last, now);
  let payday: PaydaySummary | null = null;
  if (rows.length > 0) {
    const methodOf = (id: string) => payouts.get(id)?.method ?? methods.get(id) ?? null;
    const sum = (m: PayMethod) => rows.filter((r) => methodOf(r.emp.id) === m).reduce((n, r) => n + (r.payCents ?? 0), 0);
    const count = (m: PayMethod) => rows.filter((r) => methodOf(r.emp.id) === m).length;
    payday = {
      period: last,
      totalCents: rows.reduce((n, r) => n + (r.payCents ?? 0), 0),
      checks: { n: count("check"), cents: sum("check") },
      cash: { n: count("cash"), cents: sum("cash") },
      unset: rows.filter((r) => methodOf(r.emp.id) === null).length,
      people: rows.length,
      paid: rows.filter((r) => payouts.has(r.emp.id)).length,
    };
  }

  return {
    today,
    stores,
    others,
    staffCount: staff.length,
    onNowCount: openRows.length,
    weekMin: minutesByUser(curEntries, now),
    rates,
    methods,
    payday,
  };
}
