import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { getStore, listManagedStoreIds } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import {
  buildCloseInput,
  getBinHistory,
  getCloseBundle,
  STEPS,
  toBinInput,
  type Step,
} from "@/lib/close-data";
import { computeClose } from "@/lib/close-math";
import { getClosingChecklist } from "@/lib/checklist";
import { checklistCheck } from "@/lib/checklist-check";
import { missingParts } from "@/lib/close-readiness";
import { formatCents } from "@/lib/money";
import { hasRoleAtLeast } from "@/lib/roles";
import { Notice } from "@/components/ui/Notice";
import { MoneyField, WizardHeader, WizardNav } from "@/components/close/Wizard";
import { BinsStep, type BinView } from "@/components/close/BinsStep";
import { ChangeSafe, SafeDrops } from "@/components/close/CashStep";
import { FocusField } from "@/components/close/FocusField";
import { PhotosStep } from "@/components/close/PhotosStep";
import { ResultView, SubmitButton } from "@/components/close/ResultView";
import { saveStep, submitClose } from "../../actions";
import { clockOut } from "../../../time/actions";


export default async function CloseStepPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; step: string }>;
  searchParams: Promise<{ msg?: string; error?: string; edit?: string; field?: string }>;
}) {
  const me = await requireProfile();
  const { id, step: rawStep } = await params;
  const { msg, error, edit, field } = await searchParams;
  if (!STEPS.includes(rawStep as Step)) notFound();
  const step = rawStep as Step;

  const bundle = await getCloseBundle(id);
  if (!bundle) notFound();
  const { close } = bundle;
  const store = await getStore(close.store_id);
  if (!store) notFound();
  const canManage =
    hasRoleAtLeast(me.role, "manager") && (await listManagedStoreIds(me.id, me.role)).has(close.store_id);
  const editing = close.status === "submitted" && canManage && edit === "1";
  if (close.status === "submitted" && step !== "review" && !editing) redirect(`/close/${id}/review`);

  const checklist = step === "checklist" || step === "review" ? await getClosingChecklist(close.id, close.store_id) : null;

  const body = (() => {
    switch (step) {
      case "pos":
        return (
          <>
            <p className="text-muted">Type these from the till report.</p>
            <MoneyField name="pos_scratch" label="Scratch lottery sales" cents={close.pos_scratch_cents} />
            <MoneyField name="pos_online" label="Online lotto sales" cents={close.pos_online_cents} />
            <MoneyField name="pos_payouts" label="Lottery payouts" cents={close.pos_payouts_cents} />
            <MoneyField name="pos_cash_sales" label="Cash sales" cents={close.pos_cash_sales_cents} />
            <MoneyField name="begin_till" label="Beginning till balance" cents={close.begin_till_cents} />
            <fieldset className="flex flex-col gap-4 card p-4">
              <legend className="px-1 text-sm font-medium">From the lottery terminal report (optional)</legend>
              <MoneyField name="terminal_online" label="Online sales" cents={close.terminal_online_cents} />
              <MoneyField name="terminal_payouts" label="Cashes paid" cents={close.terminal_payouts_cents} />
            </fieldset>
          </>
        );

      case "bins": {
        const views: BinView[] = bundle.bins.map((b) => ({
          binId: b.bin_id,
          binNo: b.bin_no,
          game: b.startPack?.game_name ?? null,
          priceCents: b.price_cents,
          baseline: b.startPack ? b.last_ticket : null,
          nowTicket: b.now_ticket,
          packFinished: b.pack_finished,
          newPack: b.newPack
            ? { game: b.newPack.game_name, startTicket: b.newPack.start_ticket, priceCents: b.newPack.price_cents }
            : null,
          input: toBinInput(b),
        }));
        return (
          <>
            <p className="text-muted">Only enter bins that sold. Everything else stays unchanged.</p>
            <BinsStep bins={views} canActivate={hasRoleAtLeast(me.role, "shift_lead")} tillScratchCents={close.pos_scratch_cents} />
          </>
        );
      }

      case "cash":
        return (
          <>
            <SafeDrops initial={bundle.drops.map((d) => ({ time: d.drop_time, amountCents: d.amount_cents }))} />
            <MoneyField name="counted_drawer" label="Cash counted in drawer" cents={close.counted_drawer_cents} />
            <ChangeSafe initial={close.change_safe_counts ?? {}} units={store.change_safe_units ?? {}} />
          </>
        );

      case "cartons":
        return bundle.cartons.length === 0 ? (
          <p className="text-muted">No carton brands are tracked at this store.</p>
        ) : (
          <>
            <p className="text-muted">Cartons left on the shelf for each brand.</p>
            {bundle.cartons.map((c) => (
              <div key={c.brand_id} className="flex flex-col gap-2 card p-3">
                <span className="font-semibold">
                  {c.brand_name}
                  {c.previous_count !== null && (
                    <span className="font-normal text-muted"> · last close {c.previous_count}</span>
                  )}
                </span>
                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1">
                    <span className="text-xs text-muted">
                      Left now{c.remaining === null && <span className="ml-1 font-semibold text-warn">· Not counted</span>}
                    </span>
                    <input
                      name={`remaining_${c.brand_id}`}
                      defaultValue={c.remaining ?? ""}
                      inputMode="numeric"
                      pattern="\d*"
                      enterKeyHint="next"
                      autoComplete="off"
                      placeholder="Not counted"
                      className="field text-center font-heading text-2xl placeholder:text-base placeholder:font-sans"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-xs text-muted">Sold (if on report)</span>
                    <input
                      name={`sold_${c.brand_id}`}
                      defaultValue={c.sold ?? ""}
                      enterKeyHint="next"
                      autoComplete="off"
                      inputMode="numeric"
                      pattern="\d*"
                      className="field text-center font-heading text-2xl"
                    />
                  </label>
                </div>
              </div>
            ))}
          </>
        );

      case "checklist":
        return !checklist || checklist.tasks.length === 0 ? (
          <p className="text-muted">No closing checklist at this store.</p>
        ) : (
          <>
            <p className="text-muted">Tick each task you finished.</p>
            {checklist.tasks.map((t) => (
              <label
                key={t.id}
                className="flex min-h-14 items-center gap-3 card px-4 has-[:checked]:border-ok/50 has-[:checked]:bg-ok/5"
              >
                <input type="hidden" name="task" value={t.id} />
                <input type="hidden" name={`label_${t.id}`} value={t.label} />
                <input
                  type="checkbox"
                  name={`done_${t.id}`}
                  defaultChecked={checklist.done.has(t.id)}
                  className="size-6 shrink-0 accent-[#0b7a3e]"
                />
                <span className="font-medium">{t.label}</span>
              </label>
            ))}
          </>
        );

      case "photos": {
        const counts: Record<string, number> = {};
        for (const p of bundle.photos) counts[p.kind] = (counts[p.kind] ?? 0) + 1;
        return <PhotosStep orgId={close.org_id} storeId={close.store_id} closeId={close.id} counts={counts} />;
      }

      case "review":
        return null;
    }
  })();

  if (step === "review") {
    const fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });

    // Submitted and not being edited: show what was stored (the locked result).
    if (close.status === "submitted" && !editing) {
      const stored = close.result;
      const sb = await createClient();
      const [{ data: flagRows }, { data: myOpen }] = await Promise.all([
        sb.from("flags").select("message").eq("close_id", close.id).neq("status", "superseded"),
        sb.from("time_entries").select("id, store_id").eq("user_id", me.id).is("clock_out", null).maybeSingle(),
      ]);
      const stillIn = !!myOpen;
      return (
        <>
          <Notice msg={msg === "submitted" ? undefined : msg} error={error} />
          {close.balanced ? (
            <div className="card flex flex-col items-center gap-2 p-6 text-center">
              <span className="grid size-16 place-items-center rounded-full bg-[#ecfdf3] text-3xl text-ok">✓</span>
              <p className="font-heading text-3xl font-bold text-ok">Clean shift</p>
              <p className="text-muted">
                {store.name} · {close.submitted_at ? fmt.format(new Date(close.submitted_at)) : ""}
              </p>
              <p className="text-sm text-muted">Submitted. Thank you!</p>
            </div>
          ) : (
            <>
              <p className="font-heading text-xl font-bold">
                Submitted{close.submitted_at ? ` · ${fmt.format(new Date(close.submitted_at))}` : ""}
              </p>
              {stored && (
                <ResultView
                  headline={stored.headline}
                  balanced={false}
                  checks={stored.checks}
                  flags={(flagRows ?? []).map((f) => f.message as string)}
                />
              )}
              {close.note && <p className="rounded-xl bg-canvas px-4 py-3">Note: {close.note}</p>}
            </>
          )}
          {canManage && (
            <Link href={`/close/${id}/pos?edit=1`} className="btn-secondary">
              Edit numbers (manager)
            </Link>
          )}
          {stillIn ? (
            <section className="card flex flex-col gap-3 p-5">
              <p className="font-heading text-lg font-bold">Done for the day?</p>
              <p className="-mt-2 text-sm text-muted">If you still have side work, like the cooler or trash, keep working and clock out when you leave.</p>
              <form action={clockOut}>
                <input type="hidden" name="back" value="/" />
                <button className="btn-primary w-full">Clock out</button>
              </form>
              <Link href="/" className="btn-secondary">
                Keep working
              </Link>
            </section>
          ) : (
            <Link href="/" className="btn-primary">
              Done
            </Link>
          )}
        </>
      );
    }

    const history = await getBinHistory(close.store_id, close.id);
    const result = computeClose(buildCloseInput(bundle, store.tolerance_cents, history));
    const clCheck = checklist ? checklistCheck(checklist.tasks, checklist.done) : null;
    if (clCheck) result.checks.push(clCheck);
    const missing = missingParts(close, bundle.cartons);
    const editQ = editing ? "?edit=1" : "";
    return (
      <>
        <WizardHeader step={step} storeName={store.name} />
        {editing && <p className="rounded-xl bg-accent/10 px-4 py-3 font-medium text-accent">Editing a submitted close. Changes are logged.</p>}
        <Notice msg={msg} error={error} />
        {missing.length > 0 ? (
          <div className="flex flex-col gap-3 card p-5">
            <p className="font-heading text-2xl font-bold text-muted">Not finished</p>
            <p>Fill in: {missing.map((m) => m.label).join(", ")}</p>
            <div className="flex flex-col gap-2">
              {missing.map((m) => (
                <Link key={m.step} href={`/close/${id}/${m.step}${editQ}`} className="btn-secondary">
                  Go to {m.label}
                </Link>
              ))}
            </div>
          </div>
        ) : (
          <>
            <ResultView
              headline={result.headline}
              balanced={result.balanced}
              checks={result.checks}
              flags={result.flags.map((f) => f.message)}
            />
            <p className="text-sm text-muted">
              Counted scratch {formatCents(result.countedScratchCents)} · expected drawer{" "}
              {formatCents(result.expectedDrawerCents)}
            </p>
          </>
        )}
        {clCheck && clCheck.status !== "ok" && (
          <Link href={`/close/${id}/checklist${editQ}`} className="btn-secondary">
            Do checklist ({clCheck.detail})
          </Link>
        )}
        <Link href={`/close/${id}/bins${editQ}`} className="btn-secondary">
          Recount bins
        </Link>
        <form action={submitClose} className="flex flex-col gap-3">
          <input type="hidden" name="close_id" value={close.id} />
          {editing ? (
            <>
              <input type="hidden" name="resave" value="1" />
              <SubmitButton disabled={missing.length > 0}>Save changes</SubmitButton>
            </>
          ) : (
            <>
              <label className="flex flex-col gap-1">
                <span className="text-sm font-medium">
                  {result.balanced ? "Note for the next shift (optional)" : "Note (required): what do you think happened?"}
                </span>
                <textarea
                  name="note"
                  required={!result.balanced}
                  rows={3}
                  defaultValue={close.note ?? ""}
                  className="card p-3 text-lg outline-none focus:border-accent"
                />
              </label>
              <SubmitButton disabled={missing.length > 0}>
                {missing.length > 0 ? "Finish the close to submit" : result.balanced ? "Submit & clock out" : "Submit with note & clock out"}
              </SubmitButton>
            </>
          )}
        </form>
      </>
    );
  }

  return (
    <form action={saveStep} className="flex flex-col gap-5">
      <input type="hidden" name="close_id" value={close.id} />
      <input type="hidden" name="step" value={step} />
      {/* Enter key = save and stay (it must not trigger Back or an activation). */}
      <button name="dir" value="stay" className="sr-only" tabIndex={-1} aria-hidden formNoValidate />
      <WizardHeader step={step} storeName={store.name} />
      {editing && <p className="rounded-xl bg-accent/10 px-4 py-3 font-medium text-accent">Editing a submitted close. Changes are logged.</p>}
      <Notice msg={msg} error={error} />
      {error && field && <FocusField name={field} />}
      {body}
      <WizardNav showBack={step !== "pos"} nextLabel={step === "photos" ? "See result" : "Next"} />
    </form>
  );
}
