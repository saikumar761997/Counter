import "server-only";
import { createClient } from "./supabase/server";
import { listEmployees, type Employee, type Store } from "./data";
import { businessDate } from "./business-date";
import { addDays, shiftLabel } from "./pay";
import { dayGaps, dayRoster, shiftRange, type ScheduleData } from "./schedule";
import { loadSchedule } from "./schedule-data";
import { STEP_LABEL, type Step } from "./close-data";
import { LONG_OPEN_HOURS, LOW_CARTONS, almostOut, notOpened, nowDates, nyMinutes } from "./now";
import { loadMessages, needsLook, sortForOwner, type MessageRow } from "./messages";
import type { StoreFacts } from "./store-health";

type Entry = { id: string; user_id: string; store_id: string; clock_in: string; clock_out: string | null };
type CloseRow = {
  id: string;
  store_id: string;
  business_date: string;
  balanced: boolean | null;
  lottery_over_short_cents: number | null;
  cash_over_short_cents: number | null;
  counted_scratch_cents: number | null;
  submitted_at: string;
  submitted_by: string | null;
};

export type Snapshot = {
  facts: StoreFacts[];
  messages: MessageRow[];
  cartons: Map<string, { name: string; remaining: number }[]>;
  personName: Map<string, string>;
  today: string;
  sched: ScheduleData;
  employees: Employee[];
};

