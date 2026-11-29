import { resolveGymTimeZone } from "../../../lib/timezone";
import { formatCreditsLeft } from "../../../lib/class-credits";
import { guardKeystonePrismaResults } from "../lib/prisma-result";

const iso = (value: Date | null | undefined) => (value ? value.toISOString() : null);

/**
 * One member as the desk needs to see them: who they are, their plan, what they have booked and
 * when they last came in. Read for staff who can see other people, inside their own club only.
 * Billing dates and payments are added for full administrators, who are the ones with Billing.
 */
export async function getStaffMemberDetail(_root: unknown, { memberId }: { memberId: string }, context: any) {
  const session = context.session as any;
  const organizationId = session?.data?.organization?.id;
  const role = session?.data?.role;
  if (!session?.itemId || !organizationId || !role?.canAccessDashboard) throw new Error("Dashboard access required");
  const admin = Boolean(role.canManageAllRecords);
  if (!admin && !role.canManagePeople && !role.canSeeOtherPeople && !role.canEditOtherPeople) throw new Error("Member directory access required");

  const prisma = guardKeystonePrismaResults(context.prisma as any);
  const member = await prisma.member.findFirst({
    where: { id: String(memberId), organizationId },
    select: {
      id: true, name: true, email: true, phone: true, status: true, joinDate: true, dateOfBirth: true,
      emergencyContactName: true, emergencyContactPhone: true, userId: true,
      membershipTier: { select: { name: true } },
    },
  });
  if (!member) return null;

  const now = new Date();
  const bookingSelect = {
    id: true, status: true, bookedAt: true,
    classInstance: { select: { id: true, date: true, isCancelled: true, classSchedule: { select: { name: true } } } },
  };
  const [settings, membership, upcoming, past, bookingCount, visits, visitCount, payments] = await Promise.all([
    prisma.gymSettings.findFirst({ where: { organizationId }, select: { timezone: true } }),
    member.userId
      ? prisma.membership.findFirst({
          where: { memberId: member.userId, organizationId },
          select: {
            id: true, status: true, billingCycle: true, startDate: true, nextBillingDate: true, autoRenew: true,
            classCreditsRemaining: true, freezeStartDate: true, freezeEndDate: true, cancelledAt: true,
            tier: { select: { name: true, classCreditsPerMonth: true } },
          },
        })
      : null,
    prisma.classBooking.findMany({
      where: { organizationId, memberId: member.id, status: { in: ["confirmed", "waitlist"] }, classInstance: { date: { gte: now } } },
      orderBy: { classInstance: { date: "asc" } }, take: 10, select: bookingSelect,
    }),
    prisma.classBooking.findMany({
      where: { organizationId, memberId: member.id, NOT: { status: { in: ["confirmed", "waitlist"] }, classInstance: { date: { gte: now } } } },
      orderBy: { bookedAt: "desc" }, take: 5, select: bookingSelect,
    }),
    prisma.classBooking.count({ where: { organizationId, memberId: member.id } }),
    prisma.checkIn.findMany({
      where: { organizationId, memberId: member.id }, orderBy: { checkInTime: "desc" }, take: 5,
      select: { id: true, checkInTime: true, checkOutTime: true, method: true, location: { select: { name: true } } },
    }),
    prisma.checkIn.count({ where: { organizationId, memberId: member.id } }),
    admin
      ? prisma.gymPayment.findMany({
          where: { organizationId, memberId: member.id }, orderBy: { paymentDate: "desc" }, take: 5,
          select: { id: true, amount: true, currencyCode: true, status: true, paymentDate: true, description: true, receiptNumber: true },
        })
      : null,
  ]);

  const booking = (row: any) => ({
    id: row.id, status: row.status, bookedAt: iso(row.bookedAt),
    sessionId: row.classInstance?.id ?? null,
    className: row.classInstance?.classSchedule?.name || "Class",
    startsAt: iso(row.classInstance?.date),
    sessionCancelled: Boolean(row.classInstance?.isCancelled),
  });

  return {
    timeZone: resolveGymTimeZone(settings?.timezone),
    showsBilling: admin,
    member: {
      id: member.id, name: member.name, email: member.email, phone: member.phone, status: member.status,
      joinDate: iso(member.joinDate), dateOfBirth: iso(member.dateOfBirth),
      emergencyContactName: member.emergencyContactName, emergencyContactPhone: member.emergencyContactPhone,
      hasAccount: Boolean(member.userId),
    },
    membership: membership
      ? {
          id: membership.id, status: membership.status, plan: membership.tier?.name || member.membershipTier?.name || null,
          billingCycle: membership.billingCycle, startDate: iso(membership.startDate),
          credits: formatCreditsLeft(membership.classCreditsRemaining, membership.tier?.classCreditsPerMonth),
          freezeStartDate: iso(membership.freezeStartDate), freezeEndDate: iso(membership.freezeEndDate),
          cancelledAt: iso(membership.cancelledAt),
          nextBillingDate: admin ? iso(membership.nextBillingDate) : null,
          autoRenew: admin ? membership.autoRenew : null,
        }
      : null,
    upcomingBookings: upcoming.map(booking),
    pastBookings: past.map(booking),
    bookingCount,
    visits: visits.map((row: any) => ({ id: row.id, checkInTime: iso(row.checkInTime), checkOutTime: iso(row.checkOutTime), method: row.method, location: row.location?.name ?? null })),
    visitCount,
    payments: payments
      ? payments.map((row: any) => ({ id: row.id, amount: row.amount, currencyCode: row.currencyCode, status: row.status, paymentDate: iso(row.paymentDate), description: row.description, receiptNumber: row.receiptNumber }))
      : null,
  };
}
