// From repo root: node --test tests/schedule-message.test.cjs
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')
const read = file => fs.readFileSync('features/storefront/' + file, 'utf8')
const compile = source => ts.transpile(source, { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 })

// Exercise the redirect and schedule message boundaries, with no external requests.
const messages = {}
if (fs.existsSync('features/storefront/lib/drop-in-errors.ts')) {
  vm.runInNewContext(compile(read('lib/drop-in-errors.ts')), { exports: messages })
}
const action = compile(read('lib/actions/drop-in.ts'))
async function redirectMessage(error) {
  const exports = {}
  const modules = {
    '../drop-in-errors': messages, 'graphql-request': { gql: () => '' },
    'next/navigation': { redirect(url) { throw new URL(url, 'https://example.invalid') } },
    '@/features/storefront/lib/data/cookies': { getAuthHeaders: async () => ({ fixture: true }) },
    '@/features/storefront/lib/config': { gymClient: { request: async () => { throw error } } },
  }
  vm.runInNewContext(action, { Error, exports, require(name) { assert.ok(Object.hasOwn(modules, name)); return modules[name] } })
  const form = new FormData()
  form.set('classInstanceId', 'class-1')
  const url = await exports.redirectToDropInCheckout(form).catch(value => value)
  assert.equal(url.pathname, '/schedule')
  assert.equal(url.searchParams.get('book'), 'class-1')
  return url.searchParams.get('dropInError')
}
const screen = read('screens/SchedulePage.tsx')
const param = screen.split('\n').find(line => line.startsWith('const param ='))
const field = screen.split('\n').find(line => line.trim().startsWith('dropInError:'))
assert.ok(param && field)
function displayed(dropInError) {
  return vm.runInNewContext(compile(param + '\n({' + field + '}).dropInError'), {
    searchParams: { dropInError }, dropInMessage: messages.dropInMessage,
  })
}
const failure = message => ({ response: { errors: [{ message }] } })
const safe = 'This class has already started'
const fallback = 'We couldn’t confirm checkout. Check your bookings or contact the club before paying again.'
test('transport detail stays out of the redirect URL', async () => {
  assert.equal(await redirectMessage(new Error('internal fixture diagnostic')), fallback)
})
test('unrecognized detail appended to a known message is not echoed', async () => {
  assert.equal(await redirectMessage(failure(safe + ': internal fixture diagnostic')), fallback)
})
test('direct query text cannot supply arbitrary schedule banner copy', () => {
  assert.equal(displayed('arbitrary fixture text'), fallback)
})
test('a known refusal survives both boundaries', async () => {
  assert.equal(displayed(await redirectMessage(failure(safe))), safe)
})
test('absent and multi-valued parameters still show no message', () => {
  assert.equal(displayed(undefined), null)
  assert.equal(displayed(['one', 'two']), null)
})
