import { formatClockMinute, parseDayHours } from "@/features/keystone/lib/gym-hours";
import { localDateParts } from "@/lib/timezone";

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export type OpenStatus = { open: boolean; label: string };

/**
 * Whether the club is open at `now` in its own timezone, read from the published weekly hours.
 * Null when hours are not published or not readable, so the page shows nothing rather than a guess.
 */
export function clubOpenStatus(hours: unknown, timeZone: string, now = new Date()): OpenStatus | null {
  if (!hours || typeof hours !== "object" || Array.isArray(hours)) return null;
  const daily = Object.fromEntries(Object.entries(hours as Record<string, unknown>).map(([key, value]) => [key.toLowerCase(), parseDayHours(value)]));
  const parts = localDateParts(now, timeZone);
  const today = new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay();
  const minute = parts.hour * 60 + parts.minute;
  const day = (offset: number) => daily[WEEKDAYS[(today + offset + 7) % 7]] ?? null;
  if (!day(0)) return null;

  // An overnight range belongs to its opening day, so early morning can still be yesterday's hours.
  const yesterday = day(-1);
  if (Array.isArray(yesterday)) {
    const carry = yesterday.find((range) => range.start > range.end && minute < range.end);
    if (carry) return { open: true, label: `Open now until ${formatClockMinute(carry.end)}` };
  }
  const current = day(0)!;
  if (current === "all") return { open: true, label: "Open now, 24 hours" };
  if (current !== "closed") {
    const range = current.find((entry) => (entry.start < entry.end ? minute >= entry.start && minute < entry.end : minute >= entry.start));
    if (range) return { open: true, label: `Open now until ${formatClockMinute(range.end)}` };
    const later = current.filter((entry) => entry.start > minute).sort((a, b) => a.start - b.start)[0];
    if (later) return { open: false, label: `Closed now, opens ${formatClockMinute(later.start)}` };
  }
  for (let offset = 1; offset <= 7; offset += 1) {
    const next = day(offset);
    if (!next || next === "closed") continue;
    const when = offset === 1 ? "tomorrow" : SHORT[(today + offset) % 7];
    if (next === "all") return { open: false, label: `Closed now, opens ${when}` };
    const first = [...next].sort((a, b) => a.start - b.start)[0];
    return { open: false, label: `Closed now, opens ${when} ${formatClockMinute(first.start)}` };
  }
  return { open: false, label: "Closed now" };
}
