import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { canManageEmployee, getEmployee, listManagedStoreIds, listStores } from "@/lib/data";
import { listShiftPlan } from "@/lib/people";
import { Notice, type SP } from "@/components/ui/Notice";
import { WeekForm } from "./WeekForm";

export default async function PersonShiftsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const me = await requireProfile("manager");
  const { id } = await params;
  const { msg, error } = await searchParams;
  const emp = await getEmployee(id);
  if (!emp) notFound();
  const [managed, stores, plan] = await Promise.all([listManagedStoreIds(me.id, me.role), listStores(), listShiftPlan(id)]);
  const canEdit = canManageEmployee(me, emp, managed);
  const usable = stores.filter((s) => s.active && managed.has(s.id)).map((s) => ({ id: s.id, name: s.name }));
  const byDay = new Map(plan.map((p) => [p.weekday, p]));
  const initial = Array.from({ length: 7 }, (_, i) => {
    const p = byDay.get(i);
    return p ? { store: p.store_id, start: p.starts_at.slice(0, 5), end: p.ends_at.slice(0, 5) } : { store: "", start: "", end: "" };
  });

  return (
    <>
      <Link href={`/settings/employees/${id}`} className="text-sm font-semibold text-muted">← {emp.full_name}</Link>
      <div>
        <h1 className="font-heading text-[28px] leading-tight font-bold">{emp.full_name.split(" ")[0]}&apos;s week</h1>
        <p className="text-muted">Their usual shifts. Change a store to move them for that day.</p>
      </div>
      <Notice msg={msg} error={error} />
      {canEdit ? (
        <WeekForm id={id} stores={usable} initial={initial} homeStore={emp.home_store_id} />
      ) : (
        <p className="text-muted">You can&apos;t change this person&apos;s shifts.</p>
      )}
    </>
  );
}
