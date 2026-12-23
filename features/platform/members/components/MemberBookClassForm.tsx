"use client";

import { useActionState } from "react";
import { CalendarPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormField, Notice } from "@/features/platform/components/platform-ui";
import { PlatformSelect } from "@/features/platform/components/PlatformSelect";
import { bookMemberIntoClassAction, type BookMemberState } from "../actions/members";

const initialState: BookMemberState = { status: "idle", message: null };

// Members whose last booking request has no proven result. Kept outside the component so navigating
// within the app cannot unlock a resubmission; only a full reload (a fresh server read) does.
const unverifiedMembers = new Set<string>();

async function bookOnce(previous: BookMemberState, formData: FormData): Promise<BookMemberState> {
  const memberId = String(formData.get("memberId") ?? "");
  if (unverifiedMembers.has(memberId)) return { status: "uncertain", message: null };
  unverifiedMembers.add(memberId);
  try {
    const result = await bookMemberIntoClassAction(previous, formData);
    if (result.status === "booked" || result.status === "waitlist" || result.status === "error") {
      unverifiedMembers.delete(memberId);
      return result;
    }
  } catch {
    // The request may have reached the server, so it stays unverified.
  }
  return { status: "uncertain", message: null };
}

export function MemberBookClassForm({ memberId, sessions }: { memberId: string; sessions: Array<{ value: string; label: string }> }) {
  const [state, action, pending] = useActionState(bookOnce, initialState);
  if (!pending && (state.status === "uncertain" || unverifiedMembers.has(memberId))) {
    return (
      <div className="px-4 py-3 sm:px-5">
        <Notice
          tone="warning"
          title="The last booking could not be confirmed"
          action={<Button type="button" size="sm" variant="outline" autoFocus onClick={() => window.location.reload()}>Reload and check bookings</Button>}
        >
          The member may already be booked. Reload and check Upcoming bookings before booking again.
        </Notice>
      </div>
    );
  }
  if (!sessions.length) return <p className="px-4 py-3 text-sm text-muted-foreground sm:px-5">No upcoming classes to book.</p>;
  return (
    <form action={action} className="relative grid gap-3 px-4 py-3 sm:px-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
      <input type="hidden" name="memberId" value={memberId} />
      {state.message ? <Notice className="sm:col-span-2" tone={state.status === "error" ? "danger" : state.status === "waitlist" ? "warning" : "positive"}>{state.message}</Notice> : null}
      <FormField label="Class">
        <PlatformSelect name="classInstanceId" options={sessions} placeholder="Choose a class" required />
      </FormField>
      <Button type="submit" disabled={pending} className="h-11 sm:h-10"><CalendarPlus aria-hidden />{pending ? "Booking…" : "Book member"}</Button>
    </form>
  );
}
