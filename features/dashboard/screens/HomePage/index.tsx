/**
 * Dashboard home: the club's day. Today's classes with seats, the figures an owner checks first,
 * and the workspaces this person may open. Each block is shown only to roles the server allows.
 */

import React from 'react'
import Link from 'next/link'
import { CalendarClock, ChevronRight, CreditCard, UserCheck, UserPlus, CalendarX, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PageContainer } from '../../components/PageContainer'
import { gymGraphql } from '@/features/platform/lib/gym-graphql'
import { requireDashboardUser } from '@/features/platform/lib/current-user'
import { getPlatformNavItemsWithBasePath } from '@/features/platform/lib/navigation'
import { canOpenPlatformPage } from '../../lib/sidebarAccess'
import { formatMinorUnits } from '@/features/platform/lib/currency'
import {
  EmptyBlock,
  Notice,
  Panel,
  PanelHeader,
  PlatformBody,
  PlatformHeader,
  SeatCount,
  SplitLayout,
} from '@/features/platform/components/platform-ui'
import type { ReportsDashboardData } from '@/features/platform/reports/actions/reports'
import type { CalendarEvent } from '@/features/platform/scheduling/actions/scheduling'

const DAY_MS = 24 * 60 * 60 * 1000

function dayKey(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
}

function safeZone(timeZone?: string | null) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timeZone || 'UTC' })
    return timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

function Stat({ label, value, detail, href }: { label: string; value: React.ReactNode; detail?: string; href?: string }) {
  const body = (
    <>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">{value}</p>
      {detail ? <p className="mt-0.5 truncate text-xs text-muted-foreground">{detail}</p> : null}
    </>
  )
  const className = 'block min-w-0 rounded-lg border bg-background p-4'
  return href
    ? <Link href={href} className={`${className} transition-colors hover:bg-muted/50`}>{body}</Link>
    : <div className={className}>{body}</div>
}

