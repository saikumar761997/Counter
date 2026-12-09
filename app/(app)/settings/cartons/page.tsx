import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth";
import { listManagedStoreIds, listStores } from "@/lib/data";
import { listCartonBrands } from "@/lib/bins";
import { createClient } from "@/lib/supabase/server";
import { Notice } from "@/components/ui/Notice";
import { StorePicker, pickStore } from "@/components/StorePicker";

async function addBrand(form: FormData) {
  "use server";
  const me = await requireProfile("manager");
  const storeId = String(form.get("store_id"));
  const name = String(form.get("name") ?? "").trim();
  const path = `/settings/cartons?store=${storeId}`;
  if (!name) redirect(`${path}&error=Enter+a+brand+name.`);
  const supabase = await createClient();
  const { error } = await supabase
    .from("carton_brands")
    .insert({ org_id: me.org_id, store_id: storeId, name, sort_order: 99 });
  if (error) redirect(`${path}&error=${encodeURIComponent(error.message.includes("duplicate") ? "That brand is already on the list." : error.message)}`);
  revalidatePath("/settings/cartons");
  redirect(`${path}&msg=${encodeURIComponent(`Added ${name}.`)}`);
}

async function toggleBrand(form: FormData) {
  "use server";
  await requireProfile("manager");
  const id = String(form.get("id"));
  const storeId = String(form.get("store_id"));
  const active = String(form.get("active")) === "true";
  const supabase = await createClient();
  await supabase.from("carton_brands").update({ active }).eq("id", id);
  revalidatePath("/settings/cartons");
  redirect(`/settings/cartons?store=${storeId}`);
}

export default async function CartonsPage({
  searchParams,
}: {
  searchParams: Promise<{ store?: string; msg?: string; error?: string }>;
}) {
  const me = await requireProfile("manager");
  const { store: wanted, msg, error } = await searchParams;
  const managed = await listManagedStoreIds(me.id, me.role);
  const stores = (await listStores()).filter((s) => managed.has(s.id) && s.active);
  const store = pickStore(stores, wanted, me.home_store_id);
  if (!store) return <p className="text-muted">No stores to manage.</p>;
  const brands = await listCartonBrands(store.id);

  return (
    <>
      <Link href="/settings" className="text-sm font-semibold text-muted">← Settings</Link>
      <h1 className="font-heading text-[28px] leading-tight font-bold">Carton brands · {store.name}</h1>
      <StorePicker stores={stores} current={store.id} basePath="/settings/cartons" />
      <Notice msg={msg} error={error} />
      <ul className="flex flex-col gap-2">
        {brands.map((b) => (
          <li key={b.id} className={`flex min-h-12 items-center justify-between card px-4 ${b.active ? "" : "opacity-50"}`}>
            <span className="font-semibold">{b.name}</span>
            <form action={toggleBrand}>
              <input type="hidden" name="id" value={b.id} />
              <input type="hidden" name="store_id" value={store.id} />
              <input type="hidden" name="active" value={b.active ? "false" : "true"} />
              <button className="btn-ghost text-muted">{b.active ? "Stop tracking" : "Track again"}</button>
            </form>
          </li>
        ))}
        {brands.length === 0 && <li className="text-muted">No brands tracked yet.</li>}
      </ul>
      <form action={addBrand} className="flex gap-2">
        <input type="hidden" name="store_id" value={store.id} />
        <input name="name" className="field flex-1" placeholder="Brand name" />
        <button className="btn-secondary">Add</button>
      </form>
    </>
  );
}
