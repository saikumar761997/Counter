import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { listManagedStoreIds, listStores } from "@/lib/data";
import { hasRoleAtLeast } from "@/lib/roles";
import { formatTime } from "@/lib/business-date";
import { avatarColors, initials } from "@/lib/now";
import { shortStoreName, sortStores, storeColors } from "@/lib/store-colors";
import { loadSnapshot } from "@/lib/store-snapshot";
import { sortByHealth, storeHealth } from "@/lib/store-health";
import { NeedRow, STAT_CLS, StatusPill, StreakBar } from "@/components/stores/StoreBits";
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
      health: storeHealth(f, {
        fill: (day) => `/stores/${f.id}?tab=week${day ? `&day=${day}` : ""}`,
        closes: `/stores/${f.id}/closes`,
        requests: `/messages?store=${f.id}`,
      }),
    })),
  );
  const needYou = rows.filter((r) => r.health.tone !== "ok").length;
  const dayLabel = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "long", month: "short", day: "numeric" }).format(now);

  return (
    <>
      <AutoRefresh renderedAt={now.getTime()} seconds={120} />
      <div>
        <h1 className="font-heading text-[28px] leading-tight font-bold">Stores</h1>
        <p className="mt-1 text-[15px] font-medium text-muted">
          {dayLabel} · {stores.length} store{stores.length === 1 ? "" : "s"}
        </p>
        {stores.length > 0 && (
          <div className="mt-3 flex gap-2">
            {needYou > 0 && (
              <span className="pill bg-[#fef3f2] text-[#d92d20]">
                <span className="size-1.5 rounded-full bg-current" />
                {needYou} need{needYou === 1 ? "s" : ""} you
              </span>
            )}
            {rows.length - needYou > 0 && (
              <span className="pill bg-[#ecfdf3] text-ok">
                <span className="size-1.5 rounded-full bg-current" />
                {rows.length - needYou} running fine
              </span>
            )}
          </div>
        )}
      </div>

      <ul className="-mt-2 flex flex-col gap-2.5">
        {rows.map(({ f, health }) => {
          const c = colors.get(f.id);
          const top = health.needs[0];
          const stats = [f.today.length ? health.tonight : health.lastNight, f.today.length ? health.lastNight : health.requests, f.today.length ? health.requests : health.lowStock];
          return (
            <li key={f.id} className="card relative overflow-hidden" style={{ borderLeft: `5px solid ${c?.dot ?? "#d0d5dd"}` }}>
              <Link href={`/stores/${f.id}`} className="absolute inset-0" aria-label={`Open ${f.name}`} />
              <div className="flex items-center gap-2 px-4 pt-3.5 pb-1">
                <span className="font-heading text-[18px] font-extrabold">{shortStoreName(f.name)}</span>
                <span className="ml-auto">
                  <StatusPill status={health.status} />
                </span>
              </div>
              <div className="flex items-center gap-2 px-4 pb-2.5 text-[13.5px] font-semibold text-[#475467]">
                {f.onShift.length ? (
                  <>
                    <span className="flex">
                      {f.onShift.slice(0, 3).map((p, i) => {
                        const col = avatarColors(p.userId);
                        return (
                          <span
                            key={p.entryId}
                            className={`grid size-6 place-items-center rounded-full text-[10px] font-extrabold ring-2 ring-white ${i ? "-ml-1.5" : ""}`}
                            style={{ background: col.bg, color: col.fg }}
                          >
                            {initials(p.name)}
                          </span>
                        );
                      })}
                    </span>
                    <span className="truncate">
                      {f.onShift.map((p) => p.name.split(" ")[0]).slice(0, 2).join(", ")}
                      {f.onShift.length > 2 ? ` +${f.onShift.length - 2}` : ""} · since {formatTime(f.onShift[0].clockIn)}
                    </span>
                  </>
                ) : (
                  <span className="text-faint">Nobody clocked in</span>
                )}
              </div>
              {top && (
                <div className="relative z-10 px-2.5 pb-2.5">
                  <NeedRow n={top} compact />
                  {health.needs.length > 1 && (
                    <p className="px-1 pt-1.5 text-[12.5px] font-semibold text-muted">
                      +{health.needs.length - 1} more thing{health.needs.length > 2 ? "s" : ""}
                    </p>
                  )}
                </div>
              )}
              <div className="grid grid-cols-3 border-t border-[#f2f4f7]">
                {stats.map((s, i) => (
                  <div key={s.label} className={`px-4 pt-2 pb-2.5 ${i ? "border-l border-[#f2f4f7]" : ""}`}>
                    <p className="text-[10.5px] font-extrabold tracking-wider text-faint uppercase">{s.label}</p>
                    <p className={`truncate text-[14px] font-extrabold ${STAT_CLS[s.tone]}`}>{s.value}</p>
                  </div>
                ))}
              </div>
              {f.recent.length > 0 && (
                <div className="px-4 pb-3">
                  <StreakBar recent={f.recent} streak={health.streak} />
                </div>
              )}
            </li>
          );
        })}
        {stores.length === 0 && <li className="card px-4 py-4 text-muted">No stores yet.</li>}
      </ul>

      {hasRoleAtLeast(me.role, "owner") && (
        <Link href="/settings/stores" className="btn-secondary">
          Add or edit stores
        </Link>
      )}
    </>
  );
}
