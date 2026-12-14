"use client";
import { useState } from "react";

type Row = { brand_id: string; brand_name: string; previous_count: number | null; remaining: number | null; sold: number | null };

/**
 * Cartons work like the paper sheet: last close's total minus cartons sold today = what's left,
 * and that carries to the next shift. Typing a count is only for the first time or a recount.
 */
export function CartonsStep({ rows }: { rows: Row[] }) {
  return (
    <div className="card overflow-hidden">
      {rows.map((c, i) => (
        <CartonRow key={c.brand_id} c={c} first={i === 0} />
      ))}
    </div>
  );
}

function CartonRow({ c, first }: { c: Row; first: boolean }) {
  const prev = c.previous_count;
  const [sold, setSold] = useState(c.sold === null ? "" : String(c.sold));
  // A saved count that differs from prev - sold was a recount: keep showing it.
  const wasRecount = prev !== null && c.remaining !== null && c.remaining !== prev - (c.sold ?? 0);
  const [recount, setRecount] = useState(prev === null || wasRecount);
  const [left, setLeft] = useState(c.remaining === null ? "" : String(c.remaining));
  const soldN = sold === "" ? 0 : Number(sold);
  const computed = prev === null ? null : prev - soldN;

  return (
    <div className={`flex flex-col gap-3 px-4 py-4 ${first ? "" : "border-t border-[#f1f0ec]"}`}>
      <div className="flex items-baseline justify-between">
        <span className="font-semibold">{c.brand_name}</span>
        {prev !== null && <span className="text-[13px] text-muted">Last close: {prev}</span>}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-muted">Sold today</span>
          <input
            name={`sold_${c.brand_id}`}
            value={sold}
            onChange={(e) => setSold(e.target.value.replace(/\D/g, ""))}
            inputMode="numeric"
            pattern="\d*"
            enterKeyHint="next"
            autoComplete="off"
            placeholder="0"
            className="field text-center font-heading text-2xl font-semibold"
          />
        </label>
        {recount ? (
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-muted">{prev === null ? "Cartons on the shelf" : "Counted on the shelf"}</span>
            <input
              name={`remaining_${c.brand_id}`}
              value={left}
              onChange={(e) => setLeft(e.target.value.replace(/\D/g, ""))}
              inputMode="numeric"
              pattern="\d*"
              enterKeyHint="next"
              autoComplete="off"
              placeholder={computed !== null ? String(computed) : "Count"}
              className="field text-center font-heading text-2xl font-semibold"
            />
          </label>
        ) : (
          <div className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-muted">Left for tomorrow</span>
            <span
              className={`grid min-h-14 place-items-center rounded-xl bg-[#f1f0ec] font-heading text-2xl font-bold tabular-nums ${computed !== null && computed < 0 ? "text-warn" : ""}`}
            >
              {computed}
            </span>
          </div>
        )}
      </div>
      {prev !== null && !recount && computed !== null && computed < 0 && (
        <p className="text-[13px] font-medium text-warn">That&apos;s more than the last close had. Check the number, or count the shelf.</p>
      )}
      {prev !== null && (
        <button
          type="button"
          onClick={() => {
            if (recount) setLeft("");
            setRecount(!recount);
          }}
          className="self-start text-[13px] font-semibold text-accent"
        >
          {recount ? "Use last close minus sold" : "Shelf count is different? Count it"}
        </button>
      )}
    </div>
  );
}
