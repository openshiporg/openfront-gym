// A refused roster action shows the server's reason beside the form; a lost answer is never called "nothing changed".
// The real actions, transport rules, form and roster screen. GraphQL answers are in memory. No database or network.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const root = path.resolve(__dirname, "..");
const rosters = path.join(root, "features/platform/rosters");
const REASON = "Participation is unavailable during an active facility closure";

/** Loads real source, with `ports` standing in for the framework and the network. */
function loader(ports: Record<string, unknown>) {
  const cache = new Map<string, any>();
  return function load(file: string): any {
    if (cache.has(file)) return cache.get(file);
    const exports = {};
    cache.set(file, exports);
    const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), { fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } });
    Function("exports", "require", outputText)(exports, (id: string) => {
      if (id in ports) return ports[id];
      const base = id.startsWith("@/") ? path.join(root, id.slice(2)) : id.startsWith(".") ? path.resolve(path.dirname(file), id) : null;
      const found = base && [`${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")].find(existsSync);
      return found ? load(found) : require(id);
    });
    return exports;
  };
}

function server(answer: (root: string) => Response | Promise<Response>) {
  const sent: any[] = [], redrawn: string[] = [];
  const actions = loader({
    "next/cache": { revalidatePath: (page: string) => redrawn.push(page) },
    "next/headers": { cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() },
    "@/features/keystone/lib/internal-origin": {
      endUserSource: () => undefined,
      internalGraphqlEndpoint: () => "memory:",
      internalGraphqlFetch: async (_url: string, init: any) => {
        const { query, variables } = JSON.parse(init.body);
        const name = query.match(/\{\s*(\w+)\(/)[1];
        sent.push([name, variables]);
        return answer(name);
      },
    },
  })(path.join(rosters, "actions/rosters.ts"));
  return { actions, sent, redrawn };
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const form = (values: Record<string, string>) => { const data = new FormData(); for (const [key, value] of Object.entries(values)) data.set(key, value); return data; };
const mark = { bookingId: "b1", memberId: "m1", classScheduleId: "c1", classInstanceId: "s1" };
const COMMANDS: Array<[string, string, Record<string, string>, unknown]> = [
  ["markRosterAttendance", "markClassAttendance", { ...mark, outcome: "late", minutesLate: "12" }, { bookingId: "b1", outcome: "late", minutesLate: 12, notes: null }],
  ["undoRosterAttendance", "undoClassAttendance", mark, { bookingId: "b1" }],
  ["cancelPastRosterBooking", "cancelPastClassBooking", { ...mark, reason: " booked in error " }, { bookingId: "b1", reason: "booked in error" }],
  ["promoteWaitlistBooking", "promoteFromWaitlist", { classInstanceId: "s1" }, { classInstanceId: "s1" }],
];

test("normal: each action sends the same single command as before and reports it saved", async () => {
  for (const [action, name, input, variables] of COMMANDS) {
    const { actions, sent, redrawn } = server(() => json({ data: { [name]: { id: "x", promoted: true } } }));
    assert.deepEqual(await actions[action](form(input)), { status: "saved" });
    assert.deepEqual(sent, [[name, variables]]);
    assert.deepEqual(redrawn, ["/dashboard/platform/rosters/s1", "/dashboard/platform/rosters", "/account/instructor"]);
  }
});

test("a refusal returns the server's reason, sends once and redraws nothing", async () => {
  for (const [action, name, input] of COMMANDS) {
    const { actions, sent, redrawn } = server(() => json({ data: { [name]: null }, errors: [{ message: REASON, path: [name] }] }));
    assert.deepEqual(await actions[action](form(input)), { status: "refused", message: `${REASON}.` });
    assert.deepEqual([sent.length, redrawn.length], [1, 0]);
  }
});

test("a full class returns the promotion's own answer", async () => {
  const { actions } = server(() => json({ data: { promoteFromWaitlist: { promoted: false, message: "Class is already at capacity", booking: null } } }));
  assert.deepEqual(await actions.promoteWaitlistBooking(form({ classInstanceId: "s1" })), { status: "refused", message: "Class is already at capacity" });
});

test("no clear answer is unknown: gateway error, broken reply, dropped connection, a result beside an error, a database error", async () => {
  for (const [action, name, input] of COMMANDS) {
    for (const answer of [
      () => new Response("<html>", { status: 502 }),
      () => new Response("not json"),
      () => { throw new TypeError("fetch failed"); },
      () => json({ data: { [name]: { id: "x" } }, errors: [{ message: "Could not read it back", path: [name, "id"] }] }),
      () => json({ data: { [name]: null }, errors: [{ message: "Invalid `prisma.booking.update()` invocation", path: [name] }] }),
    ]) assert.deepEqual(await server(answer).actions[action](form(input)), { status: "unknown" });
  }
});

/**
 * The real form component on hand-run hooks, drawn again after each change. As in React, an answer set inside
 * a transition stays off screen, and the form stays pending, until the refreshed roster is ready (`hold`).
 */
function mounted(answers: Array<() => any>, start = "v1", { hold = false } = {}) {
  const cells: any[] = [];
  let at = 0, version = start, sends = 0, resets = 0, pending = false, later = false;
  const waiting: Array<() => void> = [];
  const show = () => { waiting.splice(0).forEach((apply) => apply()); pending = false; };
  const { RosterActionForm } = loader({
    react: { ...React,
      useLayoutEffect: () => {}, // static render; focus is checked separately in the mounted DOM
      useRef: (value: any) => cells[at] ? cells[at++] : (cells[at++] = { current: value }),
      useState: (value: any) => { const i = at++; if (!(i in cells)) cells[i] = value; return [cells[i], (next: any) => { const apply = () => { cells[i] = next; }; if (later) waiting.push(apply); else apply(); }]; },
      useTransition: () => [pending, (run: () => any) => {
        const outer = later;
        pending = later = true;
        const work = run();
        later = outer;
        work?.then(() => { if (!hold) show(); });
      }] },
    "react-dom": { requestFormReset: () => { resets += 1; } },
  })(path.join(rosters, "components/RosterActionForm.tsx"));
  const action = async () => { sends += 1; return answers.shift()!(); };
  const draw = () => {
    at = 0;
    const element = RosterActionForm({ action, version, children: React.createElement("button", null, "Save") });
    const form = element.type === "form" ? element : element.props.children[0];
    form.props.ref.current = {};
    return { element, form };
  };
  return {
    text: () => renderToStaticMarkup(draw().element), sends: () => sends, resets: () => resets, become: (next: string) => { version = next; }, show, busy: () => pending,
    send: async (times = 1) => { const { form } = draw(); for (let i = 0; i < times; i++) form.props.action(new FormData()); await new Promise((done) => setTimeout(done)); },
  };
}

test("the form shows a refusal as an alert, keeps what was typed and can be sent again", async () => {
  const page = mounted([() => ({ status: "refused", message: `${REASON}.` }), () => ({ status: "saved" })]);
  await page.send();
  assert.match(page.text(), /role="alert"/);
  assert.match(page.text(), new RegExp(REASON));
  assert.doesNotMatch(page.text(), /<fieldset disabled/);
  assert.equal(page.resets(), 0);
  await page.send();
  assert.doesNotMatch(page.text(), /alert/);
  assert.deepEqual([page.sends(), page.resets()], [2, 1]);
});

test("a lost answer says it may be saved, locks the form and offers a reload until the roster has changed", async () => {
  for (const lost of [() => ({ status: "unknown" }), () => { throw new TypeError("Failed to fetch"); }]) {
    const page = mounted([lost]);
    await page.send();
    assert.match(page.text(), /may already be saved/);
    assert.match(page.text(), /Reload roster/);
    assert.match(page.text(), /<fieldset disabled/);
    assert.doesNotMatch(page.text(), /[Nn]othing was changed/);
    await page.send();
    assert.equal(page.sends(), 1, "nothing is sent again");
    page.become("v2");
    assert.doesNotMatch(page.text(), /alert|disabled/);
  }
});

test("while the refreshed roster is still loading, another click sends nothing; then each answer behaves as usual", async () => {
  for (const [first, text, sendsAfter] of [
    [() => ({ status: "saved" }), /^(?!.*alert)/, 2],
    [() => ({ status: "refused", message: REASON }), new RegExp(REASON), 2],
    [() => { throw new TypeError("Failed to fetch"); }, /may already be saved.*Reload roster/, 1],
  ] as const) {
    const page = mounted([first, () => ({ status: "saved" })], "2/1", { hold: true });
    await page.send();
    assert.equal(page.busy(), true, "the answer is in, the roster is not");
    assert.match(page.text(), /aria-busy="true".*<fieldset disabled=""[^>]*>.*Save.*<\/form>.*role="status"[^>]*>Saving/);
    await page.send(2);
    assert.equal(page.sends(), 1);
    page.show();
    assert.doesNotMatch(page.text(), /Saving|aria-busy="true"/);
    if (sendsAfter === 2) assert.doesNotMatch(page.text(), /<fieldset disabled/);
    else assert.match(page.text(), /<fieldset disabled.*<\/fieldset>.*Reload roster/);
    assert.match(page.text(), text);
    await page.send();
    assert.equal(page.sends(), sendsAfter);
  }
});

test("retry locks the controls and replaces the old refusal while waiting for the next answer", async () => {
  const page = mounted([() => ({ status: "refused", message: REASON }), () => ({ status: "unknown" })], "v1", { hold: true });
  await page.send();
  page.show();
  assert.match(page.text(), new RegExp(REASON));
  await page.send();
  assert.match(page.text(), /<fieldset disabled.*Saving/);
  assert.doesNotMatch(page.text(), /role="alert"/);
  page.show();
  assert.match(page.text(), /may already be saved.*Reload roster/);
  assert.equal(page.resets(), 0);
});

test("a double click sends once", async () => {
  const page = mounted([() => ({ status: "saved" })]);
  await page.send(2);
  assert.equal(page.sends(), 1);
});

test("every roster command on the screen answers in place, and unauthorized staff still get no page", async () => {
  const seen: string[] = [];
  const cancels: string[] = [];
  const at = new Date(Date.now() - 600_000).toISOString();
  const row = (id: string, more = {}) => ({ id, status: "confirmed", bookedAt: at, member: { id, name: id }, ...more });
  const draw = async (allowed: boolean, session = {}, isInstructor = false) => {
    seen.length = cancels.length = 0;
    const names = Object.fromEntries(["markRosterAttendance", "undoRosterAttendance", "promoteWaitlistBooking"].map((name) => [name, name]));
    const { RosterDetailPage } = loader({
      "next/link": { __esModule: true, default: ({ href, children }: any) => React.createElement("a", { href }, children) },
      "next/navigation": { notFound: assert.fail, redirect: assert.fail },
      "@/features/platform/lib/current-user": { requireDashboardRole: async (allow: (role: any) => boolean) => { const role = { canManageAllRecords: allowed, isInstructor }; if (!allow(role)) throw new Error("no-access"); return { role }; } },
      "@/features/dashboard/components/PageContainer": { PageContainer: ({ header, children }: any) => React.createElement("main", null, header, children) },
      "../components/CancelPastBookingDialog": { CancelPastBookingDialog: ({ bookingId }: any) => { cancels.push(bookingId); return null; } },
      "../components/RefreshAtStart": { RefreshAtStart: () => null },
      "../components/RosterActionForm": { RosterActionForm: ({ action, version, children }: any) => { seen.push(`${action}@${version}`); return React.createElement("section", null, children); } },
      "../actions/rosters": { ...names, getRosterDetail: async () => ({ id: "s1", date: at, maxCapacity: 5, classSchedule: { id: "c1", name: "Yoga" }, counts: { confirmed: 2, waitlist: 1, other: 0 }, bookingPages: { confirmed: { total: 2, skip: 0, pageSize: 50, rows: [row("Ada"), row("Bo", { attendance: { attended: true, markedAt: at } })] }, waitlist: { total: 1, skip: 0, pageSize: 50, rows: [row("Wes", { status: "waitlist" })] } }, ...session }) },
    })(path.join(rosters, "screens/RosterDetailPage.tsx"));
    return renderToStaticMarkup(await RosterDetailPage({ id: "s1" }));
  };
  assert.doesNotMatch(await draw(true), /<form/);
  assert.deepEqual(seen, [...Array(3).fill("markRosterAttendance@"), ...Array(3).fill(`markRosterAttendance@${at}`), `undoRosterAttendance@${at}`, "promoteWaitlistBooking@2/1"]);
  assert.deepEqual(cancels, ["Ada"], "only the unmarked booking can be cancelled");
  const controls = [...seen];
  // The server lets a coach mark attendance but refuses a coach's past-booking cancel, so it is not offered.
  await draw(false, {}, true);
  assert.deepEqual([seen, cancels], [controls, []]);
  await draw(true, {}, true);
  assert.deepEqual(cancels, ["Ada"], "an owner who also coaches keeps it");
  await draw(true, { isCancelled: true });
  assert.deepEqual(seen, ["promoteWaitlistBooking@2/1"]);
  await assert.rejects(draw(false), /no-access/);
});
