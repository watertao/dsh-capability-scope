// Unit tests for the browser half's grouping, run in Node with stand-ins for
// the module table.
//
// `lib/client.js` registers itself through `window.__ModuleLoader__.load`. Its
// factory only needs React and the primitives at render time, so both are
// replaced by tiny stand-ins: `createElement` builds a plain tree, `useState`
// answers from a per-call list, and each primitive is a string tag. The tests
// then call `Panel` once and read the tree it returns, which exercises the
// render paths the pure grouping rules alone do not.
//
// Run: node test/client.mjs

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const source = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
let registered
// Run in this realm (not a vm context) so the arrays the module builds compare
// equal under deepStrictEqual; the only global it touches at load is `window`.
const previousWindow = globalThis.window
globalThis.window = { __ModuleLoader__: { load: (registration) => { registered = registration } } }
try {
  vm.runInThisContext(source, { filename: 'lib/client.js' })
} finally {
  if (previousWindow === undefined) delete globalThis.window
  else globalThis.window = previousWindow
}
assert.ok(registered, 'the browser half registers itself with the module loader')

// ── stand-ins ───────────────────────────────────────────────────────────────

/** Enough of React for one synchronous call of a component. `states` seeds the useState calls in order. */
function makeReact(states = []) {
  let index = 0
  return {
    Fragment: Symbol('Fragment'),
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat(Infinity) }),
    useState: (initial) => {
      const at = index++
      const value = at < states.length && states[at] !== undefined ? states[at] : typeof initial === 'function' ? initial() : initial
      return [value, () => {}]
    },
    useEffect: () => {},
    useCallback: (fn) => fn,
    useRef: () => ({ current: null }),
  }
}

const PRIMITIVES = [
  'Button', 'Checkbox', 'IconChevronDownOutlineRegular', 'IconChevronLeftOutlineRegular', 'IconChevronRightOutlineRegular',
  'IconSearchOutlineRegular', 'Input', 'StateDot', 'Switch', 'Tag', 'Tooltip',
]
const primitives = Object.fromEntries(PRIMITIVES.map((name) => [name, name]))
primitives.useDismissOnOutsidePointer = () => {}

/** Build the module with a fresh React stand-in so hook indexes start at zero. */
const build = (states) => registered.factory((specifier) => {
  if (specifier === 'react') return makeReact(states)
  if (specifier === 'react-dom') return { createPortal: (child) => child }
  if (specifier === '@deepseek-ai/dsh-client-ui-primitives') return primitives
  throw new Error(`unexpected module ${specifier}`)
})

const module_ = build()
assert.equal(typeof module_.apply, 'function')
assert.deepEqual(module_.inject, ['slots', 'locale'])
const { groupRows, partition, SOURCE_RANK, ORIGIN_RANK, Panel } = module_._internals

// ── tree readers ────────────────────────────────────────────────────────────

// A function component is expanded by calling it (rows and headers use no
// hooks; Panel itself is run by renderPanel with the hook stand-in).
const isComponent = (node) => node !== null && node !== undefined && typeof node === 'object' && !Array.isArray(node) && typeof node.type === 'function'
const childrenOf = (node) => isComponent(node) ? [node.type(node.props)] : node.children ?? []

const nodes = (node, predicate, out = []) => {
  if (node === null || node === undefined || typeof node !== 'object') return out
  if (Array.isArray(node)) { for (const child of node) nodes(child, predicate, out); return out }
  if (!isComponent(node) && predicate(node)) out.push(node)
  for (const child of childrenOf(node)) nodes(child, predicate, out)
  return out
}
const text = (node) => node === null || node === undefined ? ''
  : typeof node !== 'object' ? String(node)
    : Array.isArray(node) ? node.map(text).join('')
      : text(childrenOf(node))
const hasClass = (node, name) => typeof node.type === 'string' && String(node.props.className ?? '').split(' ').includes(name)
const byClass = (root, name) => nodes(root, (node) => hasClass(node, name))

