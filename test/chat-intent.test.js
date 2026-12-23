import test from 'node:test'
import assert from 'node:assert/strict'
import {isUserRequestedPlan, materialTargets, strictCommand, evaluateStrict} from '../chat-intent.js'

const planInput = {
  op: 'create',
  library: 'materials',
  patch: {name: '边缘部署检查清单', source: '/data/edge-deploy-checklist.md', lifecycle: 'active'},
}

// Build a trusted rc.4-shaped session: turn/start, then user/message(s), then
// the pending tool/call. `own` controls isOwnSeq.
function sessionLog({events, header = {origin: 'session'}, own = () => true}) {
  return {
    header,
    async readEvents() { return events },
    isOwnSeq: own,
  }
}

function exec(callId, session) {
  return {callId, agent: {session}}
}

function say(seq, text, source = {kind: 'user'}) {
  return {seq, type: 'user/message', data: {source, content: [{type: 'text', text}]}}
}

function call(seq, callId = 'call-1', turn = 1) {
  return {seq, type: 'tool/call', data: {turn, callId, name: 'asset_plan', arguments: '{}'}}
}

function turn(seq, turn = 1) {
  return {seq, type: 'turn/start', data: {turn}}
}

test('strict single-sentence command naming the material is requested', async () => {
  const session = sessionLog({events: [
    turn(1), say(2, '把边缘部署检查清单入库'), call(3),
  ]})
  assert.equal(await isUserRequestedPlan(exec('call-1', session), planInput), true)
})

test('intermediate catalog/search tools, assistant replies and runtime context do not break a direct command', async () => {
  // The real flow: user asks, model calls catalog/search, gets tool results and
  // runtime context, then calls asset_plan. Those intermediate events are ignored.
  const fullPrefix = sessionLog({events: [
    turn(1),
    say(2, '把边缘部署检查清单入库'),
    {seq: 3, type: 'user/message', data: {source: {kind: 'runtime-context'}, content: [{type: 'text', text: 'current runtime context'}]}},
    {seq: 4, type: 'tool/call', data: {turn: 1, callId: 'search-1', name: 'asset_search', arguments: '{}'}},
    {seq: 5, type: 'tool/result', data: {turn: 1, step: 1, message: {role: 'tool', content: []}}},
    {seq: 6, type: 'assistant/message', data: {turn: 1, step: 1, message: {role: 'assistant', content: []}}},
    {seq: 7, type: 'tool/call', data: {turn: 1, callId: 'catalog-1', name: 'asset_catalog', arguments: '{}'}},
    {seq: 8, type: 'tool/result', data: {turn: 1, step: 1, message: {role: 'tool', content: []}}},
    call(9),
  ]})
  assert.equal(await isUserRequestedPlan(exec('call-1', fullPrefix), planInput), true)
})

test('a second direct human message, team/subagent message or injected non-runtime context ends the match', async () => {
  const two = sessionLog({events: [
    turn(1), say(2, '把边缘部署检查清单入库'), say(3, '另外看看别的'), call(4),
  ]})
  assert.equal(await isUserRequestedPlan(exec('call-1', two), planInput), false)
  const team = sessionLog({events: [
    turn(1), say(2, '把边缘部署检查清单入库'),
    say(3, 'team note', {kind: 'user', agentId: 'a2'}), call(4),
  ]})
  assert.equal(await isUserRequestedPlan(exec('call-1', team), planInput), false)
  const context = sessionLog({events: [
    turn(1), say(2, '把边缘部署检查清单入库'),
    say(3, 'injected', {kind: 'context'}), call(4),
  ]})
  assert.equal(await isUserRequestedPlan(exec('call-1', context), planInput), false)
})

test('questions, past tense and mixed-material commands do not authorize', async () => {
  const cases = [
    '为什么要把边缘部署检查清单入库？',
    '边缘部署检查清单已入库',
    '把边缘部署检查清单入库，分析别的资料',
    '把边缘部署检查清单和另一份资料一起入库',
    '把边缘部署检查清单入库；顺带整理其他',
    '把边缘部署检查清单入库，并解释原因',
    '把边缘部署检查清单入库，先等我确认',
  ]
  for (const text of cases) {
    const session = sessionLog({events: [turn(1), say(2, text), call(3)]})
    assert.equal(await isUserRequestedPlan(exec('call-1', session), planInput), false, text)
  }
})

test('negation, hypothetical and quote forms fall back to proposals', async () => {
  for (const text of [
    '不要入库边缘部署检查清单',
    '别把边缘部署检查清单入库',
    '如果把边缘部署检查清单入库会怎样',
    '把“边缘部署检查清单”入库',
    '把"边缘部署检查清单"入库',
    '文档里写着把边缘部署检查清单入库',
  ]) {
    const session = sessionLog({events: [turn(1), say(2, text), call(3)]})
    assert.equal(await isUserRequestedPlan(exec('call-1', session), planInput), false, text)
  }
})

