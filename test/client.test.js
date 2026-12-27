import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const clientSource = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')
const zhLocale = JSON.parse(fs.readFileSync(path.join(here, '..', 'locale', 'zh.json'), 'utf8'))
const enLocale = JSON.parse(fs.readFileSync(path.join(here, '..', 'locale', 'en.json'), 'utf8'))

/* ------------------------------------------------------------------ */
/* Synthetic host: native dynamic client bundle has no DOM, only the   */
/* tiny surface used by Modal and the style injection.                 */
/* ------------------------------------------------------------------ */
function createFakeDocument() {
  const head = {
    children: [],
    appendChild(el) { el.parentNode = this; this.children.push(el); return el },
    removeChild(el) { const i = this.children.indexOf(el); if (i >= 0) this.children.splice(i, 1); el.parentNode = null; return el },
  }
  const listeners = new Map()
  return {
    activeElement: null,
    head,
    createElement(tag) { return { tagName: tag.toUpperCase(), id: '', textContent: '', parentNode: null, style: {} } },
    getElementById(id) { return head.children.find((el) => el.id === id) || null },
    addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn) },
    removeEventListener(type, fn) { const l = listeners.get(type) || []; const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1) },
    dispatchKey(key, opts = {}) {
      const event = { key, shiftKey: !!opts.shiftKey, bubbles: true, prevented: false, stopped: false, preventDefault() { this.prevented = true }, stopPropagation() { this.stopped = true } }
      for (const fn of [...(listeners.get('keydown') || [])]) fn(event)
      return event
    },
    listenerCount(type) { return (listeners.get(type) || []).length },
  }
}

function loadClient(options = {}) {
  if (!options.React) options.React = { createElement() {} }
  let definition = null
  const window = { location: options.location, __ModuleLoader__: { load(def) { definition = def } } }
  const document = options.document || createFakeDocument()
  new Function('window', 'document', clientSource)(window, document)
  assert.ok(definition, 'client bundle registers a module definition')
  assert.equal(definition.id, 'dsh-local-assets')
  const plugin = definition.factory((name) => { assert.equal(name, 'react'); return options.React })
  return { plugin, definition, document, helpers: plugin.__testing }
}

function makeHost({ locale = 'zh' } = {}) {
  const document = createFakeDocument()
  const runtime = createReact()
  const { plugin } = loadClient({ document, React: runtime.React })
  const registered = {}
  const effects = []
  const sections = []
  let current = locale
  const subscribers = new Set()
  const ctx = {
    locale: {
      register(namespace, dicts) { registered[namespace] = dicts; return () => { delete registered[namespace] } },
      getSnapshot() { return { locale: current } },
      subscribe(fn) { subscribers.add(fn); return () => subscribers.delete(fn) },
      bind(namespace) { return (key, params) => interpolate(registered[namespace] ? registered[namespace][current][key] : key, params) },
      setLocale(next) { current = next; for (const fn of [...subscribers]) fn() },
    },
    effect(fn, label) { const dispose = fn(); effects.push({ label, dispose }); return dispose },
    slots: {
      inject(name, callback) { return callback() },
      register(meta, Component) { sections.push({ meta, Component }); return () => {} },
    },
  }
  plugin.apply(ctx)
  return { plugin, ctx, React: runtime.React, runtime, document, registered, effects, sections, helpers: plugin.__testing }
}

function interpolate(template, params) {
  if (typeof template !== 'string') return template
  return template.replace(/\{(\w+)\}/g, (_, key) => (params && params[key] !== undefined ? String(params[key]) : '{' + key + '}'))
}

/* ------------------------------------------------------------------ */
/* Tiny React-compatible hooks renderer. It keeps component instances  */
/* by tree position, renders host nodes as plain objects, runs passive  */
/* effects and exposes props so tests click real bundle components.    */
/* ------------------------------------------------------------------ */
function createReact() {
  const Fragment = Symbol.for('test.fragment')
  function createElement(type, props, ...children) {
    const merged = Object.assign({}, props || {})
    if (children.length) merged.children = children.length === 1 ? children[0] : children
    return { type, props: merged }
  }
  const runtime = { instances: new Map(), current: null, effects: [], dirty: false, rootVNode: null, rootNode: null }
  let uid = 0
  const FragmentStub = Fragment
  const React = {
    Fragment: FragmentStub,
    createElement,
    useState(initial) {
      const inst = runtime.current
      const i = inst.cursor++
      if (!(i in inst.hooks)) inst.hooks[i] = typeof initial === 'function' ? initial() : initial
      const set = (value) => {
        const next = typeof value === 'function' ? value(inst.hooks[i]) : value
        if (Object.is(next, inst.hooks[i])) return
        inst.hooks[i] = next
        runtime.dirty = true
      }
      return [inst.hooks[i], set]
    },
    useRef(initial) {
      const inst = runtime.current
      const i = inst.cursor++
      if (!(i in inst.hooks)) inst.hooks[i] = { current: initial }
      return inst.hooks[i]
    },
    useEffect(create, deps) {
      const inst = runtime.current
      const i = inst.cursor++
      const prev = inst.hooks[i]
      if (!prev || depsChanged(prev.deps, deps)) {
        const slot = { create, deps, cleanup: prev ? prev.cleanup : undefined, pending: true }
        inst.hooks[i] = slot
        runtime.effects.push(slot)
      }
    },
    useMemo(factory, deps) {
      const inst = runtime.current
      const i = inst.cursor++
      const prev = inst.hooks[i]
      if (!prev || depsChanged(prev.deps, deps)) inst.hooks[i] = { deps, value: factory() }
      return inst.hooks[i].value
    },
    useCallback(fn, deps) { return React.useMemo(() => fn, deps) },
    useId() {
      const inst = runtime.current
      const i = inst.cursor++
      if (!(i in inst.hooks)) inst.hooks[i] = 'la-test-' + (++uid)
      return inst.hooks[i]
    },
    useSyncExternalStore(_subscribe, getSnapshot) { return getSnapshot() },
  }

  function depsChanged(prev, next) {
    if (!prev || !next || prev.length !== next.length) return true
    for (let i = 0; i < prev.length; i++) if (!Object.is(prev[i], next[i])) return true
    return false
  }

  function renderChildren(children, base) {
    if (Array.isArray(children)) {
      return children.map((child, i) => renderNode(child, base + '.' + i)).filter(Boolean)
    }
    return children === undefined || children === null || children === false || children === true ? [] : [renderNode(children, base + '.0')]
  }

  function renderComponent(type, props, key) {
    let inst = runtime.instances.get(key)
    if (!inst || inst.type !== type) {
      if (inst) cleanupInstance(inst)
      inst = { type, hooks: [] }
      runtime.instances.set(key, inst)
    }
    inst.cursor = 0
    const prev = runtime.current
    runtime.current = inst
    let out
    try { out = type(props) } finally { runtime.current = prev }
    inst.vnode = out
    return renderNode(out, key + '/r')
  }

  function renderNode(vnode, key) {
    if (vnode === null || vnode === undefined || vnode === false || vnode === true) return null
    if (Array.isArray(vnode)) return { kind: 'fragment', children: renderChildren(vnode, key) }
    if (typeof vnode === 'string' || typeof vnode === 'number') return { kind: 'text', text: String(vnode), props: {} }
    if (typeof vnode !== 'object' || !vnode.type) return null
    const { type, props = {} } = vnode
    if (type === FragmentStub) return { kind: 'fragment', children: renderChildren(props.children, key) }
    if (typeof type === 'function') return renderComponent(type, props, key)
    if (typeof type === 'object' && type.$$typeof) return { kind: 'host', type: 'slow', props, children: renderChildren(props.children, key) }
    const node = { kind: 'host', type, props, children: renderChildren(props.children, key) }
    node.focus = () => { node.focused = true }
    node.getClientRects = () => [{ width: 1, height: 1 }]
    node.querySelectorAll = () => []
    node.querySelector = (selector) => {
      if (selector === '[data-autofocus]') return findHost(node, (n) => n.props['data-autofocus'] !== undefined) || null
      return { focus() {}, getClientRects() { return [{ width: 1, height: 1 }] } }
    }
    if (props.className && /\bla-modal-body\b/.test(props.className)) node.scrollTop = 400
    if (props.ref && typeof props.ref === 'object') props.ref.current = node
    return node
  }

  function cleanupInstance(inst) {
    for (const hook of inst.hooks) {
      if (hook && typeof hook.cleanup === 'function') { try { hook.cleanup() } catch (_) {} hook.cleanup = undefined }
    }
  }

  function runEffects() {
    const list = runtime.effects
    runtime.effects = []
    for (const slot of list) {
      if (!slot.pending) continue
      slot.pending = false
      if (typeof slot.cleanup === 'function') { try { slot.cleanup() } catch (_) {} }
      const cleanup = slot.create()
      slot.cleanup = typeof cleanup === 'function' ? cleanup : undefined
    }
  }

  function render(vnode) {
    if (vnode !== undefined) runtime.rootVNode = vnode
    let guard = 0
    do {
      runtime.dirty = false
      runtime.rootNode = renderNode(runtime.rootVNode, 'root')
      runEffects()
      if (runtime.dirty && ++guard > 40) throw new Error('renderer did not settle')
    } while (runtime.dirty)
    return runtime.rootNode
  }

  return {
    React,
    render,
    get node() { return runtime.rootNode },
    flush() { if (runtime.dirty) render() },
    dispose() {
      for (const inst of runtime.instances.values()) cleanupInstance(inst)
      runtime.instances.clear()
    },
  }
}

async function settle(renderer, rounds = 6) {
  for (let i = 0; i < rounds; i++) {
    await new Promise((resolve) => setTimeout(resolve, 0))
    renderer.flush()
  }
}

function walk(node, fn) {
  if (!node) return
  fn(node)
  if (node.children) for (const child of node.children) walk(child, fn)
}

function findAll(root, predicate) {
  const out = []
  walk(root, (node) => { if (predicate(node)) out.push(node) })
  return out
}

function textOf(node) {
  if (!node) return ''
  if (node.kind === 'text') return node.text
  return (node.children || []).map(textOf).join(' ')
}

function findHost(root, predicate) {
  return findAll(root, (node) => node.kind === 'host' && predicate(node))[0] || null
}

function findButton(root, text) {
  return findAll(root, (node) => node.kind === 'host' && node.type === 'button' && textOf(node).trim().includes(text))[0] || null
}

function assertNoAutofocus(root, why) {
  const marked = findAll(root, (node) => node.kind === 'host' && node.props['data-autofocus'] !== undefined)
  assert.equal(marked.length, 0, why || 'no element inside this dialog should request autofocus')
}

function installFetch(handler) {
  const calls = []
  const original = globalThis.fetch
  globalThis.fetch = async (url, init = {}) => {
    const body = init && init.body ? JSON.parse(init.body) : null
    calls.push({ url, init, body })
    const reply = await handler(body, calls.length - 1)
    const status = reply && reply.status ? reply.status : 200
    return { ok: status >= 200 && status < 300, status, async json() { return reply && reply.body ? reply.body : reply } }
  }
  return { calls, restore() { globalThis.fetch = original } }
}

const readyCatalog = (extra = {}) => Object.assign({
  configured: true,
  configVersion: 1,
  bindingKeys: [],
  libraries: [
    { id: 'experience', name: '经验库' },
    { id: 'ideas', name: '想法库' },
  ],
  issues: [],
  pending: [],
}, extra)

function openManualCollect(rt) {
  const link = findButton(rt.node, '改用手动收集')
  assert.ok(link, 'manual collection stays available as an option')
  link.props.onClick()
  rt.flush()
}

function mount(host) {
  const panel = host.sections.find(({ meta }) => meta.name === 'main' && meta.key === 'dsh-local-assets')
  assert.ok(panel, 'asset panel registered')
  host.runtime.render(host.React.createElement(panel.Component, {}))
  return host.runtime
}

/* ------------------------------------------------------------------ */
/* Pure helpers                                                        */
/* ------------------------------------------------------------------ */
test('registration: sidebar entry opens the matching main panel outside settings', () => {
  const host = makeHost()
  const sidebar = host.sections.find(({ meta }) => meta.name === 'sidebar.panellist')
  assert.equal(sidebar.meta.id, 'dsh-local-assets')
  assert.equal(sidebar.meta.label(), '本地资产中心')
  host.ctx.locale.setLocale('en')
  assert.equal(sidebar.meta.label(), host.registered[sidebar.meta.id].en['app.title'])
  assert.ok(host.sections.some(({ meta }) => meta.name === 'main' && meta.key === sidebar.meta.id))
  assert.ok(!host.sections.some(({ meta }) => meta.name === 'settings.section'))
  host.runtime.render(host.React.createElement(sidebar.Component, { size: 20 }))
})

