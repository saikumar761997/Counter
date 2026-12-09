"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

/** Re-fetches the page's server data every `seconds` while the tab is visible. */
export function AutoRefresh({ seconds = 60, renderedAt }: { seconds?: number; renderedAt: number }) {
  const router = useRouter();
  const [now, setNow] = useState(renderedAt);
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const id = setInterval(tick, seconds * 1000);
    const clock = setInterval(() => setNow(Date.now()), 15_000);
    const onShow = () => document.visibilityState === "visible" && router.refresh();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      clearInterval(id);
      clearInterval(clock);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [router, seconds]);
  const ago = Math.max(0, Math.round((now - renderedAt) / 60_000));
  return (
    <span className="pill bg-[#ecfdf3] text-ok">
      <span className="size-1.5 rounded-full bg-[#12b76a] shadow-[0_0_0_3px_rgba(18,183,106,0.2)]" />
      Live · {ago === 0 ? "updated just now" : `updated ${ago} min ago`}
    </span>
  );
}
