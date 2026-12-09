"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export type Tab = { href: string; label: string; icon: string; match: string[] };

export function TabBar({ tabs }: { tabs: Tab[] }) {
  const path = usePathname();
  // The close wizard is a focused flow with its own Back/Next bar.
  if (/^\/close\/[^/]+\/[^/]+/.test(path) || path.startsWith("/bins/")) return null;
  // The tab whose match is the longest prefix of the path wins.
  const score = (t: Tab) =>
    Math.max(-1, ...t.match.map((m) => (m === "/" ? (path === "/" ? 1 : -1) : path === m || path.startsWith(`${m}/`) ? m.length : -1)));
  const best = tabs.reduce<{ href: string; s: number }>((b, t) => (score(t) > b.s ? { href: t.href, s: score(t) } : b), { href: "", s: -1 });
  const active = (t: Tab) => t.href === best.href;
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white pb-[env(safe-area-inset-bottom)]"
      aria-label="Main"
    >
      <ul className="mx-auto flex max-w-md">
        {tabs.map((t) => {
          const on = active(t);
          return (
            <li key={t.href} className="flex-1">
              <Link
                href={t.href}
                aria-current={on ? "page" : undefined}
                className={`flex min-h-14 select-none flex-col items-center justify-center gap-0.5 text-xs font-semibold ${on ? "text-accent" : "text-muted"}`}
              >
                <span aria-hidden className="text-xl leading-none">{t.icon}</span>
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
