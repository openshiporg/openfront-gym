// Member page class picker: classes can be told apart, only a class staff can see is submitted, and a result names its class.
// The real page and form; the signed-in user, GraphQL, the booking action and React's state are in memory. No database or network.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const root = path.resolve(__dirname, "..");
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

const PAGE = "features/platform/members/screens/MemberDetailPage.tsx";
const FORM = "features/platform/members/components/MemberBookClassForm.tsx";

/** The first element in a tree whose props match. */
function find(node: any, match: (props: any) => boolean): any {
  if (Array.isArray(node)) { for (const child of node) { const hit = find(child, match); if (hit) return hit; } return null; }
  if (!React.isValidElement(node)) return null;
  const props = node.props as any;
  return match(props) ? node : find(props.children, match);
}

/** The options and panel text the real page gives the picker, and the class query it sent. */
async function listed(classInstances: any[], role: Record<string, boolean> = { canManageAllRecords: true }) {
  let asked = "";
  let sessions: Array<{ value: string; label: string }> = [];
  const page = await loader({
    "next/link": { __esModule: true, default: ({ href, children }: any) => React.createElement("a", { href }, children) },
    "next/navigation": { notFound: assert.fail },
    "../components/MemberBookClassForm": { MemberBookClassForm: (props: any) => { sessions = props.sessions; return null; } },
    "@/features/platform/lib/current-user": { requirePeopleManager: async () => ({ id: "me", role }) },
    "@/features/dashboard/components/PageContainer": { PageContainer: ({ children }: any) => React.createElement("main", null, children) },
    "@/features/platform/lib/gym-graphql": { gymGraphql: async (query: string) => ({ success: true, data: /BookableClasses/.test(query) ? (asked = query, { classInstances }) : { staffMemberDetail: { timeZone: "UTC", showsBilling: false, member: { id: "m1", name: "Ann Lee", email: "ann@example.test", status: "active" }, membership: null, upcomingBookings: [], pastBookings: [], bookingCount: 0, visits: [], visitCount: 0, payments: null } } }) },
  })(PAGE).default({ id: "m1" });
  const html = renderToStaticMarkup(page);
  return { labels: sessions.map((session) => session.label), html, asked };
}
const session = (id: string, more = {}) => ({ id, date: "2031-03-04T18:00:00.000Z", location: null, instructor: null, classSchedule: { name: "Yoga", location: null }, ...more });

test("the same class at one time in two places, or with two coaches, reads differently, and no location is guessed", async () => {
  const { labels } = await listed([
    session("a", { location: { name: "North" }, classSchedule: { name: "Yoga", location: { name: "South" } } }),
    session("b", { classSchedule: { name: "Yoga", location: { name: "South" } } }),
    session("c", { instructor: { user: { name: "Kim" } } }), session("d", { instructor: { user: null } }),
  ]);
  assert.deepEqual(labels.map((label) => label.split(" · ").slice(1)), [["Yoga", "North"], ["Yoga", "South"], ["Yoga", "Kim"], ["Yoga"]]);
});

test("coach names are asked for only with the access that can read them", async () => {
  assert.match((await listed([])).asked, /instructor \{ user \{ name \} \}/);
  const desk = await listed([session("a", { instructor: undefined, location: { name: "North" } })], { canManageCheckIns: true, canManagePeople: true });
  assert.doesNotMatch(desk.asked, /instructor/);
  assert.deepEqual(desk.labels.map((label) => label.split(" · ").slice(1)), [["Yoga", "North"]]);
});

test("a class list that reaches its limit says so", async () => {
  const many = (size: number) => Array.from({ length: size }, (_, index) => session(String(index)));
  assert.match((await listed(many(60))).html, /Only the next 60 classes are listed/);
  assert.doesNotMatch((await listed(many(59))).html, /Only the next/);
});

/** The real form, redrawn by hand. `answer` is what the booking action returns next. */
function form(memberId: string) {
  let sessions = [{ value: "a", label: "Yoga · North" }, { value: "b", label: "Spin · South" }];
  let choice: any, result: any, run: any;
  let answer: any = { status: "booked", message: "Booked." };
  const sent: string[] = [];
  const { MemberBookClassForm } = loader({
    react: { ...React,
      useState: (initial: any) => { choice ??= { now: initial }; return [choice.now, (next: any) => { choice.now = next; }]; },
      useActionState: (action: any, initial: any) => { result ??= { now: initial }; run = action; return [result.now, () => {}, false]; },
    },
    "@/features/platform/components/PlatformSelect": { PlatformSelect: () => null },
    "../actions/members": { bookMemberIntoClassAction: async (_: unknown, data: FormData) => { sent.push(String(data.get("classInstanceId"))); return answer; } },
  })(FORM);
  const draw = () => MemberBookClassForm({ memberId, sessions });
  const field = () => find(draw(), (props) => props.name === "classInstanceId").props;
  return {
    sent, held: () => field().value, choose: (value: string) => field().onValueChange(value), offer: (next: typeof sessions) => { sessions = next; }, answers: (next: any) => { answer = next; },
    text: () => renderToStaticMarkup(draw()).replace(/<button[\s\S]*?<\/button>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " "),
    book: async () => { const data = new FormData(); data.set("memberId", memberId); data.set("classInstanceId", field().value); result.now = await run(result.now, data); },
  };
}

test("a chosen class that a refresh no longer lists is dropped and said so, not submitted unseen", () => {
  const picker = form("gone");
  picker.choose("a");
  picker.offer([{ value: "b", label: "Spin · South" }]);
  assert.equal(picker.held(), "");
  assert.match(picker.text(), /no longer listed\. Choose another/);
  picker.choose("b");
  assert.equal(picker.held(), "b");
  assert.doesNotMatch(picker.text(), /no longer listed/);
});

test("a result names its class, clears a finished choice, keeps a refused one, and leaves when another class is chosen", async () => {
  const picker = form("result");
  picker.answers({ status: "error", message: "No class credits remaining." });
  picker.choose("a");
  await picker.book();
  assert.match(picker.text(), /Yoga · North No class credits remaining/);
  assert.equal(picker.held(), "a");
  picker.choose("b");
  assert.doesNotMatch(picker.text(), /No class credits/);
  picker.answers({ status: "waitlist", message: "On the waitlist." });
  await picker.book();
  assert.match(picker.text(), /Spin · South On the waitlist/);
  assert.equal(picker.held(), "", "a second press cannot send the same class again");
  assert.deepEqual(picker.sent, ["a", "b"]);
});
