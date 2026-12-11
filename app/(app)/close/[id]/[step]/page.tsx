import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { getStore, listManagedStoreIds } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import {
  buildCloseInput,
  getBinHistory,
  getCloseBundle,
  NAV_STEPS,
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
import { MoneyField, WizardHeader, WizardNav, nextLabel } from "@/components/close/Wizard";
import { BinsStep, type BinView } from "@/components/close/BinsStep";
import { ChangeSafe, SafeDrops } from "@/components/close/CashStep";
import { FocusField } from "@/components/close/FocusField";
import { PhotosStep } from "@/components/close/PhotosStep";
import { CheckList, Confetti, SubmitButton } from "@/components/close/ResultView";
import { ChecklistStep } from "@/components/close/ChecklistStep";
import { CartonsStep } from "@/components/close/CartonsStep";
import { ReasonPicker } from "@/components/close/ReasonPicker";
import { DraftKeeper } from "@/components/close/DraftKeeper";
import { storeStreak, streakLine } from "@/lib/streak";
import { Check, Flame, Search } from "lucide-react";
import { saveStep, submitClose } from "../../actions";
import { clockOut } from "../../../time/actions";


function nowMs(): number {
  return Date.now();
}

export default async function CloseStepPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; step: string }>;
  searchParams: Promise<{ msg?: string; error?: string; edit?: string; field?: string; bin?: string }>;
}) {
  const me = await requireProfile();
  const { id, step: rawStep } = await params;
  const { msg, error, edit, field, bin } = await searchParams;
  if (!STEPS.includes(rawStep as Step)) notFound();
  // Photos moved onto the checklist page.
  if (rawStep === "photos") redirect(`/close/${id}/checklist${edit ? "?edit=1" : ""}`);
  // Till report step is off for now (Sai, 2026-12-10): the close starts at the bins.
  if (rawStep === "pos") redirect(`/close/${id}/bins${edit ? "?edit=1" : ""}`);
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

  // Where "was …" numbers came from: the last close at this store.
  const carried =
    step === "bins"
      ? (
          await (await createClient())
            .from("closes")
            .select("submitted_at")
            .eq("store_id", close.store_id)
            .eq("status", "submitted")
            .neq("id", close.id)
            .order("submitted_at", { ascending: false })
            .limit(1)
            .maybeSingle()
        ).data
      : null;
  const carriedLabel = carried?.submitted_at
    ? new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(
        new Date(carried.submitted_at as string),
      )
    : null;

  const body = (() => {
    switch (step) {
      case "pos":
        return (
          <>
            <p className="-mt-3 text-muted">Copy these from the till report.</p>
            <div className="card flex flex-col gap-4 p-4">
              <MoneyField name="pos_scratch" label="Scratch lottery sales" cents={close.pos_scratch_cents} />
              <MoneyField name="pos_online" label="Online lotto sales" cents={close.pos_online_cents} />
              <MoneyField name="pos_payouts" label="Lottery payouts" cents={close.pos_payouts_cents} />
              <MoneyField name="pos_cash_sales" label="Cash sales" cents={close.pos_cash_sales_cents} />
              <MoneyField name="begin_till" label="Beginning till balance" cents={close.begin_till_cents} />
            </div>
            <fieldset className="card flex flex-col gap-4 p-4 pt-3">
              <legend className="sr-only">From the lottery terminal report (optional)</legend>
              <p className="text-sm font-semibold text-muted">From the lottery terminal report · optional</p>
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
          packId: (b.newPack ?? b.startPack)?.id ?? null,
          gameNo: (b.newPack ?? b.startPack)?.game_no ?? null,
          packNo: (b.newPack ?? b.startPack)?.pack_no ?? null,
          input: toBinInput(b),
        }));
        return (
          <>
            <p className="-mt-3 text-muted">
              Scan or type the next ticket in each bin. Skip bins that didn&apos;t sell.
              {carriedLabel && <span className="mt-1 block text-[13px] font-medium text-faint">&ldquo;was&rdquo; numbers carried over from the last close · {carriedLabel}</span>}
            </p>
            <BinsStep
              bins={views}
              canActivate
              canFix={hasRoleAtLeast(me.role, "shift_lead")}
              tillScratchCents={close.pos_scratch_cents}
              focusBin={bin && /^\d+$/.test(bin) ? Number(bin) : null}
            />
          </>
        );
      }

      case "cash":
        return (
          <>
            <SafeDrops initial={bundle.drops.map((d) => ({ time: d.drop_time, amountCents: d.amount_cents }))} />
            <div className="card p-4">
              <MoneyField name="counted_drawer" label="Cash counted in drawer" cents={close.counted_drawer_cents} />
            </div>
            <ChangeSafe initial={close.change_safe_counts ?? {}} units={store.change_safe_units ?? {}} />
          </>
        );

      case "cartons":
        return bundle.cartons.length === 0 ? (
          <p className="-mt-3 text-muted">No carton brands are tracked at this store.</p>
        ) : (
          <>
            <p className="-mt-3 text-muted">Type cartons sold today. What&apos;s left carries to the next shift by itself.</p>
            <CartonsStep rows={bundle.cartons} />
          </>
        );

      case "checklist":
      case "photos": {
        const counts: Record<string, number> = {};
        for (const p of bundle.photos) counts[p.kind] = (counts[p.kind] ?? 0) + 1;
        return (
          <>
            {!checklist || checklist.tasks.length === 0 ? (
              <p className="-mt-3 text-muted">No closing checklist at this store.</p>
            ) : (
              <ChecklistStep tasks={checklist.tasks} done={[...checklist.done]} />
            )}
            <section className="flex flex-col gap-2.5">
              <h2 className="section-title">
                Photos <span className="text-sm font-medium text-muted">· optional</span>
              </h2>
              <PhotosStep orgId={close.org_id} storeId={close.store_id} closeId={close.id} counts={counts} />
            </section>
          </>
        );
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
    const first = me.full_name.split(" ")[0];

    // Submitted and not being edited: show what was stored (the locked result).
    if (close.status === "submitted" && !editing) {
      const stored = close.result;
      const sb = await createClient();
      const [{ data: myOpen }, streak] = await Promise.all([
        sb.from("time_entries").select("id, clock_in").eq("user_id", me.id).is("clock_out", null).maybeSingle(),
        storeStreak(close.store_id),
      ]);
      // A clean shift = balanced and no bins that look off (a skipped checklist task doesn't spoil it).
      const clean = !!close.balanced && !(stored?.checks ?? []).some((c) => c.key === "scratch" && c.status === "flag");
      const streakMsg = clean ? streakLine(store.name, streak) : null;
      const workedMin = myOpen ? Math.max(0, Math.round((nowMs() - new Date(myOpen.clock_in as string).getTime()) / 60000)) : 0;
      const worked = `${Math.floor(workedMin / 60)}h ${String(workedMin % 60).padStart(2, "0")}m`;
      return (
        <>
          {clean && msg === "submitted" && <Confetti />}
          <Notice msg={msg === "submitted" ? undefined : msg} error={error} />
          {clean ? (
            <div className="relative flex flex-col items-center gap-3 pt-6 text-center">
              <span className="pop-in grid size-24 place-items-center rounded-full bg-[#12b76a] text-white shadow-[0_0_0_12px_rgba(18,183,106,0.15)]">
                <Check size={50} strokeWidth={3} aria-hidden />
              </span>
              <h1 className="mt-3 font-heading text-[34px] leading-tight font-bold">Clean shift!</h1>
              <p className="-mt-2 text-muted">
                {close.pos_scratch_cents === null ? "Every count is in" : "Everything matched"}. Thanks, {first}.
              </p>
              <p className="text-xs text-faint">
                {store.name} · {close.submitted_at ? fmt.format(new Date(close.submitted_at)) : ""}
              </p>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2 pt-4 text-center">
              <span className="grid size-16 place-items-center rounded-full bg-[#f1f0ec] text-[#3d4148]">
                <Check size={32} strokeWidth={2.5} aria-hidden />
              </span>
              <h1 className="font-heading text-[28px] leading-tight font-bold">Close sent. Thanks, {first}.</h1>
              <p className="text-muted">{close.note ? "The owner will see your note. " : ""}Nothing else to do.</p>
              <p className="text-xs text-faint">
                {store.name} · {close.submitted_at ? fmt.format(new Date(close.submitted_at)) : ""}
              </p>
            </div>
          )}
          {streakMsg && (
            <div className="card flex items-center gap-3 px-4 py-3.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-[#fffaeb] text-amber">
                <Flame size={18} aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{streakMsg.title}</span>
                <span className="block text-[13px] text-muted">{streakMsg.sub}</span>
              </span>
            </div>
          )}
          {stored && <CheckList checks={stored.checks} />}
          {close.note && <p className="rounded-xl bg-white px-4 py-3 text-sm text-muted">Note: {close.note}</p>}
          {canManage && (
            <Link href={`/close/${id}/bins?edit=1`} className="btn-secondary">
              Edit numbers (manager)
            </Link>
          )}
          {myOpen ? (
            <section className="flex flex-col gap-2.5">
              <form action={clockOut}>
                <input type="hidden" name="back" value="/" />
                <button className="btn-primary w-full">Clock out · {worked} today</button>
              </form>
              <Link href="/" className="btn-secondary min-h-14">
                Keep working
              </Link>
              <p className="text-center text-xs text-muted">Still have side work? Keep working and clock out when you leave.</p>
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
    const lotteryOff = result.checks.find((c) => c.key === "scratch")?.status === "flag";
    const cashOff = result.checks.find((c) => c.key === "cash")?.status === "flag";
    const abs = (c: number) => formatCents(Math.abs(c)).replace(".00", "");
    const others = result.checks.filter((c) => !(lotteryOff && c.key === "scratch") && !(cashOff && c.key === "cash"));
    return (
      <form action={submitClose} className="flex flex-col gap-4">
        <input type="hidden" name="close_id" value={close.id} />
        <WizardHeader step={step} storeName={store.name} inForm={false} />
        {editing && <p className="rounded-xl bg-accent/10 px-4 py-3 font-medium text-accent">Editing a submitted close. Changes are logged.</p>}
        <Notice msg={msg} error={error} />
        {missing.length > 0 ? (
          <div className="card flex flex-col gap-3 p-5">
            <p className="font-heading text-xl font-bold">Almost there</p>
            <p className="-mt-1 text-muted">Still to fill in: {missing.map((m) => m.label).join(", ")}.</p>
            {missing.map((m) => (
              <Link key={m.step} href={`/close/${id}/${m.step}${editQ}`} className="btn-secondary">
                Go to {m.label}
              </Link>
            ))}
          </div>
        ) : (
          <>
            {result.balanced ? (
              <div className="card flex items-center gap-3 p-5">
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[#12b76a] text-white">
                  <Check size={24} strokeWidth={3} aria-hidden />
                </span>
                <span>
                  <span className="block font-heading text-xl font-bold">{result.hasPos ? "Everything matches" : "Everything's counted"}</span>
                  <span className="block text-sm text-muted">
                    {result.hasPos
                      ? "Lottery and cash line up. Send it in."
                      : `Scratch sold ${formatCents(result.countedScratchCents)}. Send it in.`}
                  </span>
                </span>
              </div>
            ) : (
              <>
                {lotteryOff && (
                  <div className="card flex flex-col gap-3 p-5">
                    <div className="flex items-center gap-3">
                      <span className="grid size-10 shrink-0 place-items-center rounded-[11px] bg-[#fffaeb] text-amber">
                        <Search size={19} aria-hidden />
                      </span>
                      <span>
                        <span className="block font-heading text-lg font-bold">Lottery is {abs(result.lotteryOverShortCents)} off</span>
                        <span className="block text-[13px] text-muted">Usually it&apos;s one ticket number typed wrong.</span>
                      </span>
                    </div>
                    {result.recheckBins.length > 0 && (
                      <>
                        <p className="text-sm font-semibold">Quick double-check {result.recheckBins.length > 1 ? "these bins" : "this bin"}:</p>
                        <div className="flex flex-wrap gap-2">
                          {result.recheckBins.map((n) => {
                            const b = bundle.bins.find((x) => x.bin_no === n);
                            const price = b?.newPack?.price_cents ?? b?.price_cents ?? null;
                            return (
                              <Link
                                key={n}
                                href={`/close/${id}/bins?bin=${n}${editing ? "&edit=1" : ""}`}
                                className="flex min-h-10 items-center rounded-full border border-[#d9d6cf] bg-white px-3.5 text-sm font-semibold"
                              >
                                Bin {n}
                                {price !== null ? ` · ${formatCents(price).replace(".00", "")}` : ""}
                              </Link>
                            );
                          })}
                        </div>
                      </>
                    )}
                    <Link
                      href={`/close/${id}/bins?bin=${result.recheckBins[0] ?? ""}${editing ? "&edit=1" : ""}`}
                      className="btn-secondary"
                    >
                      {result.recheckBins.length ? `Recount ${result.recheckBins.length > 1 ? `these ${result.recheckBins.length} bins` : "this bin"}` : "Recount bins"}
                    </Link>
                  </div>
                )}
                {cashOff && (
                  <div className="card flex flex-col gap-3 p-5">
                    <div className="flex items-center gap-3">
                      <span className="grid size-10 shrink-0 place-items-center rounded-[11px] bg-[#fffaeb] text-amber">
                        <Search size={19} aria-hidden />
                      </span>
                      <span>
                        <span className="block font-heading text-lg font-bold">Cash is {abs(result.cashOverShortCents)} off</span>
                        <span className="block text-[13px] text-muted">Often a safe drop that wasn&apos;t added, or a quick recount fixes it.</span>
                      </span>
                    </div>
                    <Link href={`/close/${id}/cash${editQ}`} className="btn-secondary">
                      Recount cash
                    </Link>
                  </div>
                )}
              </>
            )}
            <CheckList checks={others} />
          </>
        )}
        {clCheck && clCheck.status !== "ok" && (
          <Link href={`/close/${id}/checklist${editQ}`} className="btn-secondary">
            Finish checklist ({clCheck.detail})
          </Link>
        )}
        {editing ? (
          <>
            <input type="hidden" name="resave" value="1" />
            <SubmitButton disabled={missing.length > 0}>Save changes</SubmitButton>
          </>
        ) : (
          <>
            {missing.length === 0 &&
              (result.balanced ? (
                <label className="flex flex-col gap-1.5">
                  <span className="text-sm font-semibold">Note for the next shift · optional</span>
                  <textarea name="note" rows={2} maxLength={1000} defaultValue={close.note ?? ""} className="field py-3 text-base" />
                </label>
              ) : (
                <ReasonPicker initialNote={close.note ?? ""} />
              ))}
            <div className="sticky bottom-0 z-10 -mx-5 border-t border-line bg-white/95 px-5 pt-3 pb-[max(env(safe-area-inset-bottom),12px)] backdrop-blur">
              <SubmitButton disabled={missing.length > 0}>{missing.length > 0 ? "Finish the close to submit" : "Submit close"}</SubmitButton>
            </div>
          </>
        )}
        {/* Hidden so a wrong tap can't lose it; Back goes to the last step. */}
        <Link href={`/close/${id}/checklist${editQ}`} className="btn-ghost -mt-2 self-center text-muted">
          Back to checklist
        </Link>
      </form>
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
      {!editing && (
        <DraftKeeper
          closeId={close.id}
          step={step}
          serverUpdatedAt={close.updated_at}
          serverNow={nowMs()}
          confirmed={msg === "Saved."}
        />
      )}
      {error && field && <FocusField name={field} />}
      {body}
      <WizardNav showBack={step !== NAV_STEPS[0]} nextLabel={nextLabel(step)} />
    </form>
  );
}