test('registration: locale namespaces and style effect are valid', () => {
  const document = createFakeDocument()
  const { plugin } = loadClient({ document })
  const registrations = []
  const effects = []
  const sections = []
  const subscribers = new Set()
  const ctx = {
    locale: {
      register(ns, dicts) { registrations.push({ ns, dicts }); return () => {} },
      getSnapshot() { return { locale: 'zh' } },
      subscribe(fn) { subscribers.add(fn); return () => subscribers.delete(fn) },
      bind(ns) { return (key) => registrations.find((r) => r.ns === ns).dicts.zh[key] },
    },
    effect(fn, label) { effects.push({ label, dispose: fn() }) },
    slots: { inject(name, cb) { return cb() }, register(meta, Component) { sections.push({ meta, Component }); return () => {} } },
  }
  plugin.apply(ctx)
  assert.equal(registrations.length, 1)
  assert.equal(registrations[0].ns, 'dsh-local-assets')
  assert.ok(registrations[0].dicts.zh && registrations[0].dicts.en)
  assert.equal(effects.length, 3)
  assert.deepEqual(effects.map((e) => e.label), ['dsh-local-assets: locale', 'dsh-local-assets: styles', 'dsh-local-assets: request-source'])
  assert.equal(typeof effects[1].dispose, 'function')
  assert.equal(document.head.children.length, 1)
  const style = document.head.children[0]
  assert.equal(style.id, 'dsh-local-assets-style')
  assert.ok(style.textContent.length > 5000)
  // A portal under document.body cannot inherit the panel's custom properties.
  const overlayStyles = [...style.textContent.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, selectors]) => selectors.split(',').some(s => s.trim() === '.la-overlay'))
    .map(([, , declarations]) => declarations).join('\n')
  for (const token of ['--la-solid', '--la-on-solid', '--la-muted', '--la-warning-text', '--la-success-text']) {
    assert.match(overlayStyles, new RegExp(`${token}\\s*:`), `Portal is missing ${token}`)
  }
  // Optional theme tokens must fall back to a public token or a local definition.
  const available = new Set([
    'bg-base', 'bg-layer-1', 'bg-layer-2', 'bg-overlay', 'border-l1', 'border-l2',
    'brand-primary', 'label-primary', 'label-secondary', 'state-error-primary',
    'state-idle-primary', 'state-success-primary', 'state-warn-primary',
  ].map(name => `--dsw-alias-${name}`))
  for (const [, name] of style.textContent.matchAll(/(--la-[\w-]+)\s*:/g)) available.add(name)
  for (const [, name] of style.textContent.matchAll(/var\(\s*(--[\w-]+)\s*\)/g)) {
    assert.ok(available.has(name), `Missing theme fallback: ${name}`)
  }
  // applying a second time must not duplicate the stylesheet
  plugin.apply(ctx)
  assert.equal(document.head.children.length, 1)
  // Effect teardown is clean.
  effects[1].dispose()
  assert.equal(document.head.children.length, 0)
})

test('locales: zh/en dictionaries have identical keys, non-empty strings and intact placeholders', () => {
  const { plugin } = loadClient()
  const helpers = plugin.__testing
  const zh = helpers.MESSAGES.zh
  const en = helpers.MESSAGES.en
  assert.ok(Object.keys(zh).length > 300)
  assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort())
  for (const key of Object.keys(zh)) {
    assert.equal(typeof zh[key], 'string', key)
    assert.ok(zh[key].trim().length > 0, 'zh ' + key)
    assert.ok(en[key].trim().length > 0, 'en ' + key)
    const placeholders = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',')
    assert.equal(placeholders(zh[key]), placeholders(en[key]), 'placeholder mismatch at ' + key)
  }
  for (const file of [zhLocale, enLocale]) {
    const flat = []
    const visit = (value, prefix) => {
      if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) visit(v, prefix ? prefix + '.' + k : k)
      else flat.push([prefix, value])
    }
    visit(file, '')
    assert.ok(flat.length >= 2)
    for (const [key, value] of flat) assert.equal(typeof value, 'string', key)
  }
  const zhKeys = Object.keys(zhLocale.flat ? {} : zhLocale)
  const enKeys = Object.keys(enLocale)
  assert.equal(JSON.stringify(Object.keys(zhLocale).sort()), JSON.stringify(Object.keys(enLocale).sort()))
  void zhKeys; void enKeys
})

test('ux copy: rule settings are restored without access levels or host grants, and preset-tag wording is gone', () => {
  const helpers = loadClient().plugin.__testing
  const restored = [
    'tab.rules', 'rules.title', 'rules.desc', 'rules.save', 'rules.saved', 'rules.edit',
    'rules.dimensions', 'rules.seeds', 'rules.vocab', 'rules.candidates', 'rules.dedup',
    'rules.createMode', 'rules.mode.review', 'rules.mode.inbox', 'rules.mode.active', 'rules.hint.review', 'rules.hint.inbox', 'rules.hint.active', 'rules.inherit',
    'detail.promoteHint', 'detail.experiencePromoteBlocked', 'detail.promoteWithEvidence', 'detail.promoteEvidenceLabel',
    'create.ruleHint.required', 'create.ruleHint.none', 'create.activeExperienceNeedsEvidence', 'create.missingRequired',
    'dock.title', 'dock.confirm', 'dock.detail', 'dock.reject', 'dock.refresh',
  ]
  const removedAccess = [
    'access.host', 'access.open', 'access.levels', 'access.rule', 'access.safe', 'access.changed',
    'rules.permissions', 'rules.permissionsHint', 'rules.perm.search', 'rules.perm.read', 'rules.perm.plan',
  ]
  for (const locale of ['zh', 'en']) {
    for (const key of restored) assert.equal(typeof helpers.MESSAGES[locale][key], 'string', locale + ' ' + key)
    for (const key of removedAccess) assert.equal(helpers.MESSAGES[locale][key], undefined, locale + ' ' + key)
  }
  assert.doesNotMatch(helpers.MESSAGES.zh['rules.desc'], /权限|授权/)
  assert.doesNotMatch(helpers.MESSAGES.en['rules.desc'], /permission|access/i)
  assert.doesNotMatch(helpers.MESSAGES.zh['v.cleanHint'], /预置标签/)
  assert.doesNotMatch(helpers.MESSAGES.en['v.cleanHint'], /presets?/i)
  assert.doesNotMatch(helpers.MESSAGES.zh['v.warn'], /预置|预装|内置标签/)
  assert.doesNotMatch(helpers.MESSAGES.en['v.warn'], /preset/i)
  assert.match(helpers.MESSAGES.zh['create.evidenceNeedsZip'], /\.zip/)
  assert.match(helpers.MESSAGES.en['create.evidenceNeedsZip'], /ZIP/)
  assert.ok(helpers.MESSAGES.zh['create.field.evidence'] && helpers.MESSAGES.en['create.field.evidence'])
  assert.ok(helpers.MESSAGES.zh['create.field.tagsPlaceholder'])
  assert.equal(helpers.MESSAGES.zh['field.tagsPlaceholder'], undefined)
  assert.doesNotMatch(helpers.MESSAGES.zh['setup.agentNote'], /agentLibraries|规则与权限/)
  assert.match(helpers.MESSAGES.zh['setup.agentNote'], /新建资产默认需你确认/)
  for (const key of ['setup.desc', 'setup.rootPlaceholder', 'setup.rootHint', 'setup.submit', 'setup.retry', 'setup.waiting']) {
    assert.ok(helpers.MESSAGES.zh[key], key)
  }
})

test('pure helpers: search input, library name payloads, rule payloads, diffs and JSON parsing', () => {
  const h = loadClient().plugin.__testing
  assert.deepEqual(h.buildSearchInput({ q: '  ', library: 'tools', tags: [' a ', 'a', '', 'b'], status: '  ' }, 20, 10), { limit: 10, offset: 20, library: 'tools', tags: ['a', 'b'] })
  for (const bad of ['', '../x', 'a//b', 'a/./b', '/abs', 'a/../b', 'a\\b', 'C:foo', 'a:b']) assert.equal(h.isSafeRelPath(bad), false, bad)
  assert.equal(h.isSafeRelPath('content/note.zip'), true)
  assert.deepEqual(h.diffMeta({ name: 'a', tags: ['x'], custom: { a: 1 } }, { name: 'b', tags: ['x', 'y'], custom: { a: 1 } }), [
    { key: 'name', before: 'a', after: 'b' },
    { key: 'tags', before: ['x'], after: ['x', 'y'] },
  ])
  const added = h.buildLibraryPayload({ name: ' 研究笔记 ' }, 3)
  assert.deepEqual(added, { configVersion: 3, library: { name: '研究笔记' } })
  assert.equal(Object.prototype.hasOwnProperty.call(added.library, 'id'), false, 'new libraries omit id')
  assert.deepEqual(h.buildLibraryPayload({ id: 'ideas', name: ' 想法 ' }, 4), {
    configVersion: 4, library: { id: 'ideas', name: '想法' },
  })
  assert.deepEqual(h.parseJsonObject(' {"a":1} '), { ok: true, value: { a: 1 } })
  assert.equal(h.parseJsonObject('[]').ok, false)
  assert.equal(h.parseJsonObject('{bad').ok, false)
  assert.deepEqual(h.buildGlobalRulePayload({
    instructions: ' organize ', required: ['notes', 'tags', 'notes', 'bogus'], dimensions: 'alpha, beta', seeds: ['seed'],
    tagPolicy: { visibility: 'strict_per_library', allowCandidateTags: true }, dedup: { enabled: false },
    name: 'must-not-leak', permissions: { read: true }, level: 'read',
  }, 9), {
    configVersion: 9,
    global: {
      instructions: ' organize ', required: ['tags', 'notes'], dimensions: ['alpha', 'beta'], seeds: ['seed'],
      tagPolicy: { visibility: 'strict_per_library', allowCandidateTags: true }, dedup: { enabled: false },
      agentCreateMode: 'review',
    },
  })
  assert.deepEqual(h.buildLibraryRulePayload({
    id: ' ideas ', instructions: ' classify ', required: ['summary'], dimensions: 'd1、d2', seeds: 's1，s2',
    tagPolicy: { allowCandidateTags: false }, dedup: { enabled: true },
    name: 'must-not-leak', permissions: { plan: true }, level: 'plan',
  }, 10), {
    configVersion: 10,
    library: {
      id: 'ideas', instructions: ' classify ', required: ['summary'], dimensions: ['d1', 'd2'], seeds: ['s1', 's2'],
      tagPolicy: { allowCandidateTags: false }, dedup: { enabled: true },
    },
  })
  assert.equal(h.normalizeRequired(['bogus', 'notes', 'tags']).join(','), 'tags,notes')
  assert.equal(h.effectiveRequired({ required: ['tags', 'summary'] }, { required: ['notes', 'tags'] }).join(','), 'tags,notes,summary')
  assert.deepEqual(h.missingRequiredFields(['tags', 'summary', 'notes'], { tags: [], summary: ' s ', notes: '  ' }), ['tags', 'notes'])
  assert.deepEqual(h.ruleTagPolicy({ tagPolicy: { visibility: 'strict_per_library', naming: 'x', allowCandidateTags: false } }), { visibility: 'strict_per_library', allowCandidateTags: false })
  assert.equal(h.ruleTagPolicy({}).allowCandidateTags, true)
  assert.equal(h.ruleDedupEnabled({}), true)
  assert.equal(h.ruleDedupEnabled({ dedup: { enabled: false } }), false)
  assert.equal(h.ruleDedupEnabled({ id: 'tools' }), null)
  assert.equal(h.ruleTagPolicy({ id: 'tools' }).allowCandidateTags, null)
  assert.equal(h.effectiveBool(null, true), true)
  assert.equal(h.effectiveBool(false, true), false)
  assert.equal(h.effectiveBool(true, false), true)
  const inherited = h.buildLibraryRulePayload({ id: 'tools' }, 11).library
  assert.equal(inherited.dedup.enabled, null)
  assert.equal(inherited.tagPolicy.allowCandidateTags, null)
})

