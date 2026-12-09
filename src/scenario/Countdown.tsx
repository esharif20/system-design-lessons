"use client";
import { useEffect, useState } from "react";
import { formatCountdown, remainingMs } from "./steps";

export function Countdown({ startedAt, limitMin }: { startedAt: number | null; limitMin: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (startedAt === null) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [startedAt]);
  const left = startedAt === null ? limitMin * 60_000 : remainingMs(startedAt, limitMin, now);
  return (
    <span className="font-mono tabular-nums text-sm" aria-label="Time left" data-low={left < 5 * 60_000}>
      {formatCountdown(left)}
    </span>
  );
}
