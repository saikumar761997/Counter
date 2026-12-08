import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { getStore } from "@/lib/data";
import {
  buildCloseInput,
  getBinHistory,
  getCloseBundle,
  STEPS,
  toBinInput,
  type Step,
} from "@/lib/close-data";
import { computeClose } from "@/lib/close-math";
import { formatCents } from "@/lib/money";
import { hasRoleAtLeast } from "@/lib/roles";
import { Notice } from "@/components/ui/Notice";
import { MoneyField, WizardHeader, WizardNav } from "@/components/close/Wizard";
import { BinsStep, type BinView } from "@/components/close/BinsStep";
import { SafeDrops } from "@/components/close/CashStep";
import { PhotosStep } from "@/components/close/PhotosStep";
import { saveStep } from "../../actions";

const DENOMS: [string, string][] = [
  ["1c", "1¢"],
  ["5c", "5¢"],
  ["10c", "10¢"],
  ["25c", "25¢"],
  ["1", "$1"],
  ["5", "$5"],
  ["10", "$10"],
];

export default async function CloseStepPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; step: string }>;
  searchParams: Promise<{ msg?: string; error?: string }>;
}) {
  const me = await requireProfile();
  const { id, step: rawStep } = await params;
  const { msg, error } = await searchParams;
  if (!STEPS.includes(rawStep as Step)) notFound();
  const step = rawStep as Step;

  const bundle = await getCloseBundle(id);
  if (!bundle) notFound();
  const { close } = bundle;
  if (close.status === "submitted" && step !== "review") redirect(`/close/${id}/review`);
  const store = await getStore(close.store_id);
  if (!store) notFound();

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
            <fieldset className="flex flex-col gap-4 rounded-xl border-2 border-line p-4">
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
            <BinsStep bins={views} canActivate={hasRoleAtLeast(me.role, "shift_lead")} />
          </>
        );
      }

      case "cash":
        return (
          <>
            <SafeDrops initial={bundle.drops.map((d) => ({ time: d.drop_time, amountCents: d.amount_cents }))} />
            <MoneyField name="counted_drawer" label="Cash counted in drawer" cents={close.counted_drawer_cents} />
            <fieldset className="flex flex-col gap-3">
              <legend className="pb-1 font-heading text-lg font-bold">Change safe</legend>
              <div className="grid grid-cols-2 gap-3">
                {DENOMS.map(([key, label]) => (
                  <MoneyField key={key} name={`cs_${key}`} label={label} cents={close.change_safe?.[key]} />
                ))}
              </div>
            </fieldset>
          </>
        );

      case "cartons":
        return bundle.cartons.length === 0 ? (
          <p className="text-muted">No carton brands are tracked at this store.</p>
        ) : (
          <>
            <p className="text-muted">Cartons left on the shelf for each brand.</p>
            {bundle.cartons.map((c) => (
              <div key={c.brand_id} className="flex flex-col gap-2 rounded-xl border-2 border-line p-3">
                <span className="font-semibold">
                  {c.brand_name}
                  {c.previous_count !== null && (
                    <span className="font-normal text-muted"> · last close {c.previous_count}</span>
                  )}
                </span>
                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1">
                    <span className="text-xs text-muted">Left now</span>
                    <input
                      name={`remaining_${c.brand_id}`}
                      defaultValue={c.remaining ?? ""}
                      inputMode="numeric"
                      pattern="\d*"
                      className="field text-center font-heading text-2xl"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-xs text-muted">Sold (if on report)</span>
                    <input
                      name={`sold_${c.brand_id}`}
                      defaultValue={c.sold ?? ""}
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
    const history = await getBinHistory(close.store_id, close.id);
    const result = computeClose(buildCloseInput(bundle, store.tolerance_cents, history));
    return (
      <>
        <WizardHeader step={step} storeName={store.name} />
        <Notice msg={msg} error={error} />
        <div className={`rounded-2xl p-5 text-white ${result.balanced ? "bg-ok" : "bg-warn"}`}>
          <p className="font-heading text-2xl leading-tight font-bold">{result.headline}</p>
        </div>
        <ul className="flex flex-col divide-y divide-line rounded-xl border-2 border-line">
          {result.checks.map((c) => (
            <li key={c.key} className="flex items-center gap-3 px-4 py-3">
              <span
                className={`flex size-8 shrink-0 items-center justify-center rounded-full font-bold text-white ${c.status === "ok" ? "bg-ok" : c.status === "flag" ? "bg-warn" : "bg-muted"}`}
              >
                {c.status === "ok" ? "✓" : c.status === "flag" ? "!" : "i"}
              </span>
              <span className="flex-1">
                <span className="block font-semibold">{c.label}</span>
                <span className="block text-sm text-muted">{c.detail}</span>
              </span>
            </li>
          ))}
        </ul>
        {result.flags.length > 0 && (
          <ul className="flex flex-col gap-2">
            {result.flags.map((f, i) => (
              <li key={i} className="rounded-xl bg-warn/10 px-4 py-3 text-sm font-medium text-warn">
                {f.message}
              </li>
            ))}
          </ul>
        )}
        <p className="text-sm text-muted">
          Counted scratch {formatCents(result.countedScratchCents)} · expected drawer{" "}
          {formatCents(result.expectedDrawerCents)}
        </p>
        <div className="flex flex-col gap-3">
          <Link href={`/close/${id}/bins`} className="btn-secondary">
            Recount bins
          </Link>
          <button className="btn-primary" disabled>
            Submit (next step)
          </button>
        </div>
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
      <Notice msg={msg} error={error} />
      {body}
      <WizardNav showBack={step !== "pos"} nextLabel={step === "photos" ? "See result" : "Next"} />
    </form>
  );
}