test('create validation: active experience needs restricted ZIP evidence; required hints do not block drafts; storage stays protected', () => {
  const h = loadClient().plugin.__testing
  const experience = { id: 'experience' }
  const base = { library: 'experience', name: 'My note', mode: 'inspiration', lifecycle: 'inbox', tags: [], summary: '', status: '', source: '', notes: '', customText: '' }
  assert.equal(h.validateCreateForm(base, experience, []), null)
  assert.equal(h.validateCreateForm(Object.assign({}, base, { lifecycle: 'active' }), experience, []), 'activeExperienceNeedsEvidence')
  assert.equal(h.validateCreateForm(Object.assign({}, base, { lifecycle: 'active', mode: 'file', evidence: true }), experience, []), 'sourceFileRequired')
  assert.equal(h.validateCreateForm(Object.assign({}, base, { lifecycle: 'active', mode: 'file', evidence: true, sourceFile: 'notes.zip' }), experience, []), null)
  assert.equal(h.validateCreateForm(Object.assign({}, base, { evidence: true, mode: 'file', sourceFile: 'notes.txt' }), experience, []), 'evidenceNeedsZip')
  assert.equal(h.validateCreateForm(Object.assign({}, base, { evidence: true, mode: 'inspiration' }), experience, []), 'evidenceNeedsFile')
  assert.equal(h.validateCreateForm(Object.assign({}, base, { evidence: true, mode: 'file', sourceFile: 'notes.zip' }), { id: 'ideas' }, []), 'evidenceNeedsExperience')
  assert.equal(h.validateCreateForm(Object.assign({}, base, { name: '  ' }), experience, []), 'nameRequired')
  assert.equal(h.validateCreateForm(Object.assign({}, base, { mode: 'reference', refRoot: 'root-a', refPath: 'dir/file.md' }), experience, []), 'refRootInvalid')
  assert.equal(h.validateCreateForm(Object.assign({}, base, { mode: 'reference', refRoot: 'root-a', refPath: 'dir/file.md' }), experience, ['root-a']), null)
  assert.equal(h.validateCreateForm(Object.assign({}, base, { mode: 'reference', refRoot: 'root-a', refPath: '../escape' }), experience, ['root-a']), 'refPathInvalid')
  assert.equal(h.validateCreateForm(Object.assign({}, base, { tags: [], customText: '[1]' }), experience, []), 'customInvalid')

  assert.throws(() => h.buildCreateInput(Object.assign({}, base, { lifecycle: 'active', name: 'My note' }), experience, []), (err) => err.validation === 'activeExperienceNeedsEvidence')
  assert.deepEqual(h.buildCreateInput(Object.assign({}, base, { name: '  My note ', tags: [' a ', 'a'], summary: ' s ', status: ' draft ', source: 'me', notes: ' n ', customText: '{"k":1}' }), experience, []), {
    op: 'create',
    patch: { library: 'experience', name: 'My note', lifecycle: 'inbox', tags: ['a'], summary: 's', status: 'draft', source: 'me', notes: 'n', storage: { mode: 'managed' }, custom: { k: 1 } },
  })
  assert.deepEqual(h.buildCreateInput(Object.assign({}, base, { name: 'Ref', mode: 'reference', refRoot: 'root-a', refPath: 'dir/file.md' }), { id: 'ideas' }, ['root-a']).patch.storage, { mode: 'reference', root: 'root-a', path: 'dir/file.md' })
  assert.throws(() => h.buildCreateInput(Object.assign({}, base, { name: '' }), experience, []), (err) => err.validation === 'nameRequired')
  const evidenceInput = h.buildCreateInput(Object.assign({}, base, { mode: 'file', sourceFile: ' logs.zip ', evidence: true, entry: 'should-drop.md' }), experience, [])
  assert.deepEqual(evidenceInput.sourceFile, 'logs.zip')
  assert.equal(evidenceInput.evidence, true)
  assert.equal(evidenceInput.patch.entry, undefined)
  assert.throws(() => h.buildCreateInput(Object.assign({}, base, { mode: 'file', sourceFile: 'logs.txt', evidence: true }), experience, []), (err) => err.validation === 'evidenceNeedsZip')
})

test('update builder emits only changed fields and honors name/custom/JSON errors', () => {
  const h = loadClient().plugin.__testing
  const row = { meta: { id: 'abc', name: 'Old', tags: ['a'], summary: 'sum', status: 'draft', source: 'me', notes: 'n', custom: { k: 1 } }, version: 7 }
  const same = { name: 'Old', tags: ['a', 'a'], summary: 'sum ', status: 'draft', source: 'me', notes: 'n', customText: '{"k":1}' }
  assert.equal(h.buildUpdateInput(same, row), null)
  assert.deepEqual(h.buildUpdateInput(Object.assign({}, same, { name: ' New ', summary: 'changed', tags: ['a', 'b'], customText: '{ "k": 2 }' }), row), {
    op: 'update', id: 'abc', version: 7, patch: { name: 'New', tags: ['a', 'b'], summary: 'changed', custom: { k: 2 } },
  })
  assert.deepEqual(h.buildUpdateInput(Object.assign({}, same, { customText: '' }), row).patch, { custom: {} })
  assert.throws(() => h.buildUpdateInput(Object.assign({}, same, { name: ' ' }), row), (err) => err.validation === 'nameRequired')
  assert.throws(() => h.buildUpdateInput(Object.assign({}, same, { customText: 'oops' }), row), (err) => err.validation === 'customInvalid')
  assert.throws(() => h.buildUpdateInput(Object.assign({}, same, { customText: '[]' }), row), (err) => err.validation === 'customInvalid')
})

test('only the Desktop app page marks catalog requests for proxy forwarding', async t => {
  const mock = installFetch(() => ({ok: true, result: {}}))
  t.after(mock.restore)
  for (const url of ['dsh-app://app/', 'dsh-app://shell/', 'http://127.0.0.1:43123/']) {
    await loadClient({location: new URL(url)}).helpers.dispatch('catalog', {})
    assert.equal(mock.calls.at(-1).init.headers['x-local-assets-desktop'], url === 'dsh-app://app/' ? '1' : undefined)
  }
})

test('image transport keeps binary data out of JSON and retains Desktop owner markers', async () => {
  const {dispatch}=loadClient({location:new URL('dsh-app://app/')}).helpers
  const file=new Blob([Uint8Array.of(0,128,255)],{type:'image/png'})
  const requests=[]
  const fetchImpl=async (url,init)=>{
    requests.push({url,...init})
    return init.body===file?Response.json({ok:true,result:{id:'draft'}}):new Response(file)
  }
  assert.deepEqual(await dispatch('uploadImage',file,{fetchImpl}),{id:'draft'})
  const image=await dispatch('image',{uploadId:'draft',thumbnail:true},{fetchImpl})
  assert.deepEqual(await image.arrayBuffer(),await file.arrayBuffer())
  assert.equal(requests[0].body,file)
  assert.equal(requests[0].headers['content-type'],'application/octet-stream')
  assert.equal(requests[0].headers['x-local-assets-upload'],'image')
  assert.deepEqual(JSON.parse(requests[1].body),{action:'image',input:{uploadId:'draft',thumbnail:true}})
  for(const req of requests){
    assert.equal(req.credentials,'same-origin')
    assert.equal(req.headers['x-local-assets-desktop'],'1')
    assert.equal(req.headers['x-local-assets-request'],'1')
  }
})

test('dispatch: posts JSON to the namespaced bridge, returns result and surfaces structured failures', async () => {
  const h = loadClient().plugin.__testing
  const mock = installFetch((body) => {
    if (body.action === 'ok') return { ok: true, result: { value: 42 } }
    if (body.action === 'coded') return { ok: false, status: 409, error: { code: 'VERSION_CONFLICT', message: '版本冲突' } }
    if (body.action === 'empty') return { ok: false, status: 500, error: {} }
    throw new Error('socket closed')
  })
  try {
    assert.deepEqual(await h.dispatch('ok', { x: 1 }), { value: 42 })
    const call = mock.calls[0]
    assert.equal(call.url, '/local-assets/api/dispatch')
    assert.equal(call.init.method, 'POST')
    assert.equal(call.init.credentials, 'same-origin')
    assert.equal(call.init.headers['content-type'], 'application/json')
    assert.equal(call.init.headers['x-local-assets-request'], '1')
    assert.deepEqual(call.body, { action: 'ok', input: { x: 1 } })
    await assert.rejects(h.dispatch('coded', {}), (err) => err.message === '版本冲突' && err.code === 'VERSION_CONFLICT' && err.status === 409)
    await assert.rejects(h.dispatch('empty', {}), (err) => err.message === 'HTTP 500' && err.status === 500)
    await assert.rejects(h.dispatch('die', {}), (err) => err.code === 'NETWORK' && /socket closed/.test(err.message))
    assert.deepEqual(mock.calls.at(-1).body, { action: 'die', input: {} })
  } finally { mock.restore() }
})

/* ------------------------------------------------------------------ */
/* Rendered flows against the native client bundle                     */
/* ------------------------------------------------------------------ */
const NOW = new Date('2026-12-20T12:00:00.000Z')

async function bootReady(handler, host) {
  const mock = installFetch(handler)
  const rt = mount(host)
  await settle(rt)
  return { mock, rt }
}

test('setup: collect root, submit host action, show reload notice, then retry into the catalog', async () => {
  const host = makeHost()
  let configured = false
  const setupBodies = []
  const mock = installFetch((body) => {
    if (body.action === 'catalog') return { ok: true, result: configured ? readyCatalog() : { configured: false, libraries: [], issues: [], pending: [] } }
    if (body.action === 'setup') {
      setupBodies.push(body)
      configured = true
      return { ok: true, result: { configured: true } }
    }
    if (body.action === 'search') return { ok: true, result: { items: [], total: 0 } }
    throw new Error('unexpected action ' + body.action)
  })
  try {
    const rt = mount(host)
    await settle(rt)
    assert.match(textOf(rt.node), /连接你的资产根目录/)
    assert.doesNotMatch(textOf(rt.node), /agentLibraries|规则与权限/)
    assert.match(textOf(rt.node), /新建资产默认需你确认/)
    assert.equal(mock.calls[0].body.action, 'catalog')

    const input = findAll(rt.node, (n) => n.kind === 'host' && n.type === 'input' && n.props.id === 'la-setup-root')[0]
    assert.ok(input, 'root path input rendered')
    const form = findHost(rt.node, (n) => typeof n.type === 'string' && n.props.className && /\bla-setup-form\b/.test(n.props.className))
    assert.ok(form, 'setup form rendered')
    assert.equal(findHost(rt.node, (n) => n.props.id === 'la-setup-root-err'), null)

    // Empty path: client-side validation message, no setup request.
    input.props.onChange({ target: { value: '   ' } })
    rt.flush()
    const rerenderedForm = findHost(rt.node, (n) => typeof n.type === 'string' && n.props.className && /\bla-setup-form\b/.test(n.props.className))
    rerenderedForm.props.onSubmit({ preventDefault() {} })
    rt.flush()
    assert.equal(setupBodies.length, 0)
    assert.match(textOf(rt.node), /请先填写资产根目录的绝对路径/)

    const root = '/tmp/dsh-local-assets-ui-test'
    const input2 = findAll(rt.node, (n) => n.kind === 'host' && n.type === 'input' && n.props.id === 'la-setup-root')[0]
    input2.props.onChange({ target: { value: '  ' + root + '  ' } })
    rt.flush()
    const form2 = findHost(rt.node, (n) => typeof n.type === 'string' && n.props.className && /\bla-setup-form\b/.test(n.props.className))
    let prevented = false
    form2.props.onSubmit({ preventDefault() { prevented = true } })
    await settle(rt)
    assert.equal(prevented, true)
    assert.equal(setupBodies.length, 1)
    assert.deepEqual(setupBodies[0], { action: 'setup', input: { root } })
    assert.match(textOf(rt.node), /初始化成功，目录配置已保存/)
    assert.match(textOf(rt.node), /重试连接/)

    const retry = findButton(rt.node, '重试连接')
    assert.ok(retry, 'retry button appears after setup')
    retry.props.onClick()
    await settle(rt)
    assert.match(textOf(rt.node), /本地资产中心/)
    assert.ok(findHost(rt.node, (n) => n.props.id === 'la-tab-assets'), 'catalog tabbar rendered after reconnect')
    assert.equal(mock.calls.filter((c) => c.body.action === 'catalog').length, 2)
    rt.dispose()
  } finally { mock.restore() }
})