/** Call Panel once with a view and collect the bodies `apply` would post. */
const renderPanel = (view, kind, { states = [], locked = view.locked === true } = {}) => {
  const posts = []
  const tree = build(states)._internals.Panel({
    view, kind, busy: false, error: null, panelRef: { current: null }, style: {},
    t: (key, vars) => key + (vars === undefined ? '' : ':' + JSON.stringify(vars)),
    apply: (body) => { posts.push(body) },
    locked,
  })
  return { tree, posts }
}

const server = (serverName, origin, { enabled = true, on = true } = {}) => ({
  serverName, origin, enabled, on, state: 'connected', filterSource: null, tools: [{ name: serverName + '_tool', short: 'tool', description: '', kept: true }],
})
const skill = (name, source, on = true) => ({ name, source, on, description: '', path: '' })
const view = (mcpServers, skills, extra = {}) => ({
  live: true, group: true, locked: false, ...extra,
  mcp: { servers: mcpServers, counts: { on: mcpServers.filter((row) => row.on && row.enabled).length, total: mcpServers.filter((row) => row.enabled).length } },
  skills: { available: true, items: skills, counts: { on: skills.filter((row) => row.on).length, total: skills.length } },
})
const headerLabels = (tree) => byClass(tree, 'dcs-gh').map((header) => text(nodes(header, (node) => node.type === 'Tag')[0]))
const headerCheckbox = (tree, label) => nodes(byClass(tree, 'dcs-gh').find((header) => text(nodes(header, (node) => node.type === 'Tag')[0]) === label), (node) => node.type === 'Checkbox')[0]

// ── cases ───────────────────────────────────────────────────────────────────

const cases = []
const test = (title, fn) => cases.push([title, fn])
const keys = (groups) => groups.map((group) => group.key)

test('groupRows: known keys come in rank order, each with its rows in incoming order', () => {
  const rows = [
    { name: 'dsh-doc', source: 'user-dsh' },
    { name: 'pdf', source: 'custom' },
    { name: 'release-checklist', source: 'project-dsh' },
    { name: 'dsh-table', source: 'user-dsh' },
    { name: 'skill-creator', source: 'bundled' },
  ]
  const groups = groupRows(rows, (row) => row.source, SOURCE_RANK)
  assert.deepEqual(keys(groups), ['project-dsh', 'custom', 'user-dsh', 'bundled'])
  assert.deepEqual(groups[2].items.map((row) => row.name), ['dsh-doc', 'dsh-table'])
  assert.equal(groups[2].total, 2)
})

test('groupRows: only keys with rows appear, so no group is ever empty', () => {
  const groups = groupRows([{ origin: 'preset' }], (row) => row.origin, ORIGIN_RANK)
  assert.deepEqual(keys(groups), ['preset'])
  assert.deepEqual(groupRows([], (row) => row.origin, ORIGIN_RANK), [])
})

test('groupRows: a key outside the rank follows the known ones, alphabetically, null last', () => {
  const rows = [
    { name: 'x', source: 'zeta' },
    { name: 'y', source: null },
    { name: 'w', source: 'alpha' },
    { name: 'v', source: 'bundled' },
    { name: 'u', source: 'user-dsh' },
  ]
  assert.deepEqual(keys(groupRows(rows, (row) => row.source, SOURCE_RANK)), ['user-dsh', 'bundled', 'alpha', 'zeta', null])
})

test('partition: fewer than two groups is a flat list', () => {
  const rows = [{ source: 'user-dsh' }, { source: 'user-dsh' }]
  assert.deepEqual(partition(rows, (row) => row.source, SOURCE_RANK), { grouped: false, groups: [] })
  assert.deepEqual(partition([], (row) => row.source, SOURCE_RANK), { grouped: false, groups: [] })
})

