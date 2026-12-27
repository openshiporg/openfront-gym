// Class session editing: same-named classes are told apart by place, an edit sends only what changed, a lost answer is
// not called "not saved", and the calendar never calls an unloaded day empty.
// The real action, page body, dialog and calendar; GraphQL, the router and React's state are in memory. No database or network.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const root = process.cwd();
function loader(ports: Record<string, unknown>) {
  const cache = new Map<string, any>();
  const load = (file: string): any => {
    if (cache.has(file)) return cache.get(file);
    const exports = {};
    cache.set(file, exports);
    const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
      fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    });
    Function("exports", "require", outputText)(exports, (id: string) => {
      if (id in ports) return ports[id];
      if (id.endsWith(".css")) return { __esModule: true, default: {} };
      const base = id.startsWith("@/") ? path.join(root, id.slice(2)) : id.startsWith(".") ? path.resolve(path.dirname(file), id) : null;
      const found = base && [`${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")].find(existsSync);
      return found ? load(found) : require(id);
    });
    return exports;
  };
  return (relative: string) => load(path.join(root, relative));
}

const DIR = "features/platform/scheduling/";
const north = { id: "north", name: "North" }, south = { id: "south", name: "South" };
const template = (id: string, location: any) => ({ id, name: "Yoga", dayOfWeek: "monday", startTime: "12:00", endTime: "13:00", maxCapacity: 12, isActive: true, location, instructor: { id: "kim", user: { id: "u", name: "Kim" } } });
const templates = [template("ta", north), template("tb", south)];
const session = (id: string, schedule: any, more = {}) => ({ id, date: "2035-03-05T18:00:00.000Z", maxCapacity: 12, bookingsCount: 0, location: null, resource: null, instructor: null, classSchedule: schedule, ...more });
const words = (node: any) => renderToStaticMarkup(node).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

/** The first element in a tree whose props match. */
function find(node: any, match: (props: any) => boolean): any {
  if (Array.isArray(node)) { for (const child of node) { const hit = find(child, match); if (hit) return hit; } return null; }
  if (!React.isValidElement(node)) return null;
  const props = node.props as any;
  return match(props) ? node : find(props.children, match);
}

/** Draws one component by hand with kept state; everything inside it uses React as usual. */
function hand(component: (hooks: any) => (props: any) => any) {
  const slots: any[] = [];
  let at = 0, drawing = false, changed = false, effects: Array<() => void> = [];
  const slot = (make: () => any) => { const index = at++; if (!(index in slots)) slots[index] = make(); return slots[index]; };
  const hooks: Record<string, any> = {
    useState: (initial: any) => { const held = slot(() => ({ now: typeof initial === "function" ? initial() : initial })); return [held.now, (next: any) => { held.now = typeof next === "function" ? next(held.now) : next; changed = true; }]; },
    useRef: (initial: any) => slot(() => ({ current: initial })),
    useMemo: (make: any) => make(),
    useSyncExternalStore: (_: any, __: any, server: any) => server(),
    useEffect: (run: any, deps: any[]) => { const held = slot(() => ({})); if (!held.deps || deps.some((value, index) => !Object.is(value, held.deps[index]))) { held.deps = deps; effects.push(run); } },
  };
  const ported = Object.fromEntries(Object.entries(hooks).map(([name, hook]) => [name, (...args: any[]) => (drawing ? hook : (React as any)[name])(...args)]));
  const Component = component({ ...React, ...ported });
  return (props: any) => {
    for (let pass = 0; pass < 10; pass++) {
      at = 0; changed = false; effects = []; drawing = true;
      const tree = Component(props);
      drawing = false;
      effects.forEach((run) => run());
      if (!changed) return tree;
    }
    return assert.fail("never settles");
  };
}

test("the upcoming list names each session's place, and gives none to a session saved without one", () => {
  const { SchedulingClient } = loader({
    "next/link": { __esModule: true, default: ({ href, children }: any) => React.createElement("a", { href }, children) },
    "next/navigation": { useRouter: () => ({}) },
    "../actions/scheduling": {},
  })(DIR + "screens/SchedulingClient.tsx");
  const html = renderToStaticMarkup(React.createElement(SchedulingClient, {
    initialEvents: [], schedules: templates, instructors: [], classTypes: [], locations: [], resources: [], timeZone: "UTC", canManageWorkspace: true,
    upcomingInstances: [session("a", templates[0]), session("b", templates[1]), session("c", templates[0], { location: south }), session("d", templates[0], { endsAt: "2035-03-05T19:00:00.000Z" })],
  }));
  const place = (id: string) => (html.split("<li").find((row) => row.includes(`/rosters/${id}"`)) ?? assert.fail(id)).match(/North|South/)?.[0];
  assert.deepEqual(["a", "b", "c", "d"].map(place), ["North", "South", "South", undefined]);
});

/** The real edit dialog for one session. `answer` is what saving returns. */
function dialog(instance: any, answer: () => any) {
  const sent: any[] = [];
  let saved = 0;
  const draw = hand((react) => loader({ react, "next/navigation": { useRouter: () => ({ refresh() {} }) }, "../actions/scheduling": { saveClassInstance: async (data: any) => { sent.push(data); return answer(); } } })(DIR + "components/InstanceEditorDialog.tsx").InstanceEditorDialog);
  const props = { open: true, onOpenChange() {}, onSaved: () => { saved++; }, schedules: templates, instructors: [{ id: "raj", user: { name: "Raj" } }], locations: [north, south], resources: [], instance, timeZone: "UTC" };
  const body = () => find(draw(props), (p) => p.onSubmit).props;
  const input = (label: string) => find(find(body().children, (p) => p.label === label), (p) => p.onChange).props;
  return { sent, body, saved: () => saved, set: (label: string, value: string) => input(label).onChange({ target: { value } }), save: () => body().onSubmit(), locked: () => Boolean(find(body().children, (p) => p.disabled === true && find(p.children, (inner) => inner.label === "Starts"))) };
}

test("the dialog names the session's date and place, and its template choices differ", () => {
  const { body } = dialog(session("b", templates[1]), assert.fail);
  assert.match(body().description, /Mar 5.*6:00 PM · South/);
  assert.match(words(body().children), /Yoga · Mon 12:00 PM · North.*Yoga · Mon 12:00 PM · South/);
  assert.match(words(dialog(session("d", templates[0], { endsAt: "2035-03-05T19:00:00.000Z" }), assert.fail).body().children), /Keep current \(none\)/);
});

test("an edit sends only what was changed, and fields are locked while it is sent", async () => {
  let release = (_: any) => {};
  const time = dialog(session("a", templates[0]), () => new Promise((resolve) => { release = resolve; }));
  time.set("Starts", "15:00");
  const saving = time.save();
  assert.equal(time.locked(), true);
  release({ ok: true });
  await saving;
  assert.equal(time.locked(), false);
  assert.equal(time.saved(), 1);
  assert.deepEqual(time.sent, [{ classSchedule: { connect: { id: "ta" } }, date: "2035-03-05T15:00:00.000Z" }]);
  const coach = dialog(session("a", templates[0], { instructor: { id: "raj" } }), () => ({ ok: true }));
  coach.set("Coach", "default");
  coach.set("Capacity", "10");
  await coach.save();
  assert.deepEqual(coach.sent, [{ classSchedule: { connect: { id: "ta" } }, maxCapacity: 10, instructor: { disconnect: true } }]);
});

test("only a definite refusal is called not saved", async () => {
  const conflict = { message: "Instructor or room has a conflicting class", path: ["saveGymClassInstance"] };
  const answers: Array<[() => Response, RegExp]> = [
    [() => Response.json({ data: null, errors: [conflict] }), /^Session not saved Instructor or room has a conflicting class/],
    [() => { throw new Error("socket"); }, /^Session could not be confirmed It may already be saved/],
    [() => new Response("", { status: 502 }), /^Session could not be confirmed It may already be saved/],
  ];
  const quiet = console.error;
  console.error = () => {};
  try {
    for (const [respond, expected] of answers) {
      const { saveClassInstance } = loader({
        "next/headers": { cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() },
        "@/features/keystone/lib/internal-origin": { endUserSource() {}, internalGraphqlEndpoint: () => "memory:", internalGraphqlFetch: async () => respond() },
      })(DIR + "actions/scheduling.ts");
      const edit = dialog(session("a", templates[0]), () => saveClassInstance({}, "a"));
      edit.set("Starts", "15:00");
      await edit.save();
      assert.match(words(edit.body().error).trim(), expected);
      assert.equal(edit.saved(), 0);
    }
  } finally { console.error = quiet; }
});

test("the calendar asks again when a link loads another window, and never calls a day out of view empty", () => {
  const asked: string[] = [];
  const draw = hand((react) => loader({ react, "next/link": { __esModule: true, default: ({ children }: any) => React.createElement("a", null, children) } })(DIR + "components/experimental-calendar/ExperimentalCalendar.tsx").ExperimentalCalendar);
  const march = { from: "2035-02-25", to: "2035-04-07" };
  const show = (loadedWindow: any) => draw({ events: [], timeZone: "UTC", initialDate: "2035-03-05", loadedWindow, onWindowRequest: (from: string) => asked.push(from) });
  find(show(march), (p) => p["aria-label"] === "Next month").props.onClick();
  show(march);
  const may = { from: "2035-03-25", to: "2035-05-05" };
  assert.doesNotMatch(words(show(may)), /Monday, Mar 5/);
  show(may);
  assert.deepEqual(asked, ["2035-04-01"]);
  show(march);
  show(march);
  assert.deepEqual(asked, ["2035-04-01", "2035-04-01"]);
});
