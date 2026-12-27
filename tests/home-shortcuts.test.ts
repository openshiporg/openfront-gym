// Home "Go to" shortcuts and the sidebar links follow the guards those pages already enforce.
// The real Home page, navigation, sidebar rules and page guards. The signed-in user and GraphQL are in memory. No database or network.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const root = path.resolve(__dirname, "..");
type Role = Record<string, boolean>;

function loader(ports: Record<string, unknown>, stub = false) {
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
      if (stub) return new Proxy({}, { get: (_, name) => (name === "__esModule" ? true : () => null) });
      const base = id.startsWith("@/") ? path.join(root, id.slice(2)) : id.startsWith(".") ? path.resolve(path.dirname(file), id) : null;
      const found = base && [`${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")].find(existsSync);
      return found ? load(found) : require(id);
    });
    return exports;
  };
  return (relative: string) => load(path.join(root, relative));
}

const link = { __esModule: true, default: ({ href, children }: any) => React.createElement("a", { href }, children) };
async function home(role: Role | null, answer: (query: string) => unknown = () => ({ success: false, error: "offline" })) {
  const { HomePage } = loader({
    "next/link": link,
    "@/features/platform/lib/current-user": { requireDashboardUser: async () => ({ id: "me", name: "Sam Lee", role }) },
    "@/features/platform/lib/gym-graphql": { gymGraphql: async (query: string) => answer(query) },
    "../../components/PageContainer": { PageContainer: ({ header, children }: any) => React.createElement("main", null, header, children) },
  })("features/dashboard/screens/HomePage/index.tsx");
  const html = renderToStaticMarkup(await HomePage());
  const panel = html.slice(html.indexOf(">Go to<"));
  return { html, shortcuts: [...panel.matchAll(/<a href="\/dashboard\/(?:platform\/)?([\w-]+)"/g)].map((match) => match[1]) };
}

/** Whether the page's own guard admits the role: the real page runs until its guard decides. */
async function admits(page: string, role: Role) {
  let allowed: boolean | undefined;
  const stop = new Error("guard reached");
  const screen = loader({
    "@/features/platform/lib/current-user": { requireDashboardRole: async (accepts: (role: Role) => boolean) => { allowed = accepts(role); throw stop; } },
  }, true)(page).default;
  await assert.rejects(screen({ searchParams: Promise.resolve({}) }), stop);
  return allowed;
}
const RETAIL = "features/platform/retail/screens/RetailPage.tsx";
const ROSTERS = "features/platform/rosters/screens/RosterListPage.tsx";
const IMPORTS = "features/platform/imports/screens/ImportsPage.tsx";

/** The sidebar's platform links, with Messages hidden or shown by the app's own list rule. */
function sidebar(role: Role | null) {
  const load = loader({});
  const { staffCanUseList } = load("features/keystone/security/list-ui-access.ts");
  const lists = [{ path: "contact-messages", isHidden: !staffCanUseList("ContactMessage", role) }];
  const items = load("features/platform/lib/navigation.ts").getPlatformNavItemsWithBasePath("/dashboard");
  return load("features/dashboard/lib/sidebarAccess.ts").visiblePlatformItems(items, lists, { role }).map((item: any) => item.href.split("/").pop()) as string[];
}

test("a retail-only role can reach Retail from Home", async () => {
  const { shortcuts } = await home({ canAccessDashboard: true, canManageRetail: true });
  assert.ok(shortcuts.includes("retail"));
  assert.ok(!shortcuts.includes("rosters"));
});

test("a coach can reach Rosters from Home, even when today's classes cannot be loaded", async () => {
  const { html, shortcuts } = await home({ canAccessDashboard: true, isInstructor: true });
  assert.deepEqual(shortcuts, ["scheduling", "rosters", "training"]);
  assert.match(html, /classes could not be loaded/);
});

test("for every mix of capabilities, both shortcuts appear exactly when the page's guard admits the role", async () => {
  const capabilities = ["canManageAllRecords", "isInstructor", "canManageRetail", "canManageCheckIns", "canManagePeople", "canViewReports", "canManageCommunications"];
  for (let mix = 0; mix < 2 ** capabilities.length; mix++) {
    const role = Object.fromEntries([["canAccessDashboard", true], ...capabilities.map((name, bit) => [name, Boolean(mix & (1 << bit))])]) as Role;
    const { shortcuts } = await home(role);
    const held = capabilities.filter((name) => role[name]).join(" ") || "none";
    assert.equal(shortcuts.includes("retail"), await admits(RETAIL, role), `Retail: ${held}`);
    assert.equal(shortcuts.includes("rosters"), await admits(ROSTERS, role), `Rosters: ${held}`);
    assert.equal(new Set(shortcuts).size, shortcuts.length, held);
  }
});

test("a coach with other capabilities also gets the pages those open, and no others", async () => {
  const coach = async (...held: string[]) => (await home({ isInstructor: true, ...Object.fromEntries(held.map((name) => [name, true])) })).shortcuts;
  assert.deepEqual(await coach("canManagePeople"), ["scheduling", "members", "rosters", "imports", "training"]);
  assert.deepEqual(await coach("canViewReports"), ["scheduling", "reports", "rosters", "training"]);
  assert.deepEqual(await coach("canManageSettings"), ["scheduling", "store-settings", "rosters", "training"]);
  assert.deepEqual(await coach("canManageCommunications"), ["scheduling", "rosters", "contact-messages", "training"]);
  assert.deepEqual(await coach("canManageCheckIns", "canManageRetail"), ["scheduling", "check-in", "rosters", "retail", "training"]);
});

test("Contact imports shows only to roles its page admits, which full access alone is not", async () => {
  assert.ok(!(await home({ canManageAllRecords: true })).shortcuts.includes("imports"));
  assert.ok((await home({ canManagePeople: true })).shortcuts.includes("imports"));
});

test("the sidebar offers Contact imports exactly when its page admits the role, and loses no other link", async () => {
  const capabilities = ["canManageAllRecords", "canManagePeople", "isInstructor", "canManageRoles", "canManageSettings"];
  for (let mix = 0; mix < 2 ** capabilities.length; mix++) {
    const role = Object.fromEntries([["canAccessDashboard", true], ...capabilities.map((name, bit) => [name, Boolean(mix & (1 << bit))])]) as Role;
    const held = capabilities.filter((name) => role[name]).join(" ") || "none";
    assert.equal(sidebar(role).includes("imports"), await admits(IMPORTS, role), held);
    assert.deepEqual(sidebar(role).filter((slug) => slug !== "account"), (await home(role)).shortcuts, `sidebar and Home: ${held}`);
  }
  assert.ok(sidebar(null).includes("imports"), "an unknown user is left to the page guard");
});

test("managing roles alone does not offer Messages, which the server would return empty", async () => {
  for (const links of [(await home({ canManageRoles: true })).shortcuts, sidebar({ canManageRoles: true })]) assert.ok(!links.includes("contact-messages"));
  const both = { canManageRoles: true, canManageCommunications: true };
  for (const links of [(await home(both)).shortcuts, sidebar(both)]) assert.ok(links.includes("contact-messages"));
});

test("desk staff and owners keep the shortcuts they had", async () => {
  assert.deepEqual((await home({ canManageCheckIns: true })).shortcuts, ["check-in", "training"]);
  assert.deepEqual((await home({ canManageAllRecords: true, canManagePeople: true })).shortcuts, [
    "billing", "scheduling", "check-in", "store-settings", "reports", "locations", "members", "membership-plans", "instructors", "class-catalog", "rosters",
    "operations", "contact-messages", "retail", "imports", "training",
  ]);
  const none = (await home(null)).shortcuts;
  assert.ok(!none.includes("retail"));
});
