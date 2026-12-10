"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { fixPack, renumberBin, setBinGame, setBinRemoved } from "./actions";

const PRICES = [1, 2, 3, 5, 10, 20, 25, 30, 50];

type Props = {
  binId: string;
  binNo: number;
  pack: { id: string; name: string; price: number } | null;
  /** The game the bin carries when no pack is started yet. */
  game?: { name: string; price: number };
};

/** Manager sheet: change a bin's number, fix the game name or price in it, or remove the bin. */
export function BinEdit({ binId, binNo, pack, game: binGame }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [no, setNo] = useState(String(binNo));
  const initial = pack ?? binGame ?? { name: "", price: 0 };
  const [game, setGame] = useState(initial.name);
  const [price, setPrice] = useState(initial.price);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function close() {
    setOpen(false);
    setConfirmRemove(false);
    setError(null);
  }

  function save() {
    setError(null);
    start(async () => {
      const n = Number(no);
      if (!/^\d+$/.test(no)) return setError("Type a bin number, like 12.");
      if (n !== binNo) {
        const r = await renumberBin(binId, n);
        if (r.error) return setError(r.error);
      }
      if (pack && (game.trim() !== pack.name || price !== pack.price)) {
        if (!game.trim()) return setError("Type the game name.");
        const r = await fixPack(pack.id, game.trim(), price);
        if (r.error) return setError(r.error);
      } else if (!pack && (game.trim() !== initial.name || price !== initial.price) && (game.trim() || price)) {
        const r = await setBinGame(binId, game, price);
        if (r.error) return setError(r.error);
      }
      router.refresh();
      close();
    });
  }

  function remove() {
    setError(null);
    start(async () => {
      const r = await setBinRemoved(binId, true);
      if (r.error) return setError(r.error);
      router.refresh();
      close();
    });
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn-ghost text-muted">
        Edit
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/40" onClick={close}>
          <div
            className="mx-auto flex max-h-[90dvh] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-t-3xl bg-white p-5 pb-[max(env(safe-area-inset-bottom),20px)]"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label={`Edit bin ${binNo}`}
          >
            <p className="font-heading text-xl font-bold">Edit bin {binNo}</p>
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-semibold">Bin number</span>
              <input
                value={no}
                onChange={(e) => setNo(e.target.value.replace(/\D/g, ""))}
                inputMode="numeric"
                className="field text-lg"
                autoComplete="off"
              />
            </label>
            {(
              <>
                <label className="flex flex-col gap-1.5">
                  <span className="text-sm font-semibold">Game name</span>
                  <input value={game} onChange={(e) => setGame(e.target.value)} className="field text-lg" autoComplete="off" />
                </label>
                <div className="flex flex-col gap-1.5">
                  <span className="text-sm font-semibold">Ticket price</span>
                  <div className="grid grid-cols-5 gap-2">
                    {PRICES.map((x) => (
                      <button
                        key={x}
                        type="button"
                        onClick={() => setPrice(x)}
                        className={`min-h-12 rounded-xl border text-lg font-semibold ${price === x ? "border-ink bg-ink text-white" : "border-line bg-white"}`}
                      >
                        ${x}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
            {error && <p className="font-medium text-warn">{error}</p>}
            <div className="flex gap-3">
              <button type="button" onClick={close} className="btn-secondary min-h-14 flex-1">
                Cancel
              </button>
              <button type="button" onClick={save} disabled={pending} className="btn-primary flex-[2]">
                {pending ? "Saving…" : "Save"}
              </button>
            </div>
            <div className="border-t border-line pt-3">
              {confirmRemove ? (
                <div className="flex flex-col gap-2">
                  <p className="text-sm text-muted">
                    Bin {binNo} leaves the close. Past closes keep it, and you can bring it back any time.
                  </p>
                  <button type="button" onClick={remove} disabled={pending} className="btn-secondary min-h-12 text-[#d92d20]">
                    Yes, remove bin {binNo}
                  </button>
                </div>
              ) : (
                <button type="button" onClick={() => setConfirmRemove(true)} className="btn-ghost w-full text-[#d92d20]">
                  Remove this bin
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/** One tap to bring a removed bin back. */
export function RestoreBin({ binId }: { binId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          await setBinRemoved(binId, false);
          router.refresh();
        })
      }
      className="btn-ghost text-accent"
    >
      {pending ? "…" : "Bring back"}
    </button>
  );
}
