import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import {
  canManageEmployee,
  getEmployee,
  listAccess,
  listActiveCovers,
  listManagedStoreIds,
  listStores,
} from "@/lib/data";
import { ROLE_LABEL } from "@/lib/roles";
import { Notice, type SP } from "@/components/ui/Notice";
import { endCover, grantCover, setEmployeeActive, updateEmployee } from "../../actions";
import { AccessFields } from "../AccessFields";
import { ResetPin } from "./ResetPin";

const timeFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  weekday: "short",
  hour: "numeric",
  minute: "2-digit",
});

export default async function EmployeePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: SP;
}) {
  const me = await requireProfile("manager");
  const { id } = await params;
  const { msg, error } = await searchParams;
  const emp = await getEmployee(id);
  if (!emp) notFound();

  const [managed, allStores, access, covers] = await Promise.all([
    listManagedStoreIds(me.id, me.role),
    listStores(),
    listAccess(id),
    listActiveCovers(id),
  ]);
  const canEdit = canManageEmployee(me, emp, managed);
  const stores = allStores.filter((s) => managed.has(s.id) && s.active);
  const storeName = new Map(allStores.map((s) => [s.id, s.name]));
  const allowed = new Set(access.filter((a) => a.kind === "allowed").map((a) => a.store_id));
  const manages = new Set(access.filter((a) => a.kind === "manages").map((a) => a.store_id));
  const login = emp.email ?? emp.phone ?? "—";

  return (
    <>
      <Link href="/settings/employees" className="text-sm text-accent">← Employees</Link>
      <div>
        <h1 className="font-heading text-2xl font-bold">{emp.full_name}</h1>
        <p className="text-muted">
          {emp.active ? ROLE_LABEL[emp.role] : "Deactivated"} · {login}
        </p>
      </div>
      <Notice msg={msg} error={error} />

      {!canEdit ? (
        <p className="text-muted">
          {emp.id === me.id ? "This is you." : "You can view this employee but not change them."}
        </p>
      ) : (
        <>
          <form action={updateEmployee} className="flex flex-col gap-4">
            <input type="hidden" name="id" value={emp.id} />
            <label className="flex flex-col gap-1">
              <span className="text-sm font-medium">Full name</span>
              <input name="full_name" defaultValue={emp.full_name} className="field" />
            </label>
            <AccessFields
              stores={stores}
              role={emp.role}
              home={emp.home_store_id}
              allowed={[...allowed]}
              manages={[...manages]}
              isOwner={me.role === "owner"}
            />
            <button className="btn-primary">Save</button>
          </form>

          <section className="flex flex-col gap-3 rounded-xl border-2 border-line p-4">
            <h2 className="font-heading text-lg font-bold">Cover one shift</h2>
            {covers.map((c) => (
              <form key={c.id} action={endCover} className="flex items-center justify-between gap-2">
                <input type="hidden" name="id" value={emp.id} />
                <input type="hidden" name="cover_id" value={c.id} />
                <span>
                  {storeName.get(c.store_id) ?? "Store"} until {timeFmt.format(new Date(c.expires_at))} or clock-out
                </span>
                <button className="btn-ghost text-warn">End</button>
              </form>
            ))}
            <form action={grantCover} className="flex flex-col gap-2">
              <input type="hidden" name="id" value={emp.id} />
              <select name="store_id" required defaultValue="" className="field bg-white">
                <option value="" disabled>
                  Pick a store
                </option>
                {stores
                  .filter((s) => s.id !== emp.home_store_id && !allowed.has(s.id))
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </select>
              <button className="btn-secondary">Grant cover</button>
            </form>
          </section>

          <section className="flex flex-col gap-3 rounded-xl border-2 border-line p-4">
            <h2 className="font-heading text-lg font-bold">Account</h2>
            <p className="text-sm text-muted">Sign-in: {login}</p>
            <ResetPin id={emp.id} />
            <form action={setEmployeeActive}>
            <input type="hidden" name="id" value={emp.id} />
            <input type="hidden" name="active" value={emp.active ? "false" : "true"} />
            <button
              className={`flex min-h-12 w-full items-center justify-center rounded-xl border-2 font-semibold ${emp.active ? "border-warn text-warn" : "border-ok text-ok"}`}
            >
              {emp.active ? "Deactivate now" : "Reactivate"}
            </button>
            </form>
            {emp.active && <p className="text-sm text-muted">Deactivating signs them out everywhere right away.</p>}
          </section>
        </>
      )}
    </>
  );
}
