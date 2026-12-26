// Opening a roster and going back returns to the same filtered, sorted page of the roster list.
// The real list and detail screens, rendered. The signed-in user and roster reads are in memory. No database or network.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const root = path.resolve(__dirname, "..");
const LIST = "/dashboard/platform/rosters";
const asked: { list?: any; detail?: any } = {};
let served = (query: any) => query.skip as number;

const session = { id: "s1", date: "2026-01-05T15:00:00.000Z", maxCapacity: 10, bookingsCount: 0, classSchedule: { id: "c1", name: "Yoga" } };
const group = (skip: number) => ({ total: 120, skip, pageSize: 50, rows: [] });
const ports: Record<string, unknown> = {
  "next/link": { __esModule: true, default: ({ href, children }: any) => React.createElement("a", { href }, children) },
  "next/navigation": { notFound: () => { throw new Error("not found"); }, redirect: (to: string) => { throw new Error(to); } },
  "@/features/platform/lib/current-user": { requireDashboardRole: async () => ({ role: { canManageAllRecords: true } }) },
  "@/features/dashboard/components/PageContainer": {
    PageContainer: ({ header, breadcrumbs, children }: any) => React.createElement("main", null, breadcrumbs.map((crumb: any) => crumb.href && React.createElement("a", { key: crumb.label, href: crumb.href }, `crumb ${crumb.label}`)), header, children),
  },
  "../components/CancelPastBookingDialog": { CancelPastBookingDialog: () => null },
  "../actions/rosters": {
    getRosterSessionPage: async (query: any) => { asked.list = query; return { ok: true, data: { sessions: [session], skip: served(query), total: 500, pageSize: 25, counts: {} } }; },
    getRosterDetail: async (_id: string, pages: any) => { asked.detail = pages; return { ...session, counts: { confirmed: 120, waitlist: 120, other: 120 }, bookingPages: { confirmed: group(pages.confirmedSkip), waitlist: group(pages.waitlistSkip), other: group(pages.otherSkip) } }; },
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
const screen = (name: string) => load(path.join(root, `features/platform/rosters/screens/${name}.tsx`)).default;

function paramsOf(href: string) {
  const params: Record<string, string | string[]> = {};
  for (const [key, value] of new URL(href, "https://gym.invalid").searchParams) params[key] = key in params ? [params[key], value].flat() : value;
  return params;
}
const links = (html: string) => [...html.matchAll(/<a href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)].map(([, href, body]) => ({ href: href.replaceAll("&amp;", "&"), text: body.replace(/<[^>]+>/g, "").trim() }));
const link = (html: string, text: string) => {
  const found = links(html).find((item) => item.text === text);
  assert.ok(found, `no "${text}" link`);
  return found.href;
};
const openList = async (href: string) => renderToStaticMarkup(await screen("RosterListPage")({ searchParams: Promise.resolve(paramsOf(href)) }));
const openRoster = async (href: string) => renderToStaticMarkup(await screen("RosterDetailPage")({ id: "s1", searchParams: paramsOf(href) }));

const VIEW = `${LIST}?q=yoga+%26+flow&state=started&sort=latest&from=2026-01-01&to=2026-01-31&skip=25`;

test("All rosters and the Rosters breadcrumb return to the view the roster was opened from", async () => {
  const row = link(await openList(VIEW), "Yoga");
  assert.equal(row.split("?")[0], `${LIST}/s1`);
  const before = asked.list;
  const roster = await openRoster(row);
  assert.equal(link(roster, "All rosters"), VIEW);
  assert.equal(link(roster, "crumb Rosters"), VIEW);
  await openList(link(roster, "All rosters"));
  assert.deepEqual(asked.list, before);
});

test("paging bookings inside a roster keeps the way back, and the list page does not page the bookings", async () => {
  let roster = await openRoster(link(await openList(VIEW), "Yoga"));
  assert.deepEqual(asked.detail, { confirmedSkip: 0, waitlistSkip: 0, otherSkip: 0 });
  roster = await openRoster(link(roster, "Next"));
  assert.deepEqual(asked.detail, { confirmedSkip: 50, waitlistSkip: 0, otherSkip: 0 });
  assert.equal(link(roster, "All rosters"), VIEW);
  assert.equal(link(await openRoster(link(roster, "Previous")), "All rosters"), VIEW);
});

test("a page number past the end returns to the page the list actually showed", async () => {
  served = () => 475;
  const row = link(await openList(`${LIST}?skip=9000`), "Yoga");
  served = (query) => query.skip;
  assert.equal(link(await openRoster(row), "All rosters"), `${LIST}?skip=475`);
});

test("an unfiltered list, or a roster opened from elsewhere, uses plain addresses", async () => {
  assert.equal(link(await openList(LIST), "Yoga"), `${LIST}/s1`);
  const roster = await openRoster(`${LIST}/s1`);
  assert.equal(link(roster, "All rosters"), LIST);
  assert.equal(link(roster, "Next"), `${LIST}/s1?cs=50`);
});

test("only valid list filters are carried; a crafted address cannot change where the link goes", async () => {
  const crafted = `${LIST}/s1?state=bogus&sort=evil&from=2026-02-31&skip=-5&list=https%3A%2F%2Fevil.invalid&returnTo=%2F%2Fevil.invalid&next=javascript%3Aalert(1)`;
  assert.equal(link(await openRoster(crafted), "All rosters"), LIST);
  const odd = new URL(link(await openRoster(`${LIST}/s1?q=%2F%2Fevil.invalid%3Fstate%3Dfull%23x&q=second`), "All rosters"), "https://gym.invalid");
  assert.equal(odd.origin + odd.pathname + odd.hash, `https://gym.invalid${LIST}`);
  assert.deepEqual([...odd.searchParams], [["q", "//evil.invalid?state=full#x"]]);
});

test("on the list, changing the state filter starts at the first page and paging keeps the filters", async () => {
  const html = await openList(VIEW);
  assert.equal(link(html, "Full"), `${LIST}?q=yoga+%26+flow&state=full&sort=latest&from=2026-01-01&to=2026-01-31`);
  assert.equal(link(html, "Next"), VIEW.replace("skip=25", "skip=50"));
});
