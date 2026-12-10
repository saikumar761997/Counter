import Link from "next/link";
import { dayGaps } from "@/lib/schedule";
import { loadSchedule } from "@/lib/schedule-data";
import { addDays } from "@/lib/pay";
import {
  AlertTriangle,
  Boxes,
  Check,
  ChevronRight,
  Clock,
  ListChecks,
  DoorClosed,
  MessageSquareWarning,
  Moon,
  Ticket,
  UserPen,
  type LucideIcon,
} from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { listEmployees, listManagedStoreIds, listStores } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { formatCents } from "@/lib/money";
import { businessDate, formatDay, formatTime } from "@/lib/business-date";
import { STEP_LABEL, type Step } from "@/lib/close-data";
import { hoursWorked, weekStartIso } from "@/lib/tonight";
import {
  BIG_EDIT_MINUTES,
  LOW_CARTONS,
  almostOut,
  avatarColors,
  buildNeeds,
  duration,
  greeting,
  initials,
  notOpened,
  nowDates,
  shortName,
  type NeedClose,
  type NeedItem,
  type Tone,
} from "@/lib/now";
import { Notice } from "@/components/ui/Notice";
import { ClockIn } from "@/components/home/ClockIn";
import { AutoRefresh } from "@/components/now/AutoRefresh";
import { MessageList } from "@/components/messages/MessageList";
import { loadMessages, needsLook, sortForOwner, type MessageRow } from "@/lib/messages";
import { startClose } from "../close/actions";
import { clockOut, managerClockOut, reviewTimeEdit } from "../time/actions";

type Draft = { id: string; store_id: string; created_at: string; current_step: string; started_by: string | null; pos_scratch_cents: number | null };
type Entry = { id: string; user_id: string; store_id: string; clock_in: string; clock_out: string | null };
type Pack = { store_id: string; bin_id: string; last_counted_ticket: number; pack_size: number };

const TONE: Record<Tone, string> = {
  red: "bg-[#fef3f2] text-[#d92d20]",
  amber: "bg-[#fffaeb] text-amber",
  blue: "bg-[#eef4ff] text-accent",
};
const ICON: Record<NeedItem["kind"], LucideIcon> = {
  close: Ticket,
  tasks: ListChecks,
  long: Clock,
  stock: Boxes,
  edit: UserPen,
  open: DoorClosed,
  message: MessageSquareWarning,
};