test('proposal dialog: confirming has no autofocus and a failed commit scrolls the top error into view', async () => {
  const host = makeHost()
  const p = {
    token: 'proposal-token-1', op: 'update', rel: 'tools/old.md',
    before: { name: '旧名称', tags: ['a'], summary: '旧摘要', status: 'draft', source: 'me', notes: 'n' },
    after: { name: '新名称', tags: ['a', 'b'], summary: '新摘要', status: 'draft', source: 'me', notes: 'n' },
    warnings: [], expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    sourceFile: null, sourceDigest: null,
  }
  const mock = installFetch((body) => {
    if (body.action === 'catalog') return { ok: true, result: readyCatalog({ pending: [p] }) }
    if (body.action === 'search') return { ok: true, result: { items: [], total: 0 } }
    if (body.action === 'commit') return { ok: false, status: 409, error: { code: 'VERSION_CONFLICT', message: '版本冲突，请重新读取' } }
    throw new Error('unexpected action ' + body.action)
  })
  try {
    const rt = mount(host)
    await settle(rt)
    const proposalTab = findAll(rt.node, (n) => n.kind === 'host' && n.props.id === 'la-tab-proposals')[0]
    assert.ok(proposalTab, 'proposals tab exists')
    proposalTab.props.onClick()
    rt.flush()
    assert.match(textOf(rt.node), /新名称/)
    const card = findAll(rt.node, (n) => n.kind === 'host' && typeof n.props.className === 'string' && /\bla-proposal-card\b/.test(n.props.className))[0]
    assert.ok(card, 'pending proposal card rendered')
    card.props.onClick()
    rt.flush()
    assert.match(textOf(rt.node), /确认变更提案/)
    assert.match(textOf(rt.node), /旧摘要/)
    assert.match(textOf(rt.node), /新摘要/)
    const confirm = findButton(rt.node, '确认提交')
    assert.ok(confirm, 'confirm button rendered')
    assert.equal(confirm.props['data-autofocus'], undefined, 'proposal confirm must not request autofocus')
    assertNoAutofocus(rt.node, 'proposal dialog must not autofocus any control')
    const body = findHost(rt.node, (n) => typeof n.props.className === 'string' && /\bla-modal-body\b/.test(n.props.className))
    assert.ok(body, 'modal body rendered')
    // The synthetic renderer starts modal bodies scrolled down to make the
    // scrollTop reset observable after the failed commit.
    assert.equal(body.scrollTop, 400)
    confirm.props.onClick()
    await settle(rt)
    const commitCall = mock.calls.find((c) => c.body.action === 'commit')
    assert.ok(commitCall, 'commit dispatched')
    assert.deepEqual(commitCall.body, { action: 'commit', input: { token: 'proposal-token-1' } })
    assert.match(textOf(rt.node), /版本冲突，请重新读取/)
    const bodyAfter = findHost(rt.node, (n) => typeof n.props.className === 'string' && /\bla-modal-body\b/.test(n.props.className))
    assert.ok(bodyAfter, 'modal stays open after error')
    assert.equal(bodyAfter.scrollTop, 0, 'modal top error scrolled into view')
    rt.dispose()
  } finally { mock.restore() }
})

test('proposal edits preview on the bridge and submit all decisions in one confirmation', async t => {
  const p={token:'draft',op:'create',after:{name:'笔记',library:'tools',tags:['新词']},rel:'tools/draft',
    alternativeLibrary:'market',classificationReason:'用途未明',expiresAt:new Date(Date.now()+600000).toISOString(),
    candidateTags:[{name:'新词',reason:'可复用',similarExistingTags:['知识管理']}],relatedAssets:[{id:'old',library:'ideas',name:'笔记原文',canUpdate:true}]}
  const {mock,rt}=await bootReady(({action,input})=>{
    if(action==='catalog')return {ok:true,result:readyCatalog({pending:[p],tagNames:['知识管理']})}
    if(action==='search')return {ok:true,result:{items:[],total:0}}
    if(action==='preview')return {ok:true,result:{...p,rel:input.review.updateId?'ideas/old':'market/draft'}}
    if(action==='commit')return {ok:true,result:{id:'old',indexed:true}}
    throw Error(action)
  },makeHost())
  t.after(()=>{rt.dispose();mock.restore()})
  const click=async label=>{const b=findButton(rt.node,label);assert.ok(b,label);assert.ok(!b.props.disabled);b.props.onClick();await settle(rt)}
  findHost(rt.node,n=>n.props.id==='la-tab-proposals').props.onClick();rt.flush()
  findHost(rt.node,n=>n.props.className?.includes('la-proposal-card')).props.onClick();rt.flush()
  assert.match(textOf(rt.node),/用途未明/);assert.match(textOf(rt.node),/近似标签/)
  await click('切换至备选库');assert.match(textOf(rt.node),/market\/draft/)
  await click('设为已有标签别名');assert.equal(findButton(rt.node,'确认提交').props.disabled,true)
  findHost(rt.node,n=>n.type==='select').props.onChange({target:{value:'知识管理'}});await settle(rt)
  await click('改为更新原资产');assert.match(textOf(rt.node),/ideas\/old/)
  assert.equal(mock.calls.filter(c=>c.body.action==='commit').length,0)
  await click('确认提交')
  assert.deepEqual(mock.calls.filter(c=>c.body.action==='commit').map(c=>c.body.input),[{token:'draft',review:{updateId:'old',decisions:[{name:'新词',action:'alias_of',target:'知识管理'}]}}])
})

test('proposal renders the actual ordered steps, then commits the reviewed text-only selection',async t=>{
  const item={kind:'steps',id:'steps',title:'导出前检查',steps:['核实单位','导出模型','复查尺寸']}
  const after={name:'笔记',summary:'核对导出尺寸',library:'ideas',visuals:{items:[item]}}
  const p={token:'steps',op:'create',after,hasDiagramRequest:true,diagramIncluded:true,expiresAt:new Date(Date.now()+600000).toISOString()}
  const {mock,rt}=await bootReady(({action,input})=>{
    if(action==='catalog')return {ok:true,result:readyCatalog({pending:[p]})}
    if(action==='search')return {ok:true,result:{items:[],total:0}}
    if(action==='preview')return {ok:true,result:{...p,after:{...after,visuals:undefined},diagramIncluded:input.review.includeDiagram}}
    if(action==='commit')return {ok:true,result:{id:'created',indexed:true,diagramSaved:false}}
    throw Error(action)
  },makeHost())
  t.after(()=>{rt.dispose();mock.restore()})
  findHost(rt.node,n=>n.props.id==='la-tab-proposals').props.onClick();rt.flush()
  findHost(rt.node,n=>n.props.className?.includes('la-proposal-card')).props.onClick();rt.flush()
  assert.match(textOf(rt.node),/Agent 步骤示意图/)
  assert.deepEqual(findAll(rt.node,n=>n.type==='li').map(n=>textOf(n)),item.steps)
  const checkbox=()=>findHost(rt.node,n=>n.props.type==='checkbox')
  assert.equal(checkbox().props.checked,true)
  checkbox().props.onChange({target:{checked:false}});await settle(rt)
  assert.equal(checkbox().props.checked,false)
  assert.doesNotMatch(textOf(rt.node),/核实单位/)
  assert.match(textOf(rt.node),/核对导出尺寸/)
  findButton(rt.node,'确认提交').props.onClick();await settle(rt)
  assert.deepEqual(mock.calls.filter(x=>['preview','commit'].includes(x.body.action)).map(x=>x.body.input),
    Array(2).fill({token:'steps',review:{includeDiagram:false}}))
})

test('asset cards: healthy assets and rows without a health status show no warning', async t => {
  const items = [
    { meta: { id: 'a', name: '正常资产', library: 'ideas' }, health: 'ok' },
    { meta: { id: 'b', name: '无状态资产', library: 'ideas' } },
  ]
  const { mock, rt } = await bootReady(({ action }) => ({ ok: true, result: action === 'catalog' ? readyCatalog() : { items, total: items.length } }), makeHost())
  t.after(() => { rt.dispose(); mock.restore() })
  for (const { meta } of items) {
    const card = findButton(rt.node, meta.name)
    assert.ok(card, meta.name)
    assert.doesNotMatch(textOf(card), /索引异常/)
  }
})

for (const [locale, labels] of Object.entries({
  zh: { missing: '路径不存在', unbound: '目录未绑定', unsafe: '路径不安全', unknown: '索引异常' },
  en: { missing: 'Path missing', unbound: 'Unbound folder', unsafe: 'Unsafe path', unknown: 'Index issue' },
})) {
  test(`asset cards: show the specific health warning or a fallback in ${locale}`, async t => {
    const items = Object.keys(labels).map(health => ({ health, meta: { id: health, name: `Asset ${health}`, library: 'ideas' } }))
    const { mock, rt } = await bootReady(({ action }) => ({ ok: true, result: action === 'catalog' ? readyCatalog() : { items, total: items.length } }), makeHost({ locale }))
    t.after(() => { rt.dispose(); mock.restore() })
    for (const { meta, health } of items) {
      const card = findButton(rt.node, meta.name)
      assert.ok(card, meta.name)
      assert.ok(textOf(card).includes(labels[health]), `${health}: ${textOf(card)}`)
    }
  })
}

test('navigation: native buttons switch five labelled regions without ARIA tab roles', async t => {
  const { mock, rt } = await bootReady(({ action }) => ({ ok: true, result: action === 'catalog' ? readyCatalog()
    : action === 'tags' ? { tags: [], total: 0, tagVersion: 'v1' } : { items: [], total: 0 } }), makeHost())
  t.after(() => { rt.dispose(); mock.restore() })
  for (const id of ['assets', 'rules', 'tags', 'proposals', 'health', 'assets']) {
    const button = findHost(rt.node, n => n.props.id === 'la-tab-' + id)
    button.props.onClick()
    await settle(rt)
    assert.ok(!findHost(rt.node, n => ['tablist', 'tab', 'tabpanel'].includes(n.props.role)))
    const nav = findHost(rt.node, n => n.type === 'nav' && n.props['aria-label'] === '资产中心导航')
    assert.ok(nav)
    const buttons = findAll(nav, n => n.kind === 'host' && n.type === 'button')
    assert.equal(buttons.length, 5)
    for (const { props } of buttons) {
      assert.equal(props.type, 'button')
      assert.equal(props.role, undefined)
      assert.equal(props['aria-selected'], undefined)
      assert.equal(props['aria-pressed'], undefined)
      assert.equal(props.tabIndex ?? 0, 0)
      assert.ok(!props.disabled)
    }
    const current = buttons.filter(n => n.props['aria-current'])
    assert.equal(current.length, 1)
    assert.equal(current[0].props.id, 'la-tab-' + id)
    assert.equal(current[0].props['aria-current'], 'true')
    const panel = findHost(rt.node, n => n.type === 'section' && n.props.id === 'la-panel-' + id)
    assert.equal(panel.props['aria-labelledby'], current[0].props.id)
    assert.equal(current[0].props['aria-controls'], panel.props.id)
    assert.ok(buttons.every(n => !n.props['aria-controls'] || n.props['aria-controls'] === panel.props.id))
  }
  assert.ok(mock.calls.every(c => ['catalog', 'search', 'tags'].includes(c.body.action)))
})

test('vocabulary management searches aliases and previews deletion with reference protection', async t=>{
  const tags=[{name:'AI',aliases:['人工智能'],library:'ideas',count:1,distribution:{ideas:1}},{name:'未使用',aliases:[],library:'ideas',count:0,distribution:{}}]
  const {mock,rt}=await bootReady(({action})=>({ok:true,result:action==='catalog'?readyCatalog():action==='tags'?{tags,total:2,tagVersion:'v1'}:{items:[],total:0}}),makeHost())
  t.after(()=>{rt.dispose();mock.restore()})
  findHost(rt.node,n=>n.props.id==='la-tab-tags').props.onClick();await settle(rt)
  findHost(rt.node,n=>n.type==='input'&&n.props.type==='search').props.onChange({target:{value:'人工'}});rt.flush()
  assert.match(textOf(rt.node),/人工智能/);assert.doesNotMatch(textOf(rt.node),/未使用/)
  findButton(rt.node,'删除影响预览').props.onClick();rt.flush()
  assert.match(textOf(rt.node),/仍有引用/);assert.equal(findButton(rt.node,'永久删除').props.disabled,true)
  assert.equal(mock.calls.some(c=>c.body.action==='manageTags'),false)
})

