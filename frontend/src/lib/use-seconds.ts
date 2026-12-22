import { useEffect, useState } from "react";
import { ApiError } from "@/lib/api/error";

/** Current time, refreshed every second while `active`. */
function useNow(active: boolean): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

/** Seconds until the server accepts another try after `error`, counting down to 0. */
export function useSecondsLeft(error: unknown): number {
  const waiting = error instanceof ApiError && error.secondsLeft() > 0;
  const now = useNow(waiting);
  return error instanceof ApiError ? error.secondsLeft(Math.max(now, Date.now())) : 0;
}

/** Seconds since a moment, counting up. 0 while `since` is null. */
export function useElapsed(since: number | null): number {
  const now = useNow(since !== null);
  return since === null ? 0 : Math.max(0, Math.floor((now - since) / 1000));
}
