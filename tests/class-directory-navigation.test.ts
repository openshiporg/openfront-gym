import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import * as jsx from 'react/jsx-runtime'

function load(file: string, imports: Record<string, unknown>) {
  const fileName = `features/storefront/${file}.tsx`
  const { outputText, diagnostics } = ts.transpileModule(readFileSync(fileName, 'utf8'), {
    fileName, reportDiagnostics: true,
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  })
  assert.equal(diagnostics?.length, 0)
  const out: Record<string, Function> = {}
  Function('exports', 'require', outputText)(out, (name: string) => {
    assert.ok(Object.hasOwn(imports, name), name)
    return imports[name]
  })
  return out
}
const filters = load('modules/classes/components/class-filters', {
  'react/jsx-runtime': jsx, 'next/link': { default: 'a' },
})
const { ClassesPage } = load('screens/ClassesPage', {
  'react/jsx-runtime': jsx, 'lucide-react': { Search: 'icon' },
  '@/features/storefront/modules/common/page-head': { PageHead: 'heading' },
  '@/features/storefront/modules/classes/components/class-filters': filters,
  '@/features/storefront/modules/classes/components/class-grid': { default: 'grid' },
})

// Inspect actual filter links, GET controls and grid inputs without a data request.
async function directory(params: Record<string, string | string[]>) {
  const nodes: any[] = []
  function walk(node: any) {
    if (Array.isArray(node)) return node.forEach(walk)
    if (!node?.props) return
    if (node.type === filters.default) return walk(node.type(node.props))
    nodes.push(node)
    walk(node.props.children)
  }
  walk(await ClassesPage({ searchParams: Promise.resolve(params) }))
  const inputs = nodes.filter(n => n.type === 'input')
  return {
    grid: nodes.find(n => n.type === 'grid').props,
    input: (name: string) => inputs.find(n => n.props.name === name),
    link: (label: string) => nodes.find(n => n.type === 'a' && n.props.children === label).props,
  }
}

test('ambiguous filters never reach the string-only class lookup or leak into links', async () => {
  const page = await directory({ difficulty: ['beginner', 'advanced'], duration: ['30', '60'], after: ['x', 'y'] })
  assert.equal(page.grid.difficulty, 'all')
  assert.equal(page.grid.duration, 'all')
  assert.equal(page.grid.after, undefined)
  assert.equal(page.input('difficulty').props.value, 'all')
  assert.equal(page.input('duration').props.value, 'all')
  assert.equal(page.link('All')['aria-current'], 'page')
  assert.equal(page.link('Any length')['aria-current'], 'page')
  assert.equal(page.link('45 min').href, '/classes?duration=45')
})

test('repeated search text ignored by the grid is not resurrected on a filter change', async () => {
  const page = await directory({ q: ['barre', 'yoga'], difficulty: 'advanced' })
  assert.equal(page.grid.q, undefined)
  assert.equal(page.link('Clear').href, '/classes')
  assert.equal(page.link('30 min').href, '/classes?difficulty=advanced&duration=30')
  assert.equal(page.input('q').props.defaultValue ?? '', '')
})

test('changing the committed search resets the uncontrolled input, not on pagination alone', async () => {
  const page = await directory({ q: 'Core & Flow', duration: '60', after: 'next' })
  assert.equal(page.grid.after, 'next')
  assert.equal(page.link('Beginner').href, '/classes?q=Core+%26+Flow&difficulty=beginner&duration=60')
  assert.equal(page.input('q').key, (await directory({ q: 'Core & Flow', duration: '60' })).input('q').key)
  assert.notEqual(page.input('q').key, (await directory({})).input('q').key)
})
