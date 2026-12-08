"use client";
import { useActionState, useState } from "react";
import { activatePack, type ActivateState } from "../../actions";

const PRICES = [1, 2, 3, 5, 10, 20, 25, 30, 50];
const DEFAULT_SIZE: Record<number, number> = { 1: 300, 2: 150, 3: 100, 5: 100, 10: 50, 20: 50, 25: 30, 30: 30, 50: 20 };

export function ActivateForm({
  binId,
  hasOldPack,
  defaultPrice,
  closeId,
}: {
  closeId?: string;
  binId: string;
  hasOldPack: boolean;
  defaultPrice: number | null;
}) {
  const [state, action, pending] = useActionState(activatePack, { error: null } as ActivateState);
  const [price, setPrice] = useState<number | null>(defaultPrice);
  const [size, setSize] = useState(defaultPrice ? String(DEFAULT_SIZE[defaultPrice] ?? "") : "");
  const [start, setStart] = useState(size);
  const [startTouched, setStartTouched] = useState(false);

  function pickPrice(p: number) {
    setPrice(p);
    const s = String(DEFAULT_SIZE[p] ?? "");
    setSize(s);
    if (!startTouched) setStart(s);
  }

  return (
    <form action={action} className="flex flex-col gap-5">
      <input type="hidden" name="bin_id" value={binId} />
      {closeId && <input type="hidden" name="close_id" value={closeId} />}
      <input type="hidden" name="price" value={price ?? ""} />

      {hasOldPack && (
        <fieldset className="flex flex-col gap-2">
          <legend className="pb-1 text-sm font-medium">The pack in this bin now is…</legend>
          <label className="flex min-h-12 items-center gap-3 rounded-xl border-2 border-line px-4">
            <input type="radio" name="old_pack" value="finished" defaultChecked className="size-6 accent-accent" />
            Sold out (pack finished)
          </label>
          <label className="flex min-h-12 items-center gap-3 rounded-xl border-2 border-line px-4">
            <input type="radio" name="old_pack" value="removed" className="size-6 accent-accent" />
            Pulled with tickets left
          </label>
        </fieldset>
      )}

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Game name</span>
        <input name="game_name" required className="field" autoComplete="off" />
      </label>

      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium">Ticket price</span>
        <div className="grid grid-cols-5 gap-2">
          {PRICES.map((p) => (
            <button
              type="button"
              key={p}
              onClick={() => pickPrice(p)}
              className={`min-h-12 rounded-xl border-2 text-lg font-semibold ${price === p ? "border-accent bg-accent text-white" : "border-line"}`}
            >
              ${p}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Tickets in pack</span>
          <input
            name="pack_size"
            value={size}
            onChange={(e) => {
              setSize(e.target.value);
              if (!startTouched) setStart(e.target.value);
            }}
            className="field"
            inputMode="numeric"
            pattern="\d*"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Starting ticket #</span>
          <input
            name="start_ticket"
            value={start}
            onChange={(e) => {
              setStart(e.target.value);
              setStartTouched(true);
            }}
            className="field"
            inputMode="numeric"
            pattern="\d*"
          />
        </label>
      </div>
      <p className="-mt-3 text-sm text-muted">Tickets count down to #1. A full pack starts at its size.</p>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Game # (optional)</span>
        <input name="game_no" className="field" inputMode="numeric" />
      </label>

      {state.error && <p role="alert" className="font-medium text-warn">{state.error}</p>}
      <button className="btn-primary" disabled={pending}>
        {pending ? "Activating…" : "Activate pack"}
      </button>
    </form>
  );
}
