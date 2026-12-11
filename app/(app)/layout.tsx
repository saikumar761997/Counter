import { requireProfile } from "@/lib/auth";
import { hasRoleAtLeast } from "@/lib/roles";
import { TabBar, type Tab } from "@/components/TabBar";

const STAFF_TABS: Tab[] = [
  { href: "/", label: "Home", icon: "home", match: ["/", "/messages"] },
  { href: "/close", label: "Close", icon: "close", match: ["/close", "/bins"] },
  { href: "/timesheet", label: "Hours", icon: "hours", match: ["/timesheet"] },
];
const MANAGER_TABS: Tab[] = [
  { href: "/now", label: "Today", icon: "requests", match: ["/now", "/close", "/messages"] },
  { href: "/stores", label: "Stores", icon: "stores", match: ["/stores", "/stock", "/bins", "/settings/employees/shifts"] },
  {
    href: "/settings",
    label: "More",
    icon: "more",
    match: ["/settings/stores", "/settings/cartons", "/settings/checklists", "/settings/audit", "/settings/employees", "/timesheet", "/settings"],
  },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireProfile();
  const manager = hasRoleAtLeast(me.role, "manager");
  const tabs = manager ? MANAGER_TABS : STAFF_TABS;
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col">
      <main className="flex flex-1 flex-col gap-6 px-5 pt-[max(env(safe-area-inset-top),20px)] pb-32">{children}</main>
      <TabBar tabs={tabs} />
    </div>
  );
}