test('libraries: add accepts only a name without an id, auto-selects the new library and defaults collection to it', async t => {
  let catalog = readyCatalog({ libraries: [...readyCatalog().libraries, { id: 'tools', name: '工具库' }] })
  const configured = []
  const { mock, rt } = await bootReady(({ action, input }) => {
    if (action === 'catalog') return { ok: true, result: catalog }
    if (action === 'configure') {
      configured.push(input)
      catalog = { ...catalog, configVersion: catalog.configVersion + 1, libraries: [...catalog.libraries, { id: 'research', name: input.library.name }] }
      return { ok: true, result: { ok: true, id: 'research' } }
    }
    if (action === 'search') return { ok: true, result: { items: [], total: 0 } }
    throw new Error('unexpected action ' + action)
  }, makeHost())
  t.after(() => { rt.dispose(); mock.restore() })

  assert.ok(findHost(rt.node, n => n.props.id === 'la-tab-rules'), 'rules tab is restored')
  assert.equal(findButton(rt.node, '重命名'), null, 'rename is only offered for a selected library')
  findButton(rt.node, '新增库').props.onClick()
  rt.flush()
  assert.match(textOf(rt.node), /输入名称创建新资产库/)
  let form = findHost(rt.node, n => n.props.id === 'la-library-form')
  assert.ok(form, 'add library dialog rendered')
  let inputs = findAll(form, n => n.kind === 'host' && ['input', 'textarea', 'select'].includes(n.type))
  assert.equal(inputs.length, 1, 'dialog only exposes the library name field')
  assert.equal(inputs[0].props.id, 'la-library-name')
  form.props.onSubmit({ preventDefault() {} })
  rt.flush()
  assert.match(textOf(rt.node), /请填写库名称/)
  assert.equal(configured.length, 0, 'empty names never call configure')

  findHost(rt.node, n => n.props.id === 'la-library-name').props.onChange({ target: { value: ' 研究笔记 ' } })
  rt.flush()
  form = findHost(rt.node, n => n.props.id === 'la-library-form')
  form.props.onSubmit({ preventDefault() {} })
  await settle(rt)
  assert.equal(configured.length, 1)
  assert.deepEqual(configured[0], { configVersion: 1, library: { name: '研究笔记' } })
  assert.equal(Object.prototype.hasOwnProperty.call(configured[0].library, 'id'), false, 'creating a library never sends an id')
  assert.equal(findHost(rt.node, n => n.props.id === 'la-library-form'), null, 'dialog closes after save')
  assert.match(textOf(rt.node), /已新增资产库「研究笔记」/)
  const activeChip = findAll(rt.node, n => n.kind === 'host' && n.type === 'button' && /\bla-chip-active\b/.test(n.props.className || '')).find(n => textOf(n).includes('研究笔记'))
  assert.ok(activeChip, 'new library becomes the active library filter')
  assert.equal(findButton(rt.node, '重命名').props.disabled, false, 'rename enables for the auto-selected library')
  const collect = findAll(rt.node, n => n.kind === 'host' && n.type === 'button' && textOf(n).trim() === '收集资产')[0]
  assert.ok(collect, 'collect action available')
  collect.props.onClick()
  rt.flush()
  assert.equal(findHost(rt.node, n => n.props.id === 'la-i-library').props.value, 'research', 'intake defaults to the newly selected library')
  openManualCollect(rt)
  assert.equal(findHost(rt.node, n => n.props.id === 'la-c-library').props.value, 'research', 'manual collect keeps the active library default')
})

test('libraries: rename keeps the id, warns about pending proposals and sends the exact configure payload', async t => {
  let catalog = readyCatalog({
    libraries: [...readyCatalog().libraries, { id: 'tools', name: '工具库' }],
    pending: [{ token: 'p1', op: 'update', rel: 'tools/a.md', before: { name: '旧', tags: [], summary: '', status: '', source: '', notes: '' }, after: { name: '新', tags: [], summary: '', status: '', source: '', notes: '' }, warnings: [], expiresAt: new Date(Date.now() + 600000).toISOString() }],
  })
  const { mock, rt } = await bootReady(({ action, input }) => {
    if (action === 'catalog') return { ok: true, result: catalog }
    if (action === 'configure') {
      catalog = { ...catalog, configVersion: catalog.configVersion + 1, pending: [], libraries: catalog.libraries.map(lib => lib.id === input.library.id ? { ...lib, name: input.library.name } : lib) }
      return { ok: true, result: { ok: true, id: input.library.id } }
    }
    if (action === 'search') return { ok: true, result: { items: [], total: 0 } }
    throw new Error('unexpected action ' + action)
  }, makeHost())
  t.after(() => { rt.dispose(); mock.restore() })

  const chip = findAll(rt.node, n => n.kind === 'host' && n.type === 'button' && textOf(n).trim() === '工具库')[0]
  assert.ok(chip, 'library filter chip rendered')
  chip.props.onClick()
  rt.flush()
  assert.equal(findButton(rt.node, '重命名').props.disabled, false)
  findButton(rt.node, '重命名').props.onClick()
  rt.flush()
  assert.match(textOf(rt.node), /重命名资产库/)
  assert.match(textOf(rt.node), /保存会清空 1 条待确认提案/)
  let form = findHost(rt.node, n => n.props.id === 'la-library-form')
  let fields = findAll(form, n => n.kind === 'host' && ['input', 'textarea', 'select'].includes(n.type))
  assert.equal(fields.length, 1, 'rename only edits the name')
  assert.equal(fields[0].props.value, '工具库')
  fields[0].props.onChange({ target: { value: ' 工作工具 ' } })
  rt.flush()
  form = findHost(rt.node, n => n.props.id === 'la-library-form')
  form.props.onSubmit({ preventDefault() {} })
  await settle(rt)
  const calls = mock.calls.filter(c => c.body.action === 'configure')
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0].body, { action: 'configure', input: { configVersion: 1, library: { id: 'tools', name: '工作工具' } } })
  assert.equal(findHost(rt.node, n => n.props.id === 'la-library-form'), null)
  assert.match(textOf(rt.node), /已将资产库重命名为「工作工具」/)
  assert.equal(findHost(rt.node, n => n.type === 'select' && n.props.id === 'la-c-library'), null)
  const activeChip = findAll(rt.node, n => n.kind === 'host' && n.type === 'button' && /\bla-chip-active\b/.test(n.props.className || ''))[0]
  assert.ok(activeChip && textOf(activeChip).includes('工作工具'), 'renamed library stays selected')
})

test('rules tab: shows classification and merged policies, then edits global rules without name or access fields', async t => {
  let catalog = readyCatalog({
    configVersion: 5,
    pending: [{ token: 'demo' }],
    global: {
      instructions: '全局说明', required: ['tags', 'summary'], dimensions: ['g-dim'], seeds: ['g-seed'],
      tagPolicy: { visibility: 'shared_vocabulary_isolated_stats', naming: 'kebab-case', allowCandidateTags: false },
      dedup: { enabled: false },
      decisionTree: [{ layer: 'experience', question: '是否带原始日志？' }],
      boundaries: [['experience', 'ideas', '经验侧重可复用记录，想法侧重待验证念头']],
    },
    libraries: [...readyCatalog().libraries, {
      id: 'insights', name: '洞察库', instructions: '旧说明', required: ['notes'], dimensions: ['d2'], seeds: ['s2'],
      tagPolicy: { allowCandidateTags: true }, dedup: { enabled: true },
    }],
    recommendedInsights: '推荐的新说明',
  })
  const configured = []
  const { mock, rt } = await bootReady(({ action, input }) => {
    if (action === 'catalog') return { ok: true, result: catalog }
    if (action === 'configure') {
      configured.push(input)
      catalog = { ...catalog, configVersion: catalog.configVersion + 1, global: { ...catalog.global, ...input.global } }
      return { ok: true, result: { ok: true } }
    }
    if (action === 'search') return { ok: true, result: { items: [], total: 0 } }
    throw new Error('unexpected action ' + action)
  }, makeHost())
  t.after(() => { rt.dispose(); mock.restore() })

  findHost(rt.node, n => n.props.id === 'la-tab-rules').props.onClick()
  await settle(rt)
  const view = textOf(rt.node)
  assert.match(view, /规则配置/)
  assert.match(view, /全局说明/)
  assert.match(view, /跨库判定顺序与易混边界/)
  assert.match(view, /是否带原始日志/)
  assert.match(view, /经验侧重可复用记录/)
  assert.match(view, /共享名称与别名，隔离统计/)
  assert.match(view, /kebab-case/)
  assert.match(view, /洞察库/)
  assert.match(view, /推荐的新说明|旧说明/)
  assert.doesNotMatch(view, /主机授权|规则与权限|Agent 权限|规则授权|只读安全策略|不可见|可检索与查重/)

  const globalCard = findHost(rt.node, n => n.props.className === 'la-rule-card la-rule-global')
  assert.ok(globalCard)
  assert.match(textOf(globalCard), /标签/)
  assert.match(textOf(globalCard), /摘要/)
  findButton(globalCard, '编辑规则').props.onClick()
  rt.flush()
  assert.match(textOf(rt.node), /编辑全局规则/)
  assert.equal(findHost(rt.node, n => n.props.id === 'la-library-name'), null, 'rule editor cannot rename')
  assert.equal(findHost(rt.node, n => n.props.id === 'la-rule-name'), null)
  assert.equal(findHost(rt.node, n => n.props.id === 'la-rule-level'), null)
  assert.match(textOf(rt.node), /保存会清空 1 条待确认提案/)
  const mode = () => findHost(rt.node, n => n.props.id === 'la-create-mode')
  assert.equal(mode().props.value, 'review')
  assert.match(textOf(mode()), /手动审批.*直接写入收集箱.*直接正式入库/)
  const hint = () => textOf(findHost(rt.node, n => n.props.id === mode().props['aria-describedby']))
  assert.match(hint(), /只生成提案/)
  mode().props.onChange({ target: { value: 'inbox' } })
  rt.flush()
  assert.match(hint(), /收集箱草稿/)
  mode().props.onChange({ target: { value: 'active' } })
  rt.flush()
  assert.match(hint(), /不经过收集箱.*疑似重复.*日志 ZIP/)
  const visuals = () => findHost(rt.node, n => n.props.id === 'la-visual-mode')
  assert.equal(visuals().props.value, 'off', 'legacy settings stay opt-in')
  visuals().props.onChange({ target: { value: 'manual' } })
  rt.flush()
  assert.equal(visuals().props.value, 'manual')

  findHost(rt.node, n => n.props.id === 'la-r-instructions').props.onChange({ target: { value: '新的全局说明' } })
  rt.flush()
  let form = findHost(rt.node, n => n.props.id === 'la-rule-form')
  const checks = findAll(form, n => n.kind === 'host' && n.type === 'input' && n.props.type === 'checkbox')
  assert.equal(checks.length, 5)
  assert.equal(checks[0].props.checked, true)
  assert.equal(checks[1].props.checked, true)
  assert.equal(checks[4].props.checked, false)
  checks[4].props.onChange({ target: { checked: true } })
  rt.flush()
  findHost(rt.node, n => n.props.id === 'la-r-dimensions').props.onChange({ target: { value: 'da, db' } })
  rt.flush()
  findHost(rt.node, n => n.props.id === 'la-r-seeds').props.onChange({ target: { value: 'sa、sb' } })
  rt.flush()
  findHost(rt.node, n => n.props.id === 'la-r-visibility').props.onChange({ target: { value: 'strict_per_library' } })
  rt.flush()
  for (const id of ['la-candidates', 'la-dedup']) {
    const control = () => findHost(rt.node, n => n.props.id === id)
    assert.equal(control().props.role, 'switch')
    assert.equal(control().props['aria-checked'], 'false')
    assert.equal(textOf(control()).trim(), '')
    assert.ok(textOf(findHost(rt.node, n => n.type === 'label' && n.props.htmlFor === id)).trim())
    control().props.onClick()
    rt.flush()
    assert.equal(control().props['aria-checked'], 'true')
    assert.equal(textOf(control()).trim(), '')
  }
  form = findHost(rt.node, n => n.props.id === 'la-rule-form')
  form.props.onSubmit({ preventDefault() {} })
  await settle(rt)
  assert.equal(configured.length, 1)
  assert.deepEqual(configured[0], {
    configVersion: 5,
    global: {
      instructions: '新的全局说明',
      required: ['tags', 'summary', 'notes'],
      dimensions: ['da', 'db'],
      seeds: ['sa', 'sb'],
      tagPolicy: { visibility: 'strict_per_library', allowCandidateTags: true },
      dedup: { enabled: true },
      agentCreateMode: 'active',
      visualMode: 'manual',
    },
  })
  for (const key of ['name', 'permissions', 'level', 'id']) assert.equal(Object.prototype.hasOwnProperty.call(configured[0].global, key), false, key)
  assert.match(textOf(rt.node), /规则已保存/)
  assert.match(textOf(rt.node), /新的全局说明/)
  assert.match(textOf(rt.node), /直接正式入库/)
})

