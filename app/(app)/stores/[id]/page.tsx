import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth";
import { getStore, listEmployees, listManagedStoreIds } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { formatCents } from "@/lib/money";
import { Notice } from "@/components/ui/Notice";
import type { StoredResult } from "@/lib/close-data";
import { StoreLocation } from "@/components/StoreLocation";

async function resolveFlag(form: FormData) {
  "use server";
  await requireProfile("manager");
  const storeId = String(form.get("store_id"));
  const { error } = await (await createClient()).rpc("resolve_flag", {
    p_flag: String(form.get("flag_id")),
    p_note: String(form.get("note") ?? ""),
  });
  revalidatePath(`/stores/${storeId}`);
  redirect(`/stores/${storeId}?${new URLSearchParams(error ? { error: error.message } : { msg: "Marked resolved." })}`);
}

const when = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  weekday: "short",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

/** Server render time (kept outside the component for the purity lint rule). */
function nowMs(): number {
  return Date.now();
}

type CloseLite = {
  id: string;
  business_date: string;
  status: "draft" | "submitted";
  balanced: boolean | null;
  note: string | null;
  submitted_by: string | null;
  submitted_at: string | null;
  shift_started_at: string;
  counted_scratch_cents: number | null;
  lottery_over_short_cents: number | null;
  cash_over_short_cents: number | null;
  result: StoredResult | null;
};

