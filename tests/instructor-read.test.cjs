// node --test tests/instructor-read.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const missing = new Error('not found');
const instructor = { id: 'i1', name: 'Lee', specialties: [], certifications: [], bio: 'Coach' };
const props = { params: Promise.resolve({ id: instructor.id }) };
function load(fileName, modules) {
  const { outputText, diagnostics } = ts.transpileModule(require('node:fs').readFileSync(fileName, 'utf8'), {
    fileName, reportDiagnostics: true,
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  assert.deepEqual(diagnostics.map(d => d.code), []);
  const out = {};
  Function('exports', 'require', outputText)(out, key => modules[key] || {});
  return out;
}
function screen(response) {
  const data = load('features/storefront/lib/data/instructors.ts', {
    'graphql-request': { gql: String.raw },
    '@/features/storefront/lib/config': { gymClient: { request: async (_, variables) => {
      if (response instanceof Error) throw response;
      return response;
    } } },
    '@/features/storefront/lib/media': { coachPhoto: () => null },
  });
  return load('features/storefront/screens/InstructorDetailPage.tsx', {
    'react/jsx-runtime': require('react/jsx-runtime'), 'next/link': { default: 'a' },
    'next/navigation': { notFound() { throw missing; } },
    '@/features/storefront/lib/data/instructors': data,
    '@/features/storefront/lib/data/classes': { getUpcomingClassOccurrences: async () => [] },
    '@/features/storefront/lib/data/gym-settings': { getStorefrontConfig: async () => null },
    '@/features/storefront/lib/presentation': { documentText: value => value, initials: () => '', firstName: () => 'Lee' },
    '@/features/storefront/modules/common/page-head': { Crumb: 'crumb' },
    '@/lib/time-zone-label': { timesInLabel: () => '' },
  });
}
for (const [name, response] of [
  ['rejected read', new Error('internal diagnostic')], ['absent field', {}],
  ['wrong instructor', { publicGymInstructor: { ...instructor, id: 'i2' } }],
  ['invalid list', { publicGymInstructor: { ...instructor, certifications: 'invalid' } }],
]) {
  test(`${name} is unavailable in metadata and the public profile`, async () => {
    const page = screen(response);
    assert.match((await page.generateMetadata(props)).title, /unavailable/i);
    const body = JSON.stringify(await page.InstructorDetailPage(props));
    assert.match(body, /unavailable/i);
    assert.ok(body.includes('/instructors/i1'));
    assert.doesNotMatch(body, /internal diagnostic|Lee|Sessions with/);
  });
}
test('confirmed null retains 404', async () => {
  const page = screen({ publicGymInstructor: null });
  assert.equal((await page.generateMetadata(props)).title, 'Coach not found');
  await assert.rejects(page.InstructorDetailPage(props), err => err === missing);
});
test('valid profile still renders with its metadata and original breadcrumb', async () => {
  const page = screen({ publicGymInstructor: instructor });
  assert.deepEqual(await page.generateMetadata(props), { title: 'Lee', description: 'Coach' });
  const body = JSON.stringify(await page.InstructorDetailPage(props));
  assert.match(body, /Lee/);
  assert.ok(body.includes('/instructors'));
});