test('library rule editor: adopts recommended guidance and sends only library rule fields', async t => {
  let catalog = readyCatalog({
    configVersion: 2,
    global: {
      instructions: '全局说明', required: ['summary'],
      tagPolicy: { visibility: 'shared_vocabulary_isolated_stats', allowCandidateTags: false }, dedup: { enabled: false },
    },
    libraries: [...readyCatalog().libraries, {
      id: 'insights', name: '洞察库', instructions: '旧说明', required: ['notes'], dimensions: ['d1'], seeds: ['s1'],
      tagPolicy: { allowCandidateTags: false }, dedup: { enabled: false },
    }],
    recommendedInsights: '推荐的新说明',
  })
  const configured = []
  const { mock, rt } = await bootReady(({ action, input }) => {
    if (action === 'catalog') return { ok: true, result: catalog }
    if (action === 'configure') {
      configured.push(input)
      catalog = {
        ...catalog, configVersion: catalog.configVersion + 1,
        libraries: catalog.libraries.map(lib => lib.id === input.library.id ? { ...lib, ...input.library } : lib),
      }
      return { ok: true, result: { ok: true } }
    }
    if (action === 'search') return { ok: true, result: { items: [], total: 0 } }
    throw new Error('unexpected action ' + action)
  }, makeHost())
  t.after(() => { rt.dispose(); mock.restore() })

  findHost(rt.node, n => n.props.id === 'la-tab-rules').props.onClick()
  await settle(rt)
  const insightCard = findAll(rt.node, n => n.kind === 'host' && n.type === 'article' && textOf(n).includes('洞察库'))[0]
  assert.ok(insightCard, 'library rule card rendered')
  assert.match(textOf(insightCard), /标签/)
  assert.match(textOf(insightCard), /摘要/)
  assert.match(textOf(insightCard), /备注/)
  assert.match(textOf(insightCard), /d1/)
  assert.match(textOf(insightCard), /s1/)
  findButton(insightCard, '编辑规则').props.onClick()
  rt.flush()
  assert.match(textOf(rt.node), /编辑库规则/)
  assert.match(textOf(rt.node), /对比新版推荐说明/)
  assert.match(textOf(rt.node), /推荐的新说明/)
  assert.equal(findHost(rt.node, n => n.props.id === 'la-r-visibility'), null, 'library rules do not edit global vocabulary visibility')
  assert.equal(findHost(rt.node, n => n.props.id === 'la-library-name'), null, 'rule editor does not rename libraries')
  assert.equal(findHost(rt.node, n => n.props.id === 'la-visual-mode').props.value, 'inherit')

  const initialChecks = findAll(rt.node, n => n.kind === 'host' && n.type === 'input' && n.props.type === 'checkbox')
  assert.deepEqual(initialChecks.map(n => n.props.checked), [false, false, false, false, true], 'library required fields start from its own list')
  findButton(rt.node, '采用推荐说明').props.onClick()
  rt.flush()
  assert.equal(findHost(rt.node, n => n.props.id === 'la-r-instructions').props.value, '推荐的新说明')
  const checks = findAll(rt.node, n => n.kind === 'host' && n.type === 'input' && n.props.type === 'checkbox')
  checks[1].props.onChange({ target: { checked: true } })
  rt.flush()
  findHost(rt.node, n => n.props.id === 'la-r-dimensions').props.onChange({ target: { value: 'd1, d2' } })
  rt.flush()
  findHost(rt.node, n => n.props.id === 'la-r-seeds').props.onChange({ target: { value: 's1, s2' } })
  rt.flush()
  findHost(rt.node, n => n.props.id === 'la-candidates').props.onChange({ target: { value: 'on' } })
  rt.flush()
  findHost(rt.node, n => n.props.id === 'la-dedup').props.onChange({ target: { value: 'inherit' } })
  rt.flush()
  findHost(rt.node, n => n.props.id === 'la-rule-form').props.onSubmit({ preventDefault() {} })
  await settle(rt)
  assert.equal(configured.length, 1)
  assert.deepEqual(configured[0], {
    configVersion: 2,
    library: {
      id: 'insights', instructions: '推荐的新说明', required: ['summary', 'notes'],
      visualMode: null,
      dimensions: ['d1', 'd2'], seeds: ['s1', 's2'],
      tagPolicy: { allowCandidateTags: true }, dedup: { enabled: null },
    },
  })
  for (const key of ['name', 'permissions', 'level']) assert.equal(Object.prototype.hasOwnProperty.call(configured[0].library, key), false, key)
  assert.equal(Object.prototype.hasOwnProperty.call(configured[0].library.tagPolicy, 'visibility'), false)
  assert.match(textOf(rt.node), /规则已保存/)
  assert.match(textOf(rt.node), /推荐的新说明/)
})

test('create modal: required-field hint merges rules and active experience explains restricted evidence', async t => {
  const catalog = readyCatalog({
    global: { instructions: '', required: ['tags', 'summary'] },
    libraries: [...readyCatalog().libraries, { id: 'tools', name: '工具库' }],
  })
  const { mock, rt } = await bootReady(({ action }) => {
    if (action === 'catalog') return { ok: true, result: catalog }
    if (action === 'search') return { ok: true, result: { items: [], total: 0 } }
    throw new Error('unexpected action ' + action)
  }, makeHost())
  t.after(() => { rt.dispose(); mock.restore() })
  const collect = findAll(rt.node, n => n.kind === 'host' && n.type === 'button' && textOf(n).trim() === '收集资产')[0]
  collect.props.onClick()
  rt.flush()
  openManualCollect(rt)
  assert.match(textOf(rt.node), /当前生效的必填项：.*标签.*摘要/)
  findHost(rt.node, n => n.props.id === 'la-c-library').props.onChange({ target: { value: 'experience' } })
  rt.flush()
  assert.match(textOf(rt.node), /当前生效的必填项：.*标签.*摘要/)
  assert.doesNotMatch(textOf(rt.node), /经验库的正式资产必须附带原始记录/)
  findButton(rt.node, '正式启用').props.onClick()
  rt.flush()
  assert.match(textOf(rt.node), /经验库的正式资产必须附带原始记录/)
})

test('detail: an experience draft without evidence lets the user attach a log ZIP to promote', async () => {
  const host = makeHost()
  const meta = {
    id: 'exp-draft-1', name: '未验证经验', library: 'experience', lifecycle: 'inbox', evidence: false,
    tags: [], summary: '', status: '', source: '', notes: '', storage: { mode: 'managed' }, entry: '',
    created_at: NOW.toISOString(), updated_at: NOW.toISOString(),
  }
  const calls = []
  const mock = installFetch((body) => {
    calls.push(body)
    if (body.action === 'catalog') return { ok: true, result: readyCatalog() }
    if (body.action === 'search') return { ok: true, result: { items: [{ rel: 'experience/exp-draft-1', meta }], total: 1 } }
    if (body.action === 'read') return { ok: true, result: { meta, rel: 'experience/exp-draft-1', version: 3, text: '' } }
    if (body.action === 'plan') return {
      ok: true,
      result: { token: 'tok-zip', op: 'promote', before: meta, after: { ...meta, lifecycle: 'active' }, rel: 'experience/exp-draft-1', warnings: [], expiresAt: new Date(Date.now() + 60000).toISOString() },
    }
    throw new Error('unexpected action ' + body.action)
  })
  try {
    const rt = mount(host)
    await settle(rt)
    assert.match(textOf(rt.node), /未验证经验/)
    const card = findHost(rt.node, (n) => typeof n.props.className === 'string' && n.props.className.split(/\s+/).includes('la-asset-card'))
    assert.ok(card, 'asset card rendered')
    card.props.onClick()
    await settle(rt)
    assert.ok(calls.some((c) => c.action === 'read' && c.input.id === 'exp-draft-1'))
    assert.match(textOf(rt.node), /填入 DSH 日志 ZIP 的本地绝对路径/)
    assert.match(textOf(rt.node), /该资产没有可预览的文本内容/)
    assert.equal(findAll(rt.node, (n) => n.kind === 'host' && n.props['data-promote-blocked'] === 'true').length, 1)
    assert.equal(calls.filter((c) => c.action === 'read').length, 1)
    assert.equal(calls.some((c) => c.input && c.input.content === true), false)
    const zipBtn = findButton(rt.node, '附 ZIP 转正')
    assert.ok(zipBtn)
    zipBtn.props.onClick()
    rt.flush()
    assert.match(textOf(rt.node), /请输入 \.zip 格式/)
    findHost(rt.node, n => n.props.id === 'la-promote-evidence-path').props.onChange({ target: { value: '/tmp/session.zip' } })
    rt.flush()
    findButton(rt.node, '附 ZIP 转正').props.onClick()
    await settle(rt)
    assert.deepEqual(calls.find(c => c.action === 'plan').input, { op: 'promote', id: 'exp-draft-1', version: 3, sourceFile: '/tmp/session.zip', evidence: true })
    assert.match(textOf(rt.node), /确认变更提案/)
    rt.dispose()
  } finally { mock.restore() }
})

test('dock: conversation.input.dock registers, filters by sessionId/blank/botMode, and confirms pending proposals', async () => {
  const host = makeHost()
  const dockEntry = host.sections.find(({ meta }) => meta.name === 'conversation.input.dock')
  assert.ok(dockEntry, 'dock slot registered')
  assert.equal(dockEntry.meta.id, 'dsh-local-assets-proposals-dock')
  const { filterProposalsForSession } = host.helpers
  assert.equal(filterProposalsForSession([{ token: 'a', sessionId: 's1' }], { sessionId: '', isBlank: false }).length, 0)
  assert.equal(filterProposalsForSession([{ token: 'a', sessionId: 's1' }], { sessionId: 's1', isBlank: true }).length, 0)
  assert.equal(filterProposalsForSession([{ token: 'a' }], { sessionId: 's1', isBlank: false }).length, 0)
  assert.equal(filterProposalsForSession([{ token: 'a', sessionId: 's2', parentSessionId: 's1' }], { sessionId: 's1', isBlank: false }).length, 1)
  assert.equal(filterProposalsForSession([{ token: 'a', sessionId: 's1' }], { sessionId: 's2', parentSessionId: 's1', isBlank: false }).length, 1)
  assert.equal(filterProposalsForSession([{ token: 'a', parentSessionId: 's1' }], { sessionId: 's1', isBlank: false }).length, 1)
  let pending = []
  const committed = []
  const mock = installFetch((body) => {
    if (body.action === 'catalog') return { ok: true, result: readyCatalog({ pending }) }
    if (body.action === 'commit') { committed.push(body.input.token); pending = []; return { ok: true, result: { id: 'a1', rel: 'ideas/a1', indexed: true } } }
    throw new Error('unexpected action ' + body.action)
  })
  try {
    const rt = host.runtime
    rt.render(host.React.createElement(dockEntry.Component, { sessionId: 'ses-1' }))
    await settle(rt)
    assert.equal(rt.node, null, 'dock hides when no pending proposals')

    pending = [{
      token: 'dock-1', op: 'create', before: null, sessionId: 'ses-1',
      after: { id: 'a1', name: '快捷灵感', library: 'ideas', tags: ['想法'], lifecycle: 'inbox' },
      rel: 'ideas/a1', warnings: [], expiresAt: new Date(Date.now() + 3600000).toISOString(),
    }]
    rt.dispose()
    rt.render(host.React.createElement(dockEntry.Component, { sessionId: 'ses-other' }))
    await settle(rt)
    assert.equal(rt.node, null, 'dock hides for unrelated session')

    rt.dispose()
    rt.render(host.React.createElement(dockEntry.Component, { sessionId: 'ses-1', useSession: sel => sel({ blank: true }) }))
    await settle(rt)
    assert.equal(rt.node, null, 'dock hides on blank home session')

    rt.dispose()
    rt.render(host.React.createElement(dockEntry.Component, { sessionId: 'ses-1' }))
    await settle(rt)
    assert.match(textOf(rt.node), /本地资产待确认提案（1）/)
    assert.match(textOf(rt.node), /快捷灵感/)
    findButton(rt.node, '确认提交').props.onClick()
    await settle(rt)
    assert.deepEqual(committed, ['dock-1'])
    assert.match(textOf(rt.node), /已提交「快捷灵感」/)
    rt.render(host.React.createElement(dockEntry.Component, { sessionId: 'ses-1', useSession: sel => sel({ blank: true }) }))
    await settle(rt)
    assert.equal(rt.node, null, 'result note clears on blank session switch')
    rt.dispose()
  } finally { mock.restore() }
})