export default async function StoreDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ msg?: string; error?: string }>;
}) {
  const me = await requireProfile("manager");
  const { id } = await params;
  const { msg, error } = await searchParams;
  const store = await getStore(id);
  if (!store) notFound();
  const canManage = (await listManagedStoreIds(me.id, me.role)).has(id);
  const supabase = await createClient();

  const { data: closeData } = await supabase
    .from("closes")
    .select(
      "id, business_date, status, balanced, note, submitted_by, submitted_at, shift_started_at, counted_scratch_cents, lottery_over_short_cents, cash_over_short_cents, result",
    )
    .eq("store_id", id)
    .order("business_date", { ascending: false })
    .order("submitted_at", { ascending: false, nullsFirst: true })
    .limit(20);
  const closes = (closeData ?? []) as CloseLite[];
  const ids = closes.map((c) => c.id);

  const [flags, parts, photos, packs, sold, people] = await Promise.all([
    ids.length
      ? supabase.from("flags").select("id, close_id, bin_no, message, severity, status, resolution_note, resolved_by, resolved_at").in("close_id", ids).neq("status", "superseded").order("bin_no")
      : Promise.resolve({ data: [] }),
    ids.length ? supabase.from("close_participants").select("close_id, user_id, submitted").in("close_id", ids) : Promise.resolve({ data: [] }),
    ids.length ? supabase.from("close_photos").select("close_id, storage_path, kind").in("close_id", ids) : Promise.resolve({ data: [] }),
    supabase
      .from("packs")
      .select("id, bin_id, game_name, price_cents, start_ticket, activated_at, activated_by, activated_in_close_id, bins(bin_no)")
      .eq("store_id", id)
      .gt("activated_at", closes.at(-1)?.shift_started_at ?? new Date(nowMs() - 14 * 86_400_000).toISOString())
      .order("activated_at"),
    ids.length
      ? supabase.from("close_bin_counts").select("close_id, bin_no, sold, amount_cents").in("close_id", ids).gt("sold", 0).order("bin_no")
      : Promise.resolve({ data: [] }),
    listEmployees(),
  ]);

  const name = new Map(people.map((p) => [p.id, p.full_name]));
  const paths = (photos.data ?? []).map((p) => p.storage_path as string);
  const signed = paths.length ? (await supabase.storage.from("close-photos").createSignedUrls(paths, 3600)).data ?? [] : [];
  const urlByPath = new Map(signed.map((s) => [s.path, s.signedUrl]));

  return (
    <>
      <Link href="/now" className="text-sm font-semibold text-muted">← Now</Link>
      <h1 className="font-heading text-[28px] leading-tight font-bold">
        {store.number ? `#${store.number} ` : ""}
        {store.name}
        <span className="block text-base font-normal text-muted">Tolerance ±{formatCents(store.tolerance_cents)}</span>
      </h1>
      <Notice msg={msg} error={error} />
      {canManage && (
        <StoreLocation storeId={store.id} hasLocation={store.lat != null && store.lng != null} radius={store.geofence_m} back={`/stores/${store.id}`} />
      )}

      {closes.length === 0 && <p className="text-muted">No closes yet.</p>}
      {closes.map((c) => {
        const cf = (flags.data ?? []).filter((f) => f.close_id === c.id);
        const who = (parts.data ?? []).filter((p) => p.close_id === c.id);
        const pics = (photos.data ?? []).filter((p) => p.close_id === c.id);
        const binsSold = (sold.data ?? []).filter((b) => b.close_id === c.id);
        const end = c.submitted_at ? new Date(c.submitted_at).getTime() : nowMs();
        const acts = (packs.data ?? []).filter(
          (p) =>
            p.activated_in_close_id === c.id ||
            (new Date(p.activated_at as string).getTime() > new Date(c.shift_started_at).getTime() &&
              new Date(p.activated_at as string).getTime() <= end),
        );
        const pill =
          c.status === "draft"
            ? "bg-[#eef4ff] text-accent"
            : c.balanced
              ? "bg-[#ecfdf3] text-ok"
              : "bg-[#fef3f2] text-[#d92d20]";
        const pillText = c.status === "draft" ? "In progress" : c.balanced ? "Balanced" : "Check";
        return (
          <article key={c.id} className="card flex flex-col gap-3 p-4">
            <header className="flex items-start justify-between gap-2">
              <div>
                <p className="flex items-center gap-2 font-heading text-lg font-bold">
                  {new Date(`${c.business_date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })}
                  <span className={`pill ${pill}`}>
                    <span className="size-1.5 rounded-full bg-current" />
                    {pillText}
                  </span>
                </p>
                <p className="text-sm text-muted">
                  {c.status === "draft"
                    ? "In progress"
                    : `Submitted ${c.submitted_at ? when.format(new Date(c.submitted_at)) : ""} by ${c.submitted_by ? (name.get(c.submitted_by) ?? "—") : "—"}`}
                </p>
                {who.length > 1 && (
                  <p className="text-sm text-muted">On shift: {who.map((p) => name.get(p.user_id as string) ?? "—").join(", ")}</p>
                )}
              </div>
              <Link href={`/close/${c.id}/review`} className="btn-secondary min-h-11 shrink-0 px-3 text-sm">
                Open
              </Link>
            </header>

            {c.result && (
              <>
                <p className={`font-heading text-xl font-bold ${c.balanced ? "text-ok" : "text-warn"}`}>{c.result.headline}</p>
                <ul className="grid grid-cols-2 gap-1 text-sm">
                  {c.result.checks.map((k) => (
                    <li key={k.key} className={k.status === "flag" ? "font-semibold text-warn" : ""}>
                      {k.status === "ok" ? "✓" : k.status === "flag" ? "!" : "·"} {k.label}
                    </li>
                  ))}
                </ul>
                <p className="text-sm text-muted">
                  {c.lottery_over_short_cents === null && c.cash_over_short_cents === null
                    ? `Scratch sold ${formatCents(c.counted_scratch_cents ?? 0)}`
                    : `Lottery ${formatCents(c.lottery_over_short_cents ?? 0)} · Cash ${formatCents(c.cash_over_short_cents ?? 0)} · Bins counted ${formatCents(c.counted_scratch_cents ?? 0)}`}
                </p>
              </>
            )}

            {binsSold.length > 0 && (
              <details>
                <summary className="min-h-11 cursor-pointer text-sm font-semibold text-accent">{binsSold.length} bins sold</summary>
                <p className="text-sm">
                  {binsSold.map((b) => `#${b.bin_no}: ${b.sold} (${formatCents(Number(b.amount_cents))})`).join(" · ")}
                </p>
              </details>
            )}

            {acts.length > 0 && (
              <div className="text-sm">
                <p className="font-semibold">New packs</p>
                {acts.map((p) => (
                  <p key={p.id as string}>
                    Bin {(p.bins as unknown as { bin_no: number } | null)?.bin_no}: {p.game_name as string} {formatCents(Number(p.price_cents))}, start #{p.start_ticket as number}
                    {p.activated_by ? ` · ${name.get(p.activated_by as string) ?? ""}` : ""} · {when.format(new Date(p.activated_at as string))}
                  </p>
                ))}
              </div>
            )}

            {cf.length > 0 && (
              <ul className="flex flex-col gap-2">
                {cf.map((f) => (
                  <li key={f.id as string} className={`rounded-xl px-3 py-2 text-sm ${f.status === "open" ? "bg-[#fffaeb]" : "bg-canvas"}`}>
                    <p className={f.status === "open" ? "font-medium text-[#93370d]" : "text-muted line-through"}>{f.message as string}</p>
                    {f.status === "resolved" && (
                      <p className="text-muted">
                        Resolved by {name.get(f.resolved_by as string) ?? "—"}: {f.resolution_note as string}
                      </p>
                    )}
                    {f.status === "open" && canManage && (
                      <form action={resolveFlag} className="mt-2 flex gap-2">
                        <input type="hidden" name="store_id" value={id} />
                        <input type="hidden" name="flag_id" value={f.id as string} />
                        <input name="note" required placeholder="What did you find?" className="min-h-11 flex-1 rounded-lg border border-[#d0d5dd] bg-white px-3" />
                        <button className="btn-secondary min-h-11 px-3 text-ok">Mark resolved</button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {c.note && <p className="rounded-xl bg-canvas px-3 py-2 text-sm">Note: {c.note}</p>}

            {pics.length > 0 && (
              <div className="flex gap-2 overflow-x-auto">
                {pics.map((p) => {
                  const url = urlByPath.get(p.storage_path as string);
                  return url ? (
                    <a key={p.storage_path as string} href={url} target="_blank" rel="noreferrer">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={url} alt={p.kind as string} className="size-24 rounded-lg object-cover" />
                    </a>
                  ) : null;
                })}
              </div>
            )}
          </article>
        );
      })}
    </>
  );
}
