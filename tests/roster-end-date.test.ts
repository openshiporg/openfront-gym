// Roster list with only a To date: what staff are told, and whether the way out reaches the older sessions.
// The real screen, action and server query, answered from in-memory sessions on a fixed clock. No database or network.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const root = path.resolve(__dirname, "..");
const NOW = Date.parse("2032-01-16T19:00:00Z"); // Friday, 2 PM at the gym
let rows: any[] = [], down = false;

class Clock extends Date {
  constructor(...args: any[]) { super(...(args.length ? args : [NOW]) as [any]); }
  static now() { return NOW; }
}
/** The parts of a Keystone filter this query uses. */
function matches(row: any, where: any): boolean {
  return Object.entries(where ?? {}).every(([key, rule]: [string, any]) => {
    if (key === "AND") return rule.every((part: any) => matches(row, part));
    if (key === "OR") return rule.some((part: any) => matches(row, part));
    if (key === "organization") return true;
    if (rule === null) return (row?.[key] ?? null) === null;
    if (rule.equals !== undefined) return row?.[key] === rule.equals;
    if (rule.in) return rule.in.includes(row?.[key]);
    if (rule.contains !== undefined) return String(row?.[key] ?? "").toLowerCase().includes(rule.contains.toLowerCase());
    if (rule.gte || rule.lt || rule.gt || rule.lte) return (!rule.gte || row[key] >= rule.gte) && (!rule.gt || row[key] > rule.gt) && (!rule.lt || row[key] < rule.lt) && (!rule.lte || row[key] <= rule.lte);
    return row?.[key] ? matches(row[key], rule) : false;
  });
}
const list = (data: () => any[]) => ({
  count: async ({ where }: any) => data().filter((row) => matches(row, where)).length,
  findMany: async ({ where, skip = 0, take, orderBy }: any) => data().filter((row) => matches(row, where)).sort((a, b) => a.date < b.date === (orderBy?.[0]?.date !== "desc") ? -1 : 1).slice(skip, skip + take),
});
const context = {
  session: { itemId: "u", data: { organization: { id: "o" }, role: { canAccessDashboard: true, canManageAllRecords: true } } },
  sudo: () => ({ query: { ClassInstance: list(() => rows), GymSettings: list(() => [{ timezone: "America/New_York" }]), Organization: list(() => []), Location: list(() => []) } }),
};
const ports: Record<string, unknown> = {
  "next/cache": { revalidatePath() {} },
  "next/link": { __esModule: true, default: ({ href, children }: any) => React.createElement("a", { href }, children) },
  "@/features/platform/lib/current-user": { requireDashboardRole: async () => ({}) },
  "@/features/dashboard/components/PageContainer": { PageContainer: ({ children }: any) => React.createElement("main", null, children) },
  "@/features/platform/lib/gym-graphql": {
    gymGraphql: async (_document: string, query: any) => {
      if (down) return { success: false, error: "The request could not be completed" };
      try { return { success: true, data: { rosterSessions: await load(path.join(root, "features/keystone/queries/rosters.ts")).getRosterSessions(null, query, context) } }; }
      catch (error: any) { return { success: false, error: error.message, errors: [{ message: error.message }] }; }
    },
  },
};
const cache = new Map<string, any>();
function load(file: string): any {
  if (cache.has(file)) return cache.get(file);
  const exports = {};
  cache.set(file, exports);
  const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
    fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  });
  Function("exports", "require", "Date", outputText)(exports, (id: string) => {
    if (id in ports) return ports[id];
    const base = id.startsWith("@/") ? path.join(root, id.slice(2)) : id.startsWith(".") ? path.resolve(path.dirname(file), id) : null;
    const found = base && [`${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")].find(existsSync);
    return found ? load(found) : require(id);
  }, Clock);
  return exports;
}
const session = (id: string, date: string, name = "Yoga") => ({ id, date: new Date(date).toISOString(), isCancelled: false, maxCapacity: 10, bookingsCount: 0, classSchedule: { name } });
const LAST_WEEK = session("last-week", "2032-01-09T15:00:00Z"), YESTERDAY_AM = session("yesterday-am", "2032-01-15T15:00:00Z"), TOMORROW = session("tomorrow", "2032-01-17T15:00:00Z");

async function open(query = "") {
  const search = query.includes("?") ? query.slice(query.indexOf("?") + 1) : query;
  const html = renderToStaticMarkup(await load(path.join(root, "features/platform/rosters/screens/RosterListPage.tsx")).default({ searchParams: Promise.resolve(Object.fromEntries(new URLSearchParams(search))) }));
  const text = (part: string) => part.replace(/<[^>]+>/g, " ").replaceAll("&#x27;", "'").replace(/\s+/g, " ").trim();
  const links = [...html.matchAll(/<a href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)].map(([, href, body]) => ({ href: href.replaceAll("&amp;", "&"), text: text(body) }));
  return {
    rosters: links.map((link) => link.href.match(/rosters\/([^?]+)/)?.[1]).filter(Boolean), text: text(html.slice(html.indexOf("</form>")).replace(/^[\s\S]*?time zone[\s\S]*?<\/p>/, "")).replace(/ Attendance and waitlist promotion.*/, ""), alert: text(html.match(/role="alert"[^>]*>([\s\S]*?)<\/form>|role="alert"[^>]*>([\s\S]*)/)?.[0].split("Filter by session state")[0].split("<nav")[0] ?? "").slice(0, 300),
    link: (label: string | RegExp) => links.find((link) => typeof label === "string" ? link.text === label : label.test(link.text))?.href,
  };
}
const ADVICE = /Add a From date to see earlier sessions/;

test("a To date last week is not blamed on a start date nobody entered, and one click shows that day", async () => {
  rows = [LAST_WEEK, YESTERDAY_AM, TOMORROW];
  const page = await open("to=2032-01-09");
  assert.equal(page.alert, "");
  assert.match(page.text, ADVICE);
  const day = page.link("Show Friday, Jan 9")!;
  assert.equal(day, "/dashboard/platform/rosters?from=2032-01-09&to=2032-01-09");
  assert.deepEqual((await open(day)).rosters, ["last-week"]);
});

test("a To date of yesterday reaches the sessions the 24-hour start hid", async () => {
  rows = [LAST_WEEK, YESTERDAY_AM, TOMORROW];
  const page = await open("to=2032-01-15");
  assert.match(page.text, ADVICE);
  assert.deepEqual((await open(page.link(/^Show /)!)).rosters, ["yesterday-am"]);
});

test("the way out keeps the search, state and order, and Clear filters is still there", async () => {
  rows = [LAST_WEEK, session("spin", "2032-01-09T16:00:00Z", "Spin")];
  const page = await open("q=yoga&state=started&sort=latest&to=2032-01-09");
  const day = page.link(/^Show /)!;
  assert.equal(day, "/dashboard/platform/rosters?q=yoga&state=started&sort=latest&from=2032-01-09&to=2032-01-09");
  assert.deepEqual((await open(day)).rosters, ["last-week"]);
  assert.equal(page.link("Clear filters"), "/dashboard/platform/rosters");
});

test("a day with no sessions ends at the ordinary empty message, not a loop", async () => {
  rows = [TOMORROW];
  const page = await open((await open("to=2032-01-09")).link(/^Show /));
  assert.match(page.text, /No rosters match this view/);
  assert.equal(page.link(/^Show /), undefined);
});

test("a real end-before-start range and an outage keep their own errors", async () => {
  rows = [LAST_WEEK];
  const reversed = await open("from=2032-01-12&to=2032-01-09");
  assert.match(reversed.alert, /Rosters not loaded/);
  assert.doesNotMatch(reversed.text, ADVICE);
  down = true;
  const outage = await open("to=2032-01-09");
  down = false;
  assert.match(outage.alert, /Rosters not loaded/);
  assert.doesNotMatch(outage.text, ADVICE);
  assert.match((await open("to=2032-01-09")).text, ADVICE);
});

test("normal: yesterday evening still lists, and today or later keeps the ordinary empty message", async () => {
  rows = [session("yesterday-pm", "2032-01-15T23:00:00Z"), TOMORROW];
  assert.deepEqual((await open("to=2032-01-15")).rosters, ["yesterday-pm"]);
  assert.deepEqual((await open()).rosters, ["yesterday-pm", "tomorrow"]);
  rows = [];
  for (const to of ["2032-01-16", "2032-01-30"]) {
    const page = await open(`to=${to}`);
    assert.match(page.text, /No rosters match this view/);
    assert.doesNotMatch(page.text, ADVICE);
  }
  assert.match((await open()).text, /No sessions from the last day onward/);
});
