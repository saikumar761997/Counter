"use client";
import { useEffect } from "react";

/** After a validation error, scroll to the field that caused it and outline it. */
export function FocusField({ name }: { name: string }) {
  useEffect(() => {
    const el = document.querySelector<HTMLInputElement>(`[name="${CSS.escape(name)}"]`);
    if (!el) return;
    el.setAttribute("aria-invalid", "true");
    el.classList.add("!border-warn", "ring-2", "ring-warn/40");
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    el.focus({ preventScroll: true });
    const clear = () => {
      el.removeAttribute("aria-invalid");
      el.classList.remove("!border-warn", "ring-2", "ring-warn/40");
    };
    el.addEventListener("input", clear, { once: true });
    return () => el.removeEventListener("input", clear);
  }, [name]);
  return null;
}
