import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth";
import { listStores } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { Notice } from "@/components/ui/Notice";

type Kind = "opening" | "closing";
type Task = { id: string; label: string; kind: Kind; store_id: string | null };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function back(params: Record<string, string>): never {
  redirect(`/settings/checklists?${new URLSearchParams(params).toString()}`);
}

async function addTask(form: FormData) {
  "use server";
  const me = await requireProfile("owner");
  const label = String(form.get("label") ?? "").trim();
  const kind = String(form.get("kind")) as Kind;
  const scope = String(form.get("scope") ?? "all");
  if (kind !== "opening" && kind !== "closing") back({ error: "Something went wrong." });
  if (!label) back({ error: "Type the task first." });
  if (label.length > 200) back({ error: "Keep tasks under 200 characters." });
  const supabase = await createClient();
  const { error } = await supabase.from("checklist_tasks").insert({
    org_id: me.org_id,
    kind,
    label,
    store_id: UUID.test(scope) ? scope : null,
  });
  if (error) back({ error: "Couldn't add that task. Try again." });
  revalidatePath("/settings/checklists");
  back({ msg: `Added “${label}”.` });
}

async function removeTask(form: FormData) {
  "use server";
  await requireProfile("owner");
  const id = String(form.get("id"));
  if (!UUID.test(id)) back({ error: "Something went wrong." });
  const supabase = await createClient();
  // Soft remove: past shifts keep their ticked tasks.
  const { error } = await supabase.from("checklist_tasks").update({ active: false }).eq("id", id);
  if (error) back({ error: "Couldn't remove that task." });
  revalidatePath("/settings/checklists");
  back({ msg: "Task removed." });
}

export default async function ChecklistsPage({ searchParams }: { searchParams: Promise<{ msg?: string; error?: string }> }) {
  const me = await requireProfile("manager");
  const { msg, error } = await searchParams;
  const owner = me.role === "owner";
  const supabase = await createClient();
  const [stores, { data }] = await Promise.all([
    listStores(),
    supabase
      .from("checklist_tasks")
      .select("id, label, kind, store_id")
      .eq("active", true)
      .order("sort_order")
      .order("created_at"),
  ]);
  const tasks = (data ?? []) as Task[];
  const active = stores.filter((s) => s.active);
  const storeName = new Map(stores.map((s) => [s.id, s.name]));

  const section = (kind: Kind, title: string, hint: string) => {
    const list = tasks.filter((t) => t.kind === kind);
    return (
      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-lg font-bold">{title}</h2>
        <p className="text-sm text-muted">{hint}</p>
        <ul className="flex flex-col gap-2">
          {list.map((t) => (
            <li key={t.id} className="flex min-h-12 items-center justify-between gap-2 rounded-xl border-2 border-line px-4 py-2">
              <span>
                <span className="font-semibold">{t.label}</span>
                <span className="block text-sm text-muted">{t.store_id ? storeName.get(t.store_id) : "All stores"}</span>
              </span>
              {owner && (
                <form action={removeTask}>
                  <input type="hidden" name="id" value={t.id} />
                  <button className="btn-ghost text-muted" aria-label={`Remove ${t.label}`}>Remove</button>
                </form>
              )}
            </li>
          ))}
          {list.length === 0 && <li className="text-muted">No tasks yet.</li>}
        </ul>
        {owner && (
          <form action={addTask} className="flex flex-col gap-2">
            <input type="hidden" name="kind" value={kind} />
            <input name="label" className="field text-base" placeholder="New task, e.g. Check coffee station" maxLength={200} />
            <div className="flex gap-2">
              <select name="scope" defaultValue="all" className="field flex-1 text-base" aria-label="Which stores">
                <option value="all">All stores</option>
                {active.map((s) => (
                  <option key={s.id} value={s.id}>{s.name} only</option>
                ))}
              </select>
              <button className="btn-secondary">Add</button>
            </div>
          </form>
        )}
      </section>
    );
  };

  return (
    <>
      <Link href="/settings" className="text-sm text-accent">← Settings</Link>
      <h1 className="font-heading text-2xl font-bold">Checklists</h1>
      <Notice msg={msg} error={error} />
      {!owner && <p className="text-sm text-muted">Only the owner can change checklists.</p>}
      {section("opening", "Opening", "Shown on Home after clocking in.")}
      {section("closing", "Closing", "A step in the close, before photos. Skipped tasks are noted on the result.")}
    </>
  );
}
