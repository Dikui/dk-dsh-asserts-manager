import test from 'node:test'
import assert from 'node:assert/strict'
import { installOnDemand } from '../on-demand.js'

const OPENER = 'open_assets'
const MARKER = `${OPENER}: enabled`
const INSTRUCTIONS = 'GUIDE_TEXT'
const TOOL_NAMES = ['tool_a', 'tool_b']

function makeHarness({ guided = true, existing = [] } = {}) {
  const tools = new Map()
  const sources = []
  const sections = []
  const listeners = new Map()
  const disposers = []
  const agentMap = new Map()
  const agentList = [...existing]
  for (const agent of agentList) {
    const id = agent?.session?.id ?? agent?.session?.header?.id
    if (id !== undefined) agentMap.set(id, agent)
  }

  const registry = {
    register(def) {
      tools.set(def.name, def)
      return () => tools.delete(def.name)
    },
    include(source) {
      sources.push(source)
      return () => {
        const i = sources.indexOf(source)
        if (i >= 0) sources.splice(i, 1)
      }
    },
    get(name, agent) {
      if (tools.has(name)) return tools.get(name)
      for (const source of sources) {
        const found = source.get(name, agent)
        if (found) return found
      }
      return undefined
    },
    getAll(agent) {
      const out = []
      for (const source of sources) out.push(...source.getAll(agent))
      return out
    },
  }

  const services = {
    agents: {
      get: id => agentMap.get(id),
      list: () => [...agentList],
    },
  }
  if (guided) {
    services.systemPrompt = {
      section(def) {
        sections.push(def)
        return () => {
          const i = sections.indexOf(def)
          if (i >= 0) sections.splice(i, 1)
        }
      },
    }
  }

  const ctx = {
    tools: registry,
    get: name => services[name],
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') disposers.push(dispose)
      return dispose
    },
    on(event, fn) {
      if (!listeners.has(event)) listeners.set(event, [])
      listeners.get(event).push(fn)
    },
  }

  const ok = installOnDemand(ctx, {
    name: OPENER,
    description: 'open test tools',
    tools: TOOL_NAMES.map(name => ({
      name,
      description: name,
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      output: { schema: { type: 'string' }, render: (_, text) => [{ type: 'text', text }] },
      execute: async () => `ran:${name}`,
    })),
    instructions: INSTRUCTIONS,
  })
  assert.equal(ok, true)

  const emit = (event, ...args) => {
    const fns = listeners.get(event) ?? []
    let last
    for (const fn of fns) last = fn(...args)
    return last
  }
  const addAgent = agent => {
    agentList.push(agent)
    const id = agent?.session?.id ?? agent?.session?.header?.id
    if (id !== undefined) agentMap.set(id, agent)
  }
  const open = agent => tools.get(OPENER).execute({}, { agent })
  const toolNames = agent => registry.getAll(agent).map(t => t.name).sort()
  const sectionText = agent => sections[0]?.text({ scope: agent }) ?? ''
  const rawTool = (name, agent) => registry.get(name, agent) ?? sources[0].get(name)
  return { ctx, registry, listeners, sections, emit, addAgent, open, toolNames, sectionText, rawTool, services }
}

