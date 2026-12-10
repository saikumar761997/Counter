"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { fixPack } from "@/app/(app)/bins/actions";

const PRICES = [1, 2, 3, 5, 10, 20, 25, 30, 50];

/** Small sheet to fix a pack's game name or price. Not a <form>, so it can sit inside the close form. */
export function PackFix({ packId, binNo, name, price, onClose }: { packId: string; binNo: number; name: string; price: number; onClose: () => void }) {
  const router = useRouter();
  const [game, setGame] = useState(name);
  const [p, setP] = useState(price);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function save() {
    setError(null);
    start(async () => {
      const r = await fixPack(packId, game, p);
      if (r.error) return setError(r.error);
      router.refresh();
      onClose();
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/40" onClick={onClose}>
      <div
        className="mx-auto flex w-full max-w-md flex-col gap-4 rounded-t-3xl bg-white p-5 pb-[max(env(safe-area-inset-bottom),20px)]"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={`Fix bin ${binNo} pack`}
      >
        <p className="font-heading text-xl font-bold">Fix bin {binNo}</p>
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">Game name</span>
          <input
            value={game}
            onChange={(e) => setGame(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), save())}
            className="field text-lg"
            autoComplete="off"
          />
        </label>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">Ticket price</span>
          <div className="grid grid-cols-5 gap-2">
            {PRICES.map((x) => (
              <button
                key={x}
                type="button"
                onClick={() => setP(x)}
                className={`min-h-12 rounded-xl border text-lg font-semibold ${p === x ? "border-ink bg-ink text-white" : "border-line bg-white"}`}
              >
                ${x}
              </button>
            ))}
          </div>
        </div>
        {error && <p className="font-medium text-warn">{error}</p>}
        <div className="flex gap-3">
          <button type="button" onClick={onClose} className="btn-secondary min-h-14 flex-1">
            Cancel
          </button>
          <button type="button" onClick={save} disabled={pending} className="btn-primary flex-[2]">
            {pending ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}
