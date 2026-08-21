import { useEffect, useMemo, useState } from "react";

/** Seconds remaining until an ISO timestamp, ticking once a second. */
export function useCountdown(expiresAt: string) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return useMemo(
    () => Math.max(0, Math.ceil((new Date(expiresAt).getTime() - now) / 1000)),
    [expiresAt, now],
  );
}

export function formatRemaining(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
