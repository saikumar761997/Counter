"use client";
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { parseTicketBarcode, type TicketCode } from "@/lib/ticket-barcode";

const stamp = () => Date.now();

type Reader = typeof import("zxing-wasm/reader");
let readerPromise: Promise<Reader> | null = null;

/** Load the barcode reader only when someone taps Scan (about 1 MB, served from our own site). */
function loadReader(): Promise<Reader> {
  readerPromise ??= import("zxing-wasm/reader").then((m) => {
    m.prepareZXingModule({
      overrides: {
        locateFile: (path: string, prefix: string) =>
          path.endsWith(".wasm") ? "/zxing_reader.wasm" : prefix + path,
      },
    });
    return m;
  });
  return readerPromise;
}

/**
 * Full-screen camera that reads the barcode on the back of the ticket hanging out of the bin.
 * That ticket is the next one to sell, so its number is exactly what the bin needs.
 */
export type ScanChoice = { id: string; label: string; sub?: string };
/** done closes the camera; choose asks "which bin?" with one tap, without closing it. */
export type ScanFeedback = { ok: boolean; text: string; done?: boolean; choose?: ScanChoice[] };

export function TicketScanner({
  title,
  hint,
  onScan,
  onChoose,
  onClose,
}: {
  title: string;
  hint?: string;
  /** Answer to a "which bin?" question: the picked option for the ticket that asked. */
  onChoose?: (id: string, t: TicketCode) => ScanFeedback;
  /** Called for each new ticket. The camera stays open unless the answer says done. */
  onScan: (t: TicketCode) => ScanFeedback | Promise<ScanFeedback>;
  onClose: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<
    "starting" | "scanning" | "denied" | "error"
  >("starting");
  const [feedback, setFeedback] = useState<
    (ScanFeedback & { at: number }) | null
  >(null);
  const [seen, setSeen] = useState<Set<string>>(() => new Set());
  const count = seen.size;
  // Latest handler without restarting the camera when it changes.
  const handler = useRef(onScan);
  useEffect(() => {
    handler.current = onScan;
  }, [onScan]);
  // A "which bin?" question on screen. New scans wait until it's answered or skipped.
  const [pending, setPending] = useState<{ code: TicketCode; options: ScanChoice[] } | null>(null);
  const asking = useRef(false);
  useEffect(() => {
    asking.current = pending !== null;
  }, [pending]);

  function choose(id: string) {
    if (!pending || !onChoose) return;
    const fb = onChoose(id, pending.code);
    if ("vibrate" in navigator) navigator.vibrate?.(fb.ok ? [12, 40, 12] : [60]);
    setFeedback({ ...fb, at: stamp() });
    if (fb.ok) setSeen((s0) => new Set(s0).add(`${pending.code.game}-${pending.code.pack}-${pending.code.ticket}`));
    setPending(null);
  }

  useEffect(() => {
    let stream: MediaStream | null = null;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let last = { code: "", at: 0 };
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    async function start() {
      try {
        const [reader, s] = await Promise.all([
          loadReader(),
          navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: "environment" },
              width: { ideal: 1920 },
              height: { ideal: 1080 },
            },
            audio: false,
          }),
        ]);
        if (stopped) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        const v = video.current!;
        v.srcObject = s;
        await v.play().catch(() => {});
        setStatus("scanning");
        const tick = async () => {
          if (stopped || !ctx) return;
          const w = v.videoWidth;
          const h = v.videoHeight;
          if (w && h) {
            // Read the middle band of the picture, where the guide box is.
            const bandH = Math.round(h * 0.5);
            canvas.width = w;
            canvas.height = bandH;
            ctx.drawImage(
              v,
              0,
              Math.round((h - bandH) / 2),
              w,
              bandH,
              0,
              0,
              w,
              bandH,
            );
            try {
              const found = await reader.readBarcodes(
                ctx.getImageData(0, 0, w, bandH),
                {
                  formats: ["ITF"],
                  tryHarder: true,
                  tryRotate: true,
                  maxNumberOfSymbols: 1,
                },
              );
              const code = found
                .map((f) => parseTicketBarcode(f.text))
                .find(Boolean);
              const key = code
                ? `${code.game}-${code.pack}-${code.ticket}`
                : "";
              // The same ticket stays in view for a moment; count it once.
              if (
                code &&
                !stopped &&
                !asking.current &&
                (key !== last.code || Date.now() - last.at > 4000)
              ) {
                last = { code: key, at: Date.now() };
                const fb = await handler.current(code);
                if ("vibrate" in navigator)
                  navigator.vibrate?.(fb.ok ? [12, 40, 12] : [60]);
                setFeedback({ ...fb, at: Date.now() });
                if (fb.ok) setSeen((s0) => new Set(s0).add(key));
                if (fb.choose?.length) {
                  asking.current = true;
                  setPending({ code, options: fb.choose });
                }
                if (fb.done) {
                  stopped = true;
                  return;
                }
              } else if (code) {
                last.at = Date.now();
              }
            } catch {
              /* a bad frame; try the next one */
            }
          }
          timer = setTimeout(tick, 120);
        };
        tick();
      } catch (e) {
        setStatus(
          e instanceof DOMException &&
            (e.name === "NotAllowedError" || e.name === "SecurityError")
            ? "denied"
            : "error",
        );
      }
    }
    start();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black text-white"
      role="dialog"
      aria-label={title}
    >
      <video
        ref={video}
        playsInline
        muted
        className="absolute inset-0 h-full w-full object-cover"
      />
      <div className="relative flex items-center justify-between bg-gradient-to-b from-black/70 to-transparent px-4 pt-[max(env(safe-area-inset-top),14px)] pb-6">
        <p className="font-semibold">
          {title}
          {count > 0 && (
            <span className="ml-2 rounded-full bg-[#12b76a] px-2 py-0.5 text-xs">
              {count} scanned
            </span>
          )}
        </p>
        <button
          type="button"
          onClick={onClose}
          className="grid size-11 place-items-center rounded-full bg-white/15 backdrop-blur"
          aria-label="Close camera"
        >
          <X size={22} aria-hidden />
        </button>
      </div>
      <div className="relative flex flex-1 items-center justify-center px-6">
        <div className="relative h-36 w-full max-w-sm rounded-2xl border-2 border-white/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]">
          {status === "scanning" && (
            <span className="absolute inset-x-4 top-1/2 h-0.5 animate-pulse bg-[#32d583]" />
          )}
        </div>
      </div>
      {pending && (
        <div className="relative mx-4 mb-3 flex max-h-[45dvh] flex-col gap-2 rounded-2xl bg-white p-3 text-ink">
          <p className="px-1 font-semibold">
            Ticket {String(pending.code.ticket).padStart(3, "0")} · which bin?
          </p>
          <div className="grid grid-cols-2 gap-2 overflow-y-auto">
            {pending.options.map((o, i) => (
              <button
                key={o.id}
                type="button"
                onClick={() => choose(o.id)}
                className={`flex min-h-14 flex-col items-start justify-center rounded-xl border px-3 py-2 text-left ${i === 0 ? "border-ink" : "border-line"}`}
              >
                <span className="font-heading font-bold">{o.label}</span>
                {o.sub && <span className="line-clamp-1 text-xs text-muted">{o.sub}</span>}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setPending(null)} className="min-h-11 text-sm font-semibold text-muted">
            Skip this ticket
          </button>
        </div>
      )}
      {feedback && !pending && (
        <div
          key={feedback.at}
          role="status"
          className={`pop-in relative mx-6 mb-3 rounded-2xl px-4 py-3 text-center font-semibold ${feedback.ok ? "bg-[#12b76a]" : "bg-[#dc6803]"}`}
        >
          {feedback.text}
        </div>
      )}
      <div className="relative flex flex-col gap-3 px-6 pb-[max(env(safe-area-inset-bottom),20px)]">
        <p className="text-center text-sm">
          {status === "starting" && "Starting camera…"}
          {status === "scanning" &&
            (hint ??
              "Point at the barcode on the back of the ticket in each bin. Hold close and steady.")}
          {status === "denied" &&
            "Camera is blocked. Allow camera for this site in your phone settings, or type the number instead."}
          {status === "error" &&
            "Couldn't start the camera. Type the number instead."}
        </p>
        <button
          type="button"
          onClick={onClose}
          className="min-h-14 rounded-xl bg-white text-lg font-semibold text-ink"
        >
          Done
        </button>
      </div>
    </div>
  );
}
