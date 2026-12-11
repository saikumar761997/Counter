import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { listManagedStoreIds, listStores } from "@/lib/data";
import { hasRoleAtLeast } from "@/lib/roles";
import { formatCents } from "@/lib/money";
import { shortStoreName, sortStores, storeColors } from "@/lib/store-colors";
import { loadSnapshot } from "@/lib/store-snapshot";
import { sortByHealth, storeHealth } from "@/lib/store-health";
import { weekBars } from "@/lib/week-bars";
import { AutoRefresh } from "@/components/now/AutoRefresh";
import { Avatar } from "@/components/ui/Avatar";

function nowMs(): number {
  return Date.now();
}

export default async function StoresPage() {
  const me = await requireProfile("manager");
  const now = new Date(nowMs());
  const [managed, all] = await Promise.all([listManagedStoreIds(me.id, me.role), listStores()]);
  const stores = sortStores(all.filter((s) => s.active && managed.has(s.id)));
  const colors = storeColors(all);
  const snap = await loadSnapshot(stores, now);
  const rows = sortByHealth(
    snap.facts.map((f) => ({
      f,
      health: storeHealth(f, { fill: (d) => `/stores/${f.id}/week${d ? `?day=${d}` : ""}`, closes: `/stores/${f.id}/closes`, requests: `/messages?store=${f.id}` }),
      bars: weekBars(f.id, snap.today, snap.sched),
    })),
  );

  return (
    <>
      <AutoRefresh renderedAt={now.getTime()} seconds={120} />
      <div>
        <p className="flex items-center gap-2 text-[13px] font-bold text-muted">
          <span className="live-dot" aria-hidden />
          {rows.length} store{rows.length === 1 ? "" : "s"} · {rows.filter((r) => r.f.onShift.length).length} with someone on now
        </p>
        <h1 className="mt-1.5 font-heading text-[31px] leading-[1.08] font-extrabold">Stores</h1>
      </div>

      <ul className="-mt-2 grid grid-cols-2 gap-2.5">
        {rows.map(({ f, health, bars }) => {
          const top = health.needs[0];
          const tone = health.tone;
          const color = colors.get(f.id)?.dot ?? "#9a9ea6";
          const lead = f.onShift[0];
          const status = top ? top.title : health.streak >= 2 ? `${health.streak} clean nights` : "All good";
          const extra =
            f.openRequests > 0
              ? `${f.openRequests} request${f.openRequests > 1 ? "s" : ""}`
              : f.lastClose && f.lastClose.businessDate >= f.lastNightDate
                ? `${formatCents(f.lastClose.scratchCents)} scratch last night`
                : f.lowCartons.length
                  ? `${f.lowCartons[0].name} low`
                  : "";
          return (
            <li key={f.id}>
              <Link
                href={`/stores/${f.id}`}
                className="relative block h-full overflow-hidden rounded-[22px] bg-white px-3.5 pt-4 pb-3.5 shadow-[0_1px_2px_rgba(20,20,10,0.04),0_4px_14px_rgba(20,20,10,0.04)] active:opacity-80"
              >
                <span className="absolute inset-x-0 top-0 h-1" style={{ background: color }} aria-hidden />
                <span className="block truncate font-heading text-[19px] font-extrabold">{shortStoreName(f.name)}</span>
                <span className="mt-0.5 block min-h-[17px] truncate text-[12.5px] font-semibold text-muted">{extra}</span>
                <span className={`mt-2.5 flex items-center gap-1.5 text-[12.5px] font-bold ${lead ? "" : "text-[#b42318]"}`}>
                  {lead ? (
                    <Avatar id={lead.userId} name={lead.name} size="size-[22px] text-[9.5px] font-extrabold" />
                  ) : (
                    <span className="grid size-[22px] place-items-center rounded-full bg-[#fef3f2] text-[11px] font-extrabold">!</span>
                  )}
                  <span className="truncate">
                    {lead ? `${f.onShift.map((p) => p.name.split(" ")[0]).slice(0, 2).join(", ")} on` : "Nobody on"}
                  </span>
                </span>
                <span className="mt-3 flex gap-[3px]" aria-label="Next 7 days coverage">
                  {bars.map((b) => (
                    <span key={b.day} className="flex h-2 flex-1 flex-col gap-[2px]">
                      {(b.segs.length ? b.segs : ["none" as const]).map((s, i) => (
                        <i key={i} className={`block flex-1 rounded-full ${s === "gap" ? "bg-[#f04438]" : s === "ok" ? "bg-[#12b76a]" : "bg-[#e6e4df]"}`} />
                      ))}
                    </span>
                  ))}
                </span>
                <span
                  className={`mt-2.5 inline-block max-w-full rounded-[10px] px-2 py-[3px] text-[11.5px] leading-snug font-extrabold ${tone === "red" ? "bg-[#fef3f2] text-[#b42318]" : tone === "amber" ? "bg-[#fffaeb] text-[#b54708]" : "bg-[#ecfdf3] text-ok"}`}
                >
                  {status}
                </span>
              </Link>
            </li>
          );
        })}
        {hasRoleAtLeast(me.role, "owner") && (
          <li>
            <Link
              href="/settings/stores"
              className="grid h-full min-h-28 place-items-center rounded-[22px] border-2 border-dashed border-[#d9d6cf] text-[14px] font-extrabold text-muted"
            >
              + Add a store
            </Link>
          </li>
        )}
      </ul>
    </>
  );
}
