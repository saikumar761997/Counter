import Link from "next/link";
import { Boxes, CalendarDays, ChevronRight, Clock, History, ListChecks, Package, ShoppingBasket, Store, Users, type LucideIcon } from "lucide-react";
import { requireProfile } from "@/lib/auth";

const ITEMS: [string, string, LucideIcon][] = [
  ["/settings/employees", "People", Users],
  ["/settings/employees/shifts", "Schedule, all stores", CalendarDays],
  ["/stock", "Stock", ShoppingBasket],
  ["/timesheet", "Timesheets", Clock],
  ["/settings/stores", "Add or edit stores", Store],
  ["/bins", "Scratch bins", Boxes],
  ["/settings/cartons", "Carton brands", Package],
  ["/settings/checklists", "Checklists", ListChecks],
  ["/settings/audit", "Change log", History],
];

export default async function SettingsPage() {
  await requireProfile("manager");
  return (
    <>
      <h1 className="font-heading text-[28px] leading-tight font-bold">More</h1>
      <nav className="card divide-y divide-[#f0f1f4] overflow-hidden">
        {ITEMS.map(([href, label, Icon]) => (
          <Link key={href} href={href} className="flex min-h-14 items-center gap-3 px-4 active:bg-canvas">
            <span className="grid size-9 place-items-center rounded-[11px] bg-[#f2f4f7] text-[#344054]">
              <Icon size={18} aria-hidden />
            </span>
            <span className="flex-1 font-semibold">{label}</span>
            <ChevronRight size={18} className="text-faint" aria-hidden />
          </Link>
        ))}
      </nav>
    </>
  );
}
