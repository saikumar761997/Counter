"use client";
import { useMemo, useState } from "react";
import { computeBin, type BinInput } from "@/lib/close-math";
import { formatCents } from "@/lib/money";

export type BinView = {
  binId: string;
  binNo: number;
  game: string | null;
  priceCents: number | null;
  /** Number to compare against: last count, or the new pack's start. */
  baseline: number | null;
  nowTicket: number | null;
  packFinished: boolean;
  newPack: { game: string; startTicket: number; priceCents: number } | null;
  input: BinInput;
};

export function BinsStep({ bins, canActivate }: { bins: BinView[]; canActivate: boolean }) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(bins.map((b) => [b.binId, b.nowTicket === null ? "" : String(b.nowTicket)])),
  );
  const [finished, setFinished] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(bins.map((b) => [b.binId, b.packFinished])),
  );
  const [open, setOpen] = useState<string | null>(null);

  const live = useMemo(() => {
    const per = new Map<string, ReturnType<typeof computeBin>>();
    let total = 0;
    for (const b of bins) {
      const raw = values[b.binId];
      const now = raw === "" ? null : /^\d+$/.test(raw) ? Number(raw) : -1;
      const r = computeBin({ ...b.input, nowTicket: now, packFinished: finished[b.binId] || b.input.packFinished });
      per.set(b.binId, r);
      total += r.amountCents;
    }
    return { per, total };
  }, [bins, values, finished]);

  const changed = bins.filter((b) => values[b.binId] !== "" || finished[b.binId]).length;

  return (
    <div className="flex flex-col gap-2">
      <div className="sticky top-0 z-10 -mx-5 flex items-center justify-between bg-white/95 px-5 py-2 backdrop-blur">
        <span className="text-sm text-muted">
          {changed} changed · others unchanged
        </span>
        <span className="font-heading text-lg font-bold">Counted {formatCents(live.total)}</span>
      </div>

      {bins.map((b) => {
        const r = live.per.get(b.binId)!;
        const isOpen = open === b.binId || values[b.binId] !== "" || finished[b.binId];
        const empty = b.baseline === null && !b.newPack;
        return (
          <div key={b.binId} className={`rounded-xl border-2 p-3 ${r.flags.length ? "border-warn" : "border-line"}`}>
            <button
              type="button"
              onClick={() => setOpen(isOpen && values[b.binId] === "" && !finished[b.binId] ? null : b.binId)}
              className="flex w-full items-center gap-3 text-left"
              disabled={empty}
            >
              <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-ink font-heading text-lg font-bold text-white">
                {b.binNo}
              </span>
              <span className="flex-1">
                {empty ? (
                  <span className="text-muted">Empty bin (skipped)</span>
                ) : (
                  <>
                    <span className="block font-semibold">
                      {b.newPack ? b.newPack.game : b.game} · {formatCents(b.newPack ? b.newPack.priceCents : (b.priceCents ?? 0))}
                    </span>
                    <span className="block text-sm text-muted">
                      {b.newPack ? `New pack, starts #${b.newPack.startTicket}` : `Last #${b.baseline}`}
                    </span>
                  </>
                )}
              </span>
              {!empty && (
                <span className="text-right text-sm">
                  {r.sold > 0 ? (
                    <span className="font-semibold">
                      {r.sold} sold
                      <br />
                      {formatCents(r.amountCents)}
                    </span>
                  ) : (
                    <span className="text-muted">Unchanged</span>
                  )}
                </span>
              )}
            </button>

            {/* Hidden inputs keep values posted even when collapsed. */}
            {!isOpen && <input type="hidden" name={`now_${b.binId}`} value={values[b.binId]} />}

            {isOpen && !empty && (
              <div className="mt-3 flex flex-col gap-3">
                {!finished[b.binId] && (
                  <label className="flex items-center gap-3">
                    <span className="w-24 text-sm font-medium">Now at #</span>
                    <input
                      name={`now_${b.binId}`}
                      value={values[b.binId]}
                      onChange={(e) => setValues((v) => ({ ...v, [b.binId]: e.target.value.replace(/\D/g, "") }))}
                      inputMode="numeric"
                      pattern="\d*"
                      autoComplete="off"
                      placeholder={String(b.newPack ? b.newPack.startTicket : b.baseline)}
                      className="field flex-1 text-center font-heading text-2xl"
                    />
                  </label>
                )}
                {!b.newPack && (
                  <label className="flex min-h-11 items-center gap-3">
                    <input
                      type="checkbox"
                      name={`finished_${b.binId}`}
                      checked={finished[b.binId]}
                      onChange={(e) => setFinished((f) => ({ ...f, [b.binId]: e.target.checked }))}
                      className="size-6 accent-accent"
                    />
                    <span>Pack finished (sold out, bin empty)</span>
                  </label>
                )}
                {r.flags.map((f, i) => (
                  <p key={i} className="text-sm font-medium text-warn">
                    {f.message}
                  </p>
                ))}
                {canActivate && (
                  <button
                    name="dir"
                    value={`activate:${b.binId}`}
                    formNoValidate
                    className="min-h-11 self-start text-sm font-semibold text-accent underline"
                  >
                    Activate new pack in bin {b.binNo}
                  </button>
                )}
              </div>
            )}
            {finished[b.binId] && !isOpen && <input type="hidden" name={`finished_${b.binId}`} value="on" />}
            {empty && canActivate && (
              <button
                name="dir"
                value={`activate:${b.binId}`}
                formNoValidate
                className="mt-2 min-h-11 text-sm font-semibold text-accent underline"
              >
                Activate a pack in bin {b.binNo}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