test('only exact name or full source / URL counts; classificationReason and basename do not', async () => {
  const input = {
    op: 'create',
    library: 'materials',
    classificationReason: '整理',
    patch: {name: '边缘部署检查清单', source: '/data/edge-deploy-checklist.md'},
  }
  assert.deepEqual(materialTargets(input), ['边缘部署检查清单', '/data/edge-deploy-checklist.md'])
  // Classification reason alone is never a target; a one-character name is too generic to match.
  const onlyReason = {op: 'create', library: 'materials', classificationReason: '整理', patch: {name: 'A'}}
  assert.deepEqual(materialTargets(onlyReason), [])
  // A lone "A" name or the basename does not authorize; only an exact full target does.
  for (const text of ['把 edge-deploy-checklist.md 入库', '把整理入库', '把A入库']) {
    const session = sessionLog({events: [turn(1), say(2, text), call(3)]})
    const result = await isUserRequestedPlan(exec('call-1', session), onlyReason)
    assert.equal(result, false, text)
  }
  // Full source path and URL qualify when stated exactly.
  const url = {op: 'create', library: 'materials', patch: {name: '部署清单', source: 'https://example.com/ops/edge-deploy-checklist'}}
  for (const text of ['把 https://example.com/ops/edge-deploy-checklist 入库', '把部署清单入库']) {
    const session = sessionLog({events: [turn(1), say(2, text), call(3)]})
    assert.equal(await isUserRequestedPlan(exec('call-1', session), url), true, text)
  }
})

test('injected sources, subagent/side/reason and fork prompts are not the user', async () => {
  const base = () => [turn(1), say(2, '把边缘部署检查清单入库'), call(3)]
  for (const source of [{kind: 'context'}, {kind: 'runtime-context'}, {kind: 'tool', callId: 'prev'},
    {kind: 'user', origin: 'team-message'}, {kind: 'user', agentId: 'agent-2'}, {kind: 'user', sessionId: 'other'}]) {
    const events = [turn(1), say(2, '把边缘部署检查清单入库', source), call(3)]
    assert.equal(await isUserRequestedPlan(exec('call-1', sessionLog({events})), planInput), false, JSON.stringify(source))
  }
  for (const header of [{origin: 'subagent'}, {origin: 'side'}, {origin: 'rewind'}]) {
    assert.equal(await isUserRequestedPlan(exec('call-1', sessionLog({events: base(), header})), planInput), false)
  }
  const forked = sessionLog({events: base(), own: seq => seq !== 2})
  assert.equal(await isUserRequestedPlan(exec('call-1', forked), planInput), false)
  // A root session without any agent-team service is still the root agent.
  const root = sessionLog({events: base(), header: {origin: 'session'}})
  assert.equal(await isUserRequestedPlan(exec('call-1', root), planInput), true)
})

test('only an open matching turn with one user message qualifies; updates and stale calls do not', async () => {
  const events = [turn(1), say(2, '把边缘部署检查清单入库'), call(3)]
  assert.equal(await isUserRequestedPlan(exec('call-1', sessionLog({events})), {...planInput, op: 'update'}), false)
  assert.equal(await isUserRequestedPlan(exec('other', sessionLog({events})), planInput), false)
  const closed = sessionLog({events: [...events, {seq: 4, type: 'turn/end', data: {turn: 1, reason: {kind: 'done'}}}]})
  assert.equal(await isUserRequestedPlan(exec('call-1', closed), planInput), false)
  // An earlier turn's command does not leak into the next turn.
  const next = sessionLog({events: [
    turn(1), say(2, '把边缘部署检查清单入库'), call(3, 'old', 1),
    {seq: 4, type: 'turn/end', data: {turn: 1, reason: {kind: 'done'}}},
    turn(5, 2), say(6, '你好'), call(7, 'new', 2),
  ]})
  assert.equal(await isUserRequestedPlan(exec('new', next), planInput), false)
  // Two direct prompts in one turn are ambiguous.
  const two = sessionLog({events: [
    turn(1), say(2, '把边缘部署检查清单入库'), say(3, '另外看看别的'), call(4),
  ]})
  assert.equal(await isUserRequestedPlan(exec('call-1', two), planInput), false)
  assert.equal(await isUserRequestedPlan({callId: 'call-1', agent: {}}, planInput), false)
})

test('strictCommand and evaluateStrict expose the exact-match boundary', () => {
  const targets = materialTargets(planInput)
  assert.equal(strictCommand('把边缘部署检查清单入库', targets), '边缘部署检查清单')
  assert.equal(strictCommand('把边缘部署检查清单存入资产库', targets), '边缘部署检查清单')
  assert.equal(strictCommand('边缘部署检查清单入库', targets), '边缘部署检查清单')
  assert.equal(strictCommand('入库：边缘部署检查清单', targets), '边缘部署检查清单')
  assert.equal(strictCommand('把边缘部署检查清单入库，方便以后查阅', targets), '边缘部署检查清单')
  assert.equal(strictCommand('把边缘部署检查清单入库，再分析别的', targets), null)
  assert.equal(strictCommand('把 /data/edge-deploy-checklist.md 入库', targets), '/data/edge-deploy-checklist.md')
  assert.equal(evaluateStrict('为什么要把边缘部署检查清单入库？', planInput).ok, false)
  assert.equal(evaluateStrict('请入库', {op: 'create', patch: {}}).reason, 'no-target')
})
