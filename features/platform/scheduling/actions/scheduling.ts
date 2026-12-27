"use server";

import { gymGraphql as keystoneClient, gymGraphqlVerifiedMutation } from "@/features/platform/lib/gym-graphql";
import { staffActionError } from "@/features/platform/lib/action-error";

/** Returned, not thrown: production Server Actions hide thrown messages behind a generic render error. */
export type SchedulingActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

export type CalendarEvent = {
  id: string;
  title: string;
  start: string;
  end: string;
  instructor: string;
  capacity: string;
  type: string;
  color: string;
  isCancelled?: boolean;
  rosterHref?: string;
  scheduleId?: string;
};

export async function getSchedulingWorkspaceData(
  start: Date,
  end: Date,
  options?: { userId?: string; isInstructorOnly?: boolean },
) {
  const response = await keystoneClient<{ schedulingWorkspace: any }>(`
    query SchedulingWorkspace($start: DateTime!, $end: DateTime!, $userId: ID) {
      schedulingWorkspace(start: $start, end: $end, userId: $userId)
    }
  `, {
    start: start.toISOString(),
    end: end.toISOString(),
    userId: options?.userId || null,
  });
  if (!response.success) throw new Error(response.error);
  return response.data.schedulingWorkspace as {
    events: CalendarEvent[];
    schedules: any[];
    instructors: any[];
    classTypes: any[];
    locations: any[];
    resources: any[];
    upcomingInstances: any[];
    timeZone: string;
    eventsComplete: boolean;
    truncated: Partial<Record<"schedules" | "instructors" | "classTypes" | "locations" | "resources", boolean>>;
  };
}

export async function cancelClassInstanceAction(classInstanceId: string, reason: string) {
  const response = await keystoneClient<{
    cancelClassInstance: { cancelledBookings: number; refundedCredits: number; reused: boolean };
  }>(`
    mutation CancelClassInstance($classInstanceId: ID!, $reason: String!) {
      cancelClassInstance(classInstanceId: $classInstanceId, reason: $reason) {
        cancelledBookings refundedCredits reused
      }
    }
  `, { classInstanceId, reason });
  if (!response.success) return { ok: false as const, error: staffActionError(response, "The session was not cancelled. Refresh and try again.") };
  return { ok: true as const, data: response.data.cancelClassInstance };
}

export async function saveClassSchedule(data: Record<string, unknown>, id?: string | null) {
  const result = await keystoneClient<{ saveGymClassSchedule: { id: string } }>(`
    mutation SaveGymClassSchedule($id: ID, $data: JSON!) { saveGymClassSchedule(id: $id, data: $data) { id } }
  `, { id: id || null, data });
  if (!result.success) return { ok: false as const, error: staffActionError(result, "The template was not saved. Check the coach, place and times, then try again.") };
  return { ok: true as const, data: result.data.saveGymClassSchedule };
}

export type ClassScheduleDeletePreview = { scheduleId: string; name: string; sessionCount: number; blockedReason: string | null; deleted: boolean };

/** Read-only check used before the confirmation dialog opens. */
export async function previewClassScheduleDelete(id: string) {
  const result = await keystoneClient<{ deleteGymClassSchedule: ClassScheduleDeletePreview }>(`
    mutation PreviewDeleteGymClassSchedule($id: ID!) { deleteGymClassSchedule(id: $id, dryRun: true) }
  `, { id });
  if (!result.success) return { ok: false as const, error: staffActionError(result, "Could not check this template. Refresh and try again.") };
  return { ok: true as const, data: result.data.deleteGymClassSchedule };
}

export async function deleteClassSchedule(id: string) {
  const result = await keystoneClient<{ deleteGymClassSchedule: ClassScheduleDeletePreview }>(`
    mutation DeleteGymClassSchedule($id: ID!) { deleteGymClassSchedule(id: $id) }
  `, { id });
  if (!result.success) return { ok: false as const, error: staffActionError(result, "The template was not deleted. Refresh and try again.") };
  return { ok: true as const, data: result.data.deleteGymClassSchedule };
}

export async function saveClassInstance(data: Record<string, unknown>, id?: string | null) {
  const result = await gymGraphqlVerifiedMutation<{ saveGymClassInstance: { id: string } }>("saveGymClassInstance", `
    mutation SaveGymClassInstance($id: ID, $data: JSON!) { saveGymClassInstance(id: $id, data: $data) { id } }
  `, { id: id || null, data });
  // Without a definite refusal the session may have been saved, so it is never reported as "not saved".
  if (!result.success && !result.errors) return { ok: false as const, uncertain: true, error: "It may already be saved. Reload the page and check the session before trying again." };
  if (!result.success) return { ok: false as const, uncertain: false, error: staffActionError(result, "The session was not saved. Check the coach, place, time and capacity, then try again.") };
  return { ok: true as const, data: result.data.saveGymClassInstance };
}

export async function generateUpcomingInstances(weeks: number = 4) {
  const response = await keystoneClient<{
    generateUpcomingClassInstances: { success: boolean; createdCount: number; skippedNonexistent: number };
  }>(`
    mutation GenerateUpcomingClassInstances($weeks: Int!) {
      generateUpcomingClassInstances(weeks: $weeks) { success createdCount skippedNonexistent }
    }
  `, { weeks });
  if (!response.success) return { ok: false as const, error: staffActionError(response, "Upcoming sessions were not created. Refresh and try again.") };
  return { ok: true as const, data: response.data.generateUpcomingClassInstances };
}