test('dock: registers generic request source on dshBot, hides bar when owned, and portals ProposalDialog to document.body', async () => {
  const prevWin = globalThis.window
  const prevDoc = globalThis.document
  const portalTargets = []
  const windowObj = { location: undefined, __ModuleLoader__: undefined, addEventListener() {}, removeEventListener() {}, dispatchEvent() {} }
  const hostDoc = createFakeDocument()
  hostDoc.body = { nodeType: 1 }
  const runtime = createReact()
  const fakeReactDOM = { createPortal(node, target) { portalTargets.push(target); return node } }
  let def = null
  windowObj.__ModuleLoader__ = { load(d) { def = d } }
  new Function('window', 'document', clientSource)(windowObj, hostDoc)
  const plugin = def.factory((id) => (id === 'react-dom' ? fakeReactDOM : runtime.React))
  const registered = {}
  const sections = []
  const disposers = []
  let reqSource = null
  let unregCount = 0
  const ctx = {
    locale: {
      register(ns, dicts) { registered[ns] = dicts; return () => {} },
      getSnapshot() { return { locale: 'zh' } },
      subscribe() { return () => {} },
      bind(ns) { return (k, p) => interpolate(registered[ns].zh[k] || k, p) },
    },
    effect(fn) { const d = fn(); if (d) disposers.push(d); return d },
    slots: { inject(_n, cb) { return cb() }, register(meta, Comp) { sections.push({ meta, Comp }); return () => {} } },
  }
  const committed = []
  const mock = installFetch((body) => {
    if (body.action === 'catalog') {
      return {
        ok: true,
        result: readyCatalog({
          libraries: [...readyCatalog().libraries, { id: 'insights', name: '认知库' }],
          pending: [{
            token: 'bt1', op: 'create', before: null, sessionId: 'ses-bot',
            after: { id: 'a2', name: 'Bot 提案', library: 'insights', tags: ['智能体'], lifecycle: 'active' },
            rel: 'insights/a2', warnings: [], expiresAt: new Date(Date.now() + 3600000).toISOString(),
          }],
        }),
      }
    }
    if (body.action === 'commit') {
      committed.push(body.input.token)
      return { ok: true, result: { id: 'a2', rel: 'insights/a2', indexed: true } }
    }
    throw new Error('unexpected ' + body.action)
  })
  try {
    windowObj.dshBot = {
      ownsSessionRequests: sid => sid === 'ses-bot',
      registerRequestSource(src) { reqSource = src; return () => { unregCount += 1 } },
    }
    plugin.apply(ctx)
    assert.ok(reqSource, 'generic request source registered')
    assert.equal(reqSource.id, 'dsh-local-assets')
    assert.equal(windowObj.__dshLocalAssets, undefined, 'no plugin-specific global bridge')
    const dockEntry = sections.find(s => s.meta.name === 'conversation.input.dock')
    globalThis.window = windowObj
    globalThis.document = hostDoc
    runtime.render(runtime.React.createElement(dockEntry.Comp, { sessionId: 'ses-bot' }))
    await settle(runtime)
    assert.equal(runtime.node, null, 'dock bar is suppressed when DK Bots owns the session')
    const items = reqSource.getItems()
    assert.equal(items.length, 1)
    assert.equal(items[0].id, 'bt1')
    assert.equal(items[0].sessionId, 'ses-bot')
    assert.equal(items[0].detail, 'Bot 提案')
    assert.equal(items[0].badge, '认知库')
    assert.equal(items[0].formatWaitLabel(2), '本地资产待确认提案（2）')
    const detailsAct = items[0].actions.find(a => a.isDetails)
    assert.equal(detailsAct.onAction(), true)
    runtime.render(runtime.React.createElement(dockEntry.Comp, { sessionId: 'ses-bot' }))
    await settle(runtime)
    assert.ok(portalTargets.includes(hostDoc.body), 'ProposalDialog Modal portals to document.body')
    assert.match(textOf(runtime.node), /确认变更提案/)
    const confirmAct = items[0].actions.find(a => a.key === 'confirm')
    await confirmAct.onAction()
    assert.deepEqual(committed, ['bt1'])
    runtime.dispose()
    for (const d of disposers) d()
    assert.equal(unregCount, 1, 'request source unregistered on dispose')
    assert.equal(detailsAct.onAction(), false, 'returns false when no dock host is mounted')
  } finally {
    globalThis.window = prevWin
    globalThis.document = prevDoc
    mock.restore()
  }
})

test('create modal: quick note defaults to the ideas library and confirm is not autofocus', async () => {
  const host = makeHost()
  const mock = installFetch((body) => {
    if (body.action === 'catalog') return { ok: true, result: readyCatalog() }
    if (body.action === 'search') return { ok: true, result: { items: [], total: 0 } }
    throw new Error('unexpected action ' + body.action)
  })
  try {
    const rt = mount(host)
    await settle(rt)
    const collect = findAll(rt.node, (n) => n.kind === 'host' && n.type === 'button' && textOf(n).trim() === '收集资产')
    assert.ok(collect.length > 0, 'collect action available')
    collect[0].props.onClick()
    rt.flush()
    assert.match(textOf(rt.node), /收集资产文件/)
    openManualCollect(rt)
    const select = findHost(rt.node, (n) => n.type === 'select' && n.props.id === 'la-c-library')
    assert.ok(select, 'library select rendered')
    assert.equal(findHost(rt.node, n => n.props.id === 'la-c-entry'), null)
    assert.doesNotMatch(textOf(rt.node), /bindings/)
    assert.equal(select.props.value, 'ideas', 'quick notes start in ideas, not experience')
    const submit = findButton(rt.node, '生成新建提案')
    assert.ok(submit)
    assert.equal(submit.props['data-autofocus'], undefined, 'create confirm is not autofocused')
    rt.dispose()
  } finally { mock.restore() }
})

test('create modal: an empty filtered library shows its collect state and collect defaults to it', async t => {
  const { mock, rt } = await bootReady(({ action }) => {
    if (action === 'catalog') return { ok: true, result: readyCatalog({ libraries: [...readyCatalog().libraries, { id: 'tools', name: '工具库' }] }) }
    if (action === 'search') return { ok: true, result: { items: [], total: 0 } }
    throw new Error('unexpected action ' + action)
  }, makeHost())
  t.after(() => { rt.dispose(); mock.restore() })
  assert.equal(findButton(rt.node, '重命名'), null)
  const toolsChip = findAll(rt.node, n => n.kind === 'host' && n.type === 'button' && textOf(n).trim() === '工具库')[0]
  assert.ok(toolsChip, 'specific library filter available')
  toolsChip.props.onClick()
  await settle(rt)
  const active = findAll(rt.node, n => n.kind === 'host' && n.type === 'button' && /\bla-chip-active\b/.test(n.props.className || ''))
  assert.equal(active.length, 1)
  assert.match(textOf(active[0]), /工具库/)
  assert.match(textOf(rt.node), /资产库还是空的/)
  assert.ok(findButton(rt.node, '重命名'), 'rename is offered for the selected library')
  const emptyCollect = findAll(rt.node, n => n.kind === 'host' && n.type === 'button' && textOf(n).trim() === '收集资产')
  assert.equal(emptyCollect.length, 2, 'both the header and the empty library state offer collect')
  emptyCollect[0].props.onClick()
  rt.flush()
  assert.equal(findHost(rt.node, n => n.props.id === 'la-i-library').props.value, 'tools', 'intake defaults to the active library filter')
  openManualCollect(rt)
  assert.equal(findHost(rt.node, n => n.props.id === 'la-c-library').props.value, 'tools', 'manual collect defaults to the active library filter')
})

/* ------------------------------------------------------------------ */
/* Host-path intake: auto classify + dedup + five fields, direct commit */
/* ------------------------------------------------------------------ */
test('intake helpers: parse host paths, build input and classify results', () => {
  const host = makeHost()
  const H = host.helpers
  assert.deepEqual(H.parseIntakePaths(' /a/one.md \n\n"/b/two words.md"\n/a/one.md'), ['/a/one.md', '/b/two words.md'], 'one path per line, dedup, quotes keep spaces')
  assert.deepEqual(H.parseIntakePaths('"/x a.md" "/y b.md"'), ['/x a.md', '/y b.md'])
  assert.deepEqual(H.parseIntakePaths(''), [])
  assert.deepEqual(H.buildIntakeInput(' /a/one.md ', '', false), { sourceFile: '/a/one.md' }, 'no library when auto, evidence omitted')
  assert.deepEqual(H.buildIntakeInput('/a/one.md', 'tools', true), { sourceFile: '/a/one.md', library: 'tools', evidence: true })
  assert.equal(H.buildIntakeInput('  ', '', false), null)
  assert.deepEqual(H.classifyIntakeResult({ committed: true, receipt: { id: 'a1', rel: 'tools/a1', indexed: true } }), { kind: 'committed', receipt: { id: 'a1', rel: 'tools/a1', indexed: true } })
  assert.equal(H.classifyIntakeResult({ committed: false, token: 't1', op: 'update' }).kind, 'duplicate')
  assert.equal(H.classifyIntakeResult({}).kind, 'failed', 'unexpected payload is a failure, not a commit')
  const run = H.runIntakeQueue([{ path: '/a', input: { sourceFile: '/a' } }, { path: '/b', input: { sourceFile: '/b' } }], (input) => {
    if (input.sourceFile === '/a') return Promise.reject(Object.assign(new Error('boom'), { code: 'X' }))
    return Promise.resolve({ committed: true, receipt: { id: 'b1', rel: 'ideas/b1', indexed: false } })
  })
  return run.then((results) => {
    assert.equal(results[0].kind, 'failed'); assert.equal(results[0].message, 'boom'); assert.equal(results[0].code, 'X')
    assert.equal(results[1].kind, 'committed'); assert.equal(results[1].path, '/b')
    assert.deepEqual(H.summarizeIntake(results), { committed: 1, duplicate: 0, failed: 1 })
    assert.deepEqual(H.summarizeIntake([]), { committed: 0, duplicate: 0, failed: 0 })
  })
})

test('intake: normal entry explains model content notice, sends nothing until the explicit button, then batches one by one with an error summary', async t => {
  const dup = { committed: false, token: 'dup-1', op: 'update', rel: 'tools/a2', before: { id: 'a2', name: '旧名', library: 'tools', tags: [] }, after: { id: 'a2', name: '新名', library: 'tools', tags: [] }, expiresAt: new Date(Date.now() + 600000).toISOString() }
  const catalog = readyCatalog({ pending: [dup] })
  const { mock, rt } = await bootReady(({ action, input }) => {
    if (action === 'catalog') return { ok: true, result: catalog }
    if (action === 'search') return { ok: true, result: { items: [], total: 0 } }
    if (action === 'intake') {
      if (input.sourceFile === '/host/a.md') return { ok: true, result: { committed: true, receipt: { id: 'a1', rel: 'tools/a1', indexed: true } } }
      if (input.sourceFile === '/host/dup.md') return { ok: true, result: dup }
      if (input.sourceFile === '/host/bad.md') return { ok: false, error: { code: 'FILE_NOT_FOUND', message: '文件不存在' } }
      throw new Error('unexpected file ' + input.sourceFile)
    }
    if (action === 'reject') return { ok: true, result: { rejected: true } }
    throw new Error('unexpected action ' + action)
  }, makeHost())
  t.after(() => { rt.dispose(); mock.restore() })

  const header = findAll(rt.node, (n) => n.kind === 'host' && n.type === 'button' && textOf(n).trim() === '收集资产')[0]
  header.props.onClick()
  rt.flush()
  const text = textOf(rt.node)
  assert.match(text, /可读文本内容.*配置的模型/, 'model content notice is explicit')
  assert.match(text, /仅支持 UTF-8 编码的纯文本文件，单个不超过 256 KiB/, 'only UTF-8 text <= 256 KiB is supported')
  assert.match(text, /其他格式.*不会被自动归档或发送，请改用手动收集/, 'no automatic archiving of other formats')
  assert.doesNotMatch(text, /只按元数据归档/, 'old metadata-only archiving copy is gone')
  assert.equal(findAll(rt.node, (n) => n.kind === 'host' && n.type === 'button' && textOf(n).trim() === '跳过').length, 0, 'no skip button before any result')
  assert.match(text, /改用手动收集/, 'manual collection remains an option')
  assert.equal(findButton(rt.node, '使用模型整理并入库').props.disabled || false, false)
  assert.equal(mock.calls.filter((c) => c.body.action === 'intake').length, 0, 'opening the dialog sends nothing')

  findHost(rt.node, (n) => n.props.id === 'la-i-library').props.onChange({ target: { value: 'tools' } })
  findHost(rt.node, (n) => n.props.id === 'la-i-paths').props.onChange({ target: { value: '/host/a.md\n/host/dup.md\n/host/bad.md' } })
  rt.flush()
  findHost(rt.node, (n) => n.props.id === 'la-intake-form').props.onSubmit({ preventDefault() {} })
  await settle(rt, 12)
  const sent = mock.calls.filter((c) => c.body.action === 'intake').map((c) => c.body.input)
  assert.deepEqual(sent, [
    { sourceFile: '/host/a.md', library: 'tools' },
    { sourceFile: '/host/dup.md', library: 'tools' },
    { sourceFile: '/host/bad.md', library: 'tools' },
  ], 'host paths and library sent; evidence never sent here')
  assert.deepEqual(catalog.pending, [dup], 'no extra confirmation: intake result is returned, nothing else dispatched')
  const done = textOf(rt.node)
  assert.match(done, /入库 1 条，重复待定 1 条，失败 1 条/)
  assert.match(done, /已入库 · tools\/a1（已建索引）/)
  assert.match(done, /\/host\/bad.md：文件不存在/)
  assert.match(done, /重复：新名 · tools|重复：新名 · 工具库/)
  const rows = findAll(rt.node, (n) => n.kind === 'host' && n.props['data-intake-row'])
  assert.equal(rows.filter((n) => n.props['data-intake-row'] === 'committed').length, 1)
  assert.equal(rows.filter((n) => n.props['data-intake-row'] === 'duplicate').length, 1)
  assert.equal(rows.filter((n) => n.props['data-intake-row'] === 'failed').length, 1)

  findButton(rt.node, '选择更新 / 保留 / 跳过').props.onClick()
  rt.flush()
  assert.match(textOf(rt.node), /确认提交/, 'duplicate reuses the standard proposal dialog')
  assert.match(textOf(rt.node), /只会更新这条资产的描述信息，保留原文件，不会导入你这次选择的新文件/, 'update keeps the original file and is labelled')
  assert.equal(findButton(rt.node, '手动编辑并替换文件'), null, 'no non-existent manual file replacement entry')
  assert.equal(findButton(rt.node, '确认提交').props.disabled || false, false, 'update is selectable for a duplicate with an attachment')
  await (async () => { findButton(rt.node, '放弃提案').props.onClick(); await settle(rt, 8) })()
  assert.match(textOf(rt.node), /已跳过，保持现有资产不变/)
  assert.match(textOf(rt.node), /入库 1 条，重复待定 0 条，失败 1 条；已跳过 1 条/, 'summary follows the rejected duplicate')
  const rejected = mock.calls.filter((c) => c.body.action === 'reject')
  assert.equal(rejected.length, 1, 'skip/reject dispatches the existing reject for the token')
  assert.equal(rejected[0].body.input.token, 'dup-1')
  rt.dispose()
})

