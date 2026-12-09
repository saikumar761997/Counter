import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { listEmployees, listStores } from "@/lib/data";
import { ROLE_LABEL } from "@/lib/roles";
import { avatarColors, initials } from "@/lib/now";
import { Notice, type SP } from "@/components/ui/Notice";

export default async function EmployeesPage({ searchParams }: { searchParams: SP }) {
  await requireProfile("manager");
  const { msg, error } = await searchParams;
  const [employees, stores] = await Promise.all([listEmployees(), listStores()]);
  const storeName = new Map(stores.map((s) => [s.id, s.name]));

  return (
    <>
      <div className="flex items-center justify-between">
        <h1 className="font-heading text-[28px] leading-tight font-bold">People</h1>
        <Link href="/timesheet" className="text-[13px] font-semibold text-muted">Timesheets</Link>
      </div>
      <Notice msg={msg} error={error} />
      <Link href="/settings/employees/new" className="btn-primary">+ Add employee</Link>
      <ul className="card divide-y divide-[#f0f1f4] overflow-hidden">
        {employees.map((e) => (
          <li key={e.id}>
            <Link
              href={`/settings/employees/${e.id}`}
              className={`flex min-h-16 items-center gap-3 px-4 active:bg-canvas ${e.active ? "" : "opacity-50"}`}
            >
              <span
                className="grid size-9 shrink-0 place-items-center rounded-full text-[13px] font-semibold"
                style={{ background: avatarColors(e.id).bg, color: avatarColors(e.id).fg }}
              >
                {initials(e.full_name)}
              </span>
              <span className="min-w-0 flex-1">
              <span className="block font-semibold">{e.full_name}</span>
              <span className="block text-[13px] text-muted">
                {e.active ? ROLE_LABEL[e.role] : "Deactivated"}
                {e.home_store_id && storeName.has(e.home_store_id) ? ` · ${storeName.get(e.home_store_id)}` : ""}
              </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
