"use client";
import { useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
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

export function BinsStep({
  bins,
  canActivate,
  tillScratchCents,
}: {
  bins: BinView[];
  canActivate: boolean;
  /** Scratch sales from the till report, once entered. */
  tillScratchCents: number | null;
}) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(bins.map((b) => [b.binId, b.nowTicket === null ? "" : String(b.nowTicket)])),
  );
  const [finished, setFinished] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(bins.map((b) => [b.binId, b.packFinished])),
  );
  const [open, setOpen] = useState<string | null>(null);
  const [jump, setJump] = useState("");
  const [jumpMsg, setJumpMsg] = useState<string | null>(null);
  const inputs = useRef(new Map<string, HTMLInputElement>());
  const cards = useRef(new Map<string, HTMLDivElement>());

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
  const usable = bins.filter((b) => b.baseline !== null || b.newPack);

  /** Open a bin and raise the keypad. Runs inside the tap so phones show the keyboard. */
  function openBin(id: string | null) {
    flushSync(() => setOpen(id));
    if (!id) return;
    const input = inputs.current.get(id);
    cards.current.get(id)?.scrollIntoView({ block: "center", behavior: "smooth" });
    input?.focus({ preventScroll: true });
  }

  function nextAfter(id: string) {
    const i = usable.findIndex((b) => b.binId === id);
    return usable[i + 1]?.binId ?? null;
  }

  function doJump() {
    const n = Number(jump);
    const target = usable.find((b) => b.binNo === n);
    if (!target) {
      setJumpMsg(jump ? `No bin ${jump} with a pack.` : null);
      return;
    }
    setJumpMsg(null);
    setJump("");
    openBin(target.binId);
  }

  const gap = tillScratchCents === null ? null : live.total - tillScratchCents;

  return (
    <div className="flex flex-col gap-2">
      <div className="sticky top-0 z-10 -mx-5 flex flex-col gap-1 border-b border-line bg-white/95 px-5 py-2 backdrop-blur">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-sm text-muted">{changed} changed</span>
          {gap === null ? (
            <span className="font-heading text-lg font-bold">Counted {formatCents(live.total)}</span>
          ) : (
            <span className="text-right font-heading text-base font-bold tabular-nums">
              Counted {formatCents(live.total)} · Till {formatCents(tillScratchCents!)} ·{" "}
              <span className={gap === 0 ? "text-ok" : "text-warn"}>Gap {formatCents(gap)}</span>
            </span>
          )}
        </div>
        {bins.length > 12 && (
          <div className="flex items-center gap-2">
            <label htmlFor="jump-bin" className="shrink-0 text-sm font-medium">
              Jump to bin #
            </label>
            <input
              id="jump-bin"
              value={jump}
              onChange={(e) => setJump(e.target.value.replace(/\D/g, ""))}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  doJump();
                }
              }}
              inputMode="numeric"
              enterKeyHint="go"
              autoComplete="off"
              className="min-h-11 w-20 rounded-lg border border-[#d0d5dd] bg-white px-2 text-center text-lg outline-none focus:border-accent"
            />
            <button type="button" onClick={doJump} className="btn-ghost">
              Go
            </button>
            {jumpMsg && <span className="text-sm text-warn">{jumpMsg}</span>}
          </div>
        )}
      </div>

      {bins.map((b) => {
        const r = live.per.get(b.binId)!;
        const isOpen = open === b.binId;
        const empty = b.baseline === null && !b.newPack;
        const next = nextAfter(b.binId);
        return (
          <div
            key={b.binId}
            ref={(el) => {
              if (el) cards.current.set(b.binId, el);
            }}
            className={`scroll-mt-28 rounded-2xl border bg-white p-3 ${r.flags.length ? "border-warn" : isOpen ? "border-accent" : "border-line"}`}
          >
            <button
              type="button"
              onClick={() => openBin(isOpen ? null : b.binId)}
              className="flex min-h-11 w-full items-center gap-3 text-left"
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
                      {values[b.binId] !== "" && !isOpen ? ` → now #${values[b.binId]}` : ""}
                      {finished[b.binId] && !isOpen ? " · pack finished" : ""}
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

            {/* Hidden inputs keep values posted while the bin is collapsed. */}
            {!isOpen && <input type="hidden" name={`now_${b.binId}`} value={values[b.binId]} />}
            {finished[b.binId] && !isOpen && <input type="hidden" name={`finished_${b.binId}`} value="on" />}
            {!isOpen && r.flags.map((f, i) => (
              <p key={i} className="mt-1 text-sm font-medium text-warn">
                {f.message}
              </p>
            ))}

            {isOpen && !empty && (
              <div className="mt-3 flex flex-col gap-3">
                {!finished[b.binId] && (
                  <label className="flex items-center gap-3">
                    <span className="w-24 text-sm font-medium">Now at #</span>
                    <input
                      ref={(el) => {
                        if (el) inputs.current.set(b.binId, el);
                      }}
                      name={`now_${b.binId}`}
                      value={values[b.binId]}
                      onChange={(e) => setValues((v) => ({ ...v, [b.binId]: e.target.value.replace(/\D/g, "") }))}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault(); // don't submit the form; go to the next bin instead
                          openBin(next);
                        }
                      }}
                      inputMode="numeric"
                      pattern="\d*"
                      enterKeyHint={next ? "next" : "done"}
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
                {finished[b.binId] && <input type="hidden" name={`now_${b.binId}`} value="" />}
                {r.flags.map((f, i) => (
                  <p key={i} className="text-sm font-medium text-warn">
                    {f.message}
                  </p>
                ))}
                <div className="flex items-center justify-between gap-2">
                  {canActivate ? (
                    <button
                      name="dir"
                      value={`activate:${b.binId}`}
                      formNoValidate
                      className="min-h-11 text-sm font-semibold text-accent underline"
                    >
                      Activate new pack
                    </button>
                  ) : (
                    <span />
                  )}
                  {next && (
                    <button type="button" onClick={() => openBin(next)} className="btn-ghost">
                      Next bin →
                    </button>
                  )}
                </div>
              </div>
            )}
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