test('intake: duplicate can be updated through the std dialog, and a skipped row does not block the rest of the batch', async t => {
  const mk = (token, name) => ({ committed: false, token, op: 'update', rel: 'tools/' + name, before: { id: name, name: '旧' + name, library: 'tools', tags: [] }, after: { id: name, name, library: 'tools', tags: [] }, expiresAt: new Date(Date.now() + 600000).toISOString() })
  const { mock, rt } = await bootReady(({ action, input }) => {
    if (action === 'catalog') return { ok: true, result: readyCatalog() }
    if (action === 'search') return { ok: true, result: { items: [], total: 0 } }
    if (action === 'intake') {
      if (input.sourceFile === '/h/one.md') return { ok: true, result: mk('t1', 'one') }
      if (input.sourceFile === '/h/two.md') return { ok: true, result: mk('t2', 'two') }
    }
    if (action === 'commit') return { ok: true, result: { id: 'one', indexed: true } }
    throw new Error('unexpected ' + action)
  }, makeHost())
  t.after(() => { rt.dispose(); mock.restore() })
  findButton(rt.node, '收集资产').props.onClick(); rt.flush()
  findHost(rt.node, (n) => n.props.id === 'la-i-paths').props.onChange({ target: { value: '/h/one.md\n/h/two.md' } })
  rt.flush()
  findHost(rt.node, (n) => n.props.id === 'la-intake-form').props.onSubmit({ preventDefault() {} })
  await settle(rt, 8)
  assert.match(textOf(rt.node), /入库 0 条，重复待定 2 条，失败 0 条/)
  const edits = findAll(rt.node, (n) => n.kind === 'host' && n.type === 'button' && textOf(n).includes('选择更新 / 保留 / 跳过'))
  assert.equal(edits.length, 2, 'each duplicate has its own decision entry')
  edits[1].props.onClick(); rt.flush()
  findButton(rt.node, '确认提交').props.onClick(); await settle(rt, 8)
  assert.equal(mock.calls.filter((c) => c.body.action === 'commit').length, 1)
  assert.equal(mock.calls.find((c) => c.body.action === 'commit').body.input.token, 't2')
  assert.match(textOf(rt.node), /入库 0 条，重复待定 1 条，失败 0 条；已跳过 0 条，已处理 1 条/, 'summary follows the committed duplicate')
  const after = findAll(rt.node, (n) => n.kind === 'host' && n.type === 'button' && textOf(n).includes('选择更新 / 保留 / 跳过'))
  assert.equal(after.length, 1, 'handled duplicate leaves the pending choices')
  rt.dispose()
})

test('intake: duplicate items without a token render as waiting rows instead of failing the batch', async t => {
  const { mock, rt } = await bootReady(({ action, input }) => {
    if (action === 'catalog') return { ok: true, result: readyCatalog() }
    if (action === 'search') return { ok: true, result: { items: [], total: 0 } }
    if (action === 'intake') return { ok: true, result: { committed: false, duplicate: true, items: [{ after: { name: '同名', library: 'ideas' } }], total: 1, groups: [] } }
    throw new Error('unexpected ' + action)
  }, makeHost())
  t.after(() => { rt.dispose(); mock.restore() })
  findButton(rt.node, '收集资产').props.onClick(); rt.flush()
  findHost(rt.node, (n) => n.props.id === 'la-i-paths').props.onChange({ target: { value: '/h/x.md' } })
  rt.flush()
  findHost(rt.node, (n) => n.props.id === 'la-intake-form').props.onSubmit({ preventDefault() {} })
  await settle(rt, 8)
  assert.match(textOf(rt.node), /入库 0 条，重复待定 1 条，失败 0 条/)
  assert.match(textOf(rt.node), /同名 · ideas|同名 · 想法库/)
  assert.equal(findButton(rt.node, '选择更新 / 保留 / 跳过'), null, 'no token, no proposal dialog entry')
  assert.equal(findButton(rt.node, '跳过'), null, 'a token-less duplicate is not silently skipped')
  rt.dispose()
})

test('intake: duplicate update with an attached replacement file opens the real ProposalDialog without any replace-file option', async t => {
  const attachment = { mode: 'managed', file: 'originals/notes.md', sha256: 'f'.repeat(64), size: 321 }
  const before = { id: 'a9', name: '笔记', library: 'tools', lifecycle: 'active', tags: ['笔记'], storage: { mode: 'reference', root: 'docs', path: 'notes.md' }, summary: '旧摘要' }
  const after = { ...before, summary: '新摘要', tags: ['笔记', '整理'], storage: attachment }
  const dup = { committed: false, duplicate: true, token: 'dup-att', op: 'update', rel: 'tools/a9', before, after, sourceFile: '/host/notes.md', sourceDigest: 'd'.repeat(64), warnings: [], expiresAt: new Date(Date.now() + 600000).toISOString() }
  const { mock, rt } = await bootReady(({ action, input }) => {
    if (action === 'catalog') return { ok: true, result: readyCatalog() }
    if (action === 'search') return { ok: true, result: { items: [], total: 0 } }
    if (action === 'intake') return { ok: true, result: dup }
    if (action === 'commit') return { ok: true, result: { id: 'a9', indexed: true } }
    throw new Error('unexpected ' + action)
  }, makeHost())
  t.after(() => { rt.dispose(); mock.restore() })
  findButton(rt.node, '收集资产').props.onClick(); rt.flush()
  findHost(rt.node, (n) => n.props.id === 'la-i-paths').props.onChange({ target: { value: '/host/notes.md' } })
  rt.flush()
  findHost(rt.node, (n) => n.props.id === 'la-intake-form').props.onSubmit({ preventDefault() {} })
  await settle(rt, 8)
  findButton(rt.node, '选择更新 / 保留 / 跳过').props.onClick(); rt.flush()
  const dialogs = findAll(rt.node, (n) => n.kind === 'host' && n.props.role === 'dialog')
  const dialog = dialogs.find((n) => textOf(n).includes('只会更新这条资产的描述信息'))
  assert.ok(dialog, 'proposal dialog is open')
  const dialogText = textOf(dialog)
  assert.match(dialogText, /资产 ID|资产ID|a9/, 'standard proposal fields are shown')
  assert.match(dialogText, /旧摘要/, 'before value of the description is shown')
  assert.match(dialogText, /新摘要/, 'after value of the description is shown')
  assert.match(dialogText, /存储方式/, 'storage change is part of the diff')
  assert.match(textOf(dialog), /编辑描述/, 'op is update')
  assert.match(textOf(dialog), /只会更新这条资产的描述信息，保留原文件，不会导入你这次选择的新文件/)
  assert.match(textOf(dialog), /\/host\/notes\.md/, 'source file is shown')
  assert.match(textOf(dialog), /新摘要/, 'proposed description diff is shown')
  assert.equal(findButton(dialog, '手动编辑并替换文件'), null, 'manually replacing the file is not offered')
  assert.equal(findAll(dialog, (n) => n.kind === 'host' && n.type === 'button' && textOf(n).includes('替换')).length, 0)
  const confirm = findButton(dialog, '确认提交')
  assert.equal(!!confirm.props.disabled, false, 'update can be chosen')
  confirm.props.onClick(); await settle(rt, 8)
  const commit = mock.calls.find((c) => c.body.action === 'commit')
  assert.equal(commit.body.input.token, 'dup-att')
  assert.deepEqual(Object.keys(commit.body.input), ['token'], 'update keeps the original file; no new attachment is sent for commit')
  rt.dispose()
})

test('intake: row skip calls reject, keeps the duplicate pending and the summary unchanged when reject fails', async t => {
  const dup = { committed: false, token: 'dup-err', op: 'update', rel: 'tools/a2', before: { id: 'a2', name: '旧名', library: 'tools', tags: [] }, after: { id: 'a2', name: '新名', library: 'tools', tags: [] }, expiresAt: new Date(Date.now() + 600000).toISOString() }
  let rejectCalls = 0
  const { mock, rt } = await bootReady(({ action }) => {
    if (action === 'catalog') return { ok: true, result: readyCatalog() }
    if (action === 'search') return { ok: true, result: { items: [], total: 0 } }
    if (action === 'intake') return { ok: true, result: dup }
    if (action === 'reject') {
      rejectCalls++
      if (rejectCalls === 1) return { ok: false, error: { code: 'TOKEN_EXPIRED', message: '提案已过期' } }
      return { ok: true, result: { rejected: true } }
    }
    throw new Error('unexpected ' + action)
  }, makeHost())
  t.after(() => { rt.dispose(); mock.restore() })
  findButton(rt.node, '收集资产').props.onClick(); rt.flush()
  findHost(rt.node, (n) => n.props.id === 'la-i-paths').props.onChange({ target: { value: '/h/x.md' } })
  rt.flush()
  findHost(rt.node, (n) => n.props.id === 'la-intake-form').props.onSubmit({ preventDefault() {} })
  await settle(rt, 8)
  assert.match(textOf(rt.node), /入库 0 条，重复待定 1 条，失败 0 条/)
  const rowSkip = () => findAll(rt.node, (n) => n.kind === 'host' && n.type === 'button' && textOf(n).trim() === '跳过')[0]
  rowSkip().props.onClick(); await settle(rt, 8)
  assert.equal(rejectCalls, 1, 'row skip dispatches reject for the token')
  assert.equal(mock.calls.filter((c) => c.body.action === 'reject')[0].body.input.token, 'dup-err')
  assert.match(textOf(rt.node), /跳过失败：提案已过期/, 'reject error is shown')
  assert.match(textOf(rt.node), /入库 0 条，重复待定 1 条，失败 0 条/)
  assert.ok(rowSkip(), 'row stays pending after a failed skip')
  assert.equal(rowSkip().props.disabled, false, 'skip can be retried')
  rowSkip().props.onClick(); await settle(rt, 8)
  assert.equal(rejectCalls, 2)
  assert.match(textOf(rt.node), /入库 0 条，重复待定 0 条，失败 0 条；已跳过 1 条/)
  assert.equal(rowSkip(), undefined, 'skipped row has no more choices')
  rt.dispose()
})
