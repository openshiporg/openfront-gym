// node --import tsx --test tests/schedule-selection.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const ts = createRequire(process.cwd() + '/package.json')('typescript');
function load(file: string, ports: Record<string, unknown>) {
  const result = ts.transpileModule(readFileSync('features/storefront/' + file, 'utf8'), {
    fileName: file, reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  assert.deepEqual(result.diagnostics, []);
  const out: any = {};
  Function('exports', 'require', result.outputText)(out, (name: string) => {
    assert.ok(Object.hasOwn(ports, name), name);
    return ports[name];
  });
  return out;
}
const discovery = load('lib/discovery.ts', {});
const days = discovery.calendarDays(new Date('2032-03-10T12:00:00Z'), 'America/Chicago');
const session = (i: number, spots: number) => ({
  id: 'id-' + i, name: 'Class ' + i, instructor: 'Coach', dateKey: days[i].key, dateLabel: days[i].full,
  date: days[i].key + 'T14:00:00Z', time: '9 AM', spots, capacity: 8, duration: 60,
});
const full = session(1, 0), open = session(9, 2);
const nodes = (n: any): any[] => Array.isArray(n) ? n.flatMap(nodes) : n?.props ? [n, ...nodes(n.props.children)] : [];
const jsx = (type: unknown, props: unknown) => ({type, props});
// Render the public schedule and inspect its selected date and visible rows only.
function schedule(query: string, scheduleData = [full, open]) {
  const links: string[] = [];
  const screen = load('modules/classes/components/weekly-schedule.tsx', {
    react: { useRef: (current: unknown) => ({current}), useState: (value: unknown) => [value, () => {}] },
    'react/jsx-runtime': {jsx, jsxs: jsx, Fragment: 'fragment'},
    'next/navigation': { useSearchParams: () => new URLSearchParams(query), useRouter: () => ({push: (url: string) => links.push(url)}) },
    'next/link': {}, 'lucide-react': {}, '@/features/storefront/lib/discovery': discovery,
    '@/features/storefront/lib/presentation': {difficultyLabel: () => ''},
    '@/features/storefront/modules/common/training': {}, '@/features/storefront/modules/common/controls': {},
    '@/features/storefront/modules/common/ui': {EmptyState:'empty'}, './class-booking-modal': {},
  });
  const all = nodes(screen.default({ days, scheduleData, timeZone: 'America/Chicago' }));
  const dates = all.filter(n => n.type === 'button' && 'aria-current' in n.props);
  const selected = dates.filter(n => n.props['aria-current'] === 'date');
  assert.equal(selected.length, 1);
  return { index: dates.indexOf(selected[0]), dates, links,
    names: all.filter(n => n.type === 'h3').map(n => n.props.children),
    columns: all.filter(n => n.props.className === 'sf-weekcol').map(n => n.props['aria-label']),
    empty: all.some(n => n.type === 'empty') };
}
test('spaces filter opens on the first matching day, not the first full class', () => {
  const view = schedule('availability=open');
  assert.equal(view.index, 9); assert.deepEqual(view.names, [open.name]); assert.equal(view.empty, false);
});
test('week view reveals matches in the second week', () => {
  const view = schedule('availability=open&view=week');
  assert.deepEqual(view.columns, days.slice(7).map((d: any) => d.full)); assert.equal(view.index, 9);
});
test('calendar order wins over incoming session order', () => {
  assert.equal(schedule('availability=open', [open, full, session(4, 1)]).index, 4);
});
test('an explicit full day stays selected with empty filtered results', () => {
  const view = schedule('availability=open&date=' + full.dateKey);
  assert.equal(view.index, 1); assert.equal(view.empty, true); assert.deepEqual(view.names, []);
});
test('explicit empty day is not silently replaced', () => {
  assert.equal(schedule('availability=open&date=' + days[3].key).index, 3);
});
test('no filter retains first session day and full classes', () => {
  const view = schedule('');assert.equal(view.index, 1); assert.deepEqual(view.names, [full.name]);
});
test('no matches preserves the existing fallback without showing full rows', () => {
  const view = schedule('availability=open', [full]);assert.equal(view.index, 1);assert.deepEqual(view.names, []);
});
test('empty calendar retains first day', () => {
  assert.equal(schedule('availability=open', []).index, 0);
});
test('choosing another day preserves the filter and view', () => {
  const view = schedule('availability=open&view=week');view.dates[3].props.onClick();
  assert.deepEqual(view.links, ['/schedule?availability=open&view=week&date=' + days[3].key]);
});
