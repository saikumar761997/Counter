"use client";
import { useEffect, useState } from "react";
import { RESTORE_EVENT, type RestoreDetail } from "./DraftKeeper";
import { CHANGE_SAFE, DEFAULT_UNITS } from "@/lib/change-safe";
import { formatCents } from "@/lib/money";

type Drop = { key: number; time: string; amount: string };

function nowHHMM(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function SafeDrops({ initial }: { initial: { time: string | null; amountCents: number }[] }) {
  const [drops, setDrops] = useState<Drop[]>(() =>
    initial.length
      ? initial.map((d, i) => ({ key: i, time: d.time?.slice(0, 5) ?? "", amount: (d.amountCents / 100).toFixed(2) }))
      : [{ key: 0, time: "", amount: "" }],
  );
  const [nextKey, setNextKey] = useState(drops.length);

  // Put back drops saved on this phone (e.g. after the signal dropped).
  useEffect(() => {
    function onRestore(e: Event) {
      const v = (e as CustomEvent<RestoreDetail>).detail.values;
      const amounts = v.drop_amount ?? [];
      if (!amounts.length) return;
      const times = v.drop_time ?? [];
      setDrops(amounts.map((a, i) => ({ key: 1000 + i, amount: a, time: times[i] ?? "" })));
      setNextKey(1000 + amounts.length);
    }
    window.addEventListener(RESTORE_EVENT, onRestore);
    return () => window.removeEventListener(RESTORE_EVENT, onRestore);
  }, []);

  const update = (key: number, patch: Partial<Drop>) =>
    setDrops((ds) => ds.map((d) => (d.key === key ? { ...d, ...patch } : d)));

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="pb-1 font-heading text-lg font-bold">Safe drops</legend>
      {drops.map((d, i) => (
        <div key={d.key} className="flex flex-col gap-2 card p-3">
          <div className="flex items-end gap-2">
            <label className="flex flex-1 flex-col gap-1">
              <span className="text-xs text-muted">Drop {i + 1} amount</span>
              <div className="relative">
                <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-lg text-muted">$</span>
                <input
                  name="drop_amount"
                  value={d.amount}
                  // Typing an amount fills the time with "now" if it's still blank.
                  onChange={(e) => update(d.key, { amount: e.target.value, time: d.time || nowHHMM() })}
                  inputMode="decimal"
                  enterKeyHint="next"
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
          <div className="flex items-end gap-2">
            <label className="flex flex-1 flex-col gap-1">
              <span className="text-xs text-muted">Time of drop</span>
              <input
                type="time"
                name="drop_time"
                value={d.time}
                onChange={(e) => update(d.key, { time: e.target.value })}
                className="field w-full px-2 text-lg"
              />
            </label>
            <button type="button" onClick={() => update(d.key, { time: nowHHMM() })} className="btn-secondary min-h-14">
              Now
            </button>
          </div>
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

/** Rolls and bundles left in the change safe: whole-number counts, dollar value beside each. */
export function ChangeSafe({ initial, units }: { initial: Record<string, number>; units: Record<string, number> }) {
  const [counts, setCounts] = useState<Record<string, string>>(() =>
    Object.fromEntries(CHANGE_SAFE.map((d) => [d.key, initial[d.key] === undefined ? "" : String(initial[d.key])])),
  );
  const unit = (k: string) => units[k] ?? DEFAULT_UNITS[k];
  const total = CHANGE_SAFE.reduce((s, d) => s + (Number(counts[d.key]) || 0) * unit(d.key), 0);
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="pb-1 font-heading text-lg font-bold">Change safe</legend>
      <p className="text-sm text-muted">How many rolls and bundles are left.</p>
      {CHANGE_SAFE.map((d) => (
        <label key={d.key} className="flex min-h-14 items-center gap-3">
          <span className="w-28 text-sm font-medium">
            {d.label}
            <span className="block text-xs font-normal text-muted">{formatCents(unit(d.key))} each</span>
          </span>
          <input
            name={`cs_${d.key}`}
            value={counts[d.key]}
            onChange={(e) => setCounts((c) => ({ ...c, [d.key]: e.target.value.replace(/\D/g, "") }))}
            inputMode="numeric"
            pattern="\d*"
            enterKeyHint="next"
            autoComplete="off"
            placeholder="0"
            className="field w-20 text-center font-heading"
          />
          <span className="flex-1 text-right font-heading tabular-nums text-muted">
            {counts[d.key] ? formatCents((Number(counts[d.key]) || 0) * unit(d.key)) : ""}
          </span>
        </label>
      ))}
      <p className="flex justify-between border-t border-line pt-2 font-semibold">
        <span>Change safe total</span>
        <span className="font-heading tabular-nums">{formatCents(total)}</span>
      </p>
    </fieldset>
  );
}
