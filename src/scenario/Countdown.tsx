"use client";
import { useEffect, useState } from "react";
import { formatCountdown, remainingMs } from "./steps";

export function Countdown({ startedAt, limitMin }: { startedAt: number | null; limitMin: number }) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (startedAt === null) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [startedAt]);
  const left = startedAt === null || now === 0 ? limitMin * 60_000 : remainingMs(startedAt, limitMin, now);
  return (
    <span className="font-mono tabular-nums text-sm" aria-label="Time left" data-low={left < 5 * 60_000}>
      {formatCountdown(left)}
    </span>
  );
}
