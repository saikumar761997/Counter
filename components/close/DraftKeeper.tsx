"use client";
import { useEffect, useRef, useState } from "react";
import { WifiOff } from "lucide-react";

export const RESTORE_EVENT = "counter:restore";
export type RestoreDetail = { values: Record<string, string[]> };
type Stash = { savedAt: number; values: Record<string, string[]> };

const key = (closeId: string, step: string) => `counter:close:${closeId}:${step}`;
const PENDING = (closeId: string) => `counter:close:${closeId}:pending`;

function read(closeId: string, step: string): Stash | null {
  try {
    const raw = localStorage.getItem(key(closeId, step));
    return raw ? (JSON.parse(raw) as Stash) : null;
  } catch {
    return null;
  }
}

function snapshot(form: HTMLFormElement): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [name, value] of new FormData(form).entries()) {
    if (typeof value !== "string" || name === "dir" || name === "close_id" || name === "step") continue;
    (out[name] ??= []).push(value);
  }
  return out;
}

/** Set a field the way typing would, so React-controlled inputs pick it up too. */
function setField(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

/**
 * Keeps what's typed in the close on this phone, so a dropped signal never loses numbers:
 * - every change is saved on the phone;
 * - Next/Back while offline waits and sends by itself when the signal is back;
 * - if the page reloads before the server got it, the numbers are put back.
 * The server draft still wins when it's newer (e.g. continued on another phone).
 */
export function DraftKeeper({
  closeId,
  step,
  serverUpdatedAt,
  serverNow,
  confirmed,
}: {
  closeId: string;
  step: string;
  /** closes.updated_at: when the server draft last moved. */
  serverUpdatedAt: string;
  /** Server clock at render, to correct for a phone clock that's off. */
  serverNow: number;
  /** This render came straight after a save the server accepted (msg=Saved or a new step). */
  confirmed: boolean;
}) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [offline, setOffline] = useState(false);
  const [restored, setRestored] = useState(false);
  const waiting = useRef<HTMLElement | null>(null);
  const [queued, setQueued] = useState(false);

  useEffect(() => {
    const form = anchor.current?.closest("form");
    if (!form) return;
    const skew = Date.now() - serverNow;

    // A save the server accepted: drop the copy kept for it.
    const pending = localStorage.getItem(PENDING(closeId));
    if (pending && (pending !== step || confirmed)) {
      localStorage.removeItem(key(closeId, pending));
      localStorage.removeItem(PENDING(closeId));
    }

    // Put back numbers that never reached the server.
    const stash = read(closeId, step);
    if (stash && stash.savedAt - skew > new Date(serverUpdatedAt).getTime()) {
      // Run after the step's own components have mounted.
      requestAnimationFrame(() => {
        window.dispatchEvent(new CustomEvent<RestoreDetail>(RESTORE_EVENT, { detail: { values: stash.values } }));
        requestAnimationFrame(() => {
          const seen: Record<string, number> = {};
          for (const el of Array.from(form.elements)) {
            if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) || !el.name) continue;
            if (el instanceof HTMLInputElement && (el.type === "hidden" || el.type === "file")) continue;
            const vals = stash.values[el.name];
            const i = (seen[el.name] = (seen[el.name] ?? -1) + 1);
            if (el instanceof HTMLInputElement && el.type === "checkbox") {
              const want = !!vals?.includes(el.value || "on");
              if (el.checked !== want) el.click();
            } else if (vals && vals[i] !== undefined && el.value !== vals[i]) {
              setField(el, vals[i]);
            }
          }
          setRestored(true);
        });
      });
    }

    const save = () => {
      try {
        localStorage.setItem(key(closeId, step), JSON.stringify({ savedAt: Date.now(), values: snapshot(form) } satisfies Stash));
      } catch {
        /* storage full or private mode: nothing to do */
      }
    };
    // Controlled inputs (bins pad, drops) update after the event; save on the next frame.
    const onChange = () => requestAnimationFrame(save);
    const onClick = () => setTimeout(save, 50);

    const onSubmit = (e: SubmitEvent) => {
      save();
      localStorage.setItem(PENDING(closeId), step);
      if (!navigator.onLine) {
        e.preventDefault();
        e.stopImmediatePropagation();
        waiting.current = (e.submitter as HTMLElement | null) ?? null;
        setQueued(true);
        setOffline(true);
      }
    };
    const onOnline = () => {
      setOffline(false);
      setQueued(false);
      if (waiting.current) {
        const s = waiting.current;
        waiting.current = null;
        form.requestSubmit(s as HTMLButtonElement);
      }
    };
    const onOffline = () => setOffline(true);

    // The keyboard's Next/Enter key moves to the next box instead of saving the page.
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key !== "Enter" || !(t instanceof HTMLInputElement) || t.type === "checkbox" || t.type === "submit" || t.id === "jump-bin") return;
      e.preventDefault();
      const fields = Array.from(form.querySelectorAll<HTMLElement>("input, select, textarea")).filter(
        (el) =>
          !(el instanceof HTMLInputElement && ["hidden", "checkbox", "radio", "file", "submit"].includes(el.type)) &&
          !(el as HTMLInputElement).disabled &&
          el.offsetParent !== null,
      );
      const next = fields[fields.indexOf(t) + 1];
      if (next) {
        next.focus();
        if (next instanceof HTMLInputElement) next.select?.();
      } else t.blur();
    };
    form.addEventListener("keydown", onKey);
    form.addEventListener("input", onChange);
    form.addEventListener("change", onChange);
    form.addEventListener("click", onClick);
    form.addEventListener("submit", onSubmit, { capture: true });
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    if (!navigator.onLine) Promise.resolve().then(() => setOffline(true));
    return () => {
      form.removeEventListener("keydown", onKey);
      form.removeEventListener("input", onChange);
      form.removeEventListener("change", onChange);
      form.removeEventListener("click", onClick);
      form.removeEventListener("submit", onSubmit, { capture: true });
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [closeId, step, serverUpdatedAt, serverNow, confirmed]);

  return (
    <span ref={anchor} className="contents">
      {offline && (
        <span
          role="status"
          className="fixed inset-x-3 top-[max(env(safe-area-inset-top),10px)] z-40 mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-ink px-4 py-3 text-sm text-white shadow-lg"
        >
          <WifiOff size={18} className="shrink-0" aria-hidden />
          <span>
            <b className="block">No signal right now</b>
            Everything you typed is saved on this phone.{queued ? " It will send by itself when you're back online." : ""}
          </span>
        </span>
      )}
      {restored && (
        <span role="status" className="block rounded-xl bg-[#eef4ff] px-4 py-3 text-sm font-medium text-accent">
          We kept what you typed. Nothing was lost.
        </span>
      )}
    </span>
  );
}
