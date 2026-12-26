"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

const RECHECK_MS = 60_000;
/** When each server answer runs out, so a page restored by Back keeps its original deadline. */
const deadlines = new Map<string, number>();

/**
 * Asks the server for the roster again once its class should have started. The wait is measured
 * by the server, so a wrong device clock doesn't matter, and only the server's answer opens attendance.
 */
export function RefreshAtStart({ startsAt, msUntilStart }: { startsAt: string; msUntilStart: number }) {
  const router = useRouter();
  useEffect(() => {
    const answer = `${startsAt}|${msUntilStart}`;
    const deadline = deadlines.get(answer) ?? Date.now() + Math.max(msUntilStart, 1_000);
    deadlines.set(answer, deadline);
    let timer: ReturnType<typeof setTimeout>;
    const check = () => {
      const left = deadline - Date.now();
      // Timers stop while a device sleeps, so look again at least once a minute.
      if (left > 0) timer = setTimeout(check, Math.min(left, RECHECK_MS));
      // A refresh that can't connect reloads the whole page and loses anything typed; wait for the connection.
      else if (!navigator.onLine) timer = setTimeout(check, 5_000);
      else router.refresh();
    };
    check();
    return () => clearTimeout(timer);
  }, [startsAt, msUntilStart, router]);
  return null;
}
