import assert from 'node:assert/strict'
import {mkdtemp, mkdir, realpath, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {Readable} from 'node:stream'
import {apply} from '../index.js'

const ROUTE_PATH = '/local-assets/api/dispatch'
const PORT = 43123
const MAX_BODY_BYTES = 2 * 1024 * 1024
const OWNER = Object.freeze({principal: Object.freeze({kind: 'owner'})})
const ENTRY_NAME = 'open_assets'
const BUSINESS_TOOL_NAMES = ['asset_catalog', 'asset_tags', 'asset_search', 'asset_read', 'asset_plan', 'asset_receipt']

function makeContext(services = ['tools', 'skills', 'webServer']) {
  // Scope-aware registry. Unscoped get()/getAll() list every registered tool; an exact
  // Agent identity sees unscoped registrations plus whatever is explicitly added for
  // that Agent (on-demand activation). `include(registry)` feeds the on-demand path.
  const state = {
    tools: new Map(), // unscoped registrations (outer registry)
    skills: new Map(),
    routes: new Map(),
    disposers: [],
    sections: [],
    sources: [], // registries passed to include()
  }
  const has = name => services.includes(name)
  state.listeners = new Map()
  const registry = {
    register(definition) {
      assert.ok(!state.tools.has(definition.name), `duplicate tool ${definition.name}`)
      state.tools.set(definition.name, definition)
      return () => state.tools.delete(definition.name)
    },
    include(source) {
      assert.equal(typeof source.get, 'function')
      assert.equal(typeof source.getAll, 'function')
      state.sources.push(source)
      return () => {
        const at = state.sources.indexOf(source)
        if (at >= 0) state.sources.splice(at, 1)
      }
    },
    get(name, agent) {
      if (state.tools.has(name)) return state.tools.get(name)
      for (const source of state.sources) {
        const entry = source.get(name, agent)
        if (entry) return entry
      }
      return undefined
    },
    getAll(agent) {
      if (agent === undefined) {
        const all = [...state.tools.values()]
        for (const source of state.sources) all.push(...source.getAll())
        return all
      }
      const scoped = []
      for (const source of state.sources) scoped.push(...source.getAll(agent))
      return scoped
    },
  }
  const ctx = {
    on(event, listener) { state.listeners.set(event, listener) },
    tools: has('tools') ? registry : undefined,
    skills: has('skills') ? {
      register(skill) {
        assert.ok(!state.skills.has(skill.name), `duplicate skill ${skill.name}`)
        state.skills.set(skill.name, skill)
        return () => state.skills.delete(skill.name)
      },
    } : undefined,
    webServer: has('webServer') ? {
      protocol: 'http:',
      port: PORT,
      register(route) {
        assert.ok(!state.routes.has(route.path), `duplicate route ${route.path}`)
        state.routes.set(route.path, route)
        return () => state.routes.delete(route.path)
      },
    } : undefined,
    effect(body) {
      const disposer = body()
      if (typeof disposer === 'function') state.disposers.push(disposer)
      return disposer
    },
    inject(names, callback) {
      if (names.every(name => ctx[name])) callback(ctx)
    },
  }
  state.registry = registry
  return {ctx, state, registry}
}

async function disposeState(state) {
  for (const disposer of state.disposers.splice(0).reverse()) await disposer()
}

async function fixture(t, profile, agentLibraries=['ideas','experience'], options = {}) {
  const parent = await realpath(tmpdir())
  const base = await mkdtemp(join(parent, 'local-assets-host-'))
  const root = join(base, 'assets')
  await mkdir(root)
  const {ctx, state, registry} = makeContext(options.services)
  if (options.systemPrompt) {
    ctx.systemPrompt = {
      section(definition) {
        state.sections.push(definition)
        return () => { const i = state.sections.indexOf(definition); if (i >= 0) state.sections.splice(i, 1) }
      },
    }
  }
  ctx.get = name => name === 'profileContext' && profile ? {name: profile} : ctx[name]
  apply(ctx, {root, agentLibraries})
  let closed = false
  const cleanup = async () => {
    if (closed) return
    closed = true
    await disposeState(state)
    assert.equal(resolve(base,'..'),parent)
    assert.match(base.split('/').pop(),/^local-assets-host-\w+$/)
    await rm(base, {recursive: true, force: true})
  }
  t.after(cleanup)
  return {base, root, state, ctx, cleanup, registry, agentScope}
}

/**
 * Minimal Agent harness: an exact Agent identity (empty object mock), the entry
 * activation call, and scoped tool lookup. Business tools are only reachable for
 * the identity that activated open_assets.
 */
function agentScope(state, agent = {}) {
  return {
    agent,
    async open() {
      const entry = state.tools.get(ENTRY_NAME)
      assert.ok(entry, 'open_assets entry is not registered')
      return entry.execute({}, {agent})
    },
    // Bound executor: every call carries this exact Agent identity as exec.agent, which
    // the on-demand helper uses to decide activation and execution scope.
    tool(name) {
      const def = state.registry.get(name, agent)
      if (!def) return undefined
      return {
        ...def,
        execute: (input, exec = {}) => def.execute(input, {agent, ...exec}),
      }
    },
    raw(name) {
      return state.registry.get(name, agent)
    },
    names() {
      return state.registry.getAll(agent).map(def => def.name)
    },
  }
}

function response() {
  return {
    statusCode: undefined,
    headers: undefined,
    body: '',
    writableEnded: false,
    destroyed: false,
    writeHead(status, headers) {
      this.statusCode = status
      this.headers = headers
      return this
    },
    end(chunk) {
      if (Buffer.isBuffer(chunk)) this.body = chunk
      else if (chunk !== undefined && chunk !== null) this.body += String(chunk)
      this.writableEnded = true
      return this
    },
  }
}

async function post(state, payload, options = {}) {
  const raw = options.raw !== undefined ? options.raw : JSON.stringify(payload)
  const headers = {
    host: `127.0.0.1:${PORT}`,
    origin: `http://127.0.0.1:${PORT}`,
    'content-type': 'application/json',
    'x-local-assets-request': '1',
    'sec-fetch-site': 'same-origin',
    'content-length': String(Buffer.byteLength(raw)),
  }
  for (const [name, value] of Object.entries(options.headers ?? {})) {
    if (value === undefined) delete headers[name]
    else headers[name] = value
  }
  const req = Readable.from(raw.length ? [Buffer.from(raw)] : [])
  req.method = options.method ?? 'POST'
  req.url = ROUTE_PATH
  req.headers = headers
  req.socket = options.remoteAddress === null ? {} : {remoteAddress: options.remoteAddress ?? '127.0.0.1'}
  const peer = 'peer' in options ? options.peer : OWNER
  const route = state.routes.get(ROUTE_PATH)
  assert.ok(route, 'bridge route is not registered')
  const res = response()
  await route.handler(req, res, peer)
  let body = null
  if (res.body) {
    try {
      body = JSON.parse(res.body)
    } catch {
      body = undefined
    }
  }
  return {status: res.statusCode, headers: res.headers, body, raw: res.body}
}

export {makeContext,disposeState,fixture,post,agentScope,ENTRY_NAME,BUSINESS_TOOL_NAMES,ROUTE_PATH,PORT,MAX_BODY_BYTES,OWNER}
