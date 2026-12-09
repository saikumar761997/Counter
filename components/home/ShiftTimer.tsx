"use client";
import { useEffect, useState } from "react";

/** "7h 14m" since clock-in, ticking every 30 seconds. */
export function ShiftTimer({ since }: { since: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const min = Math.max(0, Math.floor((now - new Date(since).getTime()) / 60000));
  return (
    <span suppressHydrationWarning>
      {Math.floor(min / 60)}h {String(min % 60).padStart(2, "0")}m
    </span>
  );
}