const msgUser = (seq, text, extra = {}) => ({
  seq, type: 'user/message', surfaceOp: 'append',
  data: { id: `u-${seq}`, role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text }] },
  ...extra,
})
const msgSys = (seq, text = 'sys', extra = {}) => ({
  seq, type: 'system/message', surfaceOp: 'append',
  data: { message: { role: 'system', source: { kind: 'system-prompt' }, content: [{ type: 'text', text }] } },
  ...extra,
})
const msgAssistant = (seq, text = 'ok', extra = {}) => ({
  seq, type: 'assistant/message', surfaceOp: 'append',
  data: { message: { role: 'assistant', content: [{ type: 'text', text }] } },
  ...extra,
})
const toolCall = (seq, callId, name = OPENER) => ({
  seq, type: 'tool/call', data: { callId, name },
})
const toolResult = (seq, callId, text = MARKER, isError = false, extra = {}) => ({
  seq, type: 'tool/result', surfaceOp: 'append',
  data: { message: { toolCallId: callId, isError, content: [{ type: 'text', text }] } },
  ...extra,
})
const rewindUser = (seq, startSeq, endSeq, sourceEventSeqs) => ({
  seq, type: 'user/message',
  surfaceOp: { op: 'replace', startSeq, endSeq },
  ...(sourceEventSeqs === undefined ? {} : { sourceEventSeqs }),
  data: { id: `rewind-${startSeq}`, role: 'user', source: { kind: 'context-tree-rewind' }, content: [{ type: 'text', text: 'Conversation rewound.' }] },
})
const rewindLegacyDev = (seq, startSeq, endSeq, sourceEventSeqs, content = []) => ({
  seq, type: 'developer/message',
  surfaceOp: { op: 'replace', startSeq, endSeq },
  ...(sourceEventSeqs === undefined ? {} : { sourceEventSeqs }),
  data: { message: { role: 'developer', source: { kind: 'context-tree-rewind' }, content } },
})
const deferred = () => {
  let resolve, reject
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

test('live rewind before activation unloads tools synchronously via session tracking and agents.get', async () => {
  const h = makeHarness()
  const events1 = [msgSys(0), msgUser(1, 'open'), toolCall(2, 'c1'), toolResult(3, 'c1'), msgAssistant(4)]
  const session1 = { id: 's1', inheritedEventCount: 0, snapshotEvents: () => events1 }
  const agent1 = { session: session1 }
  await h.emit('agent/created', { agent: agent1, source: 'new' })
  assert.equal(await h.open(agent1), MARKER)
  assert.deepEqual(h.toolNames(agent1), TOOL_NAMES)
  assert.equal(h.sectionText(agent1), INSTRUCTIONS)

  const rw1 = rewindUser(5, 1, 4, [1, 2, 3, 4])
  events1.push(rw1)
  h.emit('session/event', session1, rw1)
  // Must take effect synchronously before any await.
  assert.deepEqual(h.toolNames(agent1), [])
  assert.equal(h.sectionText(agent1), '')
  await assert.rejects(h.rawTool('tool_a', agent1).execute({}, { agent: agent1 }), /Call open_assets first/)

  // Also resolve an agent registered only in service('agents').get(session.id) (e.g., created before tracking).
  const events2 = [msgSys(0), msgUser(1, 'open'), toolCall(2, 'c2'), toolResult(3, 'c2'), msgAssistant(4)]
  const session2 = { id: 's2', inheritedEventCount: 0, snapshotEvents: () => events2 }
  const agent2 = { session: session2 }
  h.addAgent(agent2)
  assert.equal(await h.open(agent2), MARKER)
  assert.deepEqual(h.toolNames(agent2), TOOL_NAMES)
  const rw2 = rewindUser(5, 1, 4, [1, 2, 3, 4])
  // Deliver trigger event before snapshot includes it; withTriggerEvent must still fold it.
  h.emit('session/event', session2, rw2)
  assert.deepEqual(h.toolNames(agent2), [])
  assert.equal(h.sectionText(agent2), '')
})

test('async-only session registers agent/pre-step unconditionally and waits before next step', async () => {
  const h = makeHarness({ existing: [] })
  assert.ok((h.listeners.get('agent/pre-step')?.length ?? 0) > 0)
  let gate = null
  const readCalls = []
  const events = [msgSys(0), msgUser(1, 'open'), toolCall(2, 'c1'), toolResult(3, 'c1'), msgAssistant(4)]
  const session = {
    id: 'async-s1',
    inheritedEventCount: 0,
    readEvents: async start => { readCalls.push(start); if (gate) await gate.promise; return events },
  }
  const agent = { session }
  await h.emit('agent/created', { agent, source: 'new' })
  readCalls.length = 0
  assert.equal(await h.open(agent), MARKER)
  assert.deepEqual(h.toolNames(agent), TOOL_NAMES)

  gate = deferred()
  // Un-emitted event forces a seq gap so this rewind hits the out-of-sync async fallback path.
  const missed = msgUser(5, 'missed')
  const rw = rewindUser(6, 1, 5, [1, 3, 4, 5])
  events.push(missed, rw)
  h.emit('session/event', session, rw)
  // Async fallback must conservatively hide tools immediately while in flight.
  assert.deepEqual(h.toolNames(agent), [])
  assert.equal(h.sectionText(agent), '')

  let nextRan = false
  const stepDone = h.emit('agent/pre-step', { agent }, async () => {
    nextRan = true
    assert.deepEqual(h.toolNames(agent), [])
    assert.equal(h.sectionText(agent), '')
    return 'step-ok'
  })
  await Promise.resolve()
  assert.equal(nextRan, false)
  gate.resolve()
  assert.equal(await stepDone, 'step-ok')
  assert.equal(nextRan, true)
  assert.deepEqual(readCalls, [0])

  // Partial async rewind (with seq gap): collapses to [] while pending, restores tools once pre-step settles.
  await h.open(agent)
  assert.deepEqual(h.toolNames(agent), TOOL_NAMES)
  const uLaterOpen = msgUser(7, 'reopen')
  const cLater = toolCall(8, 'c2')
  const rLater = toolResult(9, 'c2')
  const uLater = msgUser(10, 'later')
  const aLater = msgAssistant(11, 'later-reply')
  const missed2 = msgUser(12, 'missed2')
  const rwLater = rewindUser(13, 10, 12, [10, 11, 12])
  events.push(uLaterOpen, cLater, rLater, uLater, aLater, missed2, rwLater)
  gate = deferred()
  h.emit('session/event', session, rwLater)
  assert.deepEqual(h.toolNames(agent), [])
  assert.equal(h.sectionText(agent), '')
  let laterNextRan = false
  const laterDone = h.emit('agent/pre-step', { agent }, async () => {
    laterNextRan = true
    assert.deepEqual(h.toolNames(agent), TOOL_NAMES)
    assert.equal(h.sectionText(agent), INSTRUCTIONS)
    return 'later-ok'
  })
  await Promise.resolve()
  assert.equal(laterNextRan, false)
  gate.resolve()
  assert.equal(await laterDone, 'later-ok')
  assert.equal(laterNextRan, true)
})

test('rewind to a turn after activation keeps tools enabled live and on cold restore', async () => {
  const events = [
    msgSys(0),
    msgUser(1, 'open'), toolCall(2, 'c1'), toolResult(3, 'c1'), msgAssistant(4),
    msgUser(5, 'later'), msgAssistant(6),
  ]
  const rw = rewindUser(7, 5, 6, [5, 6])
  events.push(rw)
  const session = { id: 'after', inheritedEventCount: 0, snapshotEvents: () => events }
  const h = makeHarness()
  const agent = { session }
  await h.emit('agent/created', { agent, source: 'new' })
  await h.open(agent)
  h.emit('session/event', session, rw)
  assert.deepEqual(h.toolNames(agent), TOOL_NAMES)
  assert.equal(h.sectionText(agent), INSTRUCTIONS)

  const resumed = { session: { id: 'after-2', inheritedEventCount: 0, snapshotEvents: () => events } }
  await h.emit('agent/created', { agent: resumed, source: 'resume' })
  assert.deepEqual(h.toolNames(resumed), TOOL_NAMES)
  assert.equal(h.sectionText(resumed), INSTRUCTIONS)
})

test('native replacements (compaction, pruner, system, native user) do not unload tools', async () => {
  const events = [
    msgSys(0),
    msgUser(1, 'open'), toolCall(2, 'c1'), toolResult(3, 'c1'), msgAssistant(4),
    { seq: 5, type: 'system/message', surfaceOp: { op: 'replace', startSeq: 0, endSeq: 0 }, data: { message: { role: 'system', content: [{ type: 'text', text: 'sys2' }] } } },
    { seq: 6, type: 'tool/result', surfaceOp: { op: 'replace', startSeq: 3, endSeq: 3 }, sourceEventSeqs: [3], data: { message: { toolCallId: 'c1', content: [{ type: 'text', text: 'pruned' }] } } },
    { seq: 7, type: 'developer/message', surfaceOp: { op: 'replace', startSeq: 1, endSeq: 6 }, sourceEventSeqs: [1, 6, 4], data: { message: { role: 'developer', source: { kind: 'compact-checkpoint' }, content: [{ type: 'text', text: 'summary' }] } } },
    { seq: 8, type: 'user/message', surfaceOp: { op: 'replace', startSeq: 7, endSeq: 7 }, sourceEventSeqs: [7], data: { role: 'user', source: { kind: 'native-edit' }, content: [{ type: 'text', text: 'edited' }] } },
  ]
  const session = { id: 'native', inheritedEventCount: 0, snapshotEvents: () => events }
  const h = makeHarness()
  const live = { session }
  await h.emit('agent/created', { agent: live, source: 'new' })
  await h.open(live)
  for (const ev of events.slice(5)) h.emit('session/event', session, ev)
  assert.deepEqual(h.toolNames(live), TOOL_NAMES)
  assert.equal(h.sectionText(live), INSTRUCTIONS)

  const resumed = { session: { id: 'native-r', inheritedEventCount: 0, snapshotEvents: () => events } }
  await h.emit('agent/created', { agent: resumed, source: 'resume' })
  assert.deepEqual(h.toolNames(resumed), TOOL_NAMES)
  assert.equal(h.sectionText(resumed), INSTRUCTIONS)
})

test('compaction and pruner followed by rewind to before activation walks children ancestry to unload', async () => {
  const events = [
    msgSys(0),
    msgUser(1, 'open'), toolCall(2, 'c1'), toolResult(3, 'c1'), msgAssistant(4),
    // Pruner replaces original tool/result (seq 3 -> seq 5).
    { seq: 5, type: 'tool/result', surfaceOp: { op: 'replace', startSeq: 3, endSeq: 3 }, sourceEventSeqs: [3], data: { message: { toolCallId: 'c1', content: [{ type: 'text', text: 'pruned' }] } } },
    // Compaction replaces user..assistant including pruned node (seq 1, 5, 4 -> seq 6).
    { seq: 6, type: 'developer/message', surfaceOp: { op: 'replace', startSeq: 1, endSeq: 4 }, sourceEventSeqs: [1, 5, 4], data: { message: { role: 'developer', source: { kind: 'compact-checkpoint' }, content: [{ type: 'text', text: 'summary' }] } } },
  ]
  const rw = rewindUser(7, 6, 6, [6])
  const session = { id: 'chain', inheritedEventCount: 0, snapshotEvents: () => events }
  const h = makeHarness()
  const live = { session }
  await h.emit('agent/created', { agent: live, source: 'new' })
  await h.open(live)
  h.emit('session/event', session, events[5])
  h.emit('session/event', session, events[6])
  assert.deepEqual(h.toolNames(live), TOOL_NAMES)

  events.push(rw)
  h.emit('session/event', session, rw)
  assert.deepEqual(h.toolNames(live), [])
  assert.equal(h.sectionText(live), '')

  const resumed = { session: { id: 'chain-r', inheritedEventCount: 0, snapshotEvents: () => events } }
  await h.emit('agent/created', { agent: resumed, source: 'resume' })
  assert.deepEqual(h.toolNames(resumed), [])
  assert.equal(h.sectionText(resumed), '')
})

test('cold restore validates user and legacy developer rewind markers and sourceEventSeqs strictly', async () => {
  const base = () => [msgSys(0), msgUser(1, 'open'), toolCall(2, 'c1'), toolResult(3, 'c1'), msgAssistant(4)]
  const restore = async events => {
    const h = makeHarness()
    const agent = { session: { id: 'val', inheritedEventCount: 0, snapshotEvents: () => events } }
    await h.emit('agent/created', { agent, source: 'resume' })
    return h.toolNames(agent)
  }

  assert.deepEqual(await restore([...base(), rewindUser(5, 1, 4, [1, 3, 4])]), [])
  assert.deepEqual(await restore([...base(), rewindLegacyDev(5, 1, 4, [1, 3, 4])]), [])
  // Invalid markers must be ignored (activation remains active).
  assert.deepEqual(await restore([...base(), rewindLegacyDev(5, 1, 4, [1, 3, 4], [{ type: 'text', text: 'non-empty' }])]), TOOL_NAMES)
  assert.deepEqual(await restore([...base(), rewindUser(5, 1, 4, undefined)]), TOOL_NAMES)
  assert.deepEqual(await restore([...base(), rewindUser(5, 1, 4, [1, 3, 4, 4])]), TOOL_NAMES)
  assert.deepEqual(await restore([...base(), rewindUser(5, 1, 4, [1, 4])]), TOOL_NAMES)

  // Extra citations beyond `removed` must NOT hide an un-removed activation.
  const extraCited = [
    msgSys(0),
    msgUser(1, 'open'), toolCall(2, 'c1'), toolResult(3, 'c1'), msgAssistant(4),
    msgUser(5, 'second'), msgAssistant(6),
    rewindUser(7, 5, 6, [5, 6, 3]),
  ]
  assert.deepEqual(await restore(extraCited), TOOL_NAMES)
})

test('re-activation after rewind returns marker, restores section, and respects later rewinds', async () => {
  const events = [msgSys(0), msgUser(1, 't1'), toolCall(2, 'c1'), toolResult(3, 'c1'), msgAssistant(4)]
  const rw1 = rewindUser(5, 1, 4, [1, 3, 4])
  const session = { id: 'reactivate', inheritedEventCount: 0, snapshotEvents: () => events }
  const h = makeHarness()
  const agent = { session }
  await h.emit('agent/created', { agent, source: 'new' })
  assert.equal(await h.open(agent), MARKER)

  events.push(rw1)
  h.emit('session/event', session, rw1)
  assert.deepEqual(h.toolNames(agent), [])
  assert.equal(h.sectionText(agent), '')

  assert.equal(await h.open(agent), MARKER)
  assert.deepEqual(h.toolNames(agent), TOOL_NAMES)
  assert.equal(h.sectionText(agent), INSTRUCTIONS)

  events.push(msgUser(6, 't2'), toolCall(7, 'c2'), toolResult(8, 'c2'), msgAssistant(9))
  const resumed = { session: { id: 'reactivate-2', inheritedEventCount: 0, snapshotEvents: () => events } }
  await h.emit('agent/created', { agent: resumed, source: 'resume' })
  assert.deepEqual(h.toolNames(resumed), TOOL_NAMES)

  // Rewind the new turn too -> must unload again.
  const rw2 = rewindUser(10, 6, 9, [6, 8, 9])
  events.push(rw2)
  h.emit('session/event', session, rw2)
  assert.deepEqual(h.toolNames(agent), [])
  assert.equal(h.sectionText(agent), '')
})

test('fork inheritedEventCount ignores parent activation while folding surface from seq 0', async () => {
  // Parent prefix (seq 0..4) includes an opener activation and a compaction replace.
  const makeForkEvents = () => [
    msgSys(0),
    msgUser(1, 'parent'), toolCall(2, 'p1'), toolResult(3, 'p1'),
    { seq: 4, type: 'developer/message', surfaceOp: { op: 'replace', startSeq: 1, endSeq: 3 }, sourceEventSeqs: [1, 3], data: { message: { role: 'developer', source: { kind: 'compact-checkpoint' }, content: [{ type: 'text', text: 'parent-compact' }] } } },
  ]
  const h = makeHarness()

  // Only parent activation -> child must NOT inherit.
  const parentOnly = { session: { id: 'f1', inheritedEventCount: 5, snapshotEvents: makeForkEvents } }
  await h.emit('agent/created', { agent: parentOnly, source: 'fork' })
  assert.deepEqual(h.toolNames(parentOnly), [])

  // Child activation at seq >= 5 -> restored, then child rewind folds from seq 0 and unloads.
  const events = [
    ...makeForkEvents(),
    msgUser(5, 'child'), toolCall(6, 'c1'), toolResult(7, 'c1'), msgAssistant(8),
  ]
  const readCalls = []
  const session = {
    id: 'f2',
    inheritedEventCount: 5,
    readEvents: async start => { readCalls.push(start); return events },
  }
  const child = { session }
  await h.emit('agent/created', { agent: child, source: 'fork' })
  assert.deepEqual(h.toolNames(child), TOOL_NAMES)
  assert.deepEqual(readCalls, [0])

  const rw = rewindUser(9, 5, 8, [5, 7, 8])
  events.push(rw)
  h.emit('session/event', session, rw)
  // Contiguous rewind advances the seeded fold synchronously without a second readEvents(0).
  assert.deepEqual(h.toolNames(child), [])
  assert.equal(h.sectionText(child), '')
  await h.emit('agent/pre-step', { agent: child }, async () => {})
  assert.deepEqual(readCalls, [0])
  assert.deepEqual(h.toolNames(child), [])
  assert.equal(h.sectionText(child), '')
})

test('in-flight async reads cannot overwrite a newer open call or re-enable a disposed agent', async () => {
  const h = makeHarness()
  // Race 1: opener called while slow async restore resolves false.
  const gate1 = deferred()
  const agent1 = { session: { id: 'r1', inheritedEventCount: 0, readEvents: () => gate1.promise } }
  const restore1 = h.emit('agent/created', { agent: agent1, source: 'resume' })
  assert.equal(await h.open(agent1), MARKER)
  gate1.resolve([])
  await restore1
  assert.deepEqual(h.toolNames(agent1), TOOL_NAMES)
  assert.equal(h.sectionText(agent1), INSTRUCTIONS)

  // Race 2: agent disposed while slow async restore resolves true.
  const gate2 = deferred()
  const agent2 = { session: { id: 'r2', inheritedEventCount: 0, readEvents: () => gate2.promise } }
  const restore2 = h.emit('agent/created', { agent: agent2, source: 'resume' })
  h.emit('agent/disposed', { agent: agent2 })
  gate2.resolve([msgSys(0), msgUser(1, 'open'), toolCall(2, 'c1'), toolResult(3, 'c1')])
  await restore2
  assert.deepEqual(h.toolNames(agent2), [])
  assert.equal(h.sectionText(agent2), '')
})

test('rewind starting at seq 0 with surfaceOp append unloads live and on cold restore', async () => {
  const events = [msgUser(0, 'open'), toolCall(1, 'c1'), toolResult(2, 'c1'), msgAssistant(3)]
  const session = { id: 'seq0', inheritedEventCount: 0, snapshotEvents: () => events }
  const h = makeHarness()
  const agent = { session }
  await h.emit('agent/created', { agent, source: 'new' })
  assert.equal(await h.open(agent), MARKER)

  const rw = rewindUser(4, 0, 3, [0, 1, 2, 3])
  events.push(rw)
  h.emit('session/event', session, rw)
  assert.deepEqual(h.toolNames(agent), [])
  assert.equal(h.sectionText(agent), '')

  const resumed = { session: { id: 'seq0-r', inheritedEventCount: 0, snapshotEvents: () => events } }
  await h.emit('agent/created', { agent: resumed, source: 'resume' })
  assert.deepEqual(h.toolNames(resumed), [])
  assert.equal(h.sectionText(resumed), '')
})

test('pruner replace tool/result with marker text never activates tools without an append result', async () => {
  const events = [
    msgSys(0),
    msgUser(1, 'open'),
    toolResult(2, 'old', 'other'),
    toolCall(3, 'c1'),
    {
      seq: 4,
      type: 'tool/result',
      surfaceOp: { op: 'replace', startSeq: 2, endSeq: 2 },
      sourceEventSeqs: [2],
      data: { message: { toolCallId: 'c1', isError: false, content: [{ type: 'text', text: MARKER }] } },
    },
  ]
  const h = makeHarness()
  const agent = { session: { id: 'pruner-spoof', inheritedEventCount: 0, snapshotEvents: () => events } }
  await h.emit('agent/created', { agent, source: 'resume' })
  assert.deepEqual(h.toolNames(agent), [])
})

test('non-guided host retains activation on partial rewind and unloads when opener turn is rewound', async () => {
  const h = makeHarness({ guided: false })
  const events = [msgUser(0, 'open'), toolCall(1, 'c1'), toolResult(2, 'c1', INSTRUCTIONS), msgUser(3, 'later'), msgAssistant(4)]
  const session = { id: 'unguided', inheritedEventCount: 0, snapshotEvents: () => events }
  const agent = { session }
  await h.emit('agent/created', { agent, source: 'new' })
  assert.equal(await h.open(agent), INSTRUCTIONS)

  const rwLater = rewindUser(5, 3, 4, [3, 4])
  events.push(rwLater)
  h.emit('session/event', session, rwLater)
  assert.deepEqual(h.toolNames(agent), TOOL_NAMES)

  const rwAll = rewindUser(6, 0, 5, [0, 2, 5])
  events.push(rwAll)
  h.emit('session/event', session, rwAll)
  assert.deepEqual(h.toolNames(agent), [])

  const cold = { session: { id: 'unguided-cold', inheritedEventCount: 0, snapshotEvents: () => events.slice(0, 3) } }
  await h.emit('agent/created', { agent: cold, source: 'resume' })
  assert.deepEqual(h.toolNames(cold), [])
})

test('clear resets active tools and disposed agent blocks late rewinds even when still in agents.get', async () => {
  const h = makeHarness()
  const events = [msgUser(0, 'open'), toolCall(1, 'c1'), toolResult(2, 'c1')]
  const session = { id: 'clear-and-disposed', inheritedEventCount: 0, snapshotEvents: () => events }
  const agent = { session }
  h.addAgent(agent)
  assert.equal(await h.open(agent), MARKER)
  assert.deepEqual(h.toolNames(agent), TOOL_NAMES)

  await h.emit('agent/created', { agent, source: 'clear' })
  assert.deepEqual(h.toolNames(agent), [])
  assert.equal(h.sectionText(agent), '')

  h.emit('agent/disposed', { agent })
  const rw = rewindUser(3, 0, 2, [0, 2])
  events.push(rw)
  h.emit('session/event', session, rw)
  assert.deepEqual(h.toolNames(agent), [])
  assert.equal(h.sectionText(agent), '')
})

test('Medium 9a: forked async session never activates from partial suffix when readEvents(0) fails', async () => {
  const h = makeHarness()
  const readCalls = []
  const events = [
    msgUser(0, 'parent'),
    toolCall(1, 'c1'),
    toolResult(2, 'c1'),
    rewindUser(3, 0, 2, [0, 2]),
  ]
  const session = {
    id: 'fork-suffix-only',
    inheritedEventCount: 1,
    readEvents: async start => {
      readCalls.push(start)
      if (start === 0) throw new Error('prefix unavailable')
      return events.slice(start)
    },
  }
  const child = { session }
  await h.emit('agent/created', { agent: child, source: 'fork' })
  assert.deepEqual(readCalls, [0])
  assert.deepEqual(h.toolNames(child), [])
  assert.equal(h.sectionText(child), '')
})

test('Medium 9b: snapshotEvents throwing or returning non-array during rewind collapses tools to []', async () => {
  const h = makeHarness()
  let mode = 'throw'
  const session = {
    id: 'snapshot-error',
    inheritedEventCount: 0,
    seq: 4,
    snapshotEvents() {
      if (mode === 'throw') throw new Error('corrupt log')
      return null
    },
  }
  const agent = { session }
  h.addAgent(agent)

  assert.equal(await h.open(agent), MARKER)
  assert.deepEqual(h.toolNames(agent), TOOL_NAMES)

  h.emit('session/event', session, rewindUser(3, 0, 2, [0, 2]))
  assert.deepEqual(h.toolNames(agent), [])
  assert.equal(h.sectionText(agent), '')

  assert.equal(await h.open(agent), MARKER)
  assert.deepEqual(h.toolNames(agent), TOOL_NAMES)

  mode = 'non-array'
  h.emit('session/event', session, rewindUser(4, 0, 3, [0, 3]))
  assert.deepEqual(h.toolNames(agent), [])
  assert.equal(h.sectionText(agent), '')
})

test('Medium 12: async-only host folds contiguous session/event synchronously with zero drop before ToolStep capture', async () => {
  const h = makeHarness()
  const readCalls = []
  const events = []
  const session = {
    id: 'async-contiguous',
    inheritedEventCount: 0,
    get seq() { return events.length },
    readEvents: async start => { readCalls.push(start); return events.slice(start) },
  }
  const agent = { session }
  h.addAgent(agent)
  await h.emit('agent/created', { agent, source: 'new' })

  const pushEmit = ev => { events.push(ev); h.emit('session/event', session, ev) }
  pushEmit(msgUser(0, 'turn 1'))
  pushEmit(toolCall(1, 'c1'))
  assert.equal(await h.open(agent), MARKER)
  pushEmit(toolResult(2, 'c1'))
  pushEmit(msgUser(3, 'turn 2'))
  pushEmit(msgAssistant(4, 'reply 2'))

  pushEmit(rewindUser(5, 3, 4, [3, 4]))
  assert.deepEqual(h.toolNames(agent), TOOL_NAMES)
  assert.equal(h.sectionText(agent), INSTRUCTIONS)
  assert.deepEqual(readCalls, [])

  pushEmit(rewindUser(6, 0, 5, [0, 2, 5]))
  assert.deepEqual(h.toolNames(agent), [])
  assert.equal(h.sectionText(agent), '')
  assert.deepEqual(readCalls, [])
})

test('Item 7a: non-guided forked async session seeds fold on agent/created without activating cold start', async () => {
  const h = makeHarness({ guided: false })
  const readCalls = []
  const events = [msgUser(0, 'parent turn')]
  const session = {
    id: 'unguided-fork-async',
    inheritedEventCount: 1,
    get seq() { return events.length },
    readEvents: async start => { readCalls.push(start); return events.slice(start) },
  }
  const agent = { session }
  h.addAgent(agent)

  await h.emit('agent/created', { agent, source: 'fork' })
  assert.deepEqual(readCalls, [0])
  assert.deepEqual(h.toolNames(agent), [])

  const pushEmit = ev => { events.push(ev); h.emit('session/event', session, ev) }
  pushEmit(toolCall(1, 'c1'))
  assert.equal(await h.open(agent), INSTRUCTIONS)
  pushEmit(toolResult(2, 'c1', INSTRUCTIONS))
  pushEmit(msgUser(3, 'turn 2'))
  pushEmit(msgAssistant(4, 'reply 2'))

  pushEmit(rewindUser(5, 3, 4, [3, 4]))
  assert.deepEqual(h.toolNames(agent), TOOL_NAMES)
  assert.deepEqual(readCalls, [0])

  pushEmit(rewindUser(6, 0, 5, [0, 2, 5]))
  assert.deepEqual(h.toolNames(agent), [])
  assert.deepEqual(readCalls, [0])
})

test('Item 7b: disposed session and cross-object session ID collisions never activate replacement agent', async () => {
  const h = makeHarness()
  const events1 = [msgUser(0, 'turn 1'), toolCall(1, 'c1'), toolResult(2, 'c1'), msgUser(3, 'turn 2'), msgAssistant(4, 'reply 2')]
  const session1 = { id: 'same-id', inheritedEventCount: 0, snapshotEvents: () => events1 }
  const agent1 = { session: session1 }
  h.addAgent(agent1)
  await h.emit('agent/created', { agent: agent1, source: 'new' })
  assert.equal(await h.open(agent1), MARKER)
  assert.deepEqual(h.toolNames(agent1), TOOL_NAMES)

  h.emit('agent/disposed', { agent: agent1 })

  const events2 = []
  const session2 = { id: 'same-id', inheritedEventCount: 0, get seq() { return events2.length }, snapshotEvents: () => events2 }
  const agent2 = { session: session2 }
  h.addAgent(agent2)
  await h.emit('agent/created', { agent: agent2, source: 'clear' })
  assert.deepEqual(h.toolNames(agent2), [])

  const rwOld = rewindUser(5, 3, 4, [3, 4])
  events1.push(rwOld)
  h.emit('session/event', session1, rwOld)
  assert.deepEqual(h.toolNames(agent2), [])
  assert.equal(h.sectionText(agent2), '')

  const foreignEvents = [msgUser(0, 'f1'), toolCall(1, 'fc1'), toolResult(2, 'fc1'), msgUser(3, 'f2'), msgAssistant(4, 'fa2')]
  const foreignSession = { id: 'same-id', inheritedEventCount: 0, snapshotEvents: () => foreignEvents }
  const rwForeign = rewindUser(5, 3, 4, [3, 4])
  foreignEvents.push(rwForeign)
  h.emit('session/event', foreignSession, rwForeign)
  assert.deepEqual(h.toolNames(agent2), [])
  assert.equal(h.sectionText(agent2), '')
})
