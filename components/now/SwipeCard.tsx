"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { doneFromInbox, hideInboxItem } from "@/app/(app)/now/actions";

const THRESHOLD = 96;

/** Swipe right = done (a request) or hide; swipe left = see it tomorrow. Taps on buttons inside still work. */
export function SwipeCard({ itemKey, messageId, children }: { itemKey: string; messageId?: string; children: React.ReactNode }) {
  const router = useRouter();
  const [dx, setDx] = useState(0);
  const [active, setActive] = useState(false);
  const [gone, setGone] = useState<0 | 1 | -1>(0);
  const [, start] = useTransition();
  const startX = useRef<number | null>(null);
  const startY = useRef(0);
  const dragging = useRef(false);

  const finish = (dir: 1 | -1) => {
    setGone(dir);
    start(async () => {
      if (dir === 1 && messageId) await doneFromInbox(messageId);
      else await hideInboxItem(itemKey, dir === 1 ? "hide" : "tomorrow");
      router.refresh();
    });
  };

  if (gone) {
    return (
      <div className={`flex h-12 items-center rounded-[20px] px-5 text-[13.5px] font-bold ${gone === 1 ? "bg-[#ecfdf3] text-ok" : "bg-[#f1f0ec] text-muted"}`}>
        {gone === 1 ? (messageId ? "✓ Marked done" : "✓ Cleared") : "See you tomorrow"}
      </div>
    );
  }

  return (
    <div className="relative overflow-hidden rounded-[20px]" style={{ background: dx > 0 ? "#067647" : dx < 0 ? "#4a4d53" : "transparent" }}>
      <div className="absolute inset-0 flex items-center justify-between px-5 text-[14px] font-extrabold text-white" aria-hidden>
        <span style={{ opacity: dx > 24 ? 1 : 0 }}>✓ {messageId ? "Done" : "Clear"}</span>
        <span style={{ opacity: dx < -24 ? 1 : 0 }}>Tomorrow ⏰</span>
      </div>
      <div
        className="relative touch-pan-y"
        style={{ transform: `translateX(${dx}px)`, transition: active ? "none" : "transform .2s ease" }}
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest("a,button,input,textarea,select")) return;
          startX.current = e.clientX;
          startY.current = e.clientY;
          dragging.current = false;
        }}
        onPointerMove={(e) => {
          if (startX.current === null) return;
          const x = e.clientX - startX.current;
          if (!dragging.current) {
            if (Math.abs(e.clientY - startY.current) > 12) {
              startX.current = null;
              return;
            }
            if (Math.abs(x) < 8) return;
            dragging.current = true;
            setActive(true);
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          }
          setDx(x);
        }}
        onPointerUp={() => {
          const x = dx;
          startX.current = null;
          dragging.current = false;
          setActive(false);
          if (x > THRESHOLD) finish(1);
          else if (x < -THRESHOLD) finish(-1);
          else setDx(0);
        }}
        onPointerCancel={() => {
          startX.current = null;
          setActive(false);
          setDx(0);
        }}
      >
        {children}
      </div>
    </div>
  );
}
