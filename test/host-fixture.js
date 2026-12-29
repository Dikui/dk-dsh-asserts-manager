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
function makeContext(services = ['tools', 'skills', 'webServer']) {
  const state = {tools: new Map(), skills: new Map(), routes: new Map(), disposers: []}
  const has = name => services.includes(name)
  const ctx = {
    tools: has('tools') ? {
      register(definition) {
        assert.ok(!state.tools.has(definition.name), `duplicate tool ${definition.name}`)
        state.tools.set(definition.name, definition)
        return () => state.tools.delete(definition.name)
      },
    } : undefined,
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
  return {ctx, state}
}

async function disposeState(state) {
  for (const disposer of state.disposers.splice(0).reverse()) await disposer()
}

async function fixture(t, profile, agentLibraries=['ideas','experience']) {
  const parent = await realpath(tmpdir())
  const base = await mkdtemp(join(parent, 'local-assets-host-'))
  const root = join(base, 'assets')
  await mkdir(root)
  const {ctx, state} = makeContext()
  ctx.get = name => name === 'profileContext' && profile ? {name: profile} : undefined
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
  return {base, root, state, ctx, cleanup}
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

export {makeContext,disposeState,fixture,post,ROUTE_PATH,PORT,MAX_BODY_BYTES,OWNER}
