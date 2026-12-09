"use client";
import { useFormStatus } from "react-dom";
import { Check, Info, Search } from "lucide-react";

export type CheckRow = { key: string; label: string; status: "ok" | "flag" | "info"; detail: string };

/** A quiet list of the checks: green ticks, amber "look again", grey info. */
export function CheckList({ checks }: { checks: CheckRow[] }) {
  if (!checks.length) return null;
  return (
    <ul className="card overflow-hidden">
      {checks.map((c, i) => (
        <li key={c.key} className={`flex items-center gap-3 px-4 py-3 ${i ? "border-t border-[#f0f1f4]" : ""}`}>
          <span
            className={`grid size-9 shrink-0 place-items-center rounded-[11px] ${
              c.status === "ok" ? "bg-[#ecfdf3] text-[#079455]" : c.status === "flag" ? "bg-[#fffaeb] text-amber" : "bg-[#f2f4f7] text-[#475467]"
            }`}
          >
            {c.status === "ok" ? <Check size={18} strokeWidth={2.5} aria-hidden /> : c.status === "flag" ? <Search size={17} aria-hidden /> : <Info size={17} aria-hidden />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{c.label}</span>
            <span className="block text-[13px] text-muted">{c.detail}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Disables itself while submitting so a double tap sends one request (the server is idempotent too). */
export function SubmitButton({ children, disabled = false }: { children: React.ReactNode; disabled?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button className="btn-primary w-full" disabled={pending || disabled}>
      {pending ? "Sending…" : children}
    </button>
  );
}

/** Confetti for a clean shift. Pure CSS, plays once, skipped for reduced motion. */
export function Confetti() {
  const colors = ["#fdb022", "#12b76a", "#6172f3", "#f63d68", "#2e90fa"];
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-0 mx-auto h-[70vh] max-w-md overflow-hidden motion-reduce:hidden" aria-hidden>
      {Array.from({ length: 28 }, (_, i) => {
        const left = (i * 37) % 100;
        const delay = (i % 7) * 0.12;
        const dur = 1.8 + ((i * 13) % 10) / 10;
        const round = i % 3 === 0;
        return (
          <i
            key={i}
            className="confetti absolute block"
            style={{
              left: `${left}%`,
              width: round ? 8 : 7,
              height: round ? 8 : 13,
              borderRadius: round ? 99 : 2,
              background: colors[i % colors.length],
              animationDelay: `${delay}s`,
              animationDuration: `${dur}s`,
            }}
          />
        );
      })}
    </div>
  );
}
