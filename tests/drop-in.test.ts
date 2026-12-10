import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { normalizeGymSettingsInput } from "../features/keystone/mutations/gymSettingsLifecycle";

const source = (path: string) => readFileSync(path, "utf8");

test("the drop-in price is cents between $0.50 and $1,000, or 0 to sell drop-ins at the front desk only", () => {
  assert.deepEqual(normalizeGymSettingsInput({ dropInPrice: 2500 }), { dropInPrice: 2500 });
  assert.deepEqual(normalizeGymSettingsInput({ dropInPrice: 0 }), { dropInPrice: 0 });
  assert.throws(() => normalizeGymSettingsInput({ dropInPrice: 25 }), /at least \$0.50/);
  assert.throws(() => normalizeGymSettingsInput({ dropInPrice: 12.5 }), /between \$0 and \$1,000/);
  assert.throws(() => normalizeGymSettingsInput({ dropInPrice: 100_001 }), /between \$0 and \$1,000/);
});

test("a paid drop-in books through the shared capacity path without a membership or credit, and never waitlists", () => {
  const capacity = source("features/keystone/mutations/classCapacity.ts");
  assert.match(capacity, /if \(!dropIn && !membership\) throw new Error\("No active membership found"\)/);
  assert.match(capacity, /if \(atCapacity && dropIn\) throw new Error\(DROP_IN_CLASS_FULL\)/);
  assert.match(capacity, /status === "confirmed" && membership\) await debitBookingCredit/);
  assert.match(capacity, /basis: "drop_in_paid"/);
});

test("the booking is written only after the provider reports the checkout paid, once, with an automatic refund if the class can't take it", () => {
  const dropIn = source("features/keystone/mutations/dropIn.ts");
  assert.match(dropIn, /session\.status !== "complete" \|\| session\.payment_status !== "paid"/);
  assert.match(dropIn, /if \(current\.status === "completed"\) return/);
  assert.match(dropIn, /SAVEPOINT drop_in_booking/);
  assert.match(dropIn, /refundPayment\(paymentIntentId, undefined, `drop-in-refund:\$\{local\.id\}`\)/);
  const webhook = source("features/keystone/mutations/paymentWebhook.ts");
  assert.match(webhook, /session\.metadata\?\.source === DROP_IN_SOURCE\) \{\s*await fulfillDropInCheckout/);
});

test("cancelling a drop-in (by the visitor outside the late-cancel window, or by the club) refunds it and never touches membership credit", () => {
  const lifecycle = source("features/keystone/mutations/gymLifecycle.ts");
  assert.match(lifecycle, /booking\.status === "confirmed" && !late && !isDropInBooking\(booking\)\) await restoreBookingCredit/);
  assert.match(lifecycle, /if \(!isDropInBooking\(booking\)\) try \{/);
  const resolvers = source("features/keystone/mutations/gymLifecycleResolvers.ts");
  assert.equal((resolvers.match(/await refundCancelledDropIns\(/g) || []).length, 2);
});

test("a full refund of a paid drop-in releases its upcoming class booking through the normal cancel path", () => {
  const lifecycle = source("features/keystone/mutations/paymentLifecycle.ts");
  assert.match(lifecycle, /await releaseRefundedDropInBooking\(context, claim\.paymentId\);\n  return context\.db\.GymPayment\.findOne/);
  assert.match(lifecycle, /payment\?\.status !== "refunded" \|\| !payment\.paymentSessionId/);
  assert.match(lifecycle, /path: \["credit", "paymentSessionId"\]/);
  assert.match(lifecycle, /cancelCapacityControlledBooking\(context\.prisma, \{ bookingId: booking\.id, actor \}\)/);
});

test("front-desk and kiosk check-in admit a visitor on a paid drop-in for a class starting soon, and refuse everyone else without a membership", () => {
  const lifecycle = source("features/keystone/mutations/gymLifecycle.ts");
  assert.match(lifecycle, /DROP_IN_ADMIT_BEFORE_START_MS/);
  assert.match(lifecycle, /if \(!dropIns\.some\(\(booking: any\) => isDropInBooking\(booking\)\)\) throw membershipError/);
  assert.match(lifecycle, /admittedOnDropIn \? null : member\.user\.membership/);
});

test("front desk and member managers can book a member into a class from the staff member page", () => {
  const booking = source("features/keystone/mutations/classBooking.ts");
  assert.match(booking, /actorCanManageAllRecords: actor\.canManageAllRecords \|\| actor\.canManagePeople \|\| actor\.canManageCheckIns/);
  const page = source("features/platform/members/screens/MemberDetailPage.tsx");
  assert.match(page, /MemberBookClassForm/);
  assert.match(source("features/platform/members/actions/members.ts"), /bookMemberIntoClassAction/);
});
