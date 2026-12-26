import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";

const page = readFileSync(resolve(__dirname, "../features/platform/rosters/screens/RosterListPage.tsx"), "utf8");

test("roster Order remounts with the applied sort after Clear or history navigation", () => {
  // React does not update the selected option when only defaultValue changes.
  const order = page.match(/<NativeSelect\b[^>]*\bname="sort"[^>]*>/)?.[0];
  assert.ok(order);
  assert.match(order, /\bdefaultValue=\{sort\}/);
  assert.match(order, /\bkey=\{sort\}/);
});

test("sorting does not remount the roster search and date fields", () => {
  const form = page.match(/<form\b[^>]*>[\s\S]*?<\/form>/)?.[0];
  assert.ok(form);
  assert.doesNotMatch(form, /<(?:form|SearchField|FieldInput)\b[^>]*\bkey=/);
});
