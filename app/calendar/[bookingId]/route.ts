import { gql } from "graphql-request";
import { gymClient } from "@/features/storefront/lib/config";
import { getAuthHeaders } from "@/features/storefront/lib/data/cookies";
import { getStorefrontConfig } from "@/features/storefront/lib/data/gym-settings";
import { serializeClassCalendar } from "@/features/keystone/lib/class-calendar";

export const dynamic = "force-dynamic";

/**
 * One of the signed-in member's own bookings as a calendar file. The booking is read through the
 * member's session, so another member's booking id (or no session) is simply not found.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ bookingId: string }> }) {
  const { bookingId } = await params;
  const id = bookingId.replace(/\.ics$/, "");
  if (!/^[a-z0-9]{10,40}$/i.test(id)) return new Response(null, { status: 404 });
  const headers = await getAuthHeaders();
  if (!headers.authorization) return new Response(null, { status: 404 });
  const [result, config] = await Promise.all([
    gymClient.request<{ classBookings: any[] }>(gql`
      query StorefrontBookingCalendar($id: ID!) {
        classBookings(where: { id: { equals: $id }, status: { equals: "confirmed" } }, take: 1) {
          id serviceSnapshot
          organization { id }
          classInstance {
            id date endsAt isCancelled
            location { name }
            classSchedule { name location { name } instructor { displayName } }
            instructor { displayName }
          }
        }
      }
    `, { id }, headers).catch(() => null),
    getStorefrontConfig().catch(() => null),
  ]);
  const booking = result?.classBookings?.[0];
  const instance = booking?.classInstance;
  if (!booking || !instance?.date || !instance.endsAt || instance.isCancelled) return new Response(null, { status: 404 });
  const coach = instance.instructor?.displayName ?? instance.classSchedule?.instructor?.displayName ?? null;
  const place = [instance.location?.name ?? instance.classSchedule?.location?.name, config?.address].filter(Boolean).join(", ");
  const body = serializeClassCalendar({
    organizationId: String(booking.organization?.id ?? "club"),
    classes: [{
      instanceId: instance.id,
      startsAt: instance.date,
      endsAt: instance.endsAt,
      schedule: { name: instance.classSchedule?.name ?? booking.serviceSnapshot?.className ?? "Class", description: coach ? `With ${coach}` : "" },
      location: { name: place },
    }],
  });
  if (!body.includes("BEGIN:VEVENT")) return new Response(null, { status: 404 });
  return new Response(body, {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": 'attachment; filename="class.ics"',
      "cache-control": "private, no-store",
    },
  });
}
