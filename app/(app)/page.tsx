import Link from "next/link";
import { ChevronRight, Clock, Flame, MessageSquare, Plus, Send, Vault } from "lucide-react";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { listStores } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { hasRoleAtLeast } from "@/lib/roles";
import { formatDay, formatTime } from "@/lib/business-date";
import { Notice } from "@/components/ui/Notice";
import { ClockIn } from "@/components/home/ClockIn";
import { OpeningChecklist } from "@/components/home/OpeningChecklist";
import { ShiftTimer } from "@/components/home/ShiftTimer";
import { storeStreak, streakLine } from "@/lib/streak";
import { addSafeDrop, startClose } from "./close/actions";
import { formatCents } from "@/lib/money";
import { addShiftNote, clockOut } from "./time/actions";

function nowMs(): number {
  return Date.now();
}

function greeting(): string {
  const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(new Date()));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

type Note = { id: string; body: string; created_at: string; author: { full_name: string } | null };
type Task = { id: string; label: string; sort_order: number };

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string; msg?: string; error?: string }>;
}) {
  const me = await requireProfile();
  const { reason, msg, error } = await searchParams;
  // Owners and managers start on Now; their own clock-in lives there.
  if (hasRoleAtLeast(me.role, "manager")) {
    const qs = new URLSearchParams(Object.entries({ msg, error }).filter(([, v]) => v) as [string, string][]).toString();
    redirect(`/now${qs ? `?${qs}` : ""}`);
  }
  const supabase = await createClient();
  const [stores, openEntry, drafts] = await Promise.all([
    listStores(),
    supabase.from("time_entries").select("id, store_id, clock_in").eq("user_id", me.id).is("clock_out", null).maybeSingle(),
    supabase.from("closes").select("id, store_id, current_step").eq("status", "draft"),
  ]);
  const active = stores.filter((s) => s.active);
  const draftByStore = new Map((drafts.data ?? []).map((d) => [d.store_id as string, d]));
  const entry = openEntry.data as { id: string; store_id: string; clock_in: string } | null;
  const clockedStore = entry ? active.find((s) => s.id === entry.store_id) : undefined;

  // Notes are for the store you're at, else your home store.
  const noteStoreId = entry?.store_id ?? me.home_store_id ?? active[0]?.id ?? null;
  const noteStore = active.find((s) => s.id === noteStoreId);
  const myDraftId = entry ? (draftByStore.get(entry.store_id)?.id as string | undefined) : undefined;
  const [lastClose, notes, tasks, ticks, streak, dropsRes] = await Promise.all([
    noteStoreId
      ? supabase
          .from("closes")
          .select("note, submitted_at, submitter:profiles!closes_submitted_by_fkey(full_name)")
          .eq("store_id", noteStoreId)
          .eq("status", "submitted")
          .order("submitted_at", { ascending: false })
          .limit(1)
          .maybeSingle()
      : null,
    noteStoreId
      ? supabase
          .from("shift_notes")
          .select("id, body, created_at, author:profiles(full_name)")
          .eq("store_id", noteStoreId)
          .order("created_at", { ascending: false })
          .limit(5)
      : null,
    entry
      ? supabase
          .from("checklist_tasks")
          .select("id, label, sort_order")
          .eq("kind", "opening")
          .eq("active", true)
          .or(`store_id.is.null,store_id.eq.${entry.store_id}`)
          .order("sort_order")
          .order("created_at")
      : null,
    entry ? supabase.from("checklist_ticks").select("task_id").eq("time_entry_id", entry.id) : null,
    noteStoreId ? storeStreak(noteStoreId) : 0,
    myDraftId ? supabase.from("safe_drops").select("id, drop_time, amount_cents").eq("close_id", myDraftId).order("created_at") : null,
  ]);
  const drops = (dropsRes?.data ?? []) as { id: string; drop_time: string | null; amount_cents: number }[];
  const last = lastClose?.data as { note: string | null; submitted_at: string; submitter: { full_name: string } | null } | null;
  const recentNotes = (notes?.data ?? []) as unknown as Note[];
  const openingTasks = (tasks?.data ?? []) as Task[];
  const ticked = new Set((ticks?.data ?? []).map((t) => t.task_id as string));

  const otherDrafts = active.filter((s) => draftByStore.has(s.id) && s.id !== entry?.store_id);
  const streakMsg = noteStore ? streakLine(noteStore.name, streak) : null;
  const today = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "long", month: "short", day: "numeric" }).format(new Date());
  const hasNotes = !!last?.note || recentNotes.length > 0;

  const notesList = (
    <div className="card overflow-hidden">
      {last?.note && (
        <div className="flex gap-3 px-4 py-3.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-[#eef4ff] text-accent">
            <MessageSquare size={17} aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block whitespace-pre-wrap font-medium">{last.note}</span>
            <span className="block text-[13px] text-muted">
              {last.submitter?.full_name.split(" ")[0] ?? "Someone"} · at close · {formatDay(last.submitted_at)} {formatTime(last.submitted_at)}
            </span>
          </span>
        </div>
      )}
      {recentNotes.map((n, i) => (
        <div key={n.id} className={`flex gap-3 px-4 py-3.5 ${i || last?.note ? "border-t border-[#f0f1f4]" : ""}`}>
          <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-[#eef4ff] text-accent">
            <MessageSquare size={17} aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block whitespace-pre-wrap font-medium">{n.body}</span>
            <span className="block text-[13px] text-muted">
              {n.author?.full_name.split(" ")[0] ?? "Someone"} · {formatDay(n.created_at)} {formatTime(n.created_at)}
            </span>
          </span>
        </div>
      ))}
    </div>
  );

  const streakCard = streakMsg && (
    <div className="card flex items-center gap-3 px-4 py-3.5">
      <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-[#fffaeb] text-amber">
        <Flame size={18} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{streakMsg.title}</span>
        <span className="block text-[13px] text-muted">{streakMsg.sub}</span>
      </span>
    </div>
  );

  return (
    <>
      {reason === "forbidden" && <p className="font-medium text-warn">That page is for managers and owners.</p>}
      <Notice msg={msg} error={error} />

      {entry && clockedStore && nowMs() - new Date(entry.clock_in).getTime() > 12 * 3_600_000 && (
        <Link href="/timesheet" className="card flex items-center gap-3 px-4 py-3.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-[#fffaeb] text-amber">
            <Clock size={18} aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">Still clocked in at {clockedStore.name}</span>
            <span className="block text-[13px] text-muted">
              Since {formatDay(entry.clock_in)} {formatTime(entry.clock_in)}. Forgot to clock out? Fix it in one tap.
            </span>
          </span>
          <ChevronRight size={18} className="text-faint" aria-hidden />
        </Link>
      )}

      {entry && clockedStore ? (
        <section className="flex flex-col gap-3 rounded-[22px] bg-ink p-5 text-white shadow-[0_12px_24px_-12px_rgba(16,24,40,0.5)]">
          <div className="flex items-center justify-between">
            <span className="pill bg-[#12b76a]/20 text-[#6ce9a6]">
              <i className="size-1.5 rounded-full bg-[#32d583]" />
              On shift · {clockedStore.name}
            </span>
            <span className="text-[13px] text-[#98a2b3]">since {formatTime(entry.clock_in)}</span>
          </div>
          <p className="font-heading text-[40px] leading-none font-bold tabular-nums">
            <ShiftTimer since={entry.clock_in} />
          </p>
          <form action={startClose} className="mt-1">
            <input type="hidden" name="store_id" value={clockedStore.id} />
            <input type="hidden" name="close_id" value={draftByStore.get(clockedStore.id)?.id ?? crypto.randomUUID()} />
            <button className="flex min-h-14 w-full items-center justify-center rounded-xl bg-white text-lg font-semibold text-ink transition active:scale-[0.98]">
              {draftByStore.has(clockedStore.id) ? "Continue closing" : "Start closing"}
            </button>
          </form>
          <p className="-mt-1 text-center text-[13px] text-[#98a2b3]">About 3 minutes · saves as you go</p>
        </section>
      ) : (
        <>
          <div>
            <h1 className="font-heading text-[30px] leading-tight font-bold">
              {greeting()}, {me.full_name.split(" ")[0]}
            </h1>
            <p className="mt-1 font-medium text-muted">{today}</p>
          </div>
          <ClockIn
            stores={active.map(({ id, name, number, lat, lng, geofence_m }) => ({ id, name, number, lat, lng, geofence_m }))}
            homeStoreId={me.home_store_id}
          />
        </>
      )}

      <Link href="/messages" className="card flex items-center gap-3 px-4 py-3.5 active:bg-canvas">
        <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-[#eef4ff] text-accent">
          <Send size={17} aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Message owner</span>
          <span className="block text-[13px] text-muted">Out of something, broken, delivery came, photos</span>
        </span>
        <ChevronRight size={18} className="text-faint" aria-hidden />
      </Link>

      {entry && clockedStore && (
        <section className="card flex flex-col gap-3 p-4">
          <div className="flex items-center gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-[#f2f4f7] text-[#475467]">
              <Vault size={18} aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">Safe drop</span>
              <span className="block text-[13px] text-muted">
                {drops.length
                  ? `${drops.length} today · ${formatCents(drops.reduce((a, d) => a + d.amount_cents, 0))} · already in your close`
                  : "Log it when you drop. It goes straight into tonight's close."}
              </span>
            </span>
          </div>
          {drops.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {drops.map((d) => (
                <li key={d.id} className="pill bg-[#f2f4f7] text-[#344054]">
                  {formatCents(d.amount_cents)}
                  {d.drop_time ? ` · ${formatTime(`2000-01-01T${d.drop_time.slice(0, 5)}:00Z`, "UTC")}` : ""}
                </li>
              ))}
            </ul>
          )}
          <form action={addSafeDrop} className="flex gap-2">
            <input type="hidden" name="store_id" value={clockedStore.id} />
            <label htmlFor="drop-amount" className="sr-only">
              Drop amount
            </label>
            <div className="relative flex-1">
              <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-lg text-faint">$</span>
              <input
                id="drop-amount"
                name="amount"
                inputMode="decimal"
                autoComplete="off"
                enterKeyHint="done"
                placeholder="0.00"
                required
                className="field min-h-12 w-full pl-8 font-heading text-lg font-semibold"
              />
            </div>
            <button className="btn-primary min-h-12 px-5 text-base">Add drop</button>
          </form>
        </section>
      )}

      {otherDrafts.map((s) => (
        <form key={s.id} action={startClose}>
          <input type="hidden" name="store_id" value={s.id} />
          <input type="hidden" name="close_id" value={draftByStore.get(s.id)!.id} />
          <button className="btn-secondary w-full">Continue close · {s.name}</button>
        </form>
      ))}

      {!entry && hasNotes && (
        <section className="flex flex-col gap-2.5">
          <h2 className="section-title">From the last shift</h2>
          {notesList}
        </section>
      )}
      {!entry && streakCard}

      {entry && openingTasks.length > 0 && (
        <OpeningChecklist
          tasks={openingTasks.map(({ id, label }) => ({ id, label }))}
          done={[...ticked]}
          entryId={entry.id}
          storeId={entry.store_id}
        />
      )}

      {entry && noteStore && (
        <section className="flex flex-col gap-2.5">
          <details className="group flex flex-col gap-2.5">
            <summary className="flex cursor-pointer list-none items-baseline justify-between [&::-webkit-details-marker]:hidden">
              <h2 className="section-title">Notes for the team</h2>
              <span className="flex items-center gap-1 text-sm font-semibold text-muted group-open:hidden">
                <Plus size={15} aria-hidden /> Add
              </span>
            </summary>
            <form action={addShiftNote} className="mt-2.5 flex flex-col gap-2">
              <input type="hidden" name="store_id" value={noteStore.id} />
              <label htmlFor="note-body" className="sr-only">
                Note for the next shift
              </label>
              <textarea
                id="note-body"
                name="body"
                rows={2}
                maxLength={1000}
                placeholder="e.g. out of $20s for the safe"
                className="field py-3 text-base"
              />
              <button className="btn-secondary">Save note</button>
            </form>
          </details>
          {hasNotes ? notesList : <p className="text-sm text-muted">No notes yet. Leave one for the next shift.</p>}
        </section>
      )}
      {entry && streakCard}

      {entry && (
        <form action={clockOut} className="self-center">
          <button className="min-h-11 px-3 text-sm font-semibold text-muted">Clock out without a close</button>
        </form>
      )}

      {me.role === "shift_lead" && (
        <Link href="/bins" className="btn-ghost -ml-3 self-start">Scratch bins (activate packs)</Link>
      )}
    </>
  );
}
