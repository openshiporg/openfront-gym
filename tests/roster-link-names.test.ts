// Roster list: links for a repeating class have distinct names, built from the day, time and place each row shows.
// The real list screen, rendered. The signed-in user and the roster read are in memory. No database or network.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const root = path.resolve(__dirname, "..");
const LIST = "/dashboard/platform/rosters";
let sessions: any[] = [], failed = false;

const ports: Record<string, unknown> = {
  "next/link": { __esModule: true, default: ({ children, ...props }: any) => React.createElement("a", props, children) },
  "@/features/platform/lib/current-user": { requireDashboardRole: async () => ({}) },
  "@/features/dashboard/components/PageContainer": { PageContainer: ({ children }: any) => React.createElement("main", null, children) },
  "../actions/rosters": { getRosterSessionPage: async () => failed ? { ok: false, error: "Rosters could not be loaded." } : { ok: true, data: { sessions, skip: 0, total: sessions.length, pageSize: 25, counts: {} } } },
};
const cache = new Map<string, any>();
function load(file: string): any {
  if (cache.has(file)) return cache.get(file);
  const exports = {};
  cache.set(file, exports);
  const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
    fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  });
  Function("exports", "require", outputText)(exports, (id: string) => {
    if (id in ports) return ports[id];
    const base = id.startsWith("@/") ? path.join(root, id.slice(2)) : id.startsWith(".") ? path.resolve(path.dirname(file), id) : null;
    const found = base && [`${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")].find(existsSync);
    return found ? load(found) : require(id);
  });
  return exports;
}
const session = (id: string, date: string, over = {}) => ({ id, date, gymTimezone: "America/New_York", maxCapacity: 10, bookingsCount: 0, classSchedule: { name: "Yoga" }, effectiveLocation: { name: "Main St" }, ...over });

/** Each roster row's link: spoken name, visible text and roster id. */
async function open(query = "") {
  const html = renderToStaticMarkup(await load(path.join(root, "features/platform/rosters/screens/RosterListPage.tsx")).default({ searchParams: Promise.resolve(Object.fromEntries(new URLSearchParams(query))) }));
  return [...html.matchAll(/<a ([^>]*href="\/dashboard\/platform\/rosters\/[^>]*)>([^<]*)<\/a>/g)].map(([, attributes, text]) => ({
    name: attributes.match(/aria-label="([^"]*)"/)?.[1] ?? text, text, id: attributes.match(/rosters\/([^"?]*)/)![1],
  }));
}

test("the same class at three times, on two days and in two places gets five distinct names", async () => {
  sessions = [
    session("am", "2032-01-05T12:00:00Z"), session("noon", "2032-01-05T17:00:00Z"), session("pm", "2032-01-05T23:00:00Z"),
    session("park", "2032-01-05T23:00:00Z", { effectiveLocation: { name: "Park" } }), session("tue", "2032-01-06T12:00:00Z"),
  ];
  const links = await open();
  assert.deepEqual(links.map((link) => [link.id, link.name.replace(/\u202f/g, " ")]), [
    ["am", "Yoga, Monday, Jan 5, 7:00 AM, Main St"], ["noon", "Yoga, Monday, Jan 5, 12:00 PM, Main St"], ["pm", "Yoga, Monday, Jan 5, 6:00 PM, Main St"],
    ["park", "Yoga, Monday, Jan 5, 6:00 PM, Park"], ["tue", "Yoga, Tuesday, Jan 6, 7:00 AM, Main St"],
  ]);
  for (const link of links) assert.ok(link.name.startsWith(link.text), "voice control still finds the visible class name");
});

test("names use the gym's day and time, not the server's", async () => {
  sessions = [session("late", "2032-01-06T03:30:00Z", { gymTimezone: "America/Los_Angeles" })];
  assert.equal((await open())[0].name.replace(/\u202f/g, " "), "Yoga, Monday, Jan 5, 7:30 PM, Main St");
});

test("fullest first, where rows from different days mix, names the day too", async () => {
  sessions = [session("tue", "2032-01-06T12:00:00Z"), session("mon", "2032-01-05T12:00:00Z")];
  const names = (await open("sort=fullest")).map((link) => link.name);
  assert.match(names[0], /Tuesday, Jan 6/);
  assert.match(names[1], /Monday, Jan 5/);
});

test("a class with no name, place or date reads as the row does", async () => {
  sessions = [session("bare", "2032-01-05T12:00:00Z", { classSchedule: null, effectiveLocation: null }), session("undated", null as any)];
  const [bare, undated] = await open();
  assert.match(bare.name, /^Class, Monday, Jan 5, .*, Location unassigned$/);
  assert.equal(undated.name, "Yoga, Unscheduled, —, Main St");
});

test("a failed read shows no links, and a reload brings the named ones back", async () => {
  sessions = [session("am", "2032-01-05T12:00:00Z")];
  failed = true;
  assert.deepEqual(await open(), []);
  failed = false;
  assert.match((await open())[0].name, /^Yoga, Monday/);
});

test("normal: the visible text is only the class name, and each link opens its own roster", async () => {
  sessions = [session("a", "2032-01-05T12:00:00Z"), session("b", "2032-01-05T13:00:00Z", { classSchedule: { name: "Spin" } })];
  assert.deepEqual((await open()).map(({ text, id }) => [text, id]), [["Yoga", "a"], ["Spin", "b"]]);
});
