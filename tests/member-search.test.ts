// Front desk member search: the plan filter always shows the plan that is applied.
// The real page; the signed-in user and GraphQL are in memory. No database or network.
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
  return (relative: string) => load(path.join(root, relative)).default;
}

const user = async () => ({ id: "me", role: { canAccessDashboard: true, canSeeOtherPeople: true } });
const ports = {
  "next/link": { __esModule: true, default: ({ href, children }: any) => React.createElement("a", { href }, children) },
  "next/cache": { revalidatePath() {} },
  "@/features/platform/lib/current-user": { requirePeopleManager: user },
  "@/features/dashboard/components/PageContainer": { PageContainer: ({ children }: any) => React.createElement("main", null, children) },
};
/** The first element in the page's own tree that matches, with its React key. */
function find(node: any, match: (props: any) => boolean): any {
  if (Array.isArray(node)) { for (const child of node) { const hit = find(child, match); if (hit) return hit; } return null; }
  if (!React.isValidElement(node)) return null;
  const props = node.props as any;
  return match(props) ? node : find(props.children, match);
}

async function directory(search: Record<string, string>, loads = true) {
  const page = await loader({ ...ports, "@/features/platform/lib/gym-graphql": { gymGraphqlVerifiedMutation: assert.fail, gymGraphql: async (query: string) => !loads ? { success: false, error: "offline" } : { success: true, data: /MemberDirectoryCount/.test(query) ? { membersCount: 0, membershipTiers: [{ id: "gold", name: "Gold" }, { id: "basic", name: "Basic" }], gymSettingsItems: [] } : { members: [] } } } })("features/platform/members/screens/MemberListPage.tsx")({ searchParams: Promise.resolve(search) });
  const select = renderToStaticMarkup(page).match(/<select[^>]*name="tier"[\s\S]*?<\/select>/)![0];
  return { key: find(page, (props) => props.name === "tier").key, applied: select.match(/<option value="([^"]*)" selected="">([^<]*)/)?.slice(1), options: select.match(/<option/g)!.length };
}

test("the plan filter remounts when the applied plan changes, as after Reset or Back, and not for a new search", async () => {
  // React does not update the selected option when only defaultValue changes, and Next keeps the page mounted across search parameters.
  const [all, gold, basic, search] = [await directory({}), await directory({ tier: "gold" }), await directory({ tier: "basic" }), await directory({ tier: "gold", q: "ann" })];
  assert.equal(new Set([all.key, gold.key, basic.key]).size, 3);
  assert.equal(search.key, gold.key);
  assert.equal((await directory({ tier: "all" })).key, all.key);
  assert.deepEqual([all.applied, gold.applied, gold.options], [["all", "All plans"], ["gold", "Gold"], 3]);
});

test("when the directory cannot load, the applied plan stays selected, so Apply cannot drop it", async () => {
  const failed = await directory({ tier: "gold" }, false);
  assert.deepEqual(failed.applied, ["gold", "Selected plan"]);
  assert.deepEqual((await directory({}, false)).applied, ["all", "All plans"]);
});
