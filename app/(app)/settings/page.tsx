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
      </nav>
      <p className="text-sm text-muted">Bins, carton brands and checklists arrive in later steps.</p>
    </>
  );
}
