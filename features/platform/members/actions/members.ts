"use server";

import { revalidatePath } from "next/cache";
import { gymGraphql as keystoneClient, gymGraphqlVerifiedMutation } from "@/features/platform/lib/gym-graphql";
import { staffActionError } from "@/features/platform/lib/action-error";
import { mailDeliveryEnabled } from "@/features/keystone/lib/mail";

export type InviteMemberState = {
  status: "idle" | "requested" | "created" | "existing" | "error";
  message: string | null;
  email: string | null;
};

export async function inviteMemberAction(
  _previousState: InviteMemberState,
  formData: FormData,
): Promise<InviteMemberState> {
  const data = {
    name: String(formData.get("name") ?? "").trim(),
    email: String(formData.get("email") ?? "").trim(),
    phone: String(formData.get("phone") ?? "").trim(),
  };

  const invitation = await keystoneClient<{
    inviteMember: { email: string; created: boolean };
  }>(`
    mutation InviteMember($data: InviteMemberInput!) {
      inviteMember(data: $data) { userId memberId email created }
    }
  `, { data });

  if (!invitation.success) {
    const normalized = invitation.error.toLowerCase();
    const message = normalized.includes("account with this email")
      ? "An account with this email already exists outside this member workflow."
      : normalized.includes("valid email")
        ? "Enter a valid member email address."
        : normalized.includes("name is required")
          ? "Enter a member name of 120 characters or fewer."
          : "The member account could not be prepared. No duplicate invitation was created; review the details and try again.";
    return {
      status: "error",
      message,
      email: data.email || null,
    };
  }

  const { email, created } = invitation.data.inviteMember;
  revalidatePath("/dashboard/platform/members");
  if (!created) {
    return {
      status: "existing",
      message: "This member already has an account. No email was sent; they can use Forgot password on the storefront to choose a new password.",
      email,
    };
  }
  if (!mailDeliveryEnabled()) {
    return {
      status: "created",
      message: "Member account ready. Email is turned off, so no setup email was sent. Once email is available, the member can use Forgot password on the storefront.",
      email,
    };
  }
  // The native request sends the setup link to the member's own mailbox; its answer is the same
  // whether or not mail goes out, so it is a request, not proof of delivery.
  const reset = await keystoneClient<{ sendUserPasswordResetLink?: boolean | null }>(`
    mutation SendMemberInvite($email: String!) {
      sendUserPasswordResetLink(email: $email)
    }
  `, { email });
  return reset.success
    ? {
        status: "requested",
        message: "Member account ready. A password-setup email was requested for this address; Gym can't confirm it reached the inbox. If it doesn't arrive, the member can use Forgot password on the storefront.",
        email,
      }
    : {
        status: "created",
        message: "Member account ready, but the setup email could not be requested. The member can use Forgot password on the storefront once email is working.",
        email,
      };
}

/** `error` is a known refusal that booked nothing; `uncertain` must be checked before booking again. */
export type BookMemberState = { status: "idle" | "booked" | "waitlist" | "error" | "uncertain"; message: string | null };

/** Rules enforced before bookClass runs or inside its transaction, so nothing is saved. Any other failure may have booked the member. */
const bookingRefusals = new Set([
  "This organization is suspended. New activity is paused; sign-in, history and payment reconciliation remain available.",
  "Organization session required",
  "Actor organization mismatch",
  "Class instance not found",
  "Class is not in the actor's organization",
  "Class has been cancelled",
  "Past classes cannot be booked",
  "This class is no longer offered",
  "This class's location is closed for new bookings",
  "This class's room is closed for new bookings",
  "Member not found",
  "Member is not in the actor's organization",
  "Member is not linked to a user account",
  "Member account is not active",
  "You cannot manage bookings for another member",
  "Member already has an active booking for this class instance",
  "No active membership found",
  "Membership is not active",
  "Membership is frozen for this service date",
  "Membership freeze is being finalized; participation is temporarily unavailable",
  "Membership credit allowance requires review",
  "Membership concurrent booking limit reached",
  "Service is outside the paid membership period",
  "No class credits remaining",
  "No class credits remaining for this service month",
  "Participation is unavailable during an active facility closure",
  "Adult age verification is required before participation",
  "Current waiver verification is required before participation",
  "Member has an overlapping training appointment",
  "Member has an overlapping class",
  "Member service calendar requires review",
  "Member booking has no service occurrence; review required",
  "This organization is not accepting new activity",
]);

function isBookingRefusal(errors?: Array<{ message?: string } | null> | null) {
  return Boolean(errors?.length) && errors!.every((entry) => bookingRefusals.has(entry?.message?.trim() ?? ""));
}

/** Staff book a member into a class from the member's page; the same capacity, credit and waiver rules apply as when the member books. */
export async function bookMemberIntoClassAction(_previous: BookMemberState, formData: FormData): Promise<BookMemberState> {
  const memberId = String(formData.get("memberId") ?? "");
  const classInstanceId = String(formData.get("classInstanceId") ?? "");
  if (!memberId || !classInstanceId) return { status: "error", message: "Choose a class first." };
  const result = await gymGraphqlVerifiedMutation<{ bookClass: { booking: { id: string; status: string } | null } | null }>("bookClass", `
    mutation StaffBookClass($classInstanceId: ID!, $memberId: ID!) {
      bookClass(classInstanceId: $classInstanceId, memberId: $memberId) { booking { id status } }
    }
  `, { classInstanceId, memberId });
  if (!result.success) {
    return isBookingRefusal(result.errors)
      ? { status: "error", message: staffActionError(result, "The booking could not be made. Nothing was changed.") }
      : { status: "uncertain", message: null };
  }
  revalidatePath(`/dashboard/platform/members/${memberId}`);
  revalidatePath(`/dashboard/platform/rosters/${classInstanceId}`);
  const booking = result.data.bookClass?.booking;
  if (booking?.id?.trim()) {
    if (booking.status === "waitlist") return { status: "waitlist", message: "The class is full, so the member is on its waitlist." };
    if (booking.status === "confirmed") return { status: "booked", message: "Booked. It shows under Upcoming bookings." };
  }
  return { status: "uncertain", message: null };
}