/** Everything the Stores tab and a store's Today view need, for the given stores, in a few queries. */
export async function loadSnapshot(stores: Store[], now: Date): Promise<Snapshot> {
  const ids = stores.map((s) => s.id);
  const supabase = await createClient();
  const none = { data: [] as never[] };
  const today = businessDate(now);
  const dates = nowDates(now);
  const since = new Date(now.getTime() - 20 * 3_600_000).toISOString();

  const [employees, sched, messagesRaw, entriesRes, draftsRes, closesRes, flagsRes, packsRes, binsRes] = await Promise.all([
    listEmployees(),
    loadSchedule(today, addDays(today, 6)),
    loadMessages({ storeIds: ids, status: "open", limit: 200 }),
    ids.length
      ? supabase.from("time_entries").select("id, user_id, store_id, clock_in, clock_out").in("store_id", ids).or(`clock_out.is.null,clock_out.gt."${since}"`)
      : none,
    ids.length ? supabase.from("closes").select("id, store_id, current_step, pos_scratch_cents").in("store_id", ids).eq("status", "draft") : none,
    ids.length
      ? supabase
          .from("closes")
          .select("id, store_id, business_date, balanced, lottery_over_short_cents, cash_over_short_cents, counted_scratch_cents, submitted_at, submitted_by")
          .in("store_id", ids)
          .eq("status", "submitted")
          .order("submitted_at", { ascending: false })
          .limit(Math.max(40, ids.length * 30))
      : none,
    ids.length ? supabase.from("flags").select("store_id, close_id").in("store_id", ids).eq("status", "open") : none,
    ids.length ? supabase.from("packs").select("store_id, bin_id, last_counted_ticket, pack_size").in("store_id", ids).eq("status", "active") : none,
    ids.length ? supabase.from("bins").select("id, store_id, bin_no").in("store_id", ids).eq("active", true) : none,
  ]);

  const personName = new Map(employees.map((e) => [e.id, e.full_name]));
  const entries = (entriesRes.data ?? []) as Entry[];
  const drafts = (draftsRes.data ?? []) as { id: string; store_id: string; current_step: string; pos_scratch_cents: number | null }[];
  const closes = (closesRes.data ?? []) as CloseRow[];
  const flags = (flagsRes.data ?? []) as { store_id: string; close_id: string }[];
  const packs = (packsRes.data ?? []) as { store_id: string; bin_id: string; last_counted_ticket: number; pack_size: number }[];
  const bins = (binsRes.data ?? []) as { id: string; store_id: string; bin_no: number }[];
  const messages = sortForOwner(messagesRaw);

  const flagsByClose = new Map<string, number>();
  for (const f of flags) flagsByClose.set(f.close_id, (flagsByClose.get(f.close_id) ?? 0) + 1);
  const closesByStore = new Map<string, CloseRow[]>();
  for (const c of closes) closesByStore.set(c.store_id, [...(closesByStore.get(c.store_id) ?? []), c]);

  // Cartons from each store's newest close.
  const latestIds = [...closesByStore.values()].map((l) => l[0].id);
  const { data: cartonRows } = latestIds.length
    ? await supabase.from("close_carton_counts").select("close_id, brand_name, remaining").in("close_id", latestIds)
    : { data: [] };
  const storeOfClose = new Map([...closesByStore.entries()].map(([sid, l]) => [l[0].id, sid]));
  const cartons = new Map<string, { name: string; remaining: number }[]>();
  for (const r of (cartonRows ?? []) as { close_id: string; brand_name: string; remaining: number | null }[]) {
    if (r.remaining == null) continue;
    const sid = storeOfClose.get(r.close_id)!;
    cartons.set(sid, [...(cartons.get(sid) ?? []), { name: r.brand_name, remaining: r.remaining }]);
  }
  for (const list of cartons.values()) list.sort((a, b) => a.remaining - b.remaining || a.name.localeCompare(b.name));

  const roster = dayRoster(today, sched);
  const nowMin = nyMinutes(now);
  const nameOf = (id: string) => personName.get(id) ?? "Someone";

  const facts: StoreFacts[] = stores.map((s) => {
    const open = entries.filter((e) => e.store_id === s.id && !e.clock_out).sort((a, b) => a.clock_in.localeCompare(b.clock_in));
    // A draft that only holds a safe drop isn't a close in progress yet.
    const draft = drafts.find((d) => d.store_id === s.id && (d.current_step !== "pos" || d.pos_scratch_cents !== null));
    const list = closesByStore.get(s.id) ?? [];
    const last = list[0];
    const storeSched = { ...sched, shifts: sched.shifts.filter((x) => x.store_id === s.id) };
    const storePacks = packs.filter((p) => p.store_id === s.id);
    const withPack = new Set(storePacks.map((p) => p.bin_id));
    const binNo = new Map(bins.map((b) => [b.id, b.bin_no]));
    const long = open.find((e) => now.getTime() - new Date(e.clock_in).getTime() > LONG_OPEN_HOURS * 3_600_000);
    const os = (c: CloseRow) =>
      c.lottery_over_short_cents === null && c.cash_over_short_cents === null ? null : Number(c.lottery_over_short_cents ?? 0) + Number(c.cash_over_short_cents ?? 0);
    return {
      id: s.id,
      name: s.name,
      onShift: open.map((e) => ({ entryId: e.id, userId: e.user_id, name: nameOf(e.user_id), clockIn: e.clock_in })),
      closingStep: draft ? (STEP_LABEL[draft.current_step as Step] ?? draft.current_step) : null,
      today: roster
        .filter((r) => r.shift.store_id === s.id)
        .map((r) => {
          const [start, end] = shiftRange(r.shift);
          return {
            id: r.shift.id,
            name: r.shift.name,
            times: shiftLabel(r.shift),
            startMin: start,
            over: end <= nowMin,
            people: r.people.map((p) => ({ id: p.user_id, name: nameOf(p.user_id), onLeave: p.onLeave })),
            gaps: r.gaps,
          };
        }),
      weekGaps: Array.from({ length: 6 }, (_, i) => addDays(today, i + 1)).map((day) => ({ day, gaps: dayGaps(day, storeSched) })),
      lastClose: last
        ? {
            id: last.id,
            businessDate: last.business_date,
            balanced: last.balanced !== false,
            overShortCents: os(last),
            scratchCents: Number(last.counted_scratch_cents ?? 0),
            submittedAt: last.submitted_at,
            submittedBy: last.submitted_by,
            flags: flagsByClose.get(last.id) ?? 0,
          }
        : null,
      lastNightDate: dates.lastNight,
      recent: list.map((c) => c.balanced !== false && !flagsByClose.get(c.id)),
      openRequests: messages.filter((m) => m.store_id === s.id).length,
      urgentRequests: messages.filter((m) => m.store_id === s.id && m.tags.includes("urgent") && needsLook(m)).map((m) => ({ id: m.id, body: m.body })),
      lowCartons: (cartons.get(s.id) ?? []).filter((c) => c.remaining <= LOW_CARTONS),
      emptyBins: bins.filter((b) => b.store_id === s.id && !withPack.has(b.id)).map((b) => b.bin_no).sort((a, b) => a - b),
      almostOutBins: storePacks.filter(almostOut).map((p) => binNo.get(p.bin_id) ?? 0).sort((a, b) => a - b),
      activePacks: storePacks.length,
      longShift: long ? { name: nameOf(long.user_id), ms: now.getTime() - new Date(long.clock_in).getTime() } : null,
      notOpened: notOpened(
        now,
        s,
        entries.filter((e) => e.store_id === s.id).map((e) => (e.clock_out ? e.clock_in : now.toISOString())),
      ),
    };
  });

  return { facts, messages, cartons, personName, today, sched, employees };
}
