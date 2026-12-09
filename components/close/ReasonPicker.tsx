"use client";
import { useState } from "react";

const REASONS = ["Recounted, still off", "Payout not rung in", "Pack may be missing", "Not sure"];

/** When a close is off: tap a reason (or write one). Quick, and nobody has to explain themselves at length. */
export function ReasonPicker({ initialNote }: { initialNote: string }) {
  const known = REASONS.find((r) => initialNote === r || initialNote.startsWith(`${r} · `));
  const [reason, setReason] = useState<string>(known ?? "");
  const rest = known ? initialNote.slice(known.length).replace(/^ · /, "") : initialNote;
  const [writing, setWriting] = useState(rest !== "");
  const [note, setNote] = useState(rest);
  return (
    <fieldset className="flex flex-col gap-2.5">
      <legend className="mb-2.5 text-sm font-semibold">Still off after a recount? Pick one so the owner knows:</legend>
      <input type="hidden" name="reason" value={reason} />
      <div className="flex flex-wrap gap-2">
        {REASONS.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={reason === r}
            onClick={() => setReason(reason === r ? "" : r)}
            className={`min-h-10 rounded-full border px-3.5 text-sm font-semibold transition active:scale-95 ${
              reason === r ? "border-ink bg-ink text-white" : "border-[#d0d5dd] bg-white text-[#344054]"
            }`}
          >
            {r}
          </button>
        ))}
        {!writing && (
          <button type="button" onClick={() => setWriting(true)} className="min-h-10 rounded-full border border-[#d0d5dd] bg-white px-3.5 text-sm font-semibold text-[#344054]">
            + Write a note
          </button>
        )}
      </div>
      {writing && (
        <textarea
          name="note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          maxLength={1000}
          autoFocus={rest === ""}
          placeholder="Anything that helps, e.g. customer returned a ticket"
          className="field py-3 text-base"
        />
      )}
    </fieldset>
  );
}
