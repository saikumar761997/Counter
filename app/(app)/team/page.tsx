import Link from "next/link";
import { ChevronRight, Phone, Plus } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { loadHr, type TeamStore } from "@/lib/hr";
import { ROLE_LABEL } from "@/lib/roles";
import { formatCents } from "@/lib/money";
import { displayPhone } from "@/lib/people";
import type { Employee } from "@/lib/data";
import type { PayMethod } from "@/lib/people";
import { Avatar } from "@/components/ui/Avatar";

function nowMs(): number {
  return Date.now();
}

function hours(min: number | undefined): string {
  if (!min) return "0 h";
  const h = min / 60;
  return `${h >= 10 ? Math.round(h) : Math.round(h * 10) / 10} h`;
}

function PersonRow({ e, on, min, rate, method }: { e: Employee; on: boolean; min?: number; rate?: number; method?: PayMethod }) {
  const phone = displayPhone(e);
  const pay = [rate != null ? `${formatCents(rate).replace(/\.00$/, "")}/hr` : null, method === "check" ? "check" : method === "cash" ? "cash" : null].filter(Boolean).join(" · ");
  return (
    <li className="flex items-center gap-3 border-t border-line px-4 py-3 first:border-0">
      <Link href={`/settings/employees/${e.id}`} className="flex min-w-0 flex-1 items-center gap-3 active:opacity-70">
        <span className="relative">
          <Avatar id={e.id} name={e.full_name} size="size-11 text-[14px] font-extrabold" />
          {on && <span className="absolute -right-0.5 -bottom-0.5 size-3.5 rounded-full border-2 border-white bg-[#12b76a]" aria-label="Working now" />}
        </span>
        <span className="min-w-0 flex-1 leading-tight">
          <span className="flex items-center gap-2">
            <span className="truncate text-[15.5px] font-extrabold">{e.full_name}</span>
            {on && <span className="rounded-full bg-[#ecfdf3] px-2 py-0.5 text-[11px] font-extrabold text-ok">Working</span>}
          </span>
          <span className="mt-0.5 block truncate text-[12.5px] font-semibold text-muted">
            {ROLE_LABEL[e.role]}
            {pay ? ` · ${pay}` : ""}
          </span>
        </span>
        <span className="shrink-0 text-right leading-tight">
          <span className="block text-[15px] font-extrabold tabular-nums">{hours(min)}</span>
          <span className="block text-[11px] font-semibold text-faint">this week</span>
        </span>
      </Link>
      {phone ? (
        <a href={`tel:${phone.e164}`} className="grid size-10 shrink-0 place-items-center rounded-full bg-canvas text-ink active:scale-95" aria-label={`Call ${e.full_name}`}>
          <Phone size={17} aria-hidden />
        </a>
      ) : (
        <ChevronRight size={18} className="shrink-0 text-faint" aria-hidden />
      )}
    </li>
  );
}

function StoreGroup({ s, onIds, data }: { s: TeamStore; onIds: Set<string>; data: Awaited<ReturnType<typeof loadHr>> }) {
  if (s.people.length === 0) return null;
  return (
    <section id={`store-${s.store.id}`} className="scroll-mt-6">
      <div className="mb-2 flex items-center gap-2 px-1">
        <span className="size-2.5 rounded-full" style={{ background: s.color.dot }} />
        <h2 className="text-[17px] font-extrabold">{s.short}</h2>
        <span className="text-[13px] font-semibold text-faint">
          {s.people.length} {s.people.length === 1 ? "person" : "people"}
        </span>
        {s.onNow.length > 0 && <span className="ml-auto text-[12.5px] font-bold text-ok">{s.onNow.length} working</span>}
      </div>
      <ul className="card overflow-hidden" style={{ boxShadow: `inset 4px 0 0 ${s.color.dot}, 0 1px 2px rgba(20,20,10,0.04), 0 4px 14px rgba(20,20,10,0.04)` }}>
        {s.people.map((e) => (
          <PersonRow key={e.id} e={e} on={onIds.has(e.id)} min={data.weekMin.get(e.id)} rate={data.rates.get(e.id)} method={data.methods.get(e.id)} />
        ))}
      </ul>
    </section>
  );
}

export default async function TeamPage() {
  await requireProfile("manager");
  const data = await loadHr(new Date(nowMs()));
  const onIds = new Set(data.stores.flatMap((s) => s.onNow.map((o) => o.userId)));
  return (
    <>
      <header className="flex items-end justify-between gap-3">
        <div>
          <h1 className="font-heading text-[30px] leading-tight font-extrabold tracking-[-0.02em]">Team</h1>
          <p className="text-[14px] font-semibold text-muted">
            {data.staffCount} people · <span className="text-ok">{onIds.size} working now</span>
          </p>
        </div>
        <Link href="/settings/employees/new" className="flex min-h-11 items-center gap-1.5 rounded-full bg-ink px-4 text-[14px] font-extrabold text-white active:scale-[0.98]">
          <Plus size={17} strokeWidth={2.6} aria-hidden /> New hire
        </Link>
      </header>

      <nav className="-mx-5 flex gap-2 overflow-x-auto px-5 [scrollbar-width:none]" aria-label="Jump to store">
        {data.stores
          .filter((s) => s.people.length)
          .map((s) => (
            <a
              key={s.store.id}
              href={`#store-${s.store.id}`}
              className="flex shrink-0 items-center gap-2 rounded-full px-3.5 py-2 text-[13.5px] font-extrabold"
              style={{ background: s.color.bg, color: s.color.fg }}
            >
              {s.short}
              <span className="opacity-70">{s.people.length}</span>
            </a>
          ))}
      </nav>

      {data.stores.map((s) => (
        <StoreGroup key={s.store.id} s={s} onIds={onIds} data={data} />
      ))}
      {data.others.length > 0 && (
        <section>
          <h2 className="mb-2 px-1 text-[17px] font-extrabold">No home store</h2>
          <ul className="card overflow-hidden">
            {data.others.map((e) => (
              <PersonRow key={e.id} e={e} on={onIds.has(e.id)} min={data.weekMin.get(e.id)} rate={data.rates.get(e.id)} method={data.methods.get(e.id)} />
            ))}
          </ul>
        </section>
      )}
      <Link href="/settings/employees" className="self-center text-[13.5px] font-bold text-muted">
        Everyone, including past staff ›
      </Link>
    </>
  );
}
