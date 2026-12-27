"use server";

import { revalidatePath } from "next/cache";
import { gymGraphql as keystoneClient, gymGraphqlVerifiedMutation } from "@/features/platform/lib/gym-graphql";
import { staffActionError } from "@/features/platform/lib/action-error";
import {
  MARK_CLASS_ATTENDANCE_DOCUMENT,
  PROMOTE_FROM_WAITLIST_DOCUMENT,
  ROSTER_DETAIL_DOCUMENT,
  ROSTER_SESSIONS_DOCUMENT,
  UNDO_CLASS_ATTENDANCE_DOCUMENT,
  CANCEL_PAST_CLASS_BOOKING_DOCUMENT,
} from "../graphql";

function revalidateRosterViews(classInstanceId: string) {
  revalidatePath(`/dashboard/platform/rosters/${classInstanceId}`);
  revalidatePath("/dashboard/platform/rosters");
  revalidatePath("/account/instructor");
}

/** `refused` carries the server's reason; `unknown` may have been saved and must be checked before trying again. */
export type RosterActionResult = { status: "saved" } | { status: "refused"; message: string } | { status: "unknown" };

/** Returned, not thrown: production replaces a thrown action message with a generic one. */
function rosterFailure(response: { error?: string; errors?: Array<{ message?: string } | null> | null }): RosterActionResult {
  const message = response.errors?.length ? staffActionError(response, "") : "";
  return message ? { status: "refused", message } : { status: "unknown" };
}

export type RosterQuery = { q?: string; state?: string; from?: string; to?: string; sort?: string; skip?: number };

/** One page of the roster queue; a failed load is returned as an error, never as an empty queue. */
export async function getRosterSessionPage(query: RosterQuery) {
  const response = await keystoneClient<{ rosterSessions: any }>(ROSTER_SESSIONS_DOCUMENT, query);
  if (!response.success) return { ok: false as const, error: staffActionError(response, "Rosters could not be loaded. Refresh to try again.") };
  return { ok: true as const, data: response.data.rosterSessions };
}

export async function getRosterDetail(classInstanceId: string, pages: { confirmedSkip?: number; waitlistSkip?: number; otherSkip?: number } = {}) {
  const response = await keystoneClient<{ rosterDetail: any | null }>(
    ROSTER_DETAIL_DOCUMENT,
    { classInstanceId, confirmedSkip: pages.confirmedSkip ?? 0, waitlistSkip: pages.waitlistSkip ?? 0, otherSkip: pages.otherSkip ?? 0 },
  );
  if (!response.success) throw new Error(response.error);
  return response.data.rosterDetail;
}

export async function markRosterAttendance(formData: FormData): Promise<RosterActionResult> {
  const bookingId = formData.get("bookingId")?.toString();
  const memberId = formData.get("memberId")?.toString();
  const classScheduleId = formData.get("classScheduleId")?.toString();
  const classInstanceId = formData.get("classInstanceId")?.toString();
  const outcome = formData.get("outcome")?.toString() || "attended";
  const minutesLateRaw = formData.get("minutesLate")?.toString();
  const notes = formData.get("notes")?.toString().trim();
  if (!bookingId || !memberId || !classScheduleId || !classInstanceId) return { status: "refused", message: "Missing attendance inputs." };

  const parsedMinutesLate = Number.parseInt(minutesLateRaw || "", 10);
  const response = await gymGraphqlVerifiedMutation("markClassAttendance", MARK_CLASS_ATTENDANCE_DOCUMENT, {
    bookingId,
    outcome,
    minutesLate: Number.isFinite(parsedMinutesLate) ? parsedMinutesLate : null,
    notes: notes || null,
  });
  if (!response.success) return rosterFailure(response);
  revalidateRosterViews(classInstanceId);
  return { status: "saved" };
}

/** Staff correction: put a mistakenly checked-in booking back to Unmarked. */
export async function undoRosterAttendance(formData: FormData): Promise<RosterActionResult> {
  const bookingId = formData.get("bookingId")?.toString();
  const classInstanceId = formData.get("classInstanceId")?.toString();
  if (!bookingId || !classInstanceId) return { status: "refused", message: "Missing attendance inputs." };
  const response = await gymGraphqlVerifiedMutation("undoClassAttendance", UNDO_CLASS_ATTENDANCE_DOCUMENT, { bookingId });
  if (!response.success) return rosterFailure(response);
  revalidateRosterViews(classInstanceId);
  return { status: "saved" };
}

export async function cancelPastRosterBooking(formData: FormData): Promise<RosterActionResult> {
  const bookingId = formData.get("bookingId")?.toString();
  const classInstanceId = formData.get("classInstanceId")?.toString();
  const reason = formData.get("reason")?.toString().trim() ?? "";
  if (!bookingId || !classInstanceId) return { status: "refused", message: "Missing booking inputs." };
  if (reason.length < 3) return { status: "refused", message: "Give a reason of at least 3 characters." };
  const response = await gymGraphqlVerifiedMutation("cancelPastClassBooking", CANCEL_PAST_CLASS_BOOKING_DOCUMENT, { bookingId, reason });
  if (!response.success) return rosterFailure(response);
  revalidateRosterViews(classInstanceId);
  return { status: "saved" };
}

export async function promoteWaitlistBooking(formData: FormData): Promise<RosterActionResult> {
  const classInstanceId = formData.get("classInstanceId")?.toString();
  if (!classInstanceId) return { status: "refused", message: "Missing waitlist promotion input." };

  const response = await gymGraphqlVerifiedMutation("promoteFromWaitlist", PROMOTE_FROM_WAITLIST_DOCUMENT, {
    classInstanceId,
  });
  if (!response.success) return rosterFailure(response);
  if (!response.data?.promoteFromWaitlist?.promoted) {
    return response.data?.promoteFromWaitlist?.message ? { status: "refused", message: response.data.promoteFromWaitlist.message } : { status: "unknown" };
  }
  revalidateRosterViews(classInstanceId);
  return { status: "saved" };
}
