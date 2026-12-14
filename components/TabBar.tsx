"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Banknote, Boxes, CircleCheck, Clock, Ellipsis, House, Inbox, Store, Users, type LucideIcon } from "lucide-react";

const ICONS: Record<string, LucideIcon> = { home: House, close: CircleCheck, hours: Clock, stores: Store, stock: Boxes, people: Users, more: Ellipsis, requests: Inbox, pay: Banknote };
export type Tab = { href: string; label: string; icon: keyof typeof ICONS | string; match: string[] };

export function TabBar({ tabs }: { tabs: Tab[] }) {
  const path = usePathname();
  // The close wizard is a focused flow with its own Back/Next bar.
  if (/^\/close\/[^/]+\/[^/]+/.test(path) || path.startsWith("/bins/")) return null;
  // The tab whose match is the longest prefix of the path wins.
  const score = (t: Tab) =>
    Math.max(-1, ...t.match.map((m) => (m === "/" ? (path === "/" ? 1 : -1) : path === m || path.startsWith(`${m}/`) ? m.length : -1)));
  const best = tabs.reduce<{ href: string; s: number }>((b, t) => (score(t) > b.s ? { href: t.href, s: score(t) } : b), { href: "", s: -1 });
  return (
    <nav className="fixed inset-x-0 bottom-0 z-20 flex justify-center px-4 pb-[max(env(safe-area-inset-bottom),14px)]" aria-label="Main">
      <ul className="flex gap-0.5 rounded-[30px] bg-white/90 p-1.5 shadow-[0_10px_30px_rgba(20,20,10,0.14),0_0_0_1px_rgba(0,0,0,0.04)] backdrop-blur-xl">
        {tabs.map((t) => {
          const on = t.href === best.href;
          const Icon = ICONS[t.icon] ?? House;
          return (
            <li key={t.href}>
              <Link
                href={t.href}
                aria-current={on ? "page" : undefined}
                className={`flex min-h-12 select-none items-center gap-2 rounded-3xl px-[18px] text-[14.5px] font-bold transition-colors ${on ? "bg-ink text-white" : "text-[#7d8189] active:bg-black/5"}`}
              >
                <Icon aria-hidden size={20} strokeWidth={on ? 2.2 : 1.9} />
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
