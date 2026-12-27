// Member page bookings: the heading never passes a cut-short list off as the total, and order and dates are described as they are.
// The real page and member query. Rows and the signed-in user are in memory. No database or network.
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

const HOUR = 3_600_000;
const zone = "America/Chicago";
const role = { canAccessDashboard: true, canSeeOtherPeople: true };
const booking = (name: string, startsIn: number, bookedAgo = 1, status = "confirmed", memberId = "m1") => ({
  id: name, memberId, status, bookedAt: new Date(Date.now() - bookedAgo * HOUR),
  classInstance: { id: `s-${name}`, date: new Date(Date.now() + startsIn * HOUR), isCancelled: false, classSchedule: { name } },
});
const ahead = (size: number) => Array.from({ length: size }, (_, index) => booking(`Class${index}`, 24 * (size - index)));

/** The stand-in table applies the query's own where, orderBy and take. */
const matches = (row: any, where: any): boolean => Object.entries<any>(where).every(([field, test]) =>
  field === "organizationId" ? true : field === "NOT" ? !matches(row, test) : field === "classInstance" ? row.classInstance.date >= test.date.gte : test?.in ? test.in.includes(row[field]) : row[field] === test);
const sortKey = (row: any, order: any): [number, string] => { const [field, next] = Object.entries<any>(order)[0]; return typeof next === "string" ? [+row[field], next] : sortKey(row[field], next); };

async function profile(rows: any[], { id = "m1", loads = true } = {}) {
  const none = { findMany: async () => [], count: async () => 0, findFirst: async () => null };
  const prisma = {
    member: { findFirst: async ({ where }: any) => ({ id: where.id, name: "Ann Lee", email: `${where.id}@example.test`, phone: "", status: "suspended", joinDate: null, userId: null }) },
    gymSettings: { findFirst: async () => ({ timezone: zone }) }, membership: none, checkIn: none, gymPayment: none,
    classBooking: {
      findMany: async ({ where, orderBy, take }: any) => rows.filter((row) => matches(row, where)).sort((a, b) => { const [left, direction] = sortKey(a, orderBy); return (left - sortKey(b, orderBy)[0]) * (direction === "asc" ? 1 : -1); }).slice(0, take),
      count: async ({ where }: any) => rows.filter((row) => matches(row, where)).length,
    },
  };
  const load = loader({
    "next/link": { __esModule: true, default: ({ href, children }: any) => React.createElement("a", { href }, children) },
    "next/navigation": { notFound: assert.fail },
    "../components/MemberBookClassForm": { MemberBookClassForm: () => null },
    "@/features/platform/lib/current-user": { requirePeopleManager: async () => ({ id: "me", role }) },
    "@/features/dashboard/components/PageContainer": { PageContainer: ({ children }: any) => React.createElement("main", null, children) },
    "@/features/platform/lib/gym-graphql": { gymGraphql: async (_query: string, variables: any) => loads
      ? { success: true, data: { staffMemberDetail: await query(null, variables, { session: { itemId: "me", data: { organization: { id: "o1" }, role } }, prisma }) } }
      : { success: false, error: "offline" } },
  });
  const { getStaffMemberDetail: query } = load("features/keystone/queries/memberDetail.ts");
  const html = renderToStaticMarkup(await load("features/platform/members/screens/MemberDetailPage.tsx").default({ id }));
  const panel = (title: string) => {
    const from = html.indexOf(`>${title}<`);
    const part = from < 0 ? "" : html.slice(from, html.indexOf("</section>", from));
    return { text: part.replace(/<[^>]+>/g, " ").replace(/\s+/g, " "), count: part.slice(0, part.indexOf("</h2>")).match(/>(\d+)</)?.[1] ?? null, rows: [...part.matchAll(/<li[\s\S]*?<\/li>/g)].map(([row]) => row.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()) };
  };
  return { html, upcoming: panel("Upcoming bookings"), past: panel("Past and cancelled bookings") };
}
const names = (rows: string[]) => rows.map((row) => row.split(" ")[0]);

test("a full upcoming list is called the next 10, not a total; a shorter one keeps its count", async () => {
  for (const size of [0, 1, 9, 10, 11, 14]) {
    const { upcoming } = await profile(ahead(size));
    const full = size >= 10;
    assert.deepEqual([upcoming.rows.length, upcoming.count, /The next 10 are shown; there may be more/.test(upcoming.text)], [Math.min(size, 10), full ? null : String(size), full], `${size} ahead`);
    assert.deepEqual(names(upcoming.rows), names(ahead(size).reverse().map((row) => row.id)).slice(0, 10), "soonest first");
  }
  assert.match((await profile([])).upcoming.text, /Nothing booked ahead/);
});

test("past and cancelled bookings are described in the order they are listed", async () => {
  const { past, upcoming } = await profile([booking("LastWeek", -168, 1), booking("Yesterday", -24, 400), booking("NextWeek", 168, 2, "cancelled"), booking("Tomorrow", 24)]);
  assert.deepEqual([names(past.rows), names(upcoming.rows)], [["LastWeek", "NextWeek", "Yesterday"], ["Tomorrow"]]);
  assert.match(past.text, /Up to 5, most recently booked first\. 4 bookings in all, including upcoming\./);
  assert.match((await profile([])).past.text, /0 bookings in all.*No past or cancelled bookings/);
});

test("a class outside the current year shows its year", async () => {
  const year = (hours: number) => new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric" }).format(new Date(Date.now() + hours * HOUR));
  const { past, upcoming } = await profile([booking("Old", -9_600), booking("Recent", -1), booking("Far", 9_600)]);
  for (const [name, hours] of [["Old", -9_600], ["Recent", -1], ["Far", 9_600]] as const) {
    const row = [...past.rows, ...upcoming.rows].find((text) => text.startsWith(`${name} `))!;
    assert.equal(row.includes(`, ${year(hours)}, `), year(hours) !== year(0), row);
  }
});

test("members with one name keep their own bookings, and a failed load claims nothing", async () => {
  const rows = [booking("Mine", 24), booking("Other", 24, 1, "confirmed", "m2")];
  assert.deepEqual([names((await profile(rows)).upcoming.rows), names((await profile(rows, { id: "m2" })).upcoming.rows)], [["Mine"], ["Other"]]);
  const failed = await profile(ahead(14), { loads: false });
  assert.match(failed.html, /could not be loaded/);
  assert.doesNotMatch(failed.html, /Upcoming bookings<|Nothing booked|No past or cancelled|there may be more/);
});
