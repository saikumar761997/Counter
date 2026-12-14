import Link from "next/link";
import { CalendarDays, ClipboardCheck, MessageSquare, ChevronRight, Clock, PencilLine, Store as StoreIcon, Ticket, UserPlus, UserX, Users, type LucideIcon } from "lucide-react";
import type { Profile } from "@/lib/auth";
import type { InboxItem } from "@/lib/inbox";
import type { HrData } from "@/lib/hr";
import { formatDay, formatTime } from "@/lib/business-date";
import { formatCents } from "@/lib/money";
import { greeting } from "@/lib/now";
import { addDays } from "@/lib/pay";
import { Avatar } from "@/components/ui/Avatar";
import { AccountMenu } from "@/components/AccountMenu";
import { Action } from "@/components/now/ActionButton";

/** Which of the owner's inbox cards matter to HR: people and coverage, not stock or requests. */
export function hrTodos(items: InboxItem[], everything = false): InboxItem[] {
  const kinds = ["gap-", "open-", "long-", "edit-", "week-"];
  if (everything) return items.slice(0, 6);
  return items.filter((i) => kinds.some((k) => i.key.startsWith(k))).slice(0, 4);
}

const TODO_ICON: [string, LucideIcon][] = [
  ["gap-", UserX],
  ["open-", StoreIcon],
  ["long-", Clock],
  ["edit-", PencilLine],
  ["week-", CalendarDays],
  ["msg-", MessageSquare],
  ["stock-", Ticket],
  ["close-", ClipboardCheck],
];
const TONE = {
  red: { bg: "#fef3f2", fg: "#d92d20" },
  amber: { bg: "#fffaeb", fg: "#b54708" },
  blue: { bg: "#eff4ff", fg: "#3538cd" },
} as const;

function money(cents: number): string {
  return formatCents(cents).replace(/\.\d\d$/, "");
}

function Todo({ i }: { i: InboxItem }) {
  const Icon = TODO_ICON.find(([k]) => i.key.startsWith(k))?.[1] ?? CalendarDays;
  const tone = TONE[i.tone];
  const sub = [i.context, i.when, i.why].filter(Boolean).join(" · ");
  return (
    <li className="card px-4 py-4">
      <div className="flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl" style={{ background: tone.bg, color: tone.fg }}>
          <Icon size={21} strokeWidth={2.1} aria-hidden />
        </span>
        <div className="min-w-0 flex-1 pt-0.5">
          <p className="text-[16px] leading-snug font-extrabold">{i.title}</p>
          <p className="mt-0.5 text-[13.5px] leading-snug font-semibold text-muted">{sub}</p>
        </div>
      </div>
      <div className="mt-3.5 flex gap-2">
        {i.who?.ask ? (
          <>
            <a href={i.who.ask} className="flex min-h-11 flex-1 items-center justify-center rounded-2xl bg-ink px-3 text-[14px] font-extrabold text-white active:scale-[0.98]">
              Ask {i.who.name.split(" ")[0]} to cover
            </a>
            <Link href="/settings/employees/shifts" className="flex min-h-11 items-center justify-center rounded-2xl bg-[#efeeea] px-4 text-[14px] font-extrabold active:scale-[0.98]">
              Someone else
            </Link>
          </>
        ) : (
          i.actions.slice(0, 2).map((a, n) => <Action key={n} a={a} />)
        )}
      </div>
    </li>
  );
}

function Tile({ href, icon: Icon, title, sub, color }: { href: string; icon: LucideIcon; title: string; sub: string; color: string }) {
  return (
    <Link href={href} className="card flex flex-col gap-3 px-4 py-4 active:scale-[0.98]">
      <span className="grid size-10 place-items-center rounded-xl" style={{ background: `${color}14`, color }}>
        <Icon size={20} strokeWidth={2.1} aria-hidden />
      </span>
      <span>
        <span className="block text-[15.5px] font-extrabold">{title}</span>
        <span className="block text-[12.5px] font-semibold text-muted">{sub}</span>
      </span>
    </Link>
  );
}