test('partition: two or more groups is grouped', () => {
  const rows = [{ origin: 'profile' }, { origin: 'preset' }, { origin: 'inferred' }]
  const { grouped, groups } = partition(rows, (row) => row.origin, ORIGIN_RANK)
  assert.equal(grouped, true)
  assert.deepEqual(keys(groups), ['profile', 'preset', 'inferred'])
  assert.deepEqual(groups.map((group) => group.total), [1, 1, 1])
})

test('ranks: the skill registry precedence and the MCP origins as the Tag shows them', () => {
  assert.deepEqual(SOURCE_RANK.slice(0, 6), ['project-dsh', 'project-agents', 'custom', 'user-dsh', 'user-agents', 'bundled'])
  assert.deepEqual(ORIGIN_RANK, ['profile', 'preset', 'inferred'])
})

test('panel: MCP rows group by origin in order, pills move to the headers, rows indent', () => {
  const servers = [server('tdoc', 'profile'), server('dsh-docs', 'preset'), server('memory', 'inferred'), server('github', 'profile')]
  const { tree } = renderPanel(view(servers, []), 'mcp')
  assert.deepEqual(headerLabels(tree), ['originProfile', 'originPreset', 'originInferred'])
  const rows = byClass(tree, 'dcs-row')
  assert.equal(rows.length, 4)
  assert.ok(rows.every((row) => hasClass(row, 'dcs-row-grouped')), 'every grouped row is indented')
  assert.equal(nodes(tree, (node) => node.type === 'Tag').length, 3, 'only the three header Tags remain')
  assert.deepEqual(byClass(tree, 'dcs-gh-count').map(text), ['2/2', '1/1', '1/1'])
  // Inside a group the servers keep the order the host sent (it sorts by name).
  const groups = byClass(tree, 'dcs-group')
  assert.deepEqual(groups.map((group) => byClass(group, 'dcs-name').map(text)), [['tdoc', 'github'], ['dsh-docs'], ['memory']])
})

test('panel: a single group is a flat list with the capsule on each row', () => {
  const skills = [skill('b', 'user-dsh'), skill('a', 'user-dsh'), skill('c', 'user-dsh')]
  const { tree } = renderPanel(view([], skills), 'skills')
  assert.equal(byClass(tree, 'dcs-gh').length, 0)
  const rows = byClass(tree, 'dcs-row')
  assert.equal(rows.length, 3)
  assert.ok(rows.every((row) => !hasClass(row, 'dcs-row-grouped')))
  assert.deepEqual(rows.map((row) => text(nodes(row, (node) => node.type === 'Tag')[0])), ['user-dsh', 'user-dsh', 'user-dsh'])
})

test('panel: `group: false` restores the flat list', () => {
  const servers = [server('tdoc', 'profile'), server('dsh-docs', 'preset')]
  const { tree } = renderPanel(view(servers, [], { group: false }), 'mcp')
  assert.equal(byClass(tree, 'dcs-gh').length, 0)
  assert.equal(nodes(tree, (node) => node.type === 'Tag').length, 2)
})

test('panel: a search query flattens the list and brings the capsule back', () => {
  // 14 skills so the filter box exists (LIST_FILTER_AT is 13); the second useState is the query.
  const skills = Array.from({ length: 14 }, (_, at) => skill('doc-' + at, at % 2 ? 'user-dsh' : 'bundled'))
  const { tree } = renderPanel(view([], skills), 'skills', { states: [null, 'doc-3'] })
  assert.equal(byClass(tree, 'dcs-gh').length, 0, 'no headers while searching')
  assert.deepEqual(byClass(tree, 'dcs-name').map(text), ['doc-3'])
  assert.equal(nodes(tree, (node) => node.type === 'Tag').length, 1)
})

test('panel: a skill with no source lands in the unlisted group, last', () => {
  const skills = [skill('pdf', 'custom'), skill('mystery', null)]
  const { tree } = renderPanel(view([], skills), 'skills')
  assert.deepEqual(headerLabels(tree), ['custom', 'originInferred'])
})