/** A name typed in all capitals reads as shouting in a list; show it in title case. Mixed case stays as entered. */
function displayName(name: string) {
  if (!/[A-Z]/.test(name) || name !== name.toUpperCase()) return name
  return name.toLowerCase().replace(/(^|[\s'\-])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toUpperCase())
}

function DayList({ icon, title, rows, empty, href, tone }: {
  icon: LucideIcon
  title: string
  rows: Array<{ key: string; name: string; detail: string; href?: string }>
  empty: string
  href?: string
  tone?: 'danger'
}) {
  return (
    <Panel>
      <PanelHeader
        icon={icon}
        title={title}
        count={rows.length}
        actions={href ? <Button asChild variant="ghost" size="sm"><Link href={href}>Open<ChevronRight aria-hidden /></Link></Button> : undefined}
      />
      {rows.length === 0 ? (
        <p className="px-4 py-4 text-sm text-muted-foreground sm:px-5">{empty}</p>
      ) : (
        <ul className="divide-y">
          {rows.map((row) => {
            const body = (
              <>
                <span className={`min-w-0 flex-1 truncate text-sm font-medium ${tone === 'danger' ? 'text-destructive' : 'text-foreground'}`}>{displayName(row.name)}</span>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{row.detail}</span>
              </>
            )
            return (
              <li key={row.key}>
                {row.href
                  ? <Link href={row.href} className="flex min-h-11 items-center gap-3 px-4 py-2 transition-colors hover:bg-muted/50 sm:px-5">{body}</Link>
                  : <div className="flex min-h-11 items-center gap-3 px-4 py-2 sm:px-5">{body}</div>}
              </li>
            )
          })}
        </ul>
      )}
    </Panel>
  )
}

export async function HomePage() {
  const user = await requireDashboardUser()
  const role = user.role
  const manager = Boolean(role?.canManageAllRecords)
  const canSeeReports = manager || Boolean(role?.canViewReports)
  const canSeeSchedule = manager || Boolean(role?.isInstructor)
  const canCheckIn = manager || Boolean(role?.canManageCheckIns || role?.canManageFacilities)
  const now = new Date()

  const [reportsResponse, scheduleResponse, settingsResponse] = await Promise.all([
    canSeeReports
      ? gymGraphql<{ reportsDashboard: ReportsDashboardData }>(`query HomeReports { reportsDashboard }`)
      : null,
    canSeeSchedule
      ? gymGraphql<{ schedulingWorkspace: { events: CalendarEvent[]; timeZone: string } }>(
          `query HomeSchedule($start: DateTime!, $end: DateTime!, $userId: ID) { schedulingWorkspace(start: $start, end: $end, userId: $userId) }`,
          {
            start: new Date(now.getTime() - DAY_MS).toISOString(),
            end: new Date(now.getTime() + 2 * DAY_MS).toISOString(),
            userId: manager ? null : user.id,
          },
        )
      : null,
    // The club's own time zone, readable by every staff role: "today" is the club's day for the
    // front desk too, not the server's.
    gymGraphql<{ gymSettingsItems: Array<{ timezone: string | null }> }>(`query HomeClubZone { gymSettingsItems(take: 1) { timezone } }`),
  ])

  const reports = reportsResponse?.success ? reportsResponse.data.reportsDashboard : null
  const schedule = scheduleResponse?.success ? scheduleResponse.data.schedulingWorkspace : null
  const clubZone = settingsResponse.success ? settingsResponse.data.gymSettingsItems[0]?.timezone : null
  const timeZone = safeZone(clubZone || schedule?.timeZone || reports?.timeZone)
  const today = dayKey(now, timeZone)
  const sessions = (schedule?.events ?? [])
    .filter((event) => dayKey(new Date(event.start), timeZone) === today)
    .sort((a, b) => a.start.localeCompare(b.start))
  const time = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' })
  const dateLabel = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'long', month: 'long', day: 'numeric' }).format(now)
  // Only pages this role's own guard lets in, the same rule the sidebar uses.
  const workspaces = getPlatformNavItemsWithBasePath('/dashboard', user).filter((item) => {
    if (item.title === 'Your account') return false
    const slug = item.href.includes('/platform/') ? item.href.split('/platform/')[1]?.split('/')[0] : null
    return !slug || !role || canOpenPlatformPage(slug, role)
  })
  const pastDue = reports?.operator.pastDueMemberships ?? 0
  const firstName = user.name?.trim().split(/\s+/)[0]

  const header = (
    <PlatformHeader
      title={firstName ? `Today, ${firstName}` : 'Today'}
      description={dateLabel}
      actions={
        canCheckIn ? (
          <Button asChild>
            <Link href="/dashboard/platform/check-in"><UserCheck aria-hidden />Check in a member</Link>
          </Button>
        ) : undefined
      }
    />
  )

  const classesPanel = canSeeSchedule ? (
    <Panel>
      <PanelHeader
        icon={CalendarClock}
        title={manager ? "Today's classes" : 'Your classes today'}
        count={sessions.length}
        actions={
          <Button asChild variant="ghost" size="sm">
            <Link href="/dashboard/platform/scheduling">Calendar<ChevronRight aria-hidden /></Link>
          </Button>
        }
      />
      {!schedule ? (
        <EmptyBlock compact icon={CalendarClock} title="Today's classes could not be loaded" description="Open the calendar to see them." />
      ) : sessions.length === 0 ? (
        <EmptyBlock compact icon={CalendarClock} title="No classes today" description="Sessions you add in Scheduling show here on the day." />
      ) : (
        <ul className="divide-y">
          {sessions.map((session) => {
            const [booked, capacity] = String(session.capacity || '').split('/').map((part) => Number(part))
            const over = new Date(session.end).getTime() < now.getTime()
            const row = (
              <>
                <span className="w-[4.75rem] shrink-0 text-sm font-medium tabular-nums text-foreground">{time.format(new Date(session.start))}</span>
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-sm font-medium ${session.isCancelled ? 'text-muted-foreground line-through' : 'text-foreground'}`}>{session.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {session.instructor || 'No coach assigned'}{session.isCancelled ? ' · Cancelled' : over ? ' · Finished' : ''}
                  </span>
                </span>
                {Number.isFinite(booked) && Number.isFinite(capacity) ? <SeatCount booked={booked} capacity={capacity} /> : null}
              </>
            )
            return (
              <li key={session.id}>
                {session.rosterHref ? (
                  <Link href={session.rosterHref} className="flex min-h-14 items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/50 sm:px-5">
                    {row}
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  </Link>
                ) : (
                  <div className="flex min-h-14 items-center gap-3 px-4 py-2.5 sm:px-5">{row}</div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </Panel>
  ) : null

  const dayFmt = new Intl.DateTimeFormat('en-US', { timeZone, month: 'short', day: 'numeric' })
  const day = reports?.day
  const dayLists = day ? (
    <div className="grid gap-4 lg:grid-cols-3">
      <DayList
        icon={UserPlus}
        title="New this week"
        empty="No one joined in the last 7 days."
        href={manager ? '/dashboard/platform/members' : undefined}
        rows={day.newMembers.map((m) => ({ key: m.id, name: m.name, detail: [m.plan || 'No plan yet', dayFmt.format(new Date(m.joinedAt))].join(' · '), href: manager ? `/dashboard/platform/members/${m.id}` : undefined }))}
      />
      <DayList
        icon={CreditCard}
        title="Failed payments"
        empty="No failed payments in the last 7 days."
        tone="danger"
        href={manager ? '/dashboard/platform/billing#recovery' : undefined}
        rows={day.failedPayments.map((p) => ({ key: p.id, name: p.name, detail: `${formatMinorUnits(p.amount, reports!.revenue.currencyCode)} · ${dayFmt.format(new Date(p.at))}` }))}
      />
      <DayList
        icon={CalendarX}
        title="Ending in 14 days"
        empty="No membership ends without renewing in the next 14 days."
        href={manager ? '/dashboard/platform/billing' : undefined}
        rows={day.endingSoon.map((m) => ({ key: m.id, name: m.name, detail: `${m.plan || 'Membership'} · ends ${dayFmt.format(new Date(m.endsAt))}` }))}
      />
    </div>
  ) : null

  const workspacePanel = (
    <Panel>
      <PanelHeader title="Go to" />
      {workspaces.length === 0 ? (
        <EmptyBlock compact title="Nothing to open yet" description="Ask the club owner to give your role access." />
      ) : (
        <ul className="divide-y">
          {workspaces.map((item) => {
            const Icon = item.icon
            return (
              <li key={item.href}>
                <Link href={item.href} className="flex min-h-12 items-center gap-3 px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-muted/50 sm:px-5">
                  <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{item.title}</span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </Panel>
  )

  return (
    <PageContainer title="Today" header={header} breadcrumbs={[{ type: 'page' as const, label: 'Today' }]}>
      <PlatformBody>
        {pastDue > 0 ? (
          <Notice
            tone="danger"
            title={`${pastDue} membership${pastDue === 1 ? ' is' : 's are'} past due`}
            action={manager ? (
              <Button asChild size="sm" variant="outline">
                <Link href="/dashboard/platform/billing#recovery">Open Billing</Link>
              </Button>
            ) : undefined}
          >
            A payment did not go through. Follow up before the member loses access.
          </Notice>
        ) : null}

        {reports ? (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Checked in today" value={reports.operator.checkInsToday} href={canCheckIn ? '/dashboard/platform/check-in' : undefined} />
            <Stat label="Classes today" value={reports.operator.upcomingSessionsToday} detail={reports.operator.liveOrStartingSoon ? `${reports.operator.liveOrStartingSoon} on now or soon` : undefined} href={canSeeSchedule ? '/dashboard/platform/scheduling' : undefined} />
            <Stat label="Active members" value={reports.operator.activeMembers} href={manager ? '/dashboard/platform/members' : undefined} />
            <Stat
              label="Paid this month"
              value={formatMinorUnits(reports.revenue.monthlyRevenue, reports.revenue.currencyCode)}
              detail={`${reports.revenue.monthlySettledPayments} payment${reports.revenue.monthlySettledPayments === 1 ? '' : 's'}`}
              href="/dashboard/platform/reports"
            />
          </div>
        ) : null}

        {dayLists}

        {classesPanel ? <SplitLayout asideWidth="narrow" main={classesPanel} aside={workspacePanel} /> : <div className="max-w-xl">{workspacePanel}</div>}
      </PlatformBody>
    </PageContainer>
  )
}

export default HomePage
