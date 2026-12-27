import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight, CalendarCheck, CreditCard, DoorOpen, IdCard, Phone, UserRound } from "lucide-react";
import { PageContainer } from "@/features/dashboard/components/PageContainer";
import { Button } from "@/components/ui/button";
import {
  KeyValueList,
  Notice,
  Panel,
  PanelBody,
  PanelHeader,
  PlatformBody,
  PlatformHeader,
  SplitLayout,
  StatusPill,
  humanize,
  type Tone,
} from "@/features/platform/components/platform-ui";
import { gymGraphql } from "@/features/platform/lib/gym-graphql";
import { requirePeopleManager } from "@/features/platform/lib/current-user";
import { formatMinorUnits } from "@/features/platform/lib/currency";
import { timeZoneLabel } from "@/lib/time-zone-label";
import { MemberBookClassForm } from "../components/MemberBookClassForm";
import styles from "../components/member-surface.module.css";

type Booking = { id: string; status: string; bookedAt: string | null; sessionId: string | null; className: string; startsAt: string | null; sessionCancelled: boolean };
type Detail = {
  timeZone: string;
  showsBilling: boolean;
  member: { id: string; name: string; email: string; phone: string; status: string; joinDate: string | null; dateOfBirth: string | null; emergencyContactName: string; emergencyContactPhone: string; hasAccount: boolean };
  membership: null | { id: string; status: string; plan: string | null; billingCycle: string; startDate: string | null; credits: string | null; freezeStartDate: string | null; freezeEndDate: string | null; cancelledAt: string | null; nextBillingDate: string | null; autoRenew: boolean | null };
  upcomingBookings: Booking[];
  pastBookings: Booking[];
  bookingCount: number;
  visits: Array<{ id: string; checkInTime: string | null; checkOutTime: string | null; method: string; location: string | null }>;
  visitCount: number;
  payments: null | Array<{ id: string; amount: number; currencyCode: string; status: string; paymentDate: string | null; description: string; receiptNumber: string }>;
};

const accountTone: Record<string, Tone> = { active: "positive", suspended: "warning", cancelled: "neutral" };
const membershipTone: Record<string, Tone> = { active: "positive", frozen: "info", "past-due": "danger", cancelled: "neutral", expired: "neutral", pending: "warning" };
const bookingTone: Record<string, Tone> = { confirmed: "positive", waitlist: "warning", cancelled: "neutral", attended: "positive", "no-show": "danger" };
const paymentTone: Record<string, Tone> = { succeeded: "positive", refunded: "neutral", failed: "danger", pending: "warning" };

/** The member query sends at most this many upcoming bookings and does not say when there are more. */
const UPCOMING_LIMIT = 10;
/** The class picker lists this many of the soonest classes. */
const CLASS_LIMIT = 60;

type Place = { name: string | null } | null;
type BookableClass = { id: string; date: string; location: Place; instructor?: { user: { name: string | null } | null } | null; classSchedule: { name: string | null; location: Place } | null };

function formatter(timeZone: string, options: Intl.DateTimeFormatOptions) {
  const format = new Intl.DateTimeFormat("en-US", { timeZone, ...options });
  return (value?: string | null) => {
    if (!value) return "—";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "—" : format.format(date);
  };
}

function Rows({ empty, children }: { empty: string; children: React.ReactNode[] }) {
  if (!children.length) return <p className="px-4 py-3 text-sm text-muted-foreground sm:px-5">{empty}</p>;
  return <ul className="divide-y">{children}</ul>;
}

function Row({ title, detail, pill, href }: { title: string; detail: string; pill: React.ReactNode; href?: string }) {
  return (
    <li className="flex min-h-12 items-center justify-between gap-3 px-4 py-2 transition-colors hover:bg-muted/50 sm:px-5">
      <div className="min-w-0">
        {href ? (
          <Link href={href} className="block truncate text-sm font-medium text-foreground underline-offset-4 hover:underline">{title}</Link>
        ) : (
          <p className="truncate text-sm font-medium text-foreground">{title}</p>
        )}
        <p className="text-pretty break-words text-xs text-muted-foreground">{detail}</p>
      </div>
      {pill}
    </li>
  );
}

