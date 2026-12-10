# Agent rules

NEVER build outbox, texting/email notification machinery, cron, worker services, or setInterval/setTimeout loops in `instrumentation.ts` into this app. Time-based state is computed on read, advanced idempotently on the request that touches it, or advanced by a staff button. External events go only through Openfront Commerce webhooks. Reports are Export buttons; invites are copyable links.

There is no `instrumentation.ts`. The former class-reminder email loop was removed (2026-11-11); booking and membership confirmations are sent on the request that creates them.

## Where things live

- Models: `features/keystone/models/` (one file per list, registered in `models/index.ts`). Access rules: `features/keystone/access.ts` and `features/keystone/access/`. Roles are data (Admin, Manager, Front Desk, Instructor, Member); pages check capabilities (`canManageCheckIns`, `canManageRetail`, `canManagePeople`, `isInstructor`; Admin = `canManageAllRecords`).
- Business commands (the only way money, credits, bookings and check-ins change): `features/keystone/mutations/`. Booking and capacity: `classCapacity.ts`; check-in, attendance, cancellation: `gymLifecycle.ts`; drop-in class purchase: `dropIn.ts`; memberships and Stripe: `paymentLifecycle.ts`, `stripeSubscription.ts`, `paymentWebhook.ts`; counter retail: `retailLifecycle.ts`; training: `trainingPackages.ts`, `trainerAppointment.ts`. Commands are registered in `mutations/index.ts`.
- Staff screens: `features/platform/<workspace>/{screens,actions,components}`; routes in `app/dashboard`. Member and public site: `features/storefront/`, `features/member/`. Kiosk: `features/kiosk/`. Payments are behind an adapter in `features/integrations/payment/`.
- To add a feature: model in `models/` + migration (`npm run migrate:gen` against a scratch database, never a live one), a command in `mutations/` that holds the locks and checks, a server action in the workspace's `actions/`, a screen in `screens/`, and a source-level or database test in `tests/`.
- Run: `npm run dev`; checks: `npm run typecheck`, `npm run test:offline` (the `filter-access` tests need a real `DATABASE_URL`).
- Money: Stripe through checkout and webhooks only; refunds go through `refundGymPayment`. Counter cash is recorded as evidence; no tax is calculated.