function NeedsList({ items, self }: { items: NeedItem[]; self: string }) {
  return (
    <ul className="card divide-y divide-[#f0f1f4] overflow-hidden">
      {items.map((n) => {
        const Icon = ICON[n.kind];
        const head = (
          <>
            <span className={`grid size-9 shrink-0 place-items-center rounded-[11px] ${TONE[n.tone]}`}>
              <Icon size={18} strokeWidth={2} aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{n.title}</span>
              <span className="block text-[13px] text-muted">{n.detail}</span>
            </span>
          </>
        );
        if (n.kind === "long") {
          return (
            <li key={n.key}>
              <details className="group">
                <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3.5 [&::-webkit-details-marker]:hidden">
                  {head}
                  <ChevronRight size={18} className="text-faint transition group-open:rotate-90" aria-hidden />
                </summary>
                <form action={managerClockOut} className="flex flex-col gap-3 px-4 pb-4">
                  <p className="text-sm text-muted">
                    {n.person} clocked in {formatDay(n.clockIn)} at {formatTime(n.clockIn)}. When did they leave?
                  </p>
                  <input type="hidden" name="entry_id" value={n.entryId} />
                  <input type="hidden" name="back" value={self} />
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex flex-col gap-1 text-sm font-medium">
                      Date
                      <input type="date" name="date" required defaultValue={businessDate(n.suggestedOut)} className="field min-h-12 text-base" />
                    </label>
                    <label className="flex flex-col gap-1 text-sm font-medium">
                      Time
                      <input
                        type="time"
                        name="time"
                        required
                        defaultValue={new Intl.DateTimeFormat("en-GB", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(n.suggestedOut))}
                        className="field min-h-12 text-base"
                      />
                    </label>
                  </div>
                  <button className="btn-primary min-h-12 text-base">Clock out</button>
                </form>
              </details>
            </li>
          );
        }
        if (n.kind === "edit") {
          return (
            <li key={n.key} className="flex flex-col gap-3 px-4 py-3.5">
              <div className="flex items-center gap-3">{head}</div>
              <form action={reviewTimeEdit} className="grid grid-cols-2 gap-2 pl-12">
                <input type="hidden" name="entry_id" value={n.entryId} />
                <input type="hidden" name="back" value={self} />
                <button name="decision" value="ok" className="btn-secondary min-h-10 text-sm">Looks fine</button>
                <button name="decision" value="undo" className="btn-secondary min-h-10 text-sm text-warn">Undo</button>
              </form>
            </li>
          );
        }
        return (
          <li key={n.key}>
            <Link
              href={n.kind === "message" ? `/messages?store=${n.storeId}` : `/stores/${n.storeId}`}
              className="flex items-center gap-3 px-4 py-3.5 active:bg-canvas"
            >
              {head}
              {n.kind === "close" && n.amountCents != null ? (
                <span className={`font-heading font-bold ${n.amountCents < 0 ? "text-[#d92d20]" : "text-ink"}`}>{formatCents(n.amountCents)}</span>
              ) : (
                <ChevronRight size={18} className="text-faint" aria-hidden />
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function MessagesSection({
  rows,
  storeName,
  personName,
  self,
}: {
  rows: MessageRow[];
  storeName: Map<string, string>;
  personName: Map<string, string>;
  self: string;
}) {
  const fresh = rows.filter(needsLook).length;
  return (
    <section>
      <div className="mb-2.5 flex items-baseline justify-between">
        <h2 className="section-title">
          Requests{rows.length ? ` · ${rows.length} open` : ""}
          {fresh ? <span className="ml-1.5 text-accent">{fresh} new</span> : null}
        </h2>
        <Link href="/messages" className="text-[13px] font-semibold text-muted">All requests</Link>
      </div>
      {rows.length ? (
        <>
          <MessageList rows={rows.slice(0, 5)} owner storeName={storeName} personName={personName} back={self} />
          {rows.length > 5 && (
            <Link href="/messages" className="mt-2 block text-center text-sm font-semibold text-muted">
              {rows.length - 5} more open
            </Link>
          )}
        </>
      ) : (
        <p className="card px-4 py-3.5 text-muted">No open requests from the stores.</p>
      )}
    </section>
  );
}

function Avatar({ id, name, size = "size-9 text-[13px]" }: { id: string; name: string; size?: string }) {
    const c = avatarColors(id);
    return (
      <span className={`grid shrink-0 place-items-center rounded-full font-semibold ${size}`} style={{ background: c.bg, color: c.fg }}>
        {initials(name)}
      </span>
    );
  }

function nowMs(): number {
  return Date.now();
}

export default async function NowPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; msg?: string; error?: string }>;
}) {
  const me = await requireProfile("manager");
  const { view, msg, error } = await searchParams;
  const now = new Date(nowMs());
  const dates = nowDates(now);
  const showNight = view === "night" || (view !== "live" && dates.morning);
  const managed = await listManagedStoreIds(me.id, me.role);
  const allStores = (await listStores()).filter((s) => s.active);
  const stores = allStores.filter((s) => managed.has(s.id));
  const ids = stores.map((s) => s.id);
  const weekStart = weekStartIso(now);
  const supabase = await createClient();
  const none = { data: [] as never[] };

  const messagesP = loadMessages({ storeIds: ids, status: "open", limit: 200 });
  const today = businessDate(now);
  const schedP = loadSchedule(today, addDays(today, 6));
  const [employees, closesRes, draftsRes, flagsRes, entriesRes, mineRes, packsRes, binsRes, editsRes, latestRes] =
    await Promise.all([
      listEmployees(),
      ids.length
        ? supabase
            .from("closes")
            .select("id, store_id, business_date, submitted_at, balanced, lottery_over_short_cents, cash_over_short_cents, counted_scratch_cents")
            .in("store_id", ids)
            .eq("status", "submitted")
            .gte("business_date", dates.lastNight)
            .order("submitted_at")
        : none,
      ids.length
        ? supabase.from("closes").select("id, store_id, created_at, current_step, started_by, pos_scratch_cents").in("store_id", ids).eq("status", "draft")
        : none,
      ids.length ? supabase.from("flags").select("store_id, close_id, bin_no, kind").in("store_id", ids).eq("status", "open") : none,
      ids.length
        ? supabase
            .from("time_entries")
            .select("id, user_id, store_id, clock_in, clock_out")
            .in("store_id", ids)
            .or(`clock_out.is.null,clock_out.gt."${weekStart}"`)
        : none,
      supabase.from("time_entries").select("id, store_id, clock_in").eq("user_id", me.id).is("clock_out", null).maybeSingle(),
      ids.length
        ? supabase.from("packs").select("store_id, bin_id, last_counted_ticket, pack_size").in("store_id", ids).eq("status", "active")
        : none,
      ids.length ? supabase.from("bins").select("id, store_id, bin_no").in("store_id", ids).eq("active", true) : none,
      ids.length
        ? supabase
            .from("time_entries")
            .select("id, user_id, store_id, clock_in, clock_out, orig_clock_in, orig_clock_out, added_by_employee, edit_minutes, edited_by")
            .in("store_id", ids)
            .gt("edit_minutes", BIG_EDIT_MINUTES)
            .is("edit_seen_at", null)
        : none,
      ids.length
        ? supabase
            .from("closes")
            .select("id, store_id, submitted_at, lottery_over_short_cents, cash_over_short_cents, counted_scratch_cents")
            .in("store_id", ids)
            .eq("status", "submitted")
            .order("submitted_at", { ascending: false })
            .limit(Math.max(30, ids.length * 5))
        : none,
    ]);

  const messages = sortForOwner(await messagesP);
  const sched = await schedP;
  const schedMine = { ...sched, shifts: sched.shifts.filter((x) => managed.has(x.store_id)) };
  const gapDays = Array.from({ length: 7 }, (_, i) => addDays(today, i))
    .map((d) => ({ day: d, gaps: dayGaps(d, schedMine) }))
    .filter((d) => d.gaps > 0);
  const gapTotal = gapDays.reduce((n, d) => n + d.gaps, 0);
  const closes = (closesRes.data ?? []) as NeedClose[];
  const drafts = (draftsRes.data ?? []) as Draft[];
  const flags = (flagsRes.data ?? []) as { store_id: string; close_id: string; bin_no: number | null; kind: string }[];
  const entries = (entriesRes.data ?? []) as Entry[];
  const openEntries = entries.filter((e) => !e.clock_out).sort((a, b) => a.clock_in.localeCompare(b.clock_in));
  const packs = (packsRes.data ?? []) as Pack[];
  const bins = (binsRes.data ?? []) as { id: string; store_id: string; bin_no: number }[];
  const edits = ((editsRes.data ?? []) as (Parameters<typeof buildNeeds>[0]["edits"][number] & { edited_by: string | null })[]).filter(
    (e) => e.edited_by === e.user_id,
  );
  type LatestClose = { id: string; store_id: string; submitted_at: string; lottery_over_short_cents: number | null; cash_over_short_cents: number | null; counted_scratch_cents: number | null };
  const latestByStore = new Map<string, LatestClose>();
  for (const c of (latestRes.data ?? []) as LatestClose[]) {
    if (!latestByStore.has(c.store_id)) latestByStore.set(c.store_id, c);
  }

  // Carton counts from each store's newest close.
  const latestIds = [...latestByStore.values()].map((c) => c.id);
  const closeIds = closes.map((c) => c.id);
  const [cartonsRes, tasksRes, ticksRes] = await Promise.all([
    latestIds.length ? supabase.from("close_carton_counts").select("close_id, brand_name, remaining").in("close_id", latestIds) : none,
    ids.length ? supabase.from("checklist_tasks").select("id, store_id").eq("kind", "closing").eq("active", true) : none,
    closeIds.length ? supabase.from("checklist_ticks").select("close_id, task_id").eq("kind", "closing").in("close_id", closeIds) : none,
  ]);
  const storeOfClose = new Map([...latestByStore.entries()].map(([sid, c]) => [c.id, sid]));
  const cartons = ((cartonsRes.data ?? []) as { close_id: string; brand_name: string; remaining: number | null }[])
    .filter((c) => c.remaining != null)
    .map((c) => ({ store_id: storeOfClose.get(c.close_id)!, name: c.brand_name, remaining: c.remaining as number }));
  const tasks = (tasksRes.data ?? []) as { id: string; store_id: string | null }[];
  const ticks = (ticksRes.data ?? []) as { close_id: string; task_id: string }[];
  const skippedByClose = new Map<string, { skipped: number; total: number }>();
  for (const c of closes) {
    const mineTasks = tasks.filter((t) => t.store_id == null || t.store_id === c.store_id);
    if (!mineTasks.length) continue;
    const done = new Set(ticks.filter((t) => t.close_id === c.id).map((t) => t.task_id));
    skippedByClose.set(c.id, { skipped: mineTasks.filter((t) => !done.has(t.id)).length, total: mineTasks.length });
  }

  const activeBinIds = new Set(packs.map((p) => p.bin_id));
  const emptyBins = bins.filter((b) => !activeBinIds.has(b.id)).map((b) => ({ store_id: b.store_id, bin_no: b.bin_no }));
  const storeName = new Map(stores.map((s) => [s.id, s.name]));
  const personName = new Map(employees.map((e) => [e.id, e.full_name]));
  const lastCloseAt = new Map([...latestByStore.entries()].map(([sid, c]) => [sid, c.submitted_at]));

  const needs = buildNeeds({
    now,
    storeName,
    personName,
    dates,
    closes,
    openFlags: flags,
    skippedByClose,
    openEntries,
    lastCloseAt,
    lowCartons: cartons.filter((c) => c.remaining <= LOW_CARTONS),
    emptyBins,
    edits,
    notOpenedStores: stores
      // Someone still clocked in from earlier counts as open.
      .filter((s) =>
        notOpened(
          now,
          s,
          entries.filter((e) => e.store_id === s.id).map((e) => (e.clock_out ? e.clock_in : now.toISOString())),
        ),
      )
      .map((s) => ({ store_id: s.id, opens_at: s.opens_at! })),
    urgentMessages: messages.filter((m) => m.tags.includes("urgent") && needsLook(m)),
    formatTime,
    formatDay,
    money: formatCents,
  });

  const myEntry = mineRes.data as { id: string; store_id: string; clock_in: string } | null;
  const myStore = myEntry ? allStores.find((s) => s.id === myEntry.store_id) : undefined;
  const myDraft = myEntry ? drafts.find((d) => d.store_id === myEntry.store_id) : undefined;
  const storesOpen = new Set(openEntries.map((e) => e.store_id)).size;
  const self = `/now${view ? `?view=${view}` : ""}`;
  const dayLabel = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "long", month: "short", day: "numeric" }).format(now);

  // Last night's summary (shown first until noon).
  const nightCloses = closes.filter((c) => c.business_date === dates.lastNight);
  const nightByStore = new Map<string, NeedClose[]>();
  for (const c of nightCloses) nightByStore.set(c.store_id, [...(nightByStore.get(c.store_id) ?? []), c]);
  const nightBalanced = stores.filter((s) => {
    const list = nightByStore.get(s.id);
    return list?.length && list.every((c) => c.balanced);
  }).length;
  const nightNet = nightCloses.reduce((sum, c) => sum + Number(c.lottery_over_short_cents ?? 0) + Number(c.cash_over_short_cents ?? 0), 0);
  // Closes without a till report (the default since 2026-12-10) have no over/short: show scratch sold instead.
  const hasOs = (c: { lottery_over_short_cents: number | null; cash_over_short_cents: number | null }) =>
    c.lottery_over_short_cents !== null || c.cash_over_short_cents !== null;
  const nightAnyOs = nightCloses.some(hasOs);
  const nightSold = nightCloses.reduce((sum, c) => sum + Number(c.counted_scratch_cents ?? 0), 0);
  const nightLast = nightCloses.length ? nightCloses[nightCloses.length - 1].submitted_at : null;

  const Toggle = (
    <div className="flex rounded-xl bg-[#eceef2] p-[3px]" role="tablist">
      {(
        [
          ["night", "Last night"],
          ["live", "Live now"],
        ] as const
      ).map(([v, label]) => {
        const on = (v === "night") === showNight;
        return (
          <Link
            key={v}
            href={`/now?view=${v}`}
            role="tab"
            aria-selected={on}
            className={`flex-1 rounded-[9px] py-2 text-center text-sm font-semibold transition ${on ? "bg-white text-ink shadow-[0_1px_2px_rgba(16,24,40,0.08)]" : "text-muted"}`}
          >
            {label}
          </Link>
        );
      })}
    </div>
  );

  // ---------- Morning: last night first ----------
  if (showNight) {
    const otherNeeds = needs.filter((n) => n.kind !== "close" && n.kind !== "tasks");
    return (
      <>
        <Notice msg={msg} error={error} />
        <div>
          <h1 className="font-heading text-[30px] leading-tight font-bold">
            {greeting(now)}, {me.full_name.split(" ")[0]}
          </h1>
          <p className="mt-1 text-[15px] font-medium text-muted">Here&apos;s how last night closed</p>
        </div>
        {Toggle}
        <section className="card p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[13px] font-semibold text-muted">
              <Moon size={15} aria-hidden /> Last night · {formatDay(dates.lastNight)}
            </span>
            {nightCloses.length ? (
              <span className={`pill ${nightBalanced === stores.length ? "bg-[#ecfdf3] text-ok" : "bg-[#fffaeb] text-amber"}`}>
                <span className="size-1.5 rounded-full bg-current" />
                {nightAnyOs ? `${nightBalanced} of ${stores.length} balanced` : `${nightByStore.size} of ${stores.length} closed`}
              </span>
            ) : (
              <span className="pill bg-[#f2f4f7] text-muted">No closes</span>
            )}
          </div>
          <div className="mt-4 flex gap-8">
            <div>
              <p className="text-xs font-medium tracking-wide text-faint uppercase">{nightAnyOs ? "Net over/short" : "Scratch sold"}</p>
              <p className={`font-heading text-[32px] font-bold ${nightAnyOs && nightNet < 0 ? "text-[#d92d20]" : ""}`}>
                {!nightCloses.length ? "—" : formatCents(nightAnyOs ? nightNet : nightSold)}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium tracking-wide text-faint uppercase">Last close</p>
              <p className="font-heading text-[32px] font-bold">{nightLast ? formatTime(nightLast) : "—"}</p>
            </div>
          </div>
        </section>
        <ul className="card divide-y divide-[#f0f1f4] overflow-hidden">
          {stores.map((s) => {
            const list = nightByStore.get(s.id) ?? [];
            const bad = list.filter((c) => !c.balanced);
            const skipped = list.reduce((n, c) => n + (skippedByClose.get(c.id)?.skipped ?? 0), 0);
            const openBins = [
              ...new Set(flags.filter((f) => list.some((c) => c.id === f.close_id) && f.bin_no != null).map((f) => f.bin_no as number)),
            ].sort((a, b) => a - b);
            const os = bad.reduce((n, c) => n + Number(c.lottery_over_short_cents ?? 0) + Number(c.cash_over_short_cents ?? 0), 0);
            const tone: Tone | "ok" | "none" = !list.length ? "none" : bad.length ? "red" : "ok";
            const detail = !list.length
              ? "No close submitted"
              : bad.length
                ? `${formatCents(os)}${openBins.length ? ` · Bin${openBins.length > 1 ? "s" : ""} ${openBins.join(", ")} to recount` : ""}`
                : `${list.some(hasOs) ? "Balanced" : `Scratch sold ${formatCents(list.reduce((n, c) => n + Number(c.counted_scratch_cents ?? 0), 0))}`} · ${formatTime(list[list.length - 1].submitted_at)}${skipped ? ` · ${skipped} task${skipped > 1 ? "s" : ""} skipped` : ""}`;
            return (
              <li key={s.id}>
                <Link href={`/stores/${s.id}`} className="flex items-center gap-3 px-4 py-3.5 active:bg-canvas">
                  <span
                    className={`grid size-9 shrink-0 place-items-center rounded-[11px] ${tone === "red" ? TONE.red : tone === "ok" ? "bg-[#ecfdf3] text-ok" : "bg-[#f2f4f7] text-muted"}`}
                  >
                    {tone === "red" ? <AlertTriangle size={18} aria-hidden /> : tone === "ok" ? <Check size={18} aria-hidden /> : <Clock size={18} aria-hidden />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{s.name}</span>
                    <span className="block text-[13px] text-muted">{detail}</span>
                  </span>
                  <ChevronRight size={18} className="text-faint" aria-hidden />
                </Link>
              </li>
            );
          })}
          {stores.length === 0 && <li className="px-4 py-4 text-muted">No stores to show.</li>}
        </ul>
        {otherNeeds.length > 0 && (
          <section>
            <h2 className="section-title mb-2.5">Also needs you</h2>
            <NeedsList items={otherNeeds} self={self} />
          </section>
        )}
        {messages.some(needsLook) && <MessagesSection rows={messages} storeName={storeName} personName={personName} self={self} />}
        <AutoRefresh renderedAt={now.getTime()} seconds={120} />
      </>
    );
  }

  // ---------- Live ----------
  return (
    <>
      <Notice msg={msg} error={error} />
      <div>
        <AutoRefresh renderedAt={now.getTime()} />
        <h1 className="mt-2.5 font-heading text-[30px] leading-tight font-bold">
          {greeting(now)}, {me.full_name.split(" ")[0]}
        </h1>
        <p className="mt-1 text-[15px] font-medium text-muted">
          {dayLabel} · {stores.length} store{stores.length === 1 ? "" : "s"}
        </p>
      </div>

      <div className="grid grid-cols-3 gap-2.5">
        {(
          [
            [storesOpen, "Stores open", ""],
            [openEntries.length, "On shift", ""],
            [needs.length, "Need you", needs.length ? "text-amber" : "text-ok"],
          ] as const
        ).map(([n, label, color]) => (
          <div key={label} className="card px-3.5 py-3">
            <p className={`font-heading text-2xl font-bold ${color}`}>{n}</p>
            <p className="text-xs font-medium text-muted">{label}</p>
          </div>
        ))}
      </div>

      <section>
        <h2 className="section-title mb-2.5">Needs you</h2>
        {needs.length ? (
          <NeedsList items={needs} self={self} />
        ) : (
          <div className="card flex items-center gap-3 px-4 py-3.5">
            <span className="grid size-9 place-items-center rounded-[11px] bg-[#ecfdf3] text-ok">
              <Check size={18} aria-hidden />
            </span>
            <span className="font-semibold">All clear. Nothing needs you right now.</span>
          </div>
        )}
      </section>

      {gapDays.length > 0 && (
        <Link
          href={`/settings/employees/shifts?day=${gapDays[0].day}`}
          className="-mt-3 flex items-center gap-3 rounded-2xl border border-[#fecdca] bg-[#fef3f2] px-4 py-3 active:opacity-80"
        >
          <span aria-hidden>📅</span>
          <span className="flex-1">
            <span className="block font-semibold text-[#b42318]">
              {gapTotal} {gapTotal === 1 ? "shift needs" : "shifts need"} someone this week
            </span>
            <span className="block text-[13px] text-[#b42318]/80">First: {formatDay(gapDays[0].day)}. Tap to fill.</span>
          </span>
          <ChevronRight size={18} className="text-[#b42318]" aria-hidden />
        </Link>
      )}

      <MessagesSection rows={messages} storeName={storeName} personName={personName} self={self} />

      <section>
        <div className="mb-2.5 flex items-baseline justify-between">
          <h2 className="section-title">Stores now</h2>
          <Link href="/stores" className="text-[13px] font-semibold text-muted">All stores</Link>
        </div>
        <ul className="card divide-y divide-[#f0f1f4] overflow-hidden">
          {stores.map((s) => {
            const on = openEntries.filter((e) => e.store_id === s.id);
            // A draft that only holds a safe drop from earlier in the day isn't a close in progress yet.
            const draft = drafts.find((d) => d.store_id === s.id && (d.current_step !== "pos" || d.pos_scratch_cents !== null));
            const tonight = closes.filter((c) => c.store_id === s.id && c.business_date === dates.live);
            const last = latestByStore.get(s.id);
            const lastOs = last && hasOs(last) ? Number(last.lottery_over_short_cents ?? 0) + Number(last.cash_over_short_cents ?? 0) : null;
            const lastSold = last && !hasOs(last) ? Number(last.counted_scratch_cents ?? 0) : null;
            const openFlags = flags.filter((f) => f.store_id === s.id).length;
            const hours = hoursWorked(entries.filter((e) => e.store_id === s.id), weekStart, now);
            const pill = draft
              ? { cls: "bg-[#eef4ff] text-accent", text: `Closing · ${STEP_LABEL[draft.current_step as Step] ?? draft.current_step}` }
              : on.length
                ? { cls: "bg-[#ecfdf3] text-ok", text: "Open" }
                : tonight.length
                  ? tonight.every((c) => c.balanced)
                    ? { cls: "bg-[#ecfdf3] text-ok", text: tonight.some(hasOs) ? "Closed · Balanced" : "Closed" }
                    : { cls: "bg-[#fef3f2] text-[#d92d20]", text: "Closed · Check" }
                  : { cls: "bg-[#f2f4f7] text-muted", text: "No one on" };
            const names = on.map((e) => personName.get(e.user_id)?.split(" ")[0] ?? "Someone");
            return (
              <li key={s.id}>
                <Link href={`/stores/${s.id}`} className="block p-4 active:bg-canvas">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-heading text-base font-bold">
                      {s.name}
                      {s.number && <span className="ml-1 text-[13px] font-medium text-faint">#{s.number}</span>}
                    </span>
                    <span className={`pill ${pill.cls}`}>
                      <span className="size-1.5 rounded-full bg-current" />
                      {pill.text}
                    </span>
                  </div>
                  {on.length > 0 && (
                    <div className="mt-2.5 flex items-center gap-2 text-[13px] font-medium text-[#475467]">
                      <span className="flex">
                        {on.slice(0, 3).map((e, i) => (
                          <span key={e.id} className={i ? "-ml-1.5" : ""}>
                            <span className="block rounded-full ring-2 ring-white">
                              <Avatar id={e.user_id} name={personName.get(e.user_id) ?? ""} size="size-6 text-[10px]" />
                            </span>
                          </span>
                        ))}
                      </span>
                      <span className="truncate">
                        {names.slice(0, 2).join(", ")}
                        {names.length > 2 ? ` +${names.length - 2}` : ""} · since {formatTime(on[0].clock_in)}
                      </span>
                    </div>
                  )}
                  <div className="mt-3 grid grid-cols-3 rounded-xl bg-[#f9fafb] px-3 py-2.5">
                    <div>
                      <p className="text-[11px] font-medium tracking-wide text-faint uppercase">{lastSold != null ? "Scratch sold" : "Last close"}</p>
                      <p className={`font-heading font-bold ${lastOs != null && lastOs < 0 ? "text-[#d92d20]" : ""}`}>
                        {lastSold != null ? formatCents(lastSold) : lastOs == null ? "—" : formatCents(lastOs)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium tracking-wide text-faint uppercase">Flags</p>
                      <p className={`font-heading font-bold ${openFlags ? "text-amber" : ""}`}>{openFlags}</p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium tracking-wide text-faint uppercase">Hours wk</p>
                      <p className="font-heading font-bold">{hours}</p>
                    </div>
                  </div>
                </Link>
              </li>
            );
          })}
          {stores.length === 0 && <li className="px-4 py-4 text-muted">No stores to show.</li>}
        </ul>
      </section>

      <section>
        <div className="mb-2.5 flex items-baseline justify-between">
          <h2 className="section-title">On shift now</h2>
          <Link href="/timesheet" className="text-[13px] font-semibold text-muted">Timesheets</Link>
        </div>
        {openEntries.length ? (
          <ul className="card divide-y divide-[#f0f1f4] overflow-hidden">
            {openEntries.map((e) => {
              const ms = now.getTime() - new Date(e.clock_in).getTime();
              const long = ms > 12 * 3_600_000;
              return (
                <li key={e.id} className="flex items-center gap-3 px-4 py-3">
                  <Avatar id={e.user_id} name={personName.get(e.user_id) ?? ""} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{shortName(personName.get(e.user_id))}</span>
                    <span className="block text-[13px] text-muted">
                      {storeName.get(e.store_id) ?? "Store"} · since {formatTime(e.clock_in)}
                    </span>
                  </span>
                  <span className={`text-sm font-semibold tabular-nums ${long ? "text-amber" : "text-[#344054]"}`}>{duration(ms)}</span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="card px-4 py-3.5 text-muted">No one is clocked in right now.</p>
        )}
      </section>

      <section>
        <div className="mb-2.5 flex items-baseline justify-between">
          <h2 className="section-title">Stock</h2>
          <Link href="/stock" className="text-[13px] font-semibold text-muted">All stock</Link>
        </div>
        <Link href="/stock" className="card block p-4 active:bg-canvas">
          <div className="flex items-baseline justify-between">
            <span className="font-semibold">Scratch packs</span>
            <span className="text-[13px] text-muted">from last close</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
            <span>
              <span className="font-heading text-[30px] font-bold">{packs.length}</span>
              <span className="ml-1 text-[13px] text-muted">active</span>
            </span>
            <span>
              <span className={`font-heading text-[30px] font-bold ${packs.some(almostOut) ? "text-amber" : ""}`}>{packs.filter(almostOut).length}</span>
              <span className="ml-1 text-[13px] text-muted">almost out</span>
            </span>
            <span>
              <span className={`font-heading text-[30px] font-bold ${emptyBins.length ? "text-[#d92d20]" : ""}`}>{emptyBins.length}</span>
              <span className="ml-1 text-[13px] text-muted">empty bin{emptyBins.length === 1 ? "" : "s"}</span>
            </span>
          </div>
          {cartons.length > 0 && (
            <div className="mt-4 border-t border-[#f0f1f4] pt-3">
              <p className="font-semibold">Cartons, lowest first</p>
              <ul className="mt-2.5 flex flex-col gap-2.5">
                {[...cartons]
                  .sort((a, b) => a.remaining - b.remaining)
                  .slice(0, 3)
                  .map((c) => (
                    <li key={`${c.store_id}-${c.name}`}>
                      <div className="flex justify-between text-[13px] font-medium text-[#344054]">
                        <span>
                          {c.name} · {storeName.get(c.store_id)}
                        </span>
                        <b>{c.remaining}</b>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#f2f4f7]">
                        <i
                          className={`block h-full rounded-full ${c.remaining <= LOW_CARTONS ? "bg-[#f79009]" : "bg-[#12b76a]"}`}
                          style={{ width: `${Math.min(100, Math.max(6, (c.remaining / 25) * 100))}%` }}
                        />
                      </div>
                    </li>
                  ))}
              </ul>
            </div>
          )}
        </Link>
      </section>

      {dates.lastNight && (
        <Link href="/now?view=night" className="flex items-center justify-center gap-1.5 text-sm font-semibold text-muted">
          <Moon size={15} aria-hidden /> See last night&apos;s results
        </Link>
      )}

      <section className="flex flex-col gap-3 border-t border-line pt-5">
        {myEntry && myStore ? (
          <>
            <p className="text-sm text-muted">
              You&apos;re clocked in at {myStore.name} since {formatTime(myEntry.clock_in)}.
            </p>
            <form action={startClose}>
              <input type="hidden" name="store_id" value={myStore.id} />
              <input type="hidden" name="close_id" value={myDraft?.id ?? crypto.randomUUID()} />
              <button className="btn-primary w-full">{myDraft ? "Continue close" : "Close my shift"}</button>
            </form>
            <form action={clockOut}>
              <input type="hidden" name="back" value="/now" />
              <button className="btn-secondary w-full">Clock out</button>
            </form>
          </>
        ) : (
          <details>
            <summary className="btn-ghost -mx-3 inline-flex cursor-pointer items-center">I&apos;m working a shift</summary>
            <div className="mt-3">
              <ClockIn
                stores={allStores.map(({ id, name, number, lat, lng, geofence_m }) => ({ id, name, number, lat, lng, geofence_m }))}
                homeStoreId={me.home_store_id}
              />
            </div>
          </details>
        )}
      </section>
    </>
  );
}