export default async function MemberDetailPage({ id }: { id: string }) {
  const user = await requirePeopleManager();
  const response = await gymGraphql<{ staffMemberDetail: Detail | null }>(
    `query StaffMemberDetail($memberId: ID!) { staffMemberDetail(memberId: $memberId) }`,
    { memberId: id },
  );
  const breadcrumbs = [
    { type: "link" as const, label: "Dashboard", href: "/dashboard" },
    { type: "link" as const, label: "Members", href: "/dashboard/platform/members" },
    { type: "page" as const, label: "Member" },
  ];
  const back = (
    <Button asChild variant="outline" size="sm">
      <Link href="/dashboard/platform/members"><ArrowLeft aria-hidden />Members</Link>
    </Button>
  );

  if (!response.success) {
    return (
      <PageContainer title="Member" header={<div className={styles.scope}><PlatformHeader title="Member" actions={back} /></div>} breadcrumbs={breadcrumbs}>
        <PlatformBody className={styles.scope}>
          <Notice tone="danger" title="This member could not be loaded" action={<Button asChild size="sm" variant="outline"><Link href={`/dashboard/platform/members/${encodeURIComponent(id)}`}>Try again</Link></Button>}>
            Nothing was changed. Their plan, bookings and visits are unknown until the page loads.
          </Notice>
        </PlatformBody>
      </PageContainer>
    );
  }
  const data = response.data.staffMemberDetail;
  if (!data) notFound();

  const { member, membership, timeZone } = data;
  const day = formatter(timeZone, { month: "short", day: "numeric", year: "numeric" });
  // A date outside the current year carries its year, so last December's class does not read as this month's.
  const thisYearTime = formatter(timeZone, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const otherYearTime = formatter(timeZone, { weekday: "short", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
  const yearOf = formatter(timeZone, { year: "numeric" });
  const thisYear = yearOf(new Date().toISOString());
  const dayTime = (value?: string | null) => (yearOf(value) === thisYear ? thisYearTime(value) : otherYearTime(value));
  const clock = formatter(timeZone, { hour: "numeric", minute: "2-digit" });
  // A date of birth is a calendar date, stored at midnight UTC; it is never shifted into the club's zone.
  const birthday = formatter("UTC", { month: "short", day: "numeric", year: "numeric" });
  const role = user.role;
  const admin = Boolean(role?.canManageAllRecords);
  const canCheckIn = admin || Boolean(role?.canManageCheckIns || role?.canManageFacilities);
  const name = member.name || "Unnamed member";
  // A full list may be cut short, so its length is not the number of upcoming bookings.
  const upcomingFull = data.upcomingBookings.length >= UPCOMING_LIMIT;
  const canBook = member.status === "active" && (admin || Boolean(role?.canManagePeople || role?.canManageCheckIns));
  // Only full-access staff may read a coach's account name, so nobody else asks for it.
  const bookable = canBook
    ? await gymGraphql<{ classInstances: BookableClass[] }>(
        `query BookableClasses($now: DateTime!) { classInstances(where: { date: { gt: $now }, isCancelled: { equals: false } }, orderBy: { date: asc }, take: ${CLASS_LIMIT}) { id date location { name }${admin ? " instructor { user { name } }" : ""} classSchedule { name location { name } } } }`,
        { now: new Date().toISOString() },
      )
    : null;
  const bookableSessions = bookable?.success
    ? bookable.data.classInstances.map((row) => ({
        value: row.id,
        // The same class can run at one time in two places; an unplaced one is never given a guessed location.
        label: [dayTime(row.date), row.classSchedule?.name || "Class", row.location?.name || row.classSchedule?.location?.name, row.instructor?.user?.name].filter(Boolean).join(" · "),
      }))
    : [];

  const header = (
    <PlatformHeader
      title={name}
      description={membership?.plan ? `${membership.plan} · member since ${day(member.joinDate)}` : `No membership · joined ${day(member.joinDate)}`}
      meta={
        <>
          <StatusPill tone={accountTone[member.status] ?? "neutral"}>Account {humanize(member.status).toLowerCase()}</StatusPill>
          {membership ? <StatusPill tone={membershipTone[membership.status] ?? "neutral"}>Membership {humanize(membership.status).toLowerCase()}</StatusPill> : null}
        </>
      }
      actions={
        <>
          {back}
          {canCheckIn ? (
            <Button asChild size="sm">
              <Link href={`/dashboard/platform/check-in?q=${encodeURIComponent(member.email || name)}`}><DoorOpen aria-hidden />Check in</Link>
            </Button>
          ) : null}
        </>
      }
    />
  );

  const bookingRow = (row: Booking) => (
    <Row
      key={row.id}
      title={row.className}
      detail={row.sessionCancelled ? `${dayTime(row.startsAt)} · session cancelled by the club` : dayTime(row.startsAt)}
      href={admin && row.sessionId ? `/dashboard/platform/rosters/${row.sessionId}` : undefined}
      pill={<StatusPill tone={bookingTone[row.status] ?? "neutral"}>{row.status === "waitlist" ? "Waitlist" : humanize(row.status)}</StatusPill>}
    />
  );

  return (
    <PageContainer title={name} header={<div className={styles.scope}>{header}</div>} breadcrumbs={breadcrumbs}>
      <PlatformBody className={`${styles.scope} space-y-4`}>
        {member.status === "suspended" ? (
          <Notice tone="warning" title="This account is suspended">The member cannot book or check in until the account is reactivated from the Members list.</Notice>
        ) : null}
        <SplitLayout
          asideWidth="narrow"
          className="gap-4 [&>div]:space-y-4"
          main={
            <>
              <Panel>
                <PanelHeader icon={CalendarCheck} title="Upcoming bookings" count={upcomingFull ? undefined : data.upcomingBookings.length} description={`${upcomingFull ? `The next ${data.upcomingBookings.length} are shown; there may be more. ` : ""}Times in ${timeZoneLabel(timeZone)}.`} />
                <Rows empty="Nothing booked ahead.">{data.upcomingBookings.map(bookingRow)}</Rows>
              </Panel>
              {canBook ? (
                <Panel>
                  <PanelHeader icon={CalendarCheck} title="Book into a class" description={`Uses the member's plan credits, or the class waitlist when it is full.${bookableSessions.length >= CLASS_LIMIT ? ` Only the next ${CLASS_LIMIT} classes are listed.` : ""}`} />
                  {bookable?.success ? (
                    <MemberBookClassForm memberId={member.id} sessions={bookableSessions} />
                  ) : (
                    <PanelBody>
                      <Notice tone="danger" title="Upcoming classes could not be loaded" action={<Button asChild size="sm" variant="outline"><Link href={`/dashboard/platform/members/${encodeURIComponent(id)}`}>Try again</Link></Button>}>
                        Booking is unavailable until the class list loads.
                      </Notice>
                    </PanelBody>
                  )}
                </Panel>
              ) : null}
              <Panel>
                <PanelHeader icon={CalendarCheck} title="Past and cancelled bookings" description={`Up to 5, most recently booked first. ${data.bookingCount} ${data.bookingCount === 1 ? "booking" : "bookings"} in all, including upcoming.`} />
                <Rows empty="No past or cancelled bookings.">{data.pastBookings.map(bookingRow)}</Rows>
              </Panel>
              <Panel>
                <PanelHeader icon={DoorOpen} title="Visits" description={`${data.visitCount} ${data.visitCount === 1 ? "visit" : "visits"} in all; the latest are shown.`} />
                <Rows empty="No visits recorded yet.">
                  {data.visits.map((visit) => (
                    <Row
                      key={visit.id}
                      title={dayTime(visit.checkInTime)}
                      detail={[visit.location || "Location not recorded", humanize(visit.method)].join(" · ")}
                      pill={visit.checkOutTime ? <StatusPill tone="neutral">Out {clock(visit.checkOutTime)}</StatusPill> : <StatusPill tone="positive">In the club</StatusPill>}
                    />
                  ))}
                </Rows>
              </Panel>
              {data.payments ? (
                <Panel>
                  <PanelHeader
                    icon={CreditCard}
                    title="Payments"
                    description="The latest payments. Refunds are made in Billing."
                    actions={<Button asChild variant="ghost" size="sm"><Link href={`/dashboard/platform/billing?q=${encodeURIComponent(member.email)}`}>Billing <ArrowUpRight aria-hidden /></Link></Button>}
                  />
                  <Rows empty="No payments recorded.">
                    {data.payments.map((payment) => (
                      <Row
                        key={payment.id}
                        title={formatMinorUnits(payment.amount, payment.currencyCode)}
                        detail={[payment.description || "Payment", day(payment.paymentDate)].join(" · ")}
                        pill={<StatusPill tone={paymentTone[payment.status] ?? "neutral"}>{humanize(payment.status)}</StatusPill>}
                      />
                    ))}
                  </Rows>
                </Panel>
              ) : null}
            </>
          }
          aside={
            <>
              <Panel>
                <PanelHeader icon={IdCard} title="Membership" />
                <PanelBody>
                  {membership ? (
                    <KeyValueList
                      items={[
                        { label: "Plan", value: membership.plan || "—" },
                        { label: "Status", value: humanize(membership.status) },
                        { label: "Started", value: day(membership.startDate) },
                        ...(membership.credits ? [{ label: "Classes", value: membership.credits }] : []),
                        ...(membership.status === "frozen" ? [{ label: "Frozen until", value: day(membership.freezeEndDate) }] : []),
                        ...(membership.cancelledAt ? [{ label: "Cancelled", value: day(membership.cancelledAt) }] : []),
                        ...(data.showsBilling && membership.nextBillingDate && !membership.cancelledAt
                          ? [{ label: membership.autoRenew === false ? "Ends" : "Next billing", value: day(membership.nextBillingDate) }]
                          : []),
                      ]}
                    />
                  ) : (
                    <p className="text-sm text-muted-foreground">No membership. They can still pay for a single class as a drop-in.</p>
                  )}
                </PanelBody>
              </Panel>
              <Panel>
                <PanelHeader icon={UserRound} title="Contact" />
                <PanelBody>
                  <KeyValueList
                    items={[
                      { label: "Email", value: member.email ? <a className="break-all underline-offset-4 hover:underline" href={`mailto:${member.email}`}>{member.email}</a> : "—" },
                      { label: "Phone", value: member.phone ? <a className="underline-offset-4 hover:underline" href={`tel:${member.phone}`}>{member.phone}</a> : "—" },
                      { label: "Date of birth", value: member.dateOfBirth ? birthday(member.dateOfBirth) : "—" },
                      { label: "Online account", value: member.hasAccount ? "Yes" : "Not yet set up" },
                    ]}
                  />
                </PanelBody>
              </Panel>
              <Panel>
                <PanelHeader icon={Phone} title="Emergency contact" />
                <PanelBody>
                  {member.emergencyContactName || member.emergencyContactPhone ? (
                    <KeyValueList
                      items={[
                        { label: "Name", value: member.emergencyContactName || "—" },
                        { label: "Phone", value: member.emergencyContactPhone ? <a className="underline-offset-4 hover:underline" href={`tel:${member.emergencyContactPhone}`}>{member.emergencyContactPhone}</a> : "—" },
                      ]}
                    />
                  ) : (
                    <p className="text-sm text-muted-foreground">None on file. The member can add one under Profile in their account.</p>
                  )}
                </PanelBody>
              </Panel>
            </>
          }
        />
      </PlatformBody>
    </PageContainer>
  );
}
