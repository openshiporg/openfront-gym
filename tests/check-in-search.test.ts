// Check-in member lookup: the count is never presented as the number of matches when the list may be cut short or failed to load.
// The real page, action and front-desk query. Member rows, the signed-in user and the network edge are in memory. No database.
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

const role = { id: "r", canAccessDashboard: true, canManageCheckIns: true, organization: { id: "o1" } };
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString();
const paid = { status: "active", autoRenew: true, creditPeriodStart: day(-5), creditPeriodEnd: day(25), startDate: day(-60), nextBillingDate: day(25) };
const person = (id: number, name = `Sam Smith ${id}`, more = {}) => ({ id: `m${id}`, name, email: `s${id}@example.test`, phone: "5550100", status: "active", user: { membership: paid }, ...more });

/** What the desk shows for `q`, with the server's own query deciding which rows come back. */
async function desk(people: any[], q: string, loads = true) {
  const load = loader({
    "next/link": { __esModule: true, default: ({ href, children }: any) => React.createElement("a", { href }, children) },
    "next/cache": { revalidatePath() {} },
    "@/features/platform/lib/current-user": { requireDashboardRole: async () => ({ id: "me", role }) },
    "@/features/dashboard/components/PageContainer": { PageContainer: ({ children }: any) => React.createElement("main", null, children) },
    "@/features/platform/lib/gym-graphql": { gymGraphql: async (_query: string, variables: any) => {
      if (!loads) return { success: false, error: "offline" };
      const matches = (where: any) => people.filter((row) => where.AND[1].OR.some((rule: any) => { const [field, test] = Object.entries<any>(rule)[0]; return row[field].toLowerCase().includes(test.contains.toLowerCase()); }));
      const query = { CheckIn: { count: async () => 0, findMany: async () => [] }, Member: { findMany: async ({ where, take }: any) => matches(where).slice(0, take) }, Location: { findMany: async () => [] }, GymSettings: { findMany: async () => [] } };
      return { success: true, data: { frontDeskWorkspace: await workspace(null, variables, { session: { itemId: "me", data: { organization: { id: "o1" } } }, query: { User: { findOne: async () => ({ id: "me", organization: { id: "o1" }, role }) } }, sudo: () => ({ query }) }) } };
    } },
  });
  const { getFrontDeskWorkspace: workspace } = load("features/keystone/queries/checkIn.ts");
  const html = renderToStaticMarkup(await load("features/platform/check-in/screens/CheckInPage.tsx").default({ searchParams: Promise.resolve({ q }) }));
  const panel = html.slice(html.indexOf(">Member lookup<"), html.indexOf(">Open visits<"));
  return {
    html, panel, count: panel.slice(0, panel.indexOf("</h2>")).match(/>(\d+)</)?.[1] ?? null, cut: /the most this search lists\. There may be more/.test(panel),
    ids: [...panel.matchAll(/name="memberId" value="([^"]*)"/g)].map((match) => match[1]), blocked: (panel.match(/Access blocked/g) ?? []).length,
  };
}
const crowd = (size: number) => Array.from({ length: size }, (_, id) => person(id));

test("ten rows from more matches are not presented as ten matches", async () => {
  for (const size of [10, 11, 14]) {
    const seen = await desk(crowd(size), "smith");
    assert.deepEqual([seen.ids.length, seen.count, seen.cut], [10, null, true], `${size} matches`);
  }
});

test("a search below the limit keeps its exact count and no note", async () => {
  for (const size of [1, 9]) {
    const seen = await desk(crowd(size), "smith");
    assert.deepEqual([seen.ids.length, seen.count, seen.cut], [size, String(size), false]);
  }
  const none = await desk(crowd(14), "nobody");
  assert.deepEqual([none.count, none.cut], ["0", false]);
  assert.match(none.panel, /No matching members/);
});

test("a failed lookup shows no count, no note and no empty result", async () => {
  const failed = await desk(crowd(14), "smith", false);
  assert.deepEqual([failed.count, failed.cut, failed.ids], [null, false, []]);
  assert.match(failed.html, /could not be loaded/);
  assert.doesNotMatch(failed.panel, /No matching members/);
});

test("the advised full email finds a member the list left out, shows no contact details and changes no eligibility", async () => {
  const people = [...crowd(10), person(10, "Sam Smith 0"), person(11, "Sam Smith 11", { status: "suspended" }), person(12, "")];
  assert.ok(!(await desk(people, "smith")).ids.includes("m10"));
  for (const [q, id, blocked] of [["s10@example.test", "m10", 0], ["s11@example.test", "m11", 1], ["s12@example.test", "m12", 0]] as const) {
    const seen = await desk(people, q);
    assert.deepEqual([seen.ids, seen.count, seen.blocked], [[id], "1", blocked]);
  }
  assert.doesNotMatch((await desk(people, "smith")).html, /@example\.test|5550100/);
});
