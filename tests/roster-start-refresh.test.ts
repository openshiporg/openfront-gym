// A roster opened before class asks the server again at the start, and only the server's answer opens attendance.
// The real roster screen and refresh component on a hand-driven clock. The user and roster read are in memory. No database or network.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const root = path.resolve(__dirname, "..");
const START = Date.parse("2032-01-05T18:00:00Z");
const MIN = 60_000;

/** One browser tab on one roster. `skew` is how far the device clock is from the server's. */
function visit({ opened = START - 5 * MIN, skew = 0, session = {} as any, booked = 1 } = {}) {
  let now = opened, ids = 0, awake = 0;
  const timers = new Map<number, { at: number; run: () => void }>();
  const browser = { onLine: true };
  const row = { id: "s1", date: new Date(START).toISOString(), maxCapacity: 10, classSchedule: { id: "c1", name: "Yoga" }, ...session };
  const bookings = Array.from({ length: booked }, (_, i) => ({ id: `b${i}`, status: "confirmed", bookedAt: row.date, member: { id: "m", name: "Ada" } }));
  let refreshes = 0, props: any = null, stop: (() => void) | undefined, last = "";
  const clock = (offset: () => number) => class extends Date { constructor(...args: any[]) { super(...(args.length ? args : [now + offset()]) as [any]); } static now() { return now + offset(); } };
  const router = { refresh: () => { refreshes += 1; } };
  const ports: Record<string, unknown> = {
    react: { ...React, useEffect: (run: () => () => void) => { stop = run(); } },
    "next/link": { __esModule: true, default: ({ href, children }: any) => React.createElement("a", { href }, children) },
    "next/navigation": { useRouter: () => router, notFound: assert.fail, redirect: assert.fail },
    "@/features/platform/lib/current-user": { requireDashboardRole: async () => ({ role: { isInstructor: true } }) },
    "@/features/dashboard/components/PageContainer": { PageContainer: ({ header, children }: any) => React.createElement("main", null, header, children) },
    "../components/CancelPastBookingDialog": { CancelPastBookingDialog: () => null },
    "../actions/rosters": { getRosterDetail: async () => ({ ...row, counts: { confirmed: booked, waitlist: 0, other: 0 }, bookingPages: { confirmed: { total: booked, skip: 0, pageSize: 50, rows: bookings } } }) },
  };
  const component = path.join(root, "features/platform/rosters/components/RefreshAtStart.tsx");
  const cache = new Map<string, any>();
  function load(file: string): any {
    if (cache.has(file)) return cache.get(file);
    const exports = {};
    cache.set(file, exports);
    const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), { fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } });
    const device = file === component;
    Function("exports", "require", "Date", "setTimeout", "clearTimeout", "navigator", outputText)(exports, (id: string) => {
      if (id in ports && (device || id !== "react")) return ports[id];
      // The screen gets a marker; the real component is run below, as a browser would.
      if (id === "../components/RefreshAtStart") return { RefreshAtStart: (given: any) => { props = given; return null; } };
      const base = id.startsWith("@/") ? path.join(root, id.slice(2)) : id.startsWith(".") ? path.resolve(path.dirname(file), id) : null;
      const found = base && [`${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")].find(existsSync);
      return found ? load(found) : require(id);
    }, clock(() => device ? skew : 0), (run: () => void, ms: number) => { timers.set(++ids, { at: awake + ms, run }); return ids; }, (id: number) => timers.delete(id), browser);
    return exports;
  }
  const mount = () => { stop?.(); stop = undefined; if (props) load(component).RefreshAtStart(props); };
  async function answer() {
    props = null;
    last = renderToStaticMarkup(await load(path.join(root, "features/platform/rosters/screens/RosterDetailPage.tsx")).default({ id: "s1" }));
    mount();
  }
  return {
    browser, row, answer, asked: () => refreshes, waiting: () => timers.size,
    open: () => /Mark Ada attended/.test(last), label: () => last.match(/Upcoming|Live \/ past start|Cancelled/)?.[0],
    /** Leave for another page and come back with the browser's Back button, which reuses the old answer. */
    leave: () => { stop?.(); stop = undefined; }, back: mount,
    sleep: (ms: number) => { now += ms; },
    /** Time passes with the tab running; each refresh gets a real answer from the server screen. */
    async pass(ms: number, { answers = true } = {}) {
      const end = awake + ms;
      for (;;) {
        const next = [...timers].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        now += next[1].at - awake; awake = next[1].at; timers.delete(next[0]);
        const before = refreshes;
        next[1].run();
        if (answers && refreshes > before) await answer();
      }
      now += end - awake; awake = end;
    },
  };
}

test("a roster opened five minutes early opens attendance at the start, with one request", async () => {
  const page = visit();
  await page.answer();
  assert.deepEqual([page.open(), page.label()], [false, "Upcoming"]);
  await page.pass(5 * MIN - 1);
  assert.deepEqual([page.asked(), page.open()], [0, false]);
  await page.pass(1);
  assert.deepEqual([page.asked(), page.open(), page.label()], [1, true, "Live / past start"]);
  await page.pass(180 * MIN);
  assert.deepEqual([page.asked(), page.waiting()], [1, 0], "nothing refreshes while attendance is being entered");
});

test("a wrong device clock neither opens attendance early nor delays it", async () => {
  for (const skew of [-90 * MIN, 90 * MIN]) {
    const page = visit({ skew });
    await page.answer();
    await page.pass(5 * MIN - 1);
    assert.deepEqual([page.asked(), page.open()], [0, false]);
    await page.pass(1);
    assert.deepEqual([page.asked(), page.open()], [1, true]);
  }
});

test("attendance is closed a millisecond before the start and open at it", async () => {
  for (const [opened, open] of [[START - 1, false], [START, true]] as const) {
    const page = visit({ opened });
    await page.answer();
    assert.equal(page.open(), open);
  }
});

test("the timer alone never opens attendance: a class moved later stays closed until its new start", async () => {
  const page = visit();
  await page.answer();
  page.row.date = new Date(START + 30 * MIN).toISOString();
  await page.pass(5 * MIN);
  assert.deepEqual([page.asked(), page.open(), page.label()], [1, false, "Upcoming"]);
  await page.pass(30 * MIN);
  assert.deepEqual([page.asked(), page.open()], [2, true]);
});

test("a request with no answer leaves the page as it was", async () => {
  const page = visit();
  await page.answer();
  await page.pass(10 * MIN, { answers: false });
  assert.deepEqual([page.asked(), page.open(), page.label()], [1, false, "Upcoming"]);
});

test("offline at the start: the page is left alone, then catches up when the connection returns", async () => {
  const page = visit();
  await page.answer();
  page.browser.onLine = false;
  await page.pass(20 * MIN);
  assert.deepEqual([page.asked(), page.open()], [0, false]);
  page.browser.onLine = true;
  await page.pass(5_000);
  assert.deepEqual([page.asked(), page.open()], [1, true]);
});

test("a device that slept through the start catches up within a minute of waking", async () => {
  const page = visit({ opened: START - 60 * MIN });
  await page.answer();
  page.sleep(65 * MIN);
  await page.pass(MIN);
  assert.deepEqual([page.asked(), page.open()], [1, true]);
});

test("leaving stops the timer, and coming back with Back does not restart the full wait", async () => {
  const page = visit();
  await page.answer();
  page.leave();
  assert.equal(page.waiting(), 0);
  await page.pass(4 * MIN);
  page.back();
  await page.pass(MIN);
  assert.deepEqual([page.asked(), page.open()], [1, true]);
});

test("a class weeks away waits without asking", async () => {
  const page = visit({ opened: START - 40 * 24 * 60 * MIN });
  await page.answer();
  await page.pass(24 * 60 * MIN);
  assert.equal(page.asked(), 0);
});

test("normal: started and cancelled classes set no timer, and an empty roster still updates its status", async () => {
  const started = visit({ opened: START });
  await started.answer();
  assert.deepEqual([started.open(), started.waiting()], [true, 0]);
  const cancelled = visit({ session: { isCancelled: true } });
  await cancelled.answer();
  assert.deepEqual([cancelled.open(), cancelled.label(), cancelled.waiting()], [false, "Cancelled", 0]);
  const empty = visit({ booked: 0 });
  await empty.answer();
  await empty.pass(5 * MIN);
  assert.equal(empty.label(), "Live / past start");
});
