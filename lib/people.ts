import "server-only";
import { createClient } from "./supabase/server";
import { businessDate } from "./business-date";
import { dayStartIso, entryMinutes, payCents, periodFor, splitOvertime, type PayPeriodKind, type Period, type Totals } from "./pay";
import type { Employee } from "./data";

export type PaySettings = { kind: PayPeriodKind; anchor: string };

export type TimeEntry = {
  id: string;
  user_id: string;
  store_id: string;
  clock_in: string;
  clock_out: string | null;
  edited_at: string | null;
  orig_clock_in: string | null;
  orig_clock_out: string | null;
  added_by_employee: boolean;
};

export const ENTRY_COLS = "id, user_id, store_id, clock_in, clock_out, edited_at, orig_clock_in, orig_clock_out, added_by_employee";

export async function getPaySettings(): Promise<PaySettings> {
  const supabase = await createClient();
  const { data } = await supabase.from("orgs").select("pay_period, pay_period_anchor").maybeSingle();
  return {
    kind: (data?.pay_period as PayPeriodKind) ?? "weekly",
    anchor: (data?.pay_period_anchor as string) ?? "2026-12-07",
  };
}

/** The pay period containing `day` (default today). */
export async function currentPeriod(day?: string): Promise<{ period: Period; settings: PaySettings }> {
  const settings = await getPaySettings();
  return { period: periodFor(day ?? businessDate(new Date()), settings.anchor, settings.kind), settings };
}

/** Entries that started in [startDay, endDay). RLS limits a manager to their stores. */
export async function listEntries(startDay: string, endDay: string, userId?: string): Promise<TimeEntry[]> {
  const supabase = await createClient();
  let q = supabase
    .from("time_entries")
    .select(ENTRY_COLS)
    .gte("clock_in", dayStartIso(startDay))
    .lt("clock_in", dayStartIso(endDay))
    .order("clock_in");
  if (userId) q = q.eq("user_id", userId);
  const { data } = await q;
  return (data ?? []) as TimeEntry[];
}

/** Hourly rates in cents. Empty for anyone but the owner (RLS). */
export async function listRates(): Promise<Map<string, number>> {
  const supabase = await createClient();
  const { data } = await supabase.from("employee_pay").select("user_id, hourly_rate_cents");
  return new Map((data ?? []).filter((r) => r.hourly_rate_cents != null).map((r) => [r.user_id as string, r.hourly_rate_cents as number]));
}

export type PayMethod = "check" | "cash";

/** How each person is paid (owner and HR only, like rates). */
export async function listPayMethods(): Promise<Map<string, PayMethod>> {
  const supabase = await createClient();
  const { data } = await supabase.from("employee_pay").select("user_id, pay_method");
  return new Map((data ?? []).filter((r) => r.pay_method).map((r) => [r.user_id as string, r.pay_method as PayMethod]));
}

export type Payout = { user_id: string; method: PayMethod; amount_cents: number; check_no: string | null; paid_at: string };

/** Paid marks for one pay period. */
export async function listPayouts(periodStart: string): Promise<Map<string, Payout>> {
  const supabase = await createClient();
  const { data } = await supabase.from("payouts").select("user_id, method, amount_cents, check_no, paid_at").eq("period_start", periodStart);
  return new Map(((data ?? []) as Payout[]).map((r) => [r.user_id, { ...r, amount_cents: Number(r.amount_cents) }]));
}

export type PayRow = {
  emp: Employee;
  totals: Totals;
  rateCents: number | null;
  payCents: number | null;
  shifts: number;
  edited: number;
  open: number;
};

/** One row per person who worked in the period (plus anyone with a rate who didn't, at 0). */
export function buildPayRows(employees: Employee[], entries: TimeEntry[], rates: Map<string, number>, period: Period, now = new Date()): PayRow[] {
  const byUser = new Map<string, TimeEntry[]>();
  for (const e of entries) byUser.set(e.user_id, [...(byUser.get(e.user_id) ?? []), e]);
  const rows: PayRow[] = [];
  for (const emp of employees) {
    const list = byUser.get(emp.id) ?? [];
    if (list.length === 0) continue;
    const totals = splitOvertime(list, period, now);
    const rate = rates.get(emp.id) ?? null;
    rows.push({
      emp,
      totals,
      rateCents: rate,
      payCents: rate === null ? null : payCents(totals, rate),
      shifts: list.length,
      edited: list.filter((e) => e.edited_at).length,
      open: list.filter((e) => !e.clock_out).length,
    });
  }
  return rows.sort((a, b) => a.emp.full_name.localeCompare(b.emp.full_name));
}

/** Minutes per person for a set of entries (for list badges). */
export function minutesByUser(entries: TimeEntry[], now = new Date()): Map<string, number> {
  const m = new Map<string, number>();
  for (const e of entries) m.set(e.user_id, (m.get(e.user_id) ?? 0) + entryMinutes(e, now));
  return m;
}

/** Display phone: the contact number, else the phone they sign in with. "+16035551234" -> "(603) 555-1234". */
export function displayPhone(e: { contact_phone?: string | null; phone: string | null }): { e164: string; pretty: string } | null {
  const p = e.contact_phone || e.phone;
  if (!p) return null;
  const d = p.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  return { e164: p, pretty: d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : p };
}
