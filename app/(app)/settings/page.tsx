import Link from "next/link";
import { requireProfile } from "@/lib/auth";

export default async function SettingsPage() {
  await requireProfile("manager");
  return (
    <>
      <h1 className="font-heading text-2xl font-bold">Settings</h1>
      <nav className="flex flex-col gap-3">
        <Link href="/settings/stores" className="btn-secondary">Stores</Link>
        <Link href="/settings/employees" className="btn-secondary">Employees</Link>
        <Link href="/bins" className="btn-secondary">Scratch bins</Link>
        <Link href="/settings/cartons" className="btn-secondary">Carton brands</Link>
        <Link href="/settings/checklists" className="btn-secondary">Checklists</Link>
        <Link href="/timesheet" className="btn-secondary">Timesheets</Link>
        <Link href="/settings/audit" className="btn-secondary">Change log</Link>
      </nav>
    </>
  );
}
