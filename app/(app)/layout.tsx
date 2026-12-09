import { requireProfile } from "@/lib/auth";
import { ROLE_LABEL, hasRoleAtLeast } from "@/lib/roles";
import { TabBar, type Tab } from "@/components/TabBar";
import { signOut } from "../login/actions";

const STAFF_TABS: Tab[] = [
  { href: "/", label: "Home", icon: "⌂", match: ["/"] },
  { href: "/close", label: "Close", icon: "✓", match: ["/close", "/bins"] },
  { href: "/timesheet", label: "Hours", icon: "◷", match: ["/timesheet"] },
];
const MANAGER_TABS: Tab[] = [
  { href: "/tonight", label: "Tonight", icon: "◐", match: ["/tonight", "/close"] },
  { href: "/stores", label: "Stores", icon: "▦", match: ["/stores", "/bins"] },
  { href: "/settings/employees", label: "People", icon: "☺", match: ["/settings/employees", "/timesheet"] },
  { href: "/settings", label: "Settings", icon: "⚙", match: ["/settings/stores", "/settings/cartons", "/settings/checklists", "/settings/audit", "/settings"] },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireProfile();
  const tabs = hasRoleAtLeast(me.role, "manager") ? MANAGER_TABS : STAFF_TABS;
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col">
      <header className="flex items-center justify-between border-b border-line px-5 py-3">
        <span className="font-heading text-xl font-bold">Counter</span>
        <div className="flex items-center gap-2 text-sm">
          <span className="text-right leading-tight">
            {me.full_name.split(" ")[0]}
            <span className="block text-xs text-muted">{ROLE_LABEL[me.role]}</span>
          </span>
          <form action={signOut}>
            <button className="btn-ghost">Sign out</button>
          </form>
        </div>
      </header>
      <main className="flex flex-1 flex-col gap-6 px-5 pt-6 pb-28">{children}</main>
      <TabBar tabs={tabs} />
    </div>
  );
}
