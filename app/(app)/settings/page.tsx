import Link from "next/link";
import { Banknote, CalendarDays, ChevronRight, History, Inbox, ListChecks, Package, Store, Users, type LucideIcon } from "lucide-react";
import { requireProfile } from "@/lib/auth";

const TEAM: [string, string, string, LucideIcon][] = [
  ["/settings/employees", "People", "Add someone, PINs, phones", Users],
  ["/settings/employees/pay", "Pay & timesheets", "Hours, overtime, export", Banknote],
  ["/settings/employees/shifts", "Schedule, all stores", "Every store on one day", CalendarDays],
  ["/messages", "All requests", "Open and done, every store", Inbox],
];
const SETTINGS: [string, string, string, LucideIcon][] = [
  ["/settings/stores", "Stores", "Add a store, hours, location", Store],
  ["/settings/checklists", "Checklists", "Opening and closing", ListChecks],
  ["/settings/cartons", "Carton brands", "What gets counted at close", Package],
  ["/settings/audit", "Change log", "Who changed what", History],
];

function Group({ title, items }: { title: string; items: [string, string, string, LucideIcon][] }) {
  return (
    <section>
      <h2 className="mb-2 px-1 text-[12px] font-extrabold tracking-[0.07em] text-faint uppercase">{title}</h2>
      <nav className="card divide-y divide-[#f0f1f4] overflow-hidden">
        {items.map(([href, label, sub, Icon]) => (
          <Link key={href} href={href} className="flex min-h-14 items-center gap-3 px-4 py-2.5 active:bg-canvas">
            <span className="grid size-9 place-items-center rounded-[11px] bg-[#f2f4f7] text-[#344054]">
              <Icon size={18} aria-hidden />
            </span>
            <span className="flex-1">
              <span className="block font-semibold">{label}</span>
              <span className="block text-[13px] text-muted">{sub}</span>
            </span>
            <ChevronRight size={18} className="text-faint" aria-hidden />
          </Link>
        ))}
      </nav>
    </section>
  );
}

export default async function SettingsPage() {
  await requireProfile("manager");
  return (
    <>
      <h1 className="font-heading text-[28px] leading-tight font-bold">More</h1>
      <Group title="Team" items={TEAM} />
      <Group title="Settings" items={SETTINGS} />
      <p className="px-1 text-[12.5px] font-semibold text-muted">Each store&apos;s schedule, stock and bins live on its page under Stores.</p>
    </>
  );
}
