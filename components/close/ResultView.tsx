"use client";
import { useFormStatus } from "react-dom";

type Check = { key: string; label: string; status: "ok" | "flag" | "info"; detail: string };

export function ResultView({
  headline,
  balanced,
  checks,
  flags,
}: {
  headline: string;
  balanced: boolean;
  checks: Check[];
  flags: string[];
}) {
  return (
    <>
      <div className={`rounded-2xl p-5 text-white ${balanced ? "bg-ok" : "bg-warn"}`}>
        <p className="font-heading text-2xl leading-tight font-bold">{headline}</p>
      </div>
      <ul className="flex flex-col divide-y divide-line rounded-xl border-2 border-line">
        {checks.map((c) => (
          <li key={c.key} className="flex items-center gap-3 px-4 py-3">
            <span
              className={`flex size-8 shrink-0 items-center justify-center rounded-full font-bold text-white ${c.status === "ok" ? "bg-ok" : c.status === "flag" ? "bg-warn" : "bg-muted"}`}
            >
              {c.status === "ok" ? "✓" : c.status === "flag" ? "!" : "i"}
            </span>
            <span className="flex-1">
              <span className="block font-semibold">{c.label}</span>
              <span className="block text-sm text-muted">{c.detail}</span>
            </span>
          </li>
        ))}
      </ul>
      {flags.length > 0 && (
        <ul className="flex flex-col gap-2">
          {flags.map((f, i) => (
            <li key={i} className="rounded-xl bg-warn/10 px-4 py-3 text-sm font-medium text-warn">
              {f}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Disables itself while submitting so a double tap sends one request (the server is idempotent too). */
export function SubmitButton({ children, disabled = false }: { children: React.ReactNode; disabled?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button className="btn-primary w-full" disabled={pending || disabled}>
      {pending ? "Submitting…" : children}
    </button>
  );
}