test('panel: the group box is tri-state over the rows it can reach, and posts one off list', () => {
  const servers = [
    server('a', 'profile'), server('b', 'profile', { on: false }), server('c', 'profile', { enabled: false, on: false }),
    server('p', 'preset'),
  ]
  const { tree, posts } = renderPanel(view(servers, []), 'mcp')
  // profile: a on, b off, c disabled → mixed over the two switchable rows; the count still says 1/3.
  const profile = headerCheckbox(tree, 'originProfile')
  assert.deepEqual([profile.props.checked, profile.props.indeterminate], [false, true])
  assert.equal(text(byClass(tree, 'dcs-gh-count')[0]), '1/3')
  profile.props.onChange(true)
  assert.deepEqual(posts, [{ mcpOff: ['c'] }], 'a and b turn on; the disabled row keeps its name in the list')
  profile.props.onChange(false)
  assert.deepEqual(posts[1], { mcpOff: ['a', 'b', 'c'] }, 'the disabled row is never added by the box')
})

test('panel: skills group box posts the skills off list', () => {
  const skills = [skill('a', 'custom', false), skill('b', 'custom'), skill('u', 'user-dsh')]
  const { tree, posts } = renderPanel(view([], skills), 'skills')
  const custom = headerCheckbox(tree, 'custom')
  assert.deepEqual([custom.props.checked, custom.props.indeterminate], [false, true])
  custom.props.onChange(true)
  assert.deepEqual(posts, [{ skillsOff: [] }])
})

test('panel: locked disables every group box', () => {
  const servers = [server('a', 'profile'), server('p', 'preset')]
  const { tree } = renderPanel(view(servers, [], { locked: true }), 'mcp')
  for (const box of nodes(tree, (node) => node.type === 'Checkbox')) assert.equal(box.props.disabled, true)
})

test('panel: a group whose rows are all disabled has a disabled box', () => {
  const servers = [server('a', 'profile', { enabled: false, on: false }), server('p', 'preset')]
  const { tree } = renderPanel(view(servers, []), 'mcp')
  assert.equal(headerCheckbox(tree, 'originProfile').props.disabled, true)
  assert.equal(headerCheckbox(tree, 'originPreset').props.disabled, false)
})

test('panel: a collapsed group renders its header but no rows', () => {
  const skills = [skill('a', 'custom'), skill('u', 'user-dsh')]
  // The third useState is the collapsed map (the first two: drilled, query).
  const { tree } = renderPanel(view([], skills), 'skills', { states: [null, '', { custom: true }] })
  const groups = byClass(tree, 'dcs-group')
  assert.deepEqual(groups.map((group) => byClass(group, 'dcs-row').length), [0, 1])
  assert.equal(byClass(tree, 'dcs-gh-btn')[0].props['aria-expanded'], false)
  assert.equal(byClass(tree, 'dcs-gh-btn')[1].props['aria-expanded'], true)
})

test('panel: empty and no-match states are unchanged', () => {
  const empty = renderPanel(view([], []), 'mcp').tree
  assert.ok(text(empty).includes('noServers'))
  assert.equal(byClass(empty, 'dcs-gh').length, 0)
  const { tree } = renderPanel(view([], Array.from({ length: 14 }, (_, at) => skill('s' + at, 'user-dsh'))), 'skills', { states: [null, 'zzz'] })
  assert.ok(text(tree).includes('noMatches'))
  assert.equal(byClass(tree, 'dcs-row').length, 0)
})

let failed = 0
for (const [title, fn] of cases) {
  try {
    fn()
    console.log(`ok   ${title}`)
  } catch (error) {
    failed++
    console.log(`FAIL ${title}\n${error.stack}`)
  }
}
console.log(`\n${cases.length - failed}/${cases.length} passed`)
process.exit(failed === 0 ? 0 : 1)
