"use client";
import { WifiOff } from "lucide-react";

/** Usually a dropped signal mid-save. What was typed is kept on the phone and put back on retry. */
export default function CloseError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="card flex flex-col items-center gap-3 p-6 text-center">
      <span className="grid size-14 place-items-center rounded-full bg-[#f2f4f7] text-[#344054]">
        <WifiOff size={26} aria-hidden />
      </span>
      <p className="font-heading text-xl font-bold">Lost the connection for a second</p>
      <p className="text-muted">Nothing is lost. What you typed is saved on this phone and comes back when you try again.</p>
      <button onClick={() => (navigator.onLine ? window.location.reload() : reset())} className="btn-primary w-full">
        Try again
      </button>
    </div>
  );
}
