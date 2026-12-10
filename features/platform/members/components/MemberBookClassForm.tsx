"use client";

import { useActionState } from "react";
import { CalendarPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormField, Notice } from "@/features/platform/components/platform-ui";
import { PlatformSelect } from "@/features/platform/components/PlatformSelect";
import { bookMemberIntoClassAction, type BookMemberState } from "../actions/members";

const initialState: BookMemberState = { status: "idle", message: null };

export function MemberBookClassForm({ memberId, sessions }: { memberId: string; sessions: Array<{ value: string; label: string }> }) {
  const [state, action, pending] = useActionState(bookMemberIntoClassAction, initialState);
  if (!sessions.length) return <p className="px-4 py-4 text-sm text-muted-foreground sm:px-5">No upcoming classes to book.</p>;
  return (
    <form action={action} className="grid gap-3 px-4 py-4 sm:px-5">
      <input type="hidden" name="memberId" value={memberId} />
      {state.message ? <Notice tone={state.status === "error" ? "danger" : state.status === "waitlist" ? "warning" : "positive"}>{state.message}</Notice> : null}
      <FormField label="Class">
        <PlatformSelect name="classInstanceId" options={sessions} placeholder="Choose a class" required />
      </FormField>
      <Button type="submit" size="sm" disabled={pending} className="justify-self-start"><CalendarPlus aria-hidden />{pending ? "Booking…" : "Book member"}</Button>
    </form>
  );
}
