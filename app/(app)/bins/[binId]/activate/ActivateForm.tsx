"use client";
import { useActionState, useCallback, useState } from "react";
import { Camera } from "lucide-react";
import { activatePack, findGame, type ActivateState } from "../../actions";
import { TicketScanner, type ScanFeedback } from "@/components/close/TicketScanner";
import type { TicketCode } from "@/lib/ticket-barcode";

const PRICES = [1, 2, 3, 5, 10, 20, 25, 30, 50];
const DEFAULT_SIZE: Record<number, number> = { 1: 300, 2: 150, 3: 100, 5: 100, 10: 50, 20: 50, 25: 30, 30: 30, 50: 20 };

export function ActivateForm({
  binId,
  hasOldPack,
  defaultPrice,
  defaultName = "",
  closeId,
}: {
  defaultName?: string;
  closeId?: string;
  binId: string;
  hasOldPack: boolean;
  defaultPrice: number | null;
}) {
  const [state, action, pending] = useActionState(activatePack, { error: null } as ActivateState);
  const [price, setPrice] = useState<number | null>(defaultPrice);
  const [size, setSize] = useState(defaultPrice ? String(DEFAULT_SIZE[defaultPrice] ?? "") : "");
  // A full pack of 100 is numbered 099 down to 000, so it starts at 99.
  const [start, setStart] = useState(size ? String(Number(size) - 1) : "");
  const [startTouched, setStartTouched] = useState(false);
  const [name, setName] = useState(defaultName);
  const [gameNo, setGameNo] = useState("");
  const [packNo, setPackNo] = useState("");
  const [scanning, setScanning] = useState(false);
  const [scanNote, setScanNote] = useState<string | null>(null);

  /** Scan the top ticket of the new pack: game, pack and starting ticket in one go. */
  const onScan = useCallback(async (t: TicketCode): Promise<ScanFeedback> => {
    setGameNo(t.game);
    setPackNo(t.pack);
    setStart(String(t.ticket));
    setStartTouched(true);
    const known = await findGame(t.game).catch(() => null);
    if (known) {
      setName(known.name);
      setPrice(known.price);
      setSize(String(known.size));
      setScanNote(`Game ${t.game}: ${known.name}, $${known.price}. Pack ${t.pack}, starts at ${t.ticket}.`);
    } else {
      setScanNote(`Game ${t.game}, pack ${t.pack}, starts at ${t.ticket}. First time for this game: check the name and price below.`);
    }
    setTimeout(() => setScanning(false), 700);
    return { ok: true, text: known ? `${known.name} · starts at ${t.ticket}` : `Game ${t.game} · starts at ${t.ticket}`, done: true };
  }, []);

  function pickPrice(p: number) {
    setPrice(p);
    const n = DEFAULT_SIZE[p];
    setSize(n ? String(n) : "");
    if (!startTouched) setStart(n ? String(n - 1) : "");
  }

  return (
    <form action={action} className="flex flex-col gap-5">
      <input type="hidden" name="bin_id" value={binId} />
      {closeId && <input type="hidden" name="close_id" value={closeId} />}
      <input type="hidden" name="price" value={price ?? ""} />
      <input type="hidden" name="pack_no" value={packNo} />

      <button
        type="button"
        onClick={() => setScanning(true)}
        className="card flex min-h-14 items-center justify-center gap-2 text-base font-semibold text-accent"
      >
        <Camera size={20} aria-hidden /> Scan the top ticket
      </button>
      {scanNote && <p className="-mt-2 rounded-xl bg-[#ecfdf3] px-4 py-3 text-sm font-medium text-ok">{scanNote}</p>}
      {scanning && (
        <TicketScanner
          title="Scan the new pack"
          hint="Point at the barcode on the back of the first ticket in the pack."
          onScan={onScan}
          onClose={() => setScanning(false)}
        />
      )}

      {hasOldPack && (
        <fieldset className="flex flex-col gap-2">
          <legend className="pb-1 text-sm font-medium">The pack in this bin now is…</legend>
          <label className="flex min-h-12 items-center gap-3 card px-4">
            <input type="radio" name="old_pack" value="finished" defaultChecked className="size-6 accent-accent" />
            Sold out (pack finished)
          </label>
          <label className="flex min-h-12 items-center gap-3 card px-4">
            <input type="radio" name="old_pack" value="removed" className="size-6 accent-accent" />
            Pulled with tickets left
          </label>
        </fieldset>
      )}

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Game name</span>
        <input name="game_name" required value={name} onChange={(e) => setName(e.target.value)} className="field" autoComplete="off" />
      </label>

      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium">Ticket price</span>
        <div className="grid grid-cols-5 gap-2">
          {PRICES.map((p) => (
            <button
              type="button"
              key={p}
              onClick={() => pickPrice(p)}
              className={`min-h-12 rounded-2xl border bg-white text-lg font-semibold ${price === p ? "border-accent bg-accent text-white" : "border-line"}`}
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
              if (!startTouched) setStart(/^\d+$/.test(e.target.value) && Number(e.target.value) > 0 ? String(Number(e.target.value) - 1) : "");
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
      <p className="-mt-3 text-sm text-muted">Tickets count down to 000. A full pack of 100 starts at 99.</p>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Game # (optional)</span>
        <input name="game_no" value={gameNo} onChange={(e) => setGameNo(e.target.value.replace(/\D/g, ""))} className="field" inputMode="numeric" />
      </label>

      {state.error && <p role="alert" className="font-medium text-warn">{state.error}</p>}
      <button className="btn-primary" disabled={pending}>
        {pending ? "Activating…" : "Activate pack"}
      </button>
    </form>
  );
}
