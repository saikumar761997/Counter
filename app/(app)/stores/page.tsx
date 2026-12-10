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
      <div className="-mt-2">
        <h1 className="font-heading text-[28px] leading-tight font-extrabold tracking-[-0.02em]">Stores</h1>
        <p className="text-[13px] font-semibold text-muted">Bars show the next 7 days. Red means a shift nobody has.</p>
      </div>

      <ul className="-mt-2 grid grid-cols-2 gap-2.5">
        {rows.map(({ f, health, bars }) => {
          const top = health.needs[0];
          const tone = health.tone;
          const status = top
            ? top.title
            : health.streak >= 2
              ? `✓ ${health.streak} clean nights`
              : "✓ All good";
          const who = f.onShift.length ? `${f.onShift.map((p) => p.name.split(" ")[0]).slice(0, 2).join(", ")} on` : "Nobody on";
          const extra =
            f.openRequests > 0
              ? `${f.openRequests} request${f.openRequests > 1 ? "s" : ""}`
              : f.lastClose && f.lastClose.businessDate >= f.lastNightDate
                ? `${formatCents(f.lastClose.scratchCents)} last night`
                : f.lowCartons.length
                  ? `${f.lowCartons[0].name} low`
                  : "";
          return (
            <li key={f.id}>
              <Link
                href={`/stores/${f.id}`}
                className={`block h-full rounded-[20px] px-3.5 py-3 shadow-[0_1px_2px_rgba(16,24,40,0.05),0_2px_6px_rgba(16,24,40,0.04)] active:opacity-80 ${tone === "red" ? "bg-[#fffbfa]" : "bg-white"}`}
              >
                <span className="flex items-center gap-1.5 text-[16px] font-extrabold">
                  <span className="size-2 shrink-0 rounded-full" style={{ background: colors.get(f.id)?.dot }} />
                  <span className="truncate">{shortStoreName(f.name)}</span>
                </span>
                <span className={`mt-2 block text-[12.5px] leading-snug font-bold ${tone === "red" ? "text-[#d92d20]" : tone === "amber" ? "text-[#b54708]" : "text-ok"}`}>
                  {status}
                </span>
                <span className="mt-0.5 block truncate text-[12px] font-semibold text-muted">
                  {who}
                  {extra ? ` · ${extra}` : ""}
                </span>
                <span className="mt-2.5 flex gap-[3px]" aria-label="Next 7 days coverage">
                  {bars.map((b) => (
                    <span key={b.day} className="flex h-3.5 flex-1 flex-col gap-[2px]">
                      {(b.segs.length ? b.segs : ["none" as const]).map((s, i) => (
                        <i key={i} className={`block flex-1 rounded-[2px] ${s === "gap" ? "bg-[#f04438]" : s === "ok" ? "bg-[#12b76a]" : "bg-[#e4e7ec]"}`} />
                      ))}
                    </span>
                  ))}
                </span>
              </Link>
            </li>
          );
        })}
        {hasRoleAtLeast(me.role, "owner") && (
          <li>
            <Link
              href="/settings/stores"
              className="grid h-full min-h-28 place-items-center rounded-[20px] border-2 border-dashed border-[#d0d5dd] text-[14px] font-extrabold text-faint"
            >
              + Add store
            </Link>
          </li>
        )}
      </ul>
    </>
  );
}
