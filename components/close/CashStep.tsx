"use client";
import { useState } from "react";

type Drop = { key: number; time: string; amount: string };

export function SafeDrops({ initial }: { initial: { time: string | null; amountCents: number }[] }) {
  const [drops, setDrops] = useState<Drop[]>(() =>
    initial.length
      ? initial.map((d, i) => ({ key: i, time: d.time?.slice(0, 5) ?? "", amount: (d.amountCents / 100).toFixed(2) }))
      : [{ key: 0, time: "", amount: "" }],
  );
  const [nextKey, setNextKey] = useState(drops.length);

  const update = (key: number, patch: Partial<Drop>) =>
    setDrops((ds) => ds.map((d) => (d.key === key ? { ...d, ...patch } : d)));

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="pb-1 font-heading text-lg font-bold">Safe drops</legend>
      {drops.map((d, i) => (
        <div key={d.key} className="flex items-end gap-2">
          <label className="flex w-32 flex-col gap-1">
            <span className="text-xs text-muted">Time</span>
            <input
              type="time"
              name="drop_time"
              value={d.time}
              onChange={(e) => update(d.key, { time: e.target.value })}
              className="field px-2 text-lg"
            />
          </label>
          <label className="flex flex-1 flex-col gap-1">
            <span className="text-xs text-muted">Drop {i + 1} amount</span>
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-lg text-muted">$</span>
              <input
                name="drop_amount"
                value={d.amount}
                onChange={(e) => update(d.key, { amount: e.target.value })}
                inputMode="decimal"
                autoComplete="off"
                placeholder="0.00"
                className="field w-full pl-7 font-heading"
              />
            </div>
          </label>
          {drops.length > 1 && (
            <button
              type="button"
              onClick={() => setDrops((ds) => ds.filter((x) => x.key !== d.key))}
              className="min-h-14 px-2 text-warn"
              aria-label={`Remove drop ${i + 1}`}
            >
              ✕
            </button>
          )}
        </div>
      ))}
      <button
        type="button"
        onClick={() => {
          setDrops((ds) => [...ds, { key: nextKey, time: "", amount: "" }]);
          setNextKey((k) => k + 1);
        }}
        className="btn-secondary"
      >
        + Add another drop
      </button>
    </fieldset>
  );
}