export function HrHome({ me, data, todos, gapsThisWeek, now }: { me: Profile; data: HrData; todos: InboxItem[]; gapsThisWeek: number; now: Date }) {
  const dayLabel = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "long", month: "long", day: "numeric" }).format(now);
  const empty = data.stores.filter((s) => s.onNow.length === 0).length;
  const p = data.payday;
  const paidPct = p ? Math.round((p.paid / Math.max(1, p.people)) * 100) : 0;
  const toPay = p ? p.people - p.paid : 0;

  return (
    <>
      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[13.5px] font-bold text-muted">{dayLabel}</p>
          <h1 className="mt-1 font-heading text-[30px] leading-[1.1] font-extrabold tracking-[-0.02em]">
            {greeting(now)},<br />
            {me.full_name.split(" ")[0]}
          </h1>
        </div>
        <AccountMenu id={me.id} name={me.full_name} role={me.role} />
      </header>

      {/* Who's working right now, one line per store. */}
      <section className="card overflow-hidden">
        <div className="flex items-baseline justify-between px-4 pt-4 pb-2">
          <h2 className="text-[17px] font-extrabold">Working right now</h2>
          <span className={`text-[13px] font-bold ${empty ? "text-[#d92d20]" : "text-ok"}`}>
            {empty ? `${empty} store${empty === 1 ? "" : "s"} empty` : "Every store has someone"}
          </span>
        </div>
        <ul>
          {data.stores.map((s) => (
            <li key={s.store.id} className="border-t border-line first:border-0">
              <Link href={`/team#store-${s.store.id}`} className="flex min-h-[60px] items-center gap-3 px-4 py-2.5 active:bg-canvas">
                <span className="h-9 w-1.5 shrink-0 rounded-full" style={{ background: s.color.dot }} />
                <span className="w-[84px] shrink-0 text-[15.5px] font-extrabold">{s.short}</span>
                {s.onNow.length ? (
                  <span className="flex min-w-0 flex-1 items-center gap-2">
                    <span className="flex -space-x-2">
                      {s.onNow.slice(0, 3).map((o) => (
                        <span key={o.userId} className="rounded-full ring-2 ring-white">
                          <Avatar id={o.userId} name={o.name} size="size-8 text-[11.5px] font-extrabold" />
                        </span>
                      ))}
                    </span>
                    <span className="min-w-0 leading-tight">
                      <span className="block truncate text-[14px] font-bold">{s.onNow.map((o) => o.name.split(" ")[0]).join(", ")}</span>
                      <span className="block text-[12px] font-semibold text-muted">since {formatTime(s.onNow[0].since)}</span>
                    </span>
                  </span>
                ) : (
                  <span className="flex-1 text-[14px] font-bold text-[#d92d20]">Nobody here</span>
                )}
                <ChevronRight size={18} className="shrink-0 text-faint" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {todos.length > 0 ? (
        <section className="flex flex-col gap-2.5">
          <h2 className="px-1 text-[17px] font-extrabold">
            To do <span className="text-faint">· {todos.length}</span>
          </h2>
          <ul className="flex flex-col gap-2.5">
            {todos.map((i) => (
              <Todo key={i.key} i={i} />
            ))}
          </ul>
        </section>
      ) : (
        <section className="card flex items-center gap-3 px-4 py-4">
          <span className="grid size-11 place-items-center rounded-2xl bg-[#ecfdf3] text-[20px] font-extrabold text-ok">✓</span>
          <span>
            <span className="block text-[16px] font-extrabold">Nothing to do</span>
            <span className="block text-[13px] font-semibold text-muted">Every shift is covered and hours look right.</span>
          </span>
        </section>
      )}

      {p && (
        <section className="overflow-hidden rounded-[22px] bg-[#0f5132] text-white shadow-[0_10px_30px_-12px_rgba(6,118,71,0.55)]">
          <div className="px-5 pt-5">
            <p className="text-[13px] font-bold text-[#a6f4c5]">
              Payday · {formatDay(p.period.start)} – {formatDay(addDays(p.period.end, -1))}
            </p>
            <p className="mt-1 font-heading text-[38px] leading-none font-extrabold tracking-[-0.02em] tabular-nums">{money(p.totalCents)}</p>
            <p className="mt-1.5 text-[13.5px] font-semibold text-[#d1fadf]">
              {toPay === 0 ? "Everyone is paid." : `${toPay} of ${p.people} people still to pay`}
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <div className="rounded-2xl bg-white/10 px-3.5 py-3">
                <p className="text-[12px] font-bold text-[#a6f4c5]">Checks</p>
                <p className="font-heading text-[20px] font-extrabold tabular-nums">{money(p.checks.cents)}</p>
                <p className="text-[12px] font-semibold text-[#d1fadf]">{p.checks.n} people</p>
              </div>
              <div className="rounded-2xl bg-white/10 px-3.5 py-3">
                <p className="text-[12px] font-bold text-[#a6f4c5]">Cash</p>
                <p className="font-heading text-[20px] font-extrabold tabular-nums">{money(p.cash.cents)}</p>
                <p className="text-[12px] font-semibold text-[#d1fadf]">{p.cash.n} people</p>
              </div>
            </div>
            <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/15" aria-hidden>
              <div className="h-full rounded-full bg-[#75e0a7]" style={{ width: `${paidPct}%` }} />
            </div>
          </div>
          <Link
            href={`/settings/employees/pay?day=${p.period.start}`}
            className="mx-5 mt-4 mb-5 flex min-h-12 items-center justify-center gap-1.5 rounded-2xl bg-white text-[15px] font-extrabold text-[#0f5132] active:scale-[0.98]"
          >
            {toPay === 0 ? "See who got paid" : "Pay your team"} <ChevronRight size={18} aria-hidden />
          </Link>
        </section>
      )}

      <section className="grid grid-cols-2 gap-2.5">
        <Tile href="/team" icon={Users} title="Team" sub={`${data.staffCount} people`} color="#3538cd" />
        <Tile
          href="/settings/employees/shifts"
          icon={CalendarDays}
          title="Schedule"
          sub={gapsThisWeek ? gapsThisWeek === 1 ? "1 shift needs someone" : `${gapsThisWeek} shifts need someone` : "Every shift covered"}
          color={gapsThisWeek ? "#d92d20" : "#067647"}
        />
        <Tile href="/settings/employees/new" icon={UserPlus} title="New hire" sub="Add someone" color="#7a5af8" />
        <Tile href="/stores" icon={Ticket} title="Lottery" sub="Bins and packs" color="#ef6820" />
      </section>
    </>
  );
}
