import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { listManagedStoreIds, listStores } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { formatCents } from "@/lib/money";
import { formatTime } from "@/lib/business-date";
import { STEP_LABEL, type Step } from "@/lib/close-data";
import { hoursWorked, sortCards, tonightBusinessDate, weekStartIso, type StoreCardData } from "@/lib/tonight";
import { Notice } from "@/components/ui/Notice";
import { ClockIn } from "@/components/home/ClockIn";
import { startClose } from "../close/actions";
import { clockOut } from "../time/actions";

type Draft = { id: string; store_id: string; created_at: string; current_step: string; starter: { full_name: string } | null };

export default async function TonightPage({ searchParams }: { searchParams: Promise<{ msg?: string; error?: string }> }) {
  const me = await requireProfile("manager");
  const { msg, error } = await searchParams;
  const managed = await listManagedStoreIds(me.id, me.role);
  const allStores = (await listStores()).filter((s) => s.active);
  const stores = allStores.filter((s) => managed.has(s.id));
  const ids = stores.map((s) => s.id);
  const day = tonightBusinessDate();
  const weekStart = weekStartIso();
  const supabase = await createClient();

  const [closes, drafts, flags, entries, mine] = await Promise.all([
    ids.length
      ? supabase
          .from("closes")
          .select("store_id, status, balanced, lottery_over_short_cents, cash_over_short_cents")
          .in("store_id", ids)
          .eq("business_date", day)
          .eq("status", "submitted")
      : { data: [] },
    ids.length
      ? supabase
          .from("closes")
          .select("id, store_id, created_at, current_step, starter:profiles!closes_started_by_fkey(full_name)")
          .in("store_id", ids)
          .eq("status", "draft")
      : { data: [] },
    ids.length ? supabase.from("flags").select("store_id").in("store_id", ids).eq("status", "open") : { data: [] },
    ids.length
      ? supabase
          .from("time_entries")
          .select("store_id, clock_in, clock_out")
          .in("store_id", ids)
          .or(`clock_out.is.null,clock_out.gt."${weekStart}"`)
      : { data: [] },
    supabase.from("time_entries").select("id, store_id, clock_in").eq("user_id", me.id).is("clock_out", null).maybeSingle(),
  ]);
  const draftList = (drafts.data ?? []) as unknown as Draft[];
  const myEntry = mine.data as { id: string; store_id: string; clock_in: string } | null;
  const myStore = myEntry ? allStores.find((s) => s.id === myEntry.store_id) : undefined;
  const myDraft = myEntry ? draftList.find((d) => d.store_id === myEntry.store_id) : undefined;

  const cards: StoreCardData[] = stores.map((s) => {
    const submitted = (closes.data ?? []).filter((c) => c.store_id === s.id);
    const overShort = submitted.reduce(
      (sum, c) => sum + Number(c.lottery_over_short_cents ?? 0) + Number(c.cash_over_short_cents ?? 0),
      0,
    );
    const d = draftList.find((x) => x.store_id === s.id);
    return {
      storeId: s.id,
      name: s.name,
      number: s.number,
      status: submitted.length === 0 ? "waiting" : submitted.every((c) => c.balanced) ? "green" : "red",
      closes: submitted.length,
      overShortCents: overShort,
      openFlags: (flags.data ?? []).filter((f) => f.store_id === s.id).length,
      hoursThisWeek: hoursWorked(
        (entries.data ?? []).filter((e) => e.store_id === s.id) as { clock_in: string; clock_out: string | null }[],
        weekStart,
      ),
      draftOpen: !!d,
      draft: d
        ? { by: d.starter?.full_name.split(" ")[0] ?? "Someone", startedAt: d.created_at, step: STEP_LABEL[d.current_step as Step] ?? d.current_step }
        : null,
    };
  });

  const dayLabel = new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

  return (
    <>
      <Notice msg={msg} error={error} />
      <h1 className="font-heading text-2xl font-bold">
        Tonight <span className="block text-base font-normal text-muted">{dayLabel}</span>
      </h1>
      <ul className="flex flex-col gap-3">
        {sortCards(cards).map((c) => (
          <li key={c.storeId}>
            <Link
              href={`/stores/${c.storeId}`}
              className={`flex select-none flex-col gap-2 rounded-2xl border-4 p-4 [-webkit-touch-callout:none] active:bg-line/40 ${c.status === "red" ? "border-warn" : c.status === "green" ? "border-ok" : "border-line"}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-heading text-xl font-bold">
                  {c.number ? `#${c.number} ` : ""}
                  {c.name}
                </span>
                <span
                  className={`shrink-0 rounded-full px-3 py-1 text-sm font-bold text-white ${c.status === "red" ? "bg-warn" : c.status === "green" ? "bg-ok" : c.draftOpen ? "bg-accent" : "bg-muted"}`}
                >
                  {c.status === "red" ? "Check" : c.status === "green" ? "Balanced" : c.draftOpen ? "Closing…" : "No close yet"}
                </span>
              </div>
              {c.draft && (
                <p className="text-sm">
                  Closing… {c.draft.by}, started {formatTime(c.draft.startedAt)} · on {c.draft.step}
                </p>
              )}
              <div className="grid grid-cols-3 gap-2 text-sm">
                <span>
                  <span className="block text-muted">Over/short</span>
                  <span className={`font-heading text-lg font-bold ${c.overShortCents < 0 ? "text-warn" : ""}`}>
                    {c.closes ? formatCents(c.overShortCents) : "—"}
                  </span>
                </span>
                <span>
                  <span className="block text-muted">Open flags</span>
                  <span className={`font-heading text-lg font-bold ${c.openFlags ? "text-warn" : ""}`}>{c.openFlags}</span>
                </span>
                <span>
                  <span className="block text-muted">Hours (week)</span>
                  <span className="font-heading text-lg font-bold">{c.hoursThisWeek}</span>
                </span>
              </div>
              <span className="text-sm font-semibold text-accent">Open store →</span>
            </Link>
          </li>
        ))}
        {cards.length === 0 && <li className="text-muted">No stores to show.</li>}
      </ul>

      <section className="flex flex-col gap-3 border-t border-line pt-4">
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
