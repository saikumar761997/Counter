"use client";
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { parseTicketBarcode, type TicketCode } from "@/lib/ticket-barcode";

type Reader = typeof import("zxing-wasm/reader");
let readerPromise: Promise<Reader> | null = null;

/** Load the barcode reader only when someone taps Scan (about 1 MB, served from our own site). */
function loadReader(): Promise<Reader> {
  readerPromise ??= import("zxing-wasm/reader").then((m) => {
    m.prepareZXingModule({
      overrides: { locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? "/zxing_reader.wasm" : prefix + path) },
    });
    return m;
  });
  return readerPromise;
}

/**
 * Full-screen camera that reads the barcode on the back of the ticket hanging out of the bin.
 * That ticket is the next one to sell, so its number is exactly what the bin needs.
 */
export function TicketScanner({ title, onResult, onClose }: { title: string; onResult: (t: TicketCode) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<"starting" | "scanning" | "denied" | "error">("starting");

  useEffect(() => {
    let stream: MediaStream | null = null;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    async function start() {
      try {
        const [reader, s] = await Promise.all([
          loadReader(),
          navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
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
            ctx.drawImage(v, 0, Math.round((h - bandH) / 2), w, bandH, 0, 0, w, bandH);
            try {
              const found = await reader.readBarcodes(ctx.getImageData(0, 0, w, bandH), {
                formats: ["ITF"],
                tryHarder: true,
                tryRotate: true,
                maxNumberOfSymbols: 1,
              });
              const code = found.map((f) => parseTicketBarcode(f.text)).find(Boolean);
              if (code && !stopped) {
                if ("vibrate" in navigator) navigator.vibrate?.([10, 40, 10]);
                stopped = true;
                onResult(code);
                return;
              }
            } catch {
              /* a bad frame; try the next one */
            }
          }
          timer = setTimeout(tick, 120);
        };
        tick();
      } catch (e) {
        setStatus(e instanceof DOMException && (e.name === "NotAllowedError" || e.name === "SecurityError") ? "denied" : "error");
      }
    }
    start();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onResult]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black text-white" role="dialog" aria-label={title}>
      <video ref={video} playsInline muted className="absolute inset-0 h-full w-full object-cover" />
      <div className="relative flex items-center justify-between px-4 pt-[max(env(safe-area-inset-top),14px)]">
        <p className="font-semibold">{title}</p>
        <button type="button" onClick={onClose} className="grid size-11 place-items-center rounded-full bg-white/15 backdrop-blur" aria-label="Close camera">
          <X size={22} aria-hidden />
        </button>
      </div>
      <div className="relative flex flex-1 items-center justify-center px-6">
        <div className="relative h-36 w-full max-w-sm rounded-2xl border-2 border-white/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]">
          {status === "scanning" && <span className="absolute inset-x-4 top-1/2 h-0.5 animate-pulse bg-[#32d583]" />}
        </div>
      </div>
      <p className="relative px-6 pb-[max(env(safe-area-inset-bottom),24px)] text-center text-sm">
        {status === "starting" && "Starting camera…"}
        {status === "scanning" && "Point at the barcode on the back of the ticket in the bin. Hold close and steady."}
        {status === "denied" && "Camera is blocked. Allow camera for this site in your phone settings, or type the number instead."}
        {status === "error" && "Couldn't start the camera. Type the number instead."}
      </p>
    </div>
  );
}
