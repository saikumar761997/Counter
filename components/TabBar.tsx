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
    <nav
      className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl"
      aria-label="Main"
    >
      <ul className="mx-auto flex max-w-md">
        {tabs.map((t) => {
          const on = t.href === best.href;
          const Icon = ICONS[t.icon] ?? House;
          return (
            <li key={t.href} className="flex-1">
              <Link
                href={t.href}
                aria-current={on ? "page" : undefined}
                className={`flex min-h-14 select-none flex-col items-center justify-center gap-1 pt-1 text-[11px] font-semibold transition-colors ${on ? "text-ink" : "text-faint"}`}
              >
                <Icon aria-hidden size={23} strokeWidth={on ? 2.2 : 1.9} />
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
