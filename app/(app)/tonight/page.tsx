import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { listManagedStoreIds, listStores } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { formatCents } from "@/lib/money";
import { hoursWorked, sortCards, tonightBusinessDate, weekStartIso, type StoreCardData } from "@/lib/tonight";

export default async function TonightPage() {
  const me = await requireProfile("manager");
  const managed = await listManagedStoreIds(me.id, me.role);
  const stores = (await listStores()).filter((s) => s.active && managed.has(s.id));
  const ids = stores.map((s) => s.id);
  const day = tonightBusinessDate();
  const weekStart = weekStartIso();
  const supabase = await createClient();

  const [closes, flags, entries] = ids.length
    ? await Promise.all([
        supabase
          .from("closes")
          .select("store_id, status, balanced, lottery_over_short_cents, cash_over_short_cents")
          .in("store_id", ids)
          .eq("business_date", day),
        supabase.from("flags").select("store_id").in("store_id", ids).eq("status", "open"),
        supabase
          .from("time_entries")
          .select("store_id, clock_in, clock_out")
          .in("store_id", ids)
          .or(`clock_out.is.null,clock_out.gt."${weekStart}"`),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];

  const cards: StoreCardData[] = stores.map((s) => {
    const mine = (closes.data ?? []).filter((c) => c.store_id === s.id);
    const submitted = mine.filter((c) => c.status === "submitted");
    const overShort = submitted.reduce(
      (sum, c) => sum + Number(c.lottery_over_short_cents ?? 0) + Number(c.cash_over_short_cents ?? 0),
      0,
    );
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
      draftOpen: mine.some((c) => c.status === "draft"),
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
      <h1 className="font-heading text-2xl font-bold">
        Tonight <span className="block text-base font-normal text-muted">{dayLabel}</span>
      </h1>
      <ul className="flex flex-col gap-3">
        {sortCards(cards).map((c) => (
          <li key={c.storeId}>
            <Link
              href={`/stores/${c.storeId}`}
              className={`flex flex-col gap-2 rounded-2xl border-4 p-4 ${c.status === "red" ? "border-warn" : c.status === "green" ? "border-ok" : "border-line"}`}
            >
              <div className="flex items-center justify-between">
                <span className="font-heading text-xl font-bold">
                  {c.number ? `#${c.number} ` : ""}
                  {c.name}
                </span>
                <span
                  className={`rounded-full px-3 py-1 text-sm font-bold text-white ${c.status === "red" ? "bg-warn" : c.status === "green" ? "bg-ok" : "bg-muted"}`}
                >
                  {c.status === "red" ? "Check" : c.status === "green" ? "Balanced" : c.draftOpen ? "Closing…" : "No close yet"}
                </span>
              </div>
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
            </Link>
          </li>
        ))}
        {cards.length === 0 && <li className="text-muted">No stores to show.</li>}
      </ul>
    </>
  );
}
