"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Camera, ChevronDown, Delete, Search } from "lucide-react";
import type { TicketCode } from "@/lib/ticket-barcode";
import { TicketScanner, type ScanFeedback } from "./TicketScanner";
import { ticketTypedComplete } from "@/lib/ticket-entry";
import { PackFix } from "./PackFix";
import { rememberPackCode } from "@/app/(app)/bins/actions";
import { computeBin, type BinInput } from "@/lib/close-math";
import { formatCents } from "@/lib/money";
import { RESTORE_EVENT, type RestoreDetail } from "./DraftKeeper";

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
  /** The pack in the bin now (new pack if one was activated) and its barcode, once known. */
  packId: string | null;
  gameNo: string | null;
  packNo: string | null;
  input: BinInput;
};

function tap() {
  // A tiny buzz on Android. iPhones ignore it.
  if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.(6);
}

/**
 * Bins with our own number pad: tap a bin, type the next ticket, and it jumps to the next bin
 * by itself once the number has as many digits as the last count (it can't have more).
 */
export function BinsStep({
  bins,
  canActivate,
  canFix,
  tillScratchCents,
  focusBin,
}: {
  bins: BinView[];
  canActivate: boolean;
  /** Fix a pack's name or price: shift lead and up. */
  canFix: boolean;
  /** Scratch sales from the till report, once entered. */
  tillScratchCents: number | null;
  /** Bin number to open first (from "Recount these bins"). */
  focusBin?: number | null;
}) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(bins.map((b) => [b.binId, b.nowTicket === null ? "" : String(b.nowTicket)])),
  );
  const [finished, setFinished] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(bins.map((b) => [b.binId, b.packFinished])),
  );
  const usable = useMemo(() => bins.filter((b) => b.baseline !== null || b.newPack), [bins]);
  const [open, setOpen] = useState<string | null>(
    () => (focusBin == null ? null : (usable.find((x) => x.binNo === focusBin)?.binId ?? null)),
  );
  const [fresh, setFresh] = useState(true); // first key replaces the old value
  const [jump, setJump] = useState("");
  const [jumpMsg, setJumpMsg] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [fixing, setFixing] = useState<BinView | null>(null);
  const rows = useRef(new Map<string, HTMLDivElement>());
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Digits as typed for the open bin, leading zeros kept (the display drops them). */
  const typed = useRef("");

  // Put back numbers saved on this phone (e.g. after the signal dropped).
  useEffect(() => {
    function onRestore(e: Event) {
      const { values: v } = (e as CustomEvent<RestoreDetail>).detail;
      setValues((cur) => {
        const out = { ...cur };
        for (const b of bins) if (v[`now_${b.binId}`] !== undefined) out[b.binId] = v[`now_${b.binId}`][0] ?? "";
        return out;
      });
      setFinished((cur) => {
        const out = { ...cur };
        for (const b of bins) out[b.binId] = v[`finished_${b.binId}`]?.[0] === "on";
        return out;
      });
    }
    window.addEventListener(RESTORE_EVENT, onRestore);
    return () => window.removeEventListener(RESTORE_EVENT, onRestore);
  }, [bins]);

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

  const select = useCallback((id: string | null) => {
    if (advanceTimer.current) clearTimeout(advanceTimer.current);
    setOpen(id);
    setFresh(true);
    if (id) requestAnimationFrame(() => rows.current.get(id)?.scrollIntoView({ block: "center", behavior: "smooth" }));
  }, []);

  const nextAfter = useCallback(
    (id: string) => {
      const i = usable.findIndex((b) => b.binId === id);
      return usable[i + 1]?.binId ?? null;
    },
    [usable],
  );

  const press = useCallback(
    (key: string) => {
      if (!open) return;
      tap();
      const bin = usable.find((b) => b.binId === open);
      if (!bin) return;
      if (key === "next") return select(nextAfter(open));
      if (key === "del") {
        setFresh(false);
        typed.current = (fresh ? values[open] : typed.current).slice(0, -1);
        setValues((v) => ({ ...v, [open]: v[open].slice(0, -1) }));
        return;
      }
      const cur = fresh ? "" : typed.current;
      const raw = (cur + key).slice(0, 4);
      typed.current = raw;
      const val = raw.replace(/^0+(?=\d)/, "");
      setFresh(false);
      setValues((v) => ({ ...v, [open]: val }));
      if (finished[open]) setFinished((f) => ({ ...f, [open]: false }));
      // Number complete (same digits as the last count, or "007") = move on.
      const base = bin.newPack ? bin.newPack.startTicket : bin.baseline;
      if (ticketTypedComplete(raw, base)) {
        const nxt = nextAfter(open);
        if (advanceTimer.current) clearTimeout(advanceTimer.current);
        advanceTimer.current = setTimeout(() => select(nxt), 220);
      }
    },
    [open, usable, fresh, values, finished, nextAfter, select],
  );

  const [codes, setCodes] = useState<Record<string, { game: string | null; pack: string | null }>>(() =>
    Object.fromEntries(bins.map((b) => [b.binId, { game: b.gameNo, pack: b.packNo }])),
  );

  function assign(bin: BinView, t: TicketCode, learn: boolean): ScanFeedback {
    const tk = String(t.ticket).padStart(3, "0");
    setValues((v) => ({ ...v, [bin.binId]: String(t.ticket) }));
    setFinished((f) => ({ ...f, [bin.binId]: false }));
    if (learn && bin.packId) {
      setCodes((c) => ({ ...c, [bin.binId]: { game: t.game, pack: t.pack } }));
      rememberPackCode(bin.packId, t.game, t.pack).catch(() => "error");
    }
    setOpen(null);
    setFresh(true);
    return { ok: true, text: `Bin ${bin.binNo} · ticket ${tk}${learn ? " · saved, next time it's automatic" : ""}` };
  }

  /**
   * A scanned ticket finds its own bin by its pack. A pack seen for the first time asks
   * "which bin?" right on the camera (one tap), then it's remembered for every close after.
   */
  function handleScan(t: TicketCode): ScanFeedback {
    const known = usable.find((b) => codes[b.binId]?.pack === t.pack && codes[b.binId]?.game === t.game);
    if (known) return assign(known, t, false);
    // Bins this ticket could belong to: pack not known yet, same game if we know it,
    // and a ticket number the pack can still be at (numbers count down).
    const top = (b: BinView) => (b.newPack ? b.newPack.startTicket : b.baseline);
    const options = usable
      .filter((b) => !codes[b.binId]?.pack)
      .filter((b) => !codes[b.binId]?.game || codes[b.binId]?.game === t.game)
      .filter((b) => top(b) === null || t.ticket <= (top(b) as number))
      .sort((x, y) => {
        if (x.binId === open) return -1;
        if (y.binId === open) return 1;
        return ((top(x) ?? 999) - t.ticket) - ((top(y) ?? 999) - t.ticket) || x.binNo - y.binNo;
      });
    if (options.length === 0) {
      return { ok: false, text: `Game ${t.game} ticket ${String(t.ticket).padStart(3, "0")} doesn't match a bin. New pack? Activate it from its bin.` };
    }
    if (options.length === 1) return assign(options[0], t, true);
    return {
      ok: false,
      text: `First time for this pack (game ${t.game}). Which bin is it in?`,
      choose: options.map((b) => {
        const g = b.newPack ? b.newPack.game : b.game;
        const pr = b.newPack ? b.newPack.priceCents : b.priceCents;
        return { id: b.binId, label: `Bin ${b.binNo}`, sub: [g, pr != null ? formatCents(pr).replace(".00", "") : null].filter(Boolean).join(" · ") };
      }),
    };
  }

  function handleChoose(binId: string, t: TicketCode): ScanFeedback {
    const bin = usable.find((b) => b.binId === binId);
    return bin ? assign(bin, t, true) : { ok: false, text: "That bin isn't in this close." };
  }

  function startScan() {
    setScanning(true);
  }
  const closeScan = useCallback(() => setScanning(false), []);

  // A real keyboard works too (handy on a tablet or laptop).
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace") press("del");
      else if (e.key === "Enter" || e.key === "Tab") press("next");
      else if (e.key === "Escape") select(null);
      else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, press, select]);

  // Opened from "Recount these bins": bring that bin into view once.
  useEffect(() => {
    if (focusBin == null) return;
    const b = usable.find((x) => x.binNo === focusBin);
    if (b) requestAnimationFrame(() => rows.current.get(b.binId)?.scrollIntoView({ block: "center" }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function doJump() {
    const target = usable.find((b) => b.binNo === Number(jump));
    if (!target) {
      setJumpMsg(jump ? `No bin ${jump} with a pack.` : null);
      return;
    }
    setJumpMsg(null);
    setJump("");
    (document.activeElement as HTMLElement | null)?.blur();
    select(target.binId);
  }

  const gap = tillScratchCents === null ? null : live.total - tillScratchCents;
  const openBin = usable.find((b) => b.binId === open) ?? null;
  const openNext = open ? nextAfter(open) : null;

  return (
    <div className="flex flex-col gap-3">
      {/* Every bin posts its value, open or not. */}
      {bins.map((b) => (
        <span key={b.binId} hidden>
          <input type="hidden" name={`now_${b.binId}`} value={finished[b.binId] ? "" : values[b.binId]} />
          {/* What this phone loaded, so a save only writes bins changed here (two phones, one close). */}
          <input type="hidden" name={`was_${b.binId}`} value={b.packFinished ? "done" : b.nowTicket === null ? "" : String(b.nowTicket)} />
          {finished[b.binId] && <input type="hidden" name={`finished_${b.binId}`} value="on" />}
        </span>
      ))}

      <button
        type="button"
        onClick={startScan}
        className="card flex min-h-14 items-center justify-center gap-2 text-base font-semibold text-accent active:scale-[0.99]"
      >
        <Camera size={20} aria-hidden /> Scan tickets
        <span className="text-sm font-medium text-muted">· fills bins by itself</span>
      </button>

      {bins.length > 12 && (
        <div className="card flex items-center gap-2 px-3">
          <Search size={18} className="text-faint" aria-hidden />
          <label htmlFor="jump-bin" className="sr-only">
            Jump to bin number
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
            placeholder="Jump to bin #"
            className="min-h-12 flex-1 bg-transparent text-base outline-none placeholder:text-faint"
          />
          {jump && (
            <button type="button" onClick={doJump} className="btn-ghost">
              Go
            </button>
          )}
        </div>
      )}
      {jumpMsg && <p className="-mt-1 text-sm text-warn">{jumpMsg}</p>}

      <div className="card overflow-hidden">
        {bins.map((b, i) => {
          const r = live.per.get(b.binId)!;
          const isOpen = open === b.binId;
          const empty = b.baseline === null && !b.newPack;
          const v = values[b.binId];
          const base = b.newPack ? b.newPack.startTicket : b.baseline;
          const price = b.newPack ? b.newPack.priceCents : (b.priceCents ?? 0);
          return (
            <div
              key={b.binId}
              ref={(el) => {
                if (el) rows.current.set(b.binId, el);
              }}
              className={`scroll-mt-24 ${i ? "border-t border-[#f0f1f4]" : ""} ${isOpen ? "bg-[#f8f9ff]" : ""}`}
            >
              <button
                type="button"
                onClick={() => (empty ? undefined : select(isOpen ? null : b.binId))}
                className="flex min-h-[64px] w-full items-center gap-3 px-4 py-2.5 text-left"
                aria-expanded={isOpen}
              >
                <span
                  className={`grid size-10 shrink-0 place-items-center rounded-[11px] font-heading text-[15px] font-bold ${
                    isOpen ? "bg-ink text-white" : "bg-[#f2f4f7] text-[#344054]"
                  }`}
                >
                  {b.binNo}
                </span>
                <span className="min-w-0 flex-1">
                  {empty ? (
                    <span className="text-muted">Empty bin</span>
                  ) : (
                    <>
                      <span className="block truncate font-semibold">
                        {formatCents(price).replace(".00", "")} {b.newPack ? b.newPack.game : b.game}
                      </span>
                      <span className="block text-[13px] text-muted">
                        {b.newPack ? `New pack · starts ${b.newPack.startTicket}` : `was ${b.baseline}`}
                        {finished[b.binId] ? (
                          " · sold out"
                        ) : r.sold > 0 ? (
                          <>
                            {" "}
                            · sold {r.sold} · <b className="font-semibold text-ok">{formatCents(r.amountCents)}</b>
                          </>
                        ) : v !== "" && r.flags.length === 0 ? (
                          " · no change"
                        ) : null}
                      </span>
                    </>
                  )}
                </span>
                {!empty && (
                  <span
                    className={`grid h-12 w-[78px] shrink-0 place-items-center rounded-xl border font-heading text-xl font-bold tabular-nums ${
                      isOpen
                        ? "border-2 border-accent bg-white shadow-[0_0_0_4px_rgba(53,56,205,0.15)]"
                        : r.flags.length
                          ? "border-warn bg-white text-warn"
                          : "border-[#d0d5dd] bg-white"
                    } ${v === "" && !finished[b.binId] ? "font-medium text-[#c4c9d2]" : ""}`}
                  >
                    {finished[b.binId] ? "—" : v !== "" ? v : base}
                    {isOpen && <span className="sr-only">editing</span>}
                  </span>
                )}
              </button>

              {r.flags.map((f, k) => (
                <p key={k} className="-mt-1 px-4 pb-2 pl-[68px] text-[13px] font-medium text-warn">
                  {f.message}
                </p>
              ))}

              {isOpen && !empty && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 pb-3 pl-[68px]">
                  {!b.newPack && (
                    <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
                      <input
                        type="checkbox"
                        checked={finished[b.binId]}
                        onChange={(e) => setFinished((f) => ({ ...f, [b.binId]: e.target.checked }))}
                        className="size-5 accent-[#0e1116]"
                      />
                      Pack sold out
                    </label>
                  )}
                  {canActivate && (
                    <button name="dir" value={`activate:${b.binId}`} formNoValidate className="min-h-11 text-sm font-semibold text-accent">
                      New pack in this bin
                    </button>
                  )}
                  {canFix && b.packId && (
                    <button type="button" onClick={() => setFixing(b)} className="min-h-11 text-sm font-semibold text-accent">
                      Fix name or price
                    </button>
                  )}
                </div>
              )}
              {empty && canActivate && (
                <button
                  name="dir"
                  value={`activate:${b.binId}`}
                  formNoValidate
                  className="-mt-2 min-h-11 px-4 pb-2 pl-[68px] text-sm font-semibold text-accent"
                >
                  Activate a pack in bin {b.binNo}
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex items-baseline justify-between px-1 text-sm font-semibold">
        <span className="text-muted">Counted so far</span>
        <span className="tabular-nums">
          {formatCents(live.total)}
          {tillScratchCents !== null && (
            <span className="font-medium text-faint">
              {" "}
              · till {formatCents(tillScratchCents)}
              {gap === 0 && <span className="text-ok"> · matches</span>}
            </span>
          )}
        </span>
      </div>

      {/* Room so the last bins can scroll above the pad. */}
      {openBin && <div className="h-[300px]" aria-hidden />}

      {fixing?.packId && (
        <PackFix
          packId={fixing.packId}
          binNo={fixing.binNo}
          name={(fixing.newPack ? fixing.newPack.game : fixing.game) ?? ""}
          price={(fixing.newPack ? fixing.newPack.priceCents : (fixing.priceCents ?? 0)) / 100}
          onClose={() => setFixing(null)}
        />
      )}

      {scanning && (
        <TicketScanner
          title="Scan bins"
          hint="Scan bin after bin, in any order. The camera stays on until you tap Done."
          onScan={handleScan}
          onChoose={handleChoose}
          onClose={closeScan}
        />
      )}

      {openBin && (
        <div
          className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-md rounded-t-3xl border-t border-line bg-white px-4 pt-3 pb-[max(env(safe-area-inset-bottom),14px)] shadow-[0_-12px_32px_-12px_rgba(16,24,40,0.25)]"
          role="group"
          aria-label={`Number pad for bin ${openBin.binNo}`}
        >
          <div className="mb-2 flex items-center justify-between px-1">
            <p className="text-sm font-semibold">
              Bin {openBin.binNo}{" "}
              <span className="font-medium text-muted">· next ticket to sell</span>
            </p>
            <span className="flex items-center gap-2">
              <button
                type="button"
                onClick={startScan}
                className="flex h-9 items-center gap-1.5 rounded-full bg-[#eef4ff] px-3 text-sm font-semibold text-accent"
              >
                <Camera size={16} aria-hidden /> Scan
              </button>
              <button type="button" onClick={() => select(null)} className="grid size-9 place-items-center rounded-full bg-[#f2f4f7]" aria-label="Hide number pad">
                <ChevronDown size={18} aria-hidden />
              </button>
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => press(k)}
                className="h-[52px] rounded-xl bg-[#f2f4f7] font-heading text-2xl font-semibold transition active:scale-95 active:bg-[#e4e7ec]"
              >
                {k}
              </button>
            ))}
            <button
              type="button"
              onClick={() => press("del")}
              className="grid h-[52px] place-items-center rounded-xl bg-[#f2f4f7] transition active:scale-95"
              aria-label="Delete"
            >
              <Delete size={22} aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => press("0")}
              className="h-[52px] rounded-xl bg-[#f2f4f7] font-heading text-2xl font-semibold transition active:scale-95 active:bg-[#e4e7ec]"
            >
              0
            </button>
            <button
              type="button"
              onClick={() => press("next")}
              className="h-[52px] rounded-xl bg-ink text-base font-semibold text-white transition active:scale-95"
            >
              {openNext ? "Next bin" : "Done"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
