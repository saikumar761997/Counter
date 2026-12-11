"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Re-fetches the page's server data every `seconds` while the tab is visible. Shows nothing: pages carry their own small live dot. */
export function AutoRefresh({ seconds = 60 }: { seconds?: number; renderedAt?: number }) {
  const router = useRouter();
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const id = setInterval(tick, seconds * 1000);
    const onShow = () => document.visibilityState === "visible" && router.refresh();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [router, seconds]);
  return null;
}
