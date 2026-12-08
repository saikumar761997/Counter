import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { listEmployees, listStores } from "@/lib/data";
import { ROLE_LABEL } from "@/lib/roles";
import { Notice, type SP } from "@/components/ui/Notice";

export default async function EmployeesPage({ searchParams }: { searchParams: SP }) {
  await requireProfile("manager");
  const { msg, error } = await searchParams;
  const [employees, stores] = await Promise.all([listEmployees(), listStores()]);
  const storeName = new Map(stores.map((s) => [s.id, s.name]));

  return (
    <>
      <Link href="/settings" className="text-sm text-accent">← Settings</Link>
      <h1 className="font-heading text-2xl font-bold">Employees</h1>
      <Notice msg={msg} error={error} />
      <Link href="/settings/employees/new" className="btn-primary">+ Add employee</Link>
      <ul className="flex flex-col gap-2">
        {employees.map((e) => (
          <li key={e.id}>
            <Link
              href={`/settings/employees/${e.id}`}
              className={`flex min-h-14 items-center justify-between rounded-xl border-2 border-line px-4 ${e.active ? "" : "opacity-50"}`}
            >
              <span className="font-semibold">{e.full_name}</span>
              <span className="text-sm text-muted">
                {e.active ? ROLE_LABEL[e.role] : "Deactivated"}
                {e.home_store_id && storeName.has(e.home_store_id) ? ` · ${storeName.get(e.home_store_id)}` : ""}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
