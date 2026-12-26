// Roster list headings: a count that another page may add to says "on this page"; a complete day does not.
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
const SIZE = 25;
let all: any[] = [], failed = false, asked: any;

const ports: Record<string, unknown> = {
  "next/link": { __esModule: true, default: ({ href, children }: any) => React.createElement("a", { href }, children) },
  "@/features/platform/lib/current-user": { requireDashboardRole: async () => ({}) },
  "@/features/dashboard/components/PageContainer": { PageContainer: ({ children }: any) => React.createElement("main", null, children) },
  "../actions/rosters": {
    // Pages like the server: an offset past the end moves to the last page.
    getRosterSessionPage: async (query: any) => {
      asked = query;
      if (failed) return { ok: false, error: "Rosters could not be loaded." };
      const skip = Math.min(query.skip, Math.max(0, Math.floor((all.length - 1) / SIZE) * SIZE));
      return { ok: true, data: { sessions: all.slice(skip, skip + SIZE), skip, total: all.length, pageSize: SIZE, counts: {} } };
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
  Function("exports", "require", outputText)(exports, (id: string) => {
    if (id in ports) return ports[id];
    const base = id.startsWith("@/") ? path.join(root, id.slice(2)) : id.startsWith(".") ? path.resolve(path.dirname(file), id) : null;
    const found = base && [`${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")].find(existsSync);
    return found ? load(found) : require(id);
  });
  return exports;
}

/** Sessions for consecutive days from Mon, Jan 5 2032, so many on each. */
const days = (...counts: number[]) => counts.flatMap((count, day) => Array.from({ length: count }, (_, i) => (
  { id: `d${day}-${i}`, date: new Date(Date.UTC(2032, 0, 5 + day, 15, i)).toISOString(), gymTimezone: "America/New_York", maxCapacity: 10, bookingsCount: 0, classSchedule: { name: "Yoga" } }
)));
async function open(query = "") {
  const Screen = load(path.join(root, "features/platform/rosters/screens/RosterListPage.tsx")).default;
  const html = renderToStaticMarkup(await Screen({ searchParams: Promise.resolve(Object.fromEntries(new URLSearchParams(query))) }));
  const link = (text: string) => [...html.matchAll(/<a href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)].find(([, , body]) => body.replace(/<[^>]+>/g, "").trim() === text)?.[1].replaceAll("&amp;", "&");
  return {
    html, next: link("Next"), previous: link("Previous"),
    headings: [...html.matchAll(/<h2 class="flex items-center justify-between[^>]*><span>([^<]*)<\/span><span[^>]*>([^<]*)<\/span>/g)].map(([, day, count]) => `${day}: ${count}`),
  };
}

test("a day split across two pages never shows a part as its total", async () => {
  all = days(30);
  assert.deepEqual((await open()).headings, ["Monday, Jan 5: 25 sessions on this page"]);
  assert.deepEqual((await open("skip=25")).headings, ["Monday, Jan 5: 5 sessions on this page"]);
});

test("only the days at a page's open ends are marked; days in between are complete", async () => {
  all = days(10, 20, 3, 22, 1);
  assert.deepEqual((await open()).headings, ["Monday, Jan 5: 10 sessions", "Tuesday, Jan 6: 15 sessions on this page"]);
  assert.deepEqual((await open("skip=25")).headings, ["Tuesday, Jan 6: 5 sessions on this page", "Wednesday, Jan 7: 3 sessions", "Thursday, Jan 8: 17 sessions on this page"]);
  assert.deepEqual((await open("skip=50")).headings, ["Thursday, Jan 8: 5 sessions on this page", "Friday, Jan 9: 1 session"]);
});

test("latest first and fullest first follow the same rule", async () => {
  all = days(4, 26).reverse();
  assert.deepEqual((await open("sort=latest")).headings, ["Tuesday, Jan 6: 25 sessions on this page"]);
  assert.deepEqual((await open("sort=latest&skip=25")).headings, ["Tuesday, Jan 6: 1 session on this page", "Monday, Jan 5: 4 sessions"]);
  assert.deepEqual((await open("sort=fullest")).headings, ["Fullest first: 25 sessions on this page"]);
});

test("an offset past the end is labelled for the page actually shown", async () => {
  all = days(30);
  assert.deepEqual((await open("skip=9000")).headings, ["Monday, Jan 5: 5 sessions on this page"]);
});

test("filters, order and paging links are unchanged", async () => {
  all = days(60);
  const page = await open("q=yoga&state=upcoming&sort=latest&from=2032-01-01&to=2032-01-31&skip=25");
  assert.deepEqual(asked, { q: "yoga", state: "upcoming", sort: "latest", from: "2032-01-01", to: "2032-01-31", skip: 25 });
  const view = `${LIST}?q=yoga&state=upcoming&sort=latest&from=2032-01-01&to=2032-01-31`;
  assert.deepEqual([page.previous, page.next], [view, `${view}&skip=50`]);
  assert.match(page.html, /Showing 26–50 of 60/);
});

test("a failed load shows no counts, and a reload brings them back", async () => {
  all = days(30); failed = true;
  const lost = await open();
  assert.match(lost.html, /Rosters could not be loaded/);
  assert.deepEqual([lost.headings, lost.next], [[], undefined]);
  failed = false;
  assert.deepEqual((await open()).headings, ["Monday, Jan 5: 25 sessions on this page"]);
});

test("normal: a list on one page shows plain totals and no paging", async () => {
  all = days(24, 1);
  const page = await open();
  assert.deepEqual(page.headings, ["Monday, Jan 5: 24 sessions", "Tuesday, Jan 6: 1 session"]);
  assert.deepEqual([page.previous, page.next], [undefined, undefined]);
  assert.doesNotMatch(page.html, /on this page/);
});
