import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { ROLE_LABEL, hasRoleAtLeast } from "@/lib/roles";
import { TabBar, type Tab } from "@/components/TabBar";
import { signOut } from "../login/actions";

const STAFF_TABS: Tab[] = [
  { href: "/", label: "Home", icon: "home", match: ["/", "/messages"] },
  { href: "/close", label: "Close", icon: "close", match: ["/close", "/bins"] },
  { href: "/timesheet", label: "Hours", icon: "hours", match: ["/timesheet"] },
];
const MANAGER_TABS: Tab[] = [
  { href: "/now", label: "Now", icon: "home", match: ["/now", "/close"] },
  { href: "/stores", label: "Stores", icon: "stores", match: ["/stores", "/stock", "/bins", "/settings/employees/shifts"] },
  { href: "/messages", label: "Requests", icon: "requests", match: ["/messages"] },
  { href: "/settings/employees/pay", label: "Pay", icon: "pay", match: ["/settings/employees/pay", "/timesheet"] },
  {
    href: "/settings",
    label: "More",
    icon: "more",
    match: ["/settings/stores", "/settings/cartons", "/settings/checklists", "/settings/audit", "/settings/employees", "/settings"],
  },
];

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireProfile();
  const manager = hasRoleAtLeast(me.role, "manager");
  const tabs = manager ? MANAGER_TABS : STAFF_TABS;
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col">
      <header className="flex items-center justify-between px-5 pt-[max(env(safe-area-inset-top),12px)] pb-1">
        <Link href={manager ? "/now" : "/"} className="flex items-center gap-2 font-heading text-[15px] font-bold">
          <span className="grid size-7 place-items-center rounded-lg bg-ink text-sm text-white">C</span>
          Counter
        </Link>
        <details className="relative">
          <summary
            className="grid size-9 cursor-pointer list-none place-items-center rounded-full bg-[#e4e7ec] text-[13px] font-semibold text-[#344054] [&::-webkit-details-marker]:hidden"
            aria-label="Account"
          >
            {initials(me.full_name)}
          </summary>
          <div className="card absolute right-0 z-30 mt-2 w-52 p-2">
            <p className="px-3 pt-2 font-semibold">{me.full_name}</p>
            <p className="px-3 pb-2 text-sm text-muted">{ROLE_LABEL[me.role]}</p>
            <form action={signOut}>
              <button className="btn-ghost w-full text-left text-warn">Sign out</button>
            </form>
          </div>
        </details>
      </header>
      <main className="flex flex-1 flex-col gap-6 px-5 pt-4 pb-28">{children}</main>
      <TabBar tabs={tabs} />
    </div>
  );
}
