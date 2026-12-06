import assert from "node:assert/strict";
import test from "node:test";
import { clubOpenStatus } from "../features/storefront/lib/open-status";

const hours = {
  monday: { enabled: true, ranges: [{ open: "05:00", close: "22:00" }] },
  tuesday: { enabled: true, ranges: [{ open: "05:00", close: "22:00" }] },
  wednesday: { enabled: false, ranges: [] },
  thursday: { enabled: true, allDay: true, ranges: [] },
  friday: { enabled: true, ranges: [{ open: "18:00", close: "02:00" }] },
  saturday: { enabled: true, ranges: [{ open: "06:00", close: "18:00" }] },
  sunday: { enabled: true, ranges: [{ open: "07:00", close: "16:00" }] },
};
const zone = "America/Los_Angeles";
// 2026-12-07 is a Monday. Pacific time is UTC-8 in December.
const at = (day: number, hour: number, minute = 0) => new Date(Date.UTC(2026, 11, day, hour + 8, minute));

test("open during published hours, with the closing time", () => {
  assert.deepEqual(clubOpenStatus(hours, zone, at(7, 9)), { open: true, label: "Open now until 10:00 PM" });
});

test("closed before opening names today's opening time", () => {
  assert.deepEqual(clubOpenStatus(hours, zone, at(7, 4, 30)), { open: false, label: "Closed now, opens 5:00 AM" });
});

test("closed after closing names the next open day, skipping a closed day", () => {
  assert.deepEqual(clubOpenStatus(hours, zone, at(8, 23)), { open: false, label: "Closed now, opens Thu" });
  assert.deepEqual(clubOpenStatus(hours, zone, at(7, 23)), { open: false, label: "Closed now, opens tomorrow 5:00 AM" });
});

test("a closed day and a 24 hour day", () => {
  assert.equal(clubOpenStatus(hours, zone, at(9, 12))?.open, false);
  assert.deepEqual(clubOpenStatus(hours, zone, at(10, 3)), { open: true, label: "Open now, 24 hours" });
});

test("an overnight range carries into the next morning", () => {
  assert.deepEqual(clubOpenStatus(hours, zone, at(11, 23)), { open: true, label: "Open now until 2:00 AM" });
  assert.deepEqual(clubOpenStatus(hours, zone, at(12, 1)), { open: true, label: "Open now until 2:00 AM" });
  assert.deepEqual(clubOpenStatus(hours, zone, at(12, 3)), { open: false, label: "Closed now, opens 6:00 AM" });
});

test("no status without readable hours", () => {
  assert.equal(clubOpenStatus(null, zone), null);
  assert.equal(clubOpenStatus({}, zone), null);
  assert.equal(clubOpenStatus({ monday: "whenever" }, zone, at(7, 9)), null);
});
