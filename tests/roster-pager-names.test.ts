// Roster paging: each Previous and Next link's name says which bookings it moves, and it moves only those.
// The real roster screen, rendered. The user and roster read are in memory. No database or network.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const root = path.resolve(__dirname, "..");
const ROSTER = "/dashboard/platform/rosters/s1";
const SIZE = 200;
let totals = { confirmed: 0, waitlist: 0, other: 0 }, failed = false;

const group = (name: keyof typeof totals, skip: number) => ({
  total: totals[name], skip, pageSize: SIZE,
  rows: Array.from({ length: Math.min(SIZE, totals[name] - skip) }, (_, i) => ({ id: `${name}-${skip + i}`, status: name, bookedAt: "2026-01-05T15:00:00.000Z", member: { id: "m", name: "Ada" } })),
});
const ports: Record<string, unknown> = {
  "next/link": { __esModule: true, default: ({ children, ...props }: any) => React.createElement("a", props, children) },
  "next/navigation": { notFound: assert.fail, redirect: assert.fail, useRouter: () => ({ refresh() {} }) },
  "@/features/platform/lib/current-user": { requireDashboardRole: async () => ({ role: { canManageAllRecords: true } }) },
  "@/features/dashboard/components/PageContainer": { PageContainer: ({ children }: any) => React.createElement("main", null, children) },
  "../components/CancelPastBookingDialog": { CancelPastBookingDialog: () => null },
  "../actions/rosters": {
    getRosterDetail: async (_id: string, pages: any) => {
      if (failed) throw new Error("Roster could not be loaded");
      return {
        id: "s1", date: "2026-01-05T15:00:00.000Z", maxCapacity: 500, classSchedule: { id: "c1", name: "Yoga" }, counts: totals,
        bookingPages: { confirmed: group("confirmed", pages.confirmedSkip), waitlist: group("waitlist", pages.waitlistSkip), other: group("other", pages.otherSkip) },
      };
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

/** The pager links on the page: name, visible text, and where they go. */
async function open(href = ROSTER) {
  const searchParams = Object.fromEntries(new URL(href, "https://gym.invalid").searchParams);
  const html = renderToStaticMarkup(await load(path.join(root, "features/platform/rosters/screens/RosterDetailPage.tsx")).default({ id: "s1", searchParams }));
  return [...html.matchAll(/<a ([^>]*)>(Previous|Next)<\/a>/g)].map(([, attributes, text]) => ({
    name: attributes.match(/aria-label="([^"]*)"/)?.[1] ?? text, text, href: attributes.match(/href="([^"]*)"/)![1].replaceAll("&amp;", "&"),
  }));
}
const go = (links: Awaited<ReturnType<typeof open>>, name: string) => {
  const found = links.filter((link) => link.name === name);
  assert.equal(found.length, 1, `one link named "${name}"`);
  return found[0].href;
};

test("with all three groups paged, no two links share a name", async () => {
  totals = { confirmed: 450, waitlist: 450, other: 450 };
  const links = await open(`${ROSTER}?cs=200&ws=200&os=200`);
  assert.deepEqual(links.map((link) => link.name), [
    "Previous page, confirmed bookings", "Next page, confirmed bookings", "Previous page, other bookings", "Next page, other bookings", "Previous page, waitlist", "Next page, waitlist",
  ]);
  for (const link of links) assert.ok(link.name.startsWith(link.text), "voice control still finds the visible word");
});

test("each named link moves its own group, keeps the others and the list filters, and can be undone", async () => {
  totals = { confirmed: 450, waitlist: 450, other: 450 };
  const start = `${ROSTER}?q=yoga&state=started&cs=200&ws=200&os=200`;
  for (const [label, key] of [["confirmed bookings", "cs"], ["other bookings", "os"], ["waitlist", "ws"]]) {
    const next = go(await open(start), `Next page, ${label}`);
    assert.equal(next, start.replace(`${key}=200`, `${key}=400`));
    assert.equal(go(await open(next), `Previous page, ${label}`), start);
  }
});

test("a failed read shows no pager, and a reload brings the named links back", async () => {
  totals = { confirmed: 250, waitlist: 0, other: 250 };
  failed = true;
  await assert.rejects(open(), /could not be loaded/);
  failed = false;
  assert.deepEqual((await open()).map((link) => link.name), ["Next page, confirmed bookings", "Next page, other bookings"]);
});

test("normal: groups that fit on one page have no pager", async () => {
  totals = { confirmed: SIZE, waitlist: 3, other: 1 };
  assert.deepEqual(await open(), []);
});
