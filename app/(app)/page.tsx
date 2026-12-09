import Link from "next/link";
import { ChevronRight, Clock } from "lucide-react";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { listAccess, listActiveCovers, listStores } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { hasRoleAtLeast } from "@/lib/roles";
import { formatDay, formatTime } from "@/lib/business-date";
import { Notice } from "@/components/ui/Notice";
import { ClockIn } from "@/components/home/ClockIn";
import { startClose } from "./close/actions";
import { addShiftNote, clockOut, toggleOpeningTask } from "./time/actions";

function nowMs(): number {
  return Date.now();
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
  const [stores, access, covers, openEntry, drafts] = await Promise.all([
    listStores(),
    listAccess(me.id),
    listActiveCovers(me.id),
    supabase.from("time_entries").select("id, store_id, clock_in").eq("user_id", me.id).is("clock_out", null).maybeSingle(),
    supabase.from("closes").select("id, store_id, current_step").eq("status", "draft"),
  ]);
  const active = stores.filter((s) => s.active);
  const allowed = new Set(access.filter((a) => a.kind === "allowed").map((a) => a.store_id));
  const managed = new Set(access.filter((a) => a.kind === "manages").map((a) => a.store_id));
  const draftByStore = new Map((drafts.data ?? []).map((d) => [d.store_id as string, d]));
  const entry = openEntry.data as { id: string; store_id: string; clock_in: string } | null;
  const clockedStore = entry ? active.find((s) => s.id === entry.store_id) : undefined;

  // Notes are for the store you're at, else your home store.
  const noteStoreId = entry?.store_id ?? me.home_store_id ?? active[0]?.id ?? null;
  const noteStore = active.find((s) => s.id === noteStoreId);
  const [lastClose, notes, tasks, ticks] = await Promise.all([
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
  ]);
  const last = lastClose?.data as { note: string | null; submitted_at: string; submitter: { full_name: string } | null } | null;
  const recentNotes = (notes?.data ?? []) as unknown as Note[];
  const openingTasks = (tasks?.data ?? []) as Task[];
  const ticked = new Set((ticks?.data ?? []).map((t) => t.task_id as string));

  function tag(id: string): string {
    if (id === me.home_store_id) return "My store";
    const cover = covers.find((c) => c.store_id === id);
    if (cover) return `Covering until ${formatTime(cover.expires_at)}`;
    if (managed.has(id) || allowed.has(id)) return "Can work here";
    return "Can work here";
  }
  const otherDrafts = active.filter((s) => draftByStore.has(s.id) && s.id !== entry?.store_id);

  return (
    <>
      {reason === "forbidden" && <p className="font-medium text-warn">That page is for managers and owners.</p>}
      <Notice msg={msg} error={error} />
      <h1 className="font-heading text-[30px] leading-tight font-bold">Hi, {me.full_name.split(" ")[0]}</h1>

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
        <section className="flex flex-col gap-3">
          <p className="text-sm text-muted">
            Clocked in at {clockedStore.name} since {formatTime(entry.clock_in)}.
          </p>
          <form action={startClose}>
            <input type="hidden" name="store_id" value={clockedStore.id} />
            <input type="hidden" name="close_id" value={draftByStore.get(clockedStore.id)?.id ?? crypto.randomUUID()} />
            <button className="btn-primary w-full text-xl">
              {draftByStore.has(clockedStore.id) ? "Continue close" : "Close my shift"}
            </button>
          </form>
          <form action={clockOut}>
            <button className="btn-secondary w-full">Clock out without a close</button>
          </form>
        </section>
      ) : (
        <section className="flex flex-col gap-3">
          <ClockIn
            stores={active.map(({ id, name, number, lat, lng, geofence_m }) => ({ id, name, number, lat, lng, geofence_m }))}
            homeStoreId={me.home_store_id}
          />
        </section>
      )}

      {otherDrafts.map((s) => (
        <form key={s.id} action={startClose}>
          <input type="hidden" name="store_id" value={s.id} />
          <input type="hidden" name="close_id" value={draftByStore.get(s.id)!.id} />
          <button className="btn-secondary w-full">Continue close · {s.name}</button>
        </form>
      ))}

      {entry && openingTasks.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="section-title">
            Opening checklist{" "}
            <span className="text-sm font-normal text-muted">
              {openingTasks.filter((t) => ticked.has(t.id)).length} of {openingTasks.length}
            </span>
          </h2>
          {openingTasks.map((t) => {
            const done = ticked.has(t.id);
            return (
              <form key={t.id} action={toggleOpeningTask}>
                <input type="hidden" name="task_id" value={t.id} />
                <input type="hidden" name="entry_id" value={entry.id} />
                <input type="hidden" name="store_id" value={entry.store_id} />
                <input type="hidden" name="label" value={t.label} />
                <input type="hidden" name="done" value={done ? "1" : "0"} />
                <button
                  className={`flex min-h-12 w-full items-center gap-3 rounded-2xl border bg-white px-4 text-left ${
                    done ? "border-ok/40 bg-ok/5" : "border-line"
                  }`}
                  aria-pressed={done}
                >
                  <span
                    className={`flex size-6 shrink-0 items-center justify-center rounded-md border-2 font-bold ${
                      done ? "border-ok bg-ok text-white" : "border-line"
                    }`}
                  >
                    {done ? "✓" : ""}
                  </span>
                  <span className={done ? "text-muted line-through" : "font-medium"}>{t.label}</span>
                </button>
              </form>
            );
          })}
        </section>
      )}

      {noteStore && (
        <section className="flex flex-col gap-2">
          <h2 className="section-title">Notes · {noteStore.name}</h2>
          {last?.note && (
            <div className="rounded-xl bg-canvas px-4 py-3">
              <p className="text-sm text-muted">
                Last close · {last.submitter?.full_name ?? "Someone"} · {formatDay(last.submitted_at)} {formatTime(last.submitted_at)}
              </p>
              <p className="whitespace-pre-wrap">{last.note}</p>
            </div>
          )}
          {recentNotes.map((n) => (
            <div key={n.id} className="card px-4 py-3">
              <p className="text-sm text-muted">
                {n.author?.full_name ?? "Someone"} · {formatDay(n.created_at)} {formatTime(n.created_at)}
              </p>
              <p className="whitespace-pre-wrap">{n.body}</p>
            </div>
          ))}
          {!last?.note && recentNotes.length === 0 && <p className="text-sm text-muted">No notes yet.</p>}
          <form action={addShiftNote} className="flex flex-col gap-2">
            <input type="hidden" name="store_id" value={noteStore.id} />
            <label htmlFor="note-body" className="sr-only">
              Note for the next shift
            </label>
            <textarea
              id="note-body"
              name="body"
              rows={2}
              maxLength={1000}
              placeholder="Note for the next shift (e.g. out of 20s for the safe)"
              className="field py-3 text-base"
            />
            <button className="btn-secondary">Add note</button>
          </form>
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="section-title">Your stores</h2>
        {active.map((s) => (
          <div key={s.id} className="flex min-h-12 items-center justify-between card px-4">
            <span className="font-semibold">
              {s.number ? `#${s.number} ` : ""}
              {s.name}
            </span>
            <span className="text-sm text-muted">{tag(s.id)}</span>
          </div>
        ))}
      </section>

      {me.role === "shift_lead" && (
        <Link href="/bins" className="btn-ghost -ml-3 self-start">Scratch bins (activate packs)</Link>
      )}
    </>
  );
}
