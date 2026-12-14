import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { listManagedStoreIds, listStores } from "@/lib/data";
import { isOffice } from "@/lib/roles";
import { InviteForm } from "./InviteForm";

export default async function NewEmployeePage() {
  const me = await requireProfile("manager");
  const managed = await listManagedStoreIds(me.id, me.role);
  const stores = (await listStores()).filter((s) => managed.has(s.id) && s.active);

  return (
    <>
      <Link href={me.role === "hr" ? "/team" : "/settings/employees"} className="text-sm font-semibold text-muted">← {me.role === "hr" ? "Team" : "People"}</Link>
      <h1 className="font-heading text-[28px] leading-tight font-bold">Add employee</h1>
      {stores.length === 0 ? (
        <p className="text-muted">Add a store first.</p>
      ) : (
        <InviteForm stores={stores} isOwner={isOffice(me.role)} canMakeOwner={me.role === "owner"} />
      )}
    </>
  );
}
