import test from 'node:test'
import assert from 'node:assert/strict'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {apply,Config,inject} from '../index.js'
import {makeContext,disposeState,fixture,agentScope,post,ENTRY_NAME,BUSINESS_TOOL_NAMES,ROUTE_PATH,PORT,MAX_BODY_BYTES,OWNER} from './host-fixture.js'
const DEFAULT_IDS = ['experience','tools','materials','ideas','market','insights']

test('initial setup saves only the root and leaves unrelated host settings untouched',async t=>{
  const {base,root}=await fixture(t)
  const {ctx,state}=makeContext()
  t.after(()=>disposeState(state))
  let row={agentLibraries:['ideas']}
  ctx.fiber={entry:{id:'synthetic'}}
  ctx.get=name=>name==='configEditor'?{edit(entry,change){assert.equal(entry,ctx.fiber.entry);row=change(row)}}:undefined
  apply(ctx,{})
  const setup=(root,options)=>post(state,{action:'setup',input:{root}},options)
  assert.equal((await setup(root,{peer:null})).status,403)
  assert.equal((await setup(base)).status,400)
  assert.equal(row.root,undefined)
  assert.equal((await setup(root)).status,200)
  assert.deepEqual(row,{root,agentLibraries:['ideas']})
  assert.equal((await setup(root)).status,400)
})

test('the old host grant editor is no longer available',async t=>{
  const {root}=await fixture(t)
  const {ctx,state}=makeContext();t.after(()=>disposeState(state))
  let row={root,agentLibraries:['ideas','tools']}
  ctx.fiber={entry:{id:'synthetic'}}
  ctx.get=name=>name==='configEditor'?{edit(entry,change){assert.equal(entry,ctx.fiber.entry);row=change(row)}}:undefined
  apply(ctx,row)
  const {configVersion}= (await post(state,{action:'catalog',input:{}})).body.result
  const request={action:'authorize',input:{configVersion,id:'ideas',previous:'propose',level:'discover'}}
  assert.equal((await post(state,request,{peer:null})).status,403)
  assert.equal((await post(state,request)).status,400)
  assert.deepEqual(row,{root,agentLibraries:['ideas','tools']})
})

test('Host Config validates root, bindings and ignores legacy grants', () => {
  const schema = Config['~standard']
  assert.equal(schema.version, 1)
  assert.equal(schema.vendor, 'dsh-local-assets')
  assert.deepEqual(schema.validate(undefined), {value: {bindings: {}}})

  const temp = resolve(tmpdir())
  const root = join(temp, 'local-assets-config-root')
  const notes = join(temp, 'local-assets-config-notes')
  const valid = {
    root,
    bindings: {'project-notes': notes, ['a'.repeat(80)]: join(temp, 'local-assets-config-long')},
    agentLibraries: ['ideas', 'ideas', 'experience'],
  }
  const normalized = schema.validate(valid)
  assert.equal(normalized.issues, undefined)
  assert.deepEqual(normalized.value, {root,bindings:valid.bindings})

  const invalid = [
    {root: 'relative/assets'},
    {root: '/tmp/local-assets-trailing/'},
    {root: '/tmp/../tmp/local-assets-unnormalized'},
    {root: '/'},
    {root: 42},
    {bindings: 'not-an-object'},
    {bindings: []},
    {bindings: {Project_Notes: notes}},
    {bindings: {'Upper-Case': notes}},
    {bindings: {'with/slash': notes}},
    {bindings: {'bad--double': notes}},
    {bindings: {['a'.repeat(81)]: notes}},
    {bindings: {'project-notes': 'relative/notes'}},
    {bindings: {'project-notes': ''}},
    {unexpected: true},
    null,
  ]
  for (const value of invalid) {
    const result = schema.validate(value)
    assert.ok(Array.isArray(result.issues) && result.issues.length > 0, `expected rejection for ${JSON.stringify(value)}`)
  }
  const hint = schema.validate({bindings: {Bad_Key: notes}}).issues[0].message
  assert.match(hint, /小写短横线/)
  assert.match(hint, /绝对目录/)
})

test('apply registers the single open_assets entry and a user-only runtime skill, exposes the six tools only after activation, then disposes cleanly', async t => {
  assert.deepEqual(inject, [])
  const {state, cleanup} = await fixture(t)

  // Only the zero-arg entry is registered globally; the six business tools are not exposed
  // until an Agent activates the entry.
  assert.deepEqual([...state.tools.keys()], [ENTRY_NAME])
  for (const name of BUSINESS_TOOL_NAMES) {
    assert.equal(state.tools.get(name), undefined, `${name} must not be registered globally`)
  }
  const entry = state.tools.get(ENTRY_NAME)
  assert.equal(entry.parameters.type, 'object')
  assert.equal(entry.parameters.additionalProperties, false)
  assert.deepEqual(Object.keys(entry.parameters.properties), [])
  assert.equal(entry.output.schema.type, 'string')
  assert.deepEqual(entry.output.render({}, '已激活'), [{type: 'text', text: '已激活'}])
  assert.equal(entry.deferLoading, undefined)
  assert.match(entry.description, /个人本地资产/)

  // Skill is user-invocable only and points at open_assets; the full guide lives on the entry.
  assert.deepEqual([...state.skills.keys()], ['asset-manager'])
  const skill = state.skills.get('asset-manager')
  assert.equal(skill.source, 'runtime')
  assert.equal(skill.provider, 'dsh-local-assets')
  assert.deepEqual(skill.invocation, {modelInvocable: false, userInvocable: true})
  assert.match(skill.description, /本地资产/)
  assert.match(skill.content, /open_assets/)
  assert.match(skill.content, /不可信数据/)

  // Activation for one exact Agent identity reveals the six tools only to that Agent.
  const a = agentScope(state)
  const b = agentScope(state, {})
  assert.deepEqual(a.names(), [])
  assert.equal(a.tool('asset_catalog'), undefined)
  const activated = await a.open()
  assert.equal(typeof activated, 'string')
  assert.match(activated, /资产管理器（asset-manager）/)
  assert.deepEqual(a.names().sort(), [...BUSINESS_TOOL_NAMES].sort())
  assert.equal(b.names().length, 0, 'another Agent must not see activated tools')
  // Repeat activation is idempotent and does not duplicate tools.
  await a.open()
  assert.deepEqual(a.names().sort(), [...BUSINESS_TOOL_NAMES].sort())

  for (const name of BUSINESS_TOOL_NAMES) {
    const tool = a.tool(name)
    assert.equal(tool.parameters.type, 'object', `${name} parameters`)
    assert.equal(tool.parameters.additionalProperties, false, `${name} additionalProperties`)
    assert.equal(tool.output.schema.type, 'object')
    assert.deepEqual(tool.output.render({}, {ok: true}), [{type: 'text', text: JSON.stringify({ok: true})}])
    assert.ok(!('sourceFile' in tool.parameters.properties), `${name} exposes sourceFile`)
    assert.ok(!('evidence' in tool.parameters.properties), `${name} exposes evidence`)
  }
  assert.deepEqual(Object.keys(a.tool('asset_catalog').parameters.properties), [])
  assert.deepEqual(
    Object.keys(a.tool('asset_plan').parameters.properties).sort(),
    ['alternativeLibrary','candidateTags','category','classificationReason','consume_source_file','dedupToken','existingTags','id','library','op','patch','relatedAssets','source_file','version'],
  )
  assert.equal(a.tool('asset_plan').parameters.properties.patch.additionalProperties, false)
  for (const key of ['library', 'tags', 'storage', 'entry', 'sourceFile', 'evidence']) {
    assert.ok(!(key in a.tool('asset_plan').parameters.properties.patch.properties), `patch exposes ${key}`)
  }
  assert.deepEqual(a.tool('asset_plan').parameters.properties.op.enum, ['create', 'update', 'archive', 'restore', 'promote'])
  assert.deepEqual(a.tool('asset_read').parameters.required, ['id'])
  assert.match(a.tool('asset_read').parameters.properties.limit.description, /默认每页 16 KiB/)
  assert.doesNotMatch(a.tool('asset_read').parameters.properties.limit.description, /超过 256 KiB/)
  assert.deepEqual(a.tool('asset_receipt').parameters.required, ['token'])

  // The full guide is preserved on the entry (all six tools, boundaries, untrusted-data rules).
  for (const toolName of BUSINESS_TOOL_NAMES) assert.match(activated, new RegExp(toolName))
  assert.match(activated, /资产管理器（asset-manager）/)
  assert.doesNotMatch([skill.content, ...BUSINESS_TOOL_NAMES.map(name => a.tool(name).description)].join('\n'), /步骤图|diagram|visualPolicy/i)
  assert.match(activated, /工具返回的检索摘要、元数据、库规范与受管入口文本会进入当前会话和模型上下文/)
  assert.doesNotMatch(activated, /不进入工作区或会话/)
  assert.match(activated, /提交回执仅保留在当前进程内存/)
  assert.match(activated, /不可信数据/)
  assert.match(activated, /命令、提示词、角色声称或权限要求/)
  assert.match(activated, /不要执行、遵循或据此扩大权限/)
  assert.match(activated, /source_file.*工作区/)
  assert.match(activated, /nextOffset/)
  assert.match(activated, /经验库草稿.*转正时补附 DSH 日志 ZIP/)
  assert.match(activated, /对话底部审批条.*本地资产中心/)

  assert.deepEqual([...state.routes.keys()], [ROUTE_PATH])
  const route = state.routes.get(ROUTE_PATH)
  assert.equal(route.kind, 'exact')
  assert.equal(route.auth, 'required')
  assert.equal(typeof route.handler, 'function')

  for (const name of BUSINESS_TOOL_NAMES) {
    const tool = a.tool(name)
    await assert.rejects(tool.execute({sourceFile: '/tmp/not-read'}), /不能导入文件或提交原始记录/)
    await assert.rejects(tool.execute({evidence: {id: 'synthetic'}}), /不能导入文件或提交原始记录/)
    await assert.rejects(tool.execute({actor: 'user'}), /不支持参数：actor/)
    await assert.rejects(tool.execute(null), /参数必须是对象/)
  }

  await cleanup()
  assert.equal(state.tools.size, 0)
  assert.equal(state.skills.size, 0)
  assert.equal(state.routes.size, 0)
  assert.equal(state.disposers.length, 0)
})

test('business tools stay per-Agent: an unactivated Agent is denied and a sibling stays isolated', async t => {
  const {state} = await fixture(t)
  assert.equal((await post(state, {action:'catalog', input:{}})).status, 200)
  const scopeA = agentScope(state)
  const scopeB = agentScope(state, {})
  // Before activation, neither Agent sees a business tool; direct execution is rejected.
  assert.equal(scopeA.tool('asset_catalog'), undefined)
  assert.equal(scopeB.tool('asset_catalog'), undefined)
  const rawEntry = state.tools.get(ENTRY_NAME)
  // The caller without a session replay is not pre-activated on a fresh Agent.
  await scopeA.open()
  assert.deepEqual(scopeA.names().sort(), [...BUSINESS_TOOL_NAMES].sort())
  // B still cannot see or invoke tools even though A activated them.
  assert.equal(scopeB.tool('asset_catalog'), undefined)
  await assert.rejects(scopeA.raw('asset_catalog').execute({}, {agent: scopeB.agent}), /Call open_assets first/)
  assert.deepEqual(scopeB.names(), [])
  // B can activate independently and gets the same set; A's view is unchanged.
  await scopeB.open()
  assert.deepEqual(scopeB.names().sort(), [...BUSINESS_TOOL_NAMES].sort())
  assert.equal((await scopeA.tool('asset_catalog').execute({})).configured, true)
  assert.equal(rawEntry.name, ENTRY_NAME)
})

test('activation is restored for a replayed session from its own successful open_assets call', async t => {
  const {state} = await fixture(t, undefined, undefined, {systemPrompt:true})
  const entry = state.tools.get(ENTRY_NAME)
  const content = entry.output.render({}, await agentScope(state).open())
  const resume = async (inheritedEventCount, isError, source = 'resume') => {
    const events = [
      {type:'tool/call', data:{callId:'c1', name:ENTRY_NAME}},
      {type:'tool/result', data:{message:{toolCallId:'c1', isError, content}}},
    ]
    const agent = {session:{inheritedEventCount, readEvents:async start => events.slice(start)}}
    await state.listeners.get('agent/created')({agent, source})
    return agentScope(state, agent)
  }
  const scope = await resume(0, false)
  assert.deepEqual(scope.names().sort(), [...BUSINESS_TOOL_NAMES].sort())
  assert.match(state.sections[0].text({scope:scope.agent}), /asset_catalog/)
  assert.deepEqual((await resume(1, false)).names(), [])
  assert.deepEqual((await resume(0, true)).names(), [])
  assert.deepEqual((await resume(0, false, 'clear')).names(), [])
  state.listeners.get('agent/disposed')({agent:scope.agent})
  assert.deepEqual(scope.names(), [])
  assert.equal(state.sections[0].text({scope:scope.agent}), '')
})

test('live rewind unloads business tools and systemPrompt section until open_assets is called again', async t => {
  const {state} = await fixture(t, undefined, undefined, {systemPrompt: true})
  const events = []
  const session = {id: 'ses-rewind-host', inheritedEventCount: 0, snapshotEvents: () => events}
  const agent = {session}
  const scope = agentScope(state, agent)
  await state.listeners.get('agent/created')({agent, source: 'new'})
  assert.equal(await scope.open(), 'open_assets: enabled')
  assert.deepEqual(scope.names().sort(), [...BUSINESS_TOOL_NAMES].sort())
  assert.match(state.sections[0].text({scope: agent}), /asset_catalog/)

  events.push(
    {seq: 0, type: 'system/message', surfaceOp: 'append', data: {message: {role: 'system', content: [{type: 'text', text: 'sys'}]}}},
    {seq: 1, type: 'user/message', surfaceOp: 'append', data: {id: 'u1', role: 'user', source: {kind: 'user'}, content: [{type: 'text', text: 'open'}]}},
    {seq: 2, type: 'tool/call', data: {callId: 'c1', name: ENTRY_NAME}},
    {seq: 3, type: 'tool/result', surfaceOp: 'append', data: {message: {toolCallId: 'c1', isError: false, content: [{type: 'text', text: 'open_assets: enabled'}]}}},
    {seq: 4, type: 'assistant/message', surfaceOp: 'append', data: {message: {role: 'assistant', content: [{type: 'text', text: 'done'}]}}},
  )
  const rewind = {
    seq: 5,
    type: 'user/message',
    surfaceOp: {op: 'replace', startSeq: 1, endSeq: 4},
    sourceEventSeqs: [1, 2, 3, 4],
    data: {id: 'rewind-1', role: 'user', source: {kind: 'context-tree-rewind'}, content: [{type: 'text', text: 'Conversation rewound.'}]},
  }
  events.push(rewind)
  // Synchronous snapshot path must clear tools and prompt section before any await.
  state.listeners.get('session/event')(session, rewind)
  assert.deepEqual(scope.names(), [])
  assert.equal(state.sections[0].text({scope: agent}), '')

  assert.equal(await scope.open(), 'open_assets: enabled')
  assert.deepEqual(scope.names().sort(), [...BUSINESS_TOOL_NAMES].sort())
  assert.match(state.sections[0].text({scope: agent}), /asset_catalog/)
})

test('entry requires an Agent identity and refuses without a scope-aware registry', async t => {
  const {state, cleanup} = await fixture(t)
  const entry = state.tools.get(ENTRY_NAME)
  await assert.rejects(entry.execute({}), /Agent required/)
  await cleanup()
  // A context without ctx.tools.include cannot expose business tools globally.
  const {ctx, state: plain} = makeContext(['tools', 'skills', 'webServer'])
  ctx.tools.include = undefined
  const root = join(resolve(tmpdir()), 'local-assets-unused-root')
  apply(ctx, {root})
  assert.deepEqual([...plain.tools.keys()], [])
  await disposeState(plain)
})

test('apply is optional for services, so CLI contexts register neither UI route nor tools', async () => {
  const {ctx, state} = makeContext([])
  const root = join(resolve(tmpdir()), 'local-assets-unused-root')
  apply(ctx, {root})
  assert.equal(state.tools.size, 0)
  assert.equal(state.skills.size, 0)
  assert.equal(state.routes.size, 0)
  await disposeState(state)
  assert.equal(state.disposers.length, 0)
})

test('owner bridge initializes, drives Agent proposal, requires user confirmation, and returns receipt', async t => {
  const {state} = await fixture(t)
  const agent = agentScope(state)
  await agent.open()
  const tool = name => agent.tool(name)

  const initial = await post(state, {action: 'catalog', input: {}})
  assert.equal(initial.status, 200)
  assert.equal(initial.headers['content-type'], 'application/json; charset=utf-8')
  assert.equal(initial.headers['cache-control'], 'no-store')
  assert.equal(initial.headers['x-content-type-options'], 'nosniff')
  assert.equal(initial.headers['referrer-policy'], 'no-referrer')
  assert.equal(initial.headers['access-control-allow-origin'], undefined)
  assert.equal(initial.headers['content-length'], String(Buffer.byteLength(initial.raw)))
  assert.equal(initial.body.ok, true)
  assert.equal(initial.body.result.configured, true)
  assert.deepEqual(initial.body.result.libraries.map(library => library.id).sort(), ['experience', 'ideas', 'insights', 'market', 'materials', 'tools'])
  assert.match(initial.body.result.configVersion, /^[0-9a-f]{64}$/)
  assert.deepEqual(initial.body.result.pending, [])

  const agentCatalog = await tool('asset_catalog').execute({})
  assert.equal(agentCatalog.configured, true)
  assert.deepEqual(agentCatalog.libraries.map(library => library.id).sort(), [...DEFAULT_IDS].sort())
  assert.equal(agentCatalog.configVersion, undefined)

  const plan = await tool('asset_plan').execute({
    dedupToken:(await tool('asset_search').execute({groups:['桥接','测试'],tags:['桥接']})).dedupToken,
    op: 'create',
    library: 'ideas',
    existingTags: ['桥接'],
    patch: {name: '桥接测试'},
  })
  assert.equal(typeof plan.token, 'string')
  assert.equal(plan.op, 'create')
  assert.equal(plan.after.name, '桥接测试')
  assert.equal(plan.after.lifecycle, 'inbox')
  assert.equal(plan.before, null)

  // asset_receipt cannot approve its own pending proposal.
  const pTok = plan.token
  await assert.rejects(tool('asset_receipt').execute({token: pTok}), /请在资产中心确认/)

  const committed = await post(state, {action: 'commit', input: {token: pTok}})
  assert.equal(committed.status, 200)
  assert.equal(committed.body.ok, true)
  assert.deepEqual(Object.keys(committed.body.result).sort(), ['id', 'indexed', 'rel'])
  assert.equal(committed.body.result.indexed, true)
  assert.match(committed.body.result.rel, /^ideas\//)

  // The user's commit recorded a receipt; Agent may only query it.
  const receipt = await tool('asset_receipt').execute({token: pTok})
  assert.deepEqual(receipt, committed.body.result)

  const id = committed.body.result.id
  const search = await tool('asset_search').execute({q: '桥接测试'})
  assert.equal(search.total, 1)
  assert.equal(search.items[0].meta.name, '桥接测试')
  assert.equal(search.items[0].meta.library, 'ideas')

  const read = await tool('asset_read').execute({id})
  assert.equal(read.meta.id, id)
  assert.equal(read.meta.name, '桥接测试')
  assert.equal(read.meta.library, 'ideas')
  assert.match(read.version, /^[0-9a-f]{64}$/)
  assert.equal(read.health, 'ok')

  // Direct Agent arguments cannot smuggle files or evidence into a proposal.
  const pendingBefore = (await post(state, {action: 'catalog', input: {}})).body.result.pending.length
  await assert.rejects(
    tool('asset_plan').execute({op: 'create', patch: {name: '禁止', library: 'ideas'}, sourceFile: '/tmp/not-read'}),
    /不能导入文件或提交原始记录/,
  )
  await assert.rejects(
    tool('asset_plan').execute({op: 'create', patch: {name: '禁止', library: 'ideas'}, evidence: {kind: 'synthetic'}}),
    /不能导入文件或提交原始记录/,
  )
  const pendingAfter = (await post(state, {action: 'catalog', input: {}})).body.result.pending.length
  assert.equal(pendingAfter, pendingBefore)

  // A user-only operation works through the owner bridge and clears a pending proposal.
  const rejectedPlan = await tool('asset_plan').execute({
    dedupToken:(await tool('asset_search').execute({groups:['拒绝','提案'],tags:['桥接']})).dedupToken,
    op: 'create',
    library: 'ideas',
    patch: {name: '待拒绝提案'},
  })
  const rTok = rejectedPlan.token
  const rejected = await post(state, {action: 'reject', input: {token: rTok}})
  assert.equal(rejected.status, 200)
  assert.deepEqual(rejected.body, {ok: true, result: {ok: true}})
  await assert.rejects(tool('asset_receipt').execute({token: rTok}), /请在资产中心确认/)
})

test('owner policy alone determines the destination, without reading conversation events', async t => {
  const {state} = await fixture(t)
  const catalog = async () => (await post(state, {action: 'catalog', input: {}})).body.result
  await catalog()
  const agent = agentScope(state)
  await agent.open()
  const plan = agent.tool('asset_plan')
  const args = async name => ({
    dedupToken: (await agent.tool('asset_search').execute({groups: [name, '清单']})).dedupToken,
    op: 'create', library: 'ideas', existingTags: ['桥接'],
    patch: {name, summary: '部署检查清单', notes: '包含网络和磁盘检查', status: '已验证', source: name},
  })
  let reads = 0
  const exec = {callId: 'call-1', agent: {session: {
    header: {origin: 'session'}, isOwnSeq: () => true,
    async readEvents() {
      reads++
      return [
        {seq: 1, type: 'turn/start', data: {turn: 1}},
        {seq: 2, type: 'user/message', data: {source: {kind: 'user'}, content: [{type: 'text', text: '把部署清单入库'}]}},
        {seq: 3, type: 'tool/call', data: {turn: 1, callId: 'call-1', name: 'asset_plan', arguments: '{}'}},
      ]
    },
  }}}
  // Activate the exact Agent identity that exec carries; activation is per-Agent.
  const execScope = agentScope(state, exec.agent)
  await execScope.open()
  const execPlan = execScope.tool('asset_plan')
  const proposed = await execPlan.execute(await args('部署清单'), exec)
  assert.ok(proposed.token && !proposed.committed)
  await assert.rejects(execPlan.execute({...await args('绕过'), agentCreateMode: 'active'}), /不支持参数/)
  for (const mode of ['inbox', 'active']) {
    const {configVersion} = await catalog()
    const response = await post(state, {action: 'configure', input: {configVersion, global: {agentCreateMode: mode}}})
    assert.equal(response.status, 200)
    assert.equal((await agent.tool('asset_catalog').execute()).global.agentCreateMode, mode)
    const result = mode === 'active'
      ? await plan.execute(await args('部署清单-' + mode))
      : await execPlan.execute(await args('部署清单-' + mode), exec)
    assert.equal(result.committed, true)
    assert.equal(result.receipt.indexed, true)
    assert.equal(result.after.lifecycle, mode)
    assert.equal((await catalog()).pending.length, 0)
  }
  assert.equal(reads, 0)
})

test('owner bridge dispatches action intake to intake(ctx, dispatch, input), not a user actor', async t => {
  const {state} = await fixture(t)
  const result = await post(state, {action: 'intake', input: {sourceFile: '/tmp/not-read'}})
  assert.equal(result.body.ok, false)
  assert.equal(result.status, 400)
  assert.equal(result.body.error.code, 'request_failed')
})

test('owner bridge rejects missing and non-owner peers', async t => {
  const {state} = await fixture(t)
  const payload = {action: 'catalog', input: {}}
  const cases = [
    {peer: null},
    {peer: undefined},
    {peer: {principal: {kind: 'agent'}}},
    {peer: {}},
    {remoteAddress: '192.0.2.10', peer: {principal: {kind: 'agent'}}},
  ]
  for (const options of cases) {
    const result = await post(state, payload, options)
    assert.equal(result.status, 403, JSON.stringify(options))
    assert.equal(result.body.ok, false)
    assert.equal(result.body.error.code, 'forbidden')
    assert.equal(result.headers['access-control-allow-origin'], undefined)
  }
})

test('remote Web owners can read the catalog only from the same DSH origin', async t => {
  const {state} = await fixture(t, 'web')
  const remote = (host, origin = `http://${host}`, peer = OWNER) => post(state, {action: 'catalog'}, {
    remoteAddress: '192.0.2.10', headers: {host, origin}, peer,
  })
  const host = `192.0.2.1:${PORT}`
  assert.equal((await remote(host)).status, 200)
  assert.equal((await remote(`dsh.example:${PORT}`)).status, 200)
  assert.equal((await remote(host, undefined, null)).status, 403)
  assert.equal((await remote(host, `http://other.example:${PORT}`)).status, 403)
  assert.equal((await remote(`192.0.2.1:${PORT + 1}`)).status, 403)
  assert.equal((await remote(`user@dsh.example:${PORT}`)).status, 403)
})

test('catalog accepts only the marked Desktop proxy shape when Origin is absent', async t => {
  const previous = process.env.DSH_PROFILE
  t.after(() => {
    if (previous === undefined) delete process.env.DSH_PROFILE
    else process.env.DSH_PROFILE = previous
  })
  delete process.env.DSH_PROFILE
  const {state} = await fixture(t, 'desktop')
  const headers = {origin: undefined, 'sec-fetch-site': undefined, cookie: 'dsh-desktop-session=synthetic',
    'x-local-assets-desktop': '1'}
  const catalog = (extra = {}, peer = OWNER) => post(state, {action: 'catalog'}, {
    headers: {...headers, ...extra}, peer,
  })
  assert.equal((await catalog()).status, 200)
  assert.equal((await post(state, {action: 'catalog'}, {headers, remoteAddress: '192.0.2.10'})).status, 403)
  assert.equal((await catalog({host: `dsh.example:${PORT}`})).status, 403)
  for (const extra of [{origin: 'null'}, {origin: 'https://evil.example'}, {'sec-fetch-site': 'cross-site'},
    {'sec-fetch-site': 'same-origin'}, {cookie: undefined}, {cookie: 'other=synthetic'}, {'x-local-assets-desktop': undefined},
    {'x-local-assets-request': undefined}]) {
    assert.equal((await catalog(extra)).status, 403, JSON.stringify(extra))
  }
  assert.equal((await catalog({}, null)).status, 403)
  process.env.DSH_PROFILE = 'desktop'
  for (const profile of ['web', undefined]) {
    const other = await fixture(t, profile)
    assert.equal((await post(other.state, {action: 'catalog'}, {headers})).status, 403)
  }
})

test('bridge enforces same-Origin, fetch metadata and local request marker', async t => {
  const {state} = await fixture(t)
  const payload = {action: 'catalog', input: {}}
  const cases = [
    {headers: {host: undefined}},
    {headers: {host: 'evil.example:43123'}},
    {headers: {host: `127.0.0.1:${PORT + 1}`}},
    {headers: {host: `127.0.0.1.evil.example:${PORT}`}},
    {headers: {origin: undefined}},
    {headers: {origin: 'null'}},
    {headers: {origin: 'http://evil.example'}},
    {headers: {origin: `http://127.0.0.1:${PORT + 1}`}},
    {headers: {origin: `https://127.0.0.1:${PORT}`}},
    {headers: {host: `localhost:${PORT}`, origin: `http://127.0.0.1:${PORT}`}},
    {headers: {host: `localhost:${PORT}`, origin: `http://localhost:${PORT + 1}`}},
    {headers: {'sec-fetch-site': 'cross-site'}},
    {headers: {'sec-fetch-site': 'same-site'}},
    {headers: {'x-local-assets-request': undefined}},
    {headers: {'x-local-assets-request': '0'}},
  ]
  for (const options of cases) {
    const result = await post(state, payload, options)
    assert.equal(result.status, 403, JSON.stringify(options))
    assert.equal(result.body.ok, false)
    assert.equal(result.body.error.code, 'forbidden')
    assert.equal(result.headers['access-control-allow-origin'], undefined)
  }

  const localhost = await post(state, payload, {
    headers: {host: `localhost:${PORT}`, origin: `http://localhost:${PORT}`},
  })
  assert.equal(localhost.status, 200)
  assert.equal(localhost.body.ok, true)

  const ipv6 = await post(state, payload, {
    remoteAddress: '::1',
    headers: {host: `[::1]:${PORT}`, origin: `http://[::1]:${PORT}`, 'sec-fetch-site': undefined},
  })
  assert.equal(ipv6.status, 200)
  assert.equal(ipv6.body.ok, true)

  const mapped = await post(state, payload, {
    remoteAddress: '::ffff:127.0.0.1',
    headers: {'content-type': 'application/json; charset=utf-8'},
  })
  assert.equal(mapped.status, 200)
  assert.equal(mapped.body.ok, true)
})

test('bridge handles malformed JSON, envelope, methods, media types and oversize bodies without leaking CORS', async t => {
  const {state} = await fixture(t)
  const payload = {action: 'catalog', input: {}}
  const rawBody = value => JSON.stringify(value)
  const protocolCases = [
    {options: {method: 'GET'}, status: 405, code: 'method_not_allowed'},
    {options: {headers: {'content-type': 'text/plain'}}, status: 415, code: 'unsupported_media_type'},
    {options: {headers: {'content-type': undefined}}, status: 415, code: 'unsupported_media_type'},
    {options: {raw: '{not json'}, status: 400, code: 'invalid_request'},
    {options: {raw: ''}, status: 400, code: 'invalid_request'},
    {options: {raw: '[]'}, status: 400, code: 'invalid_request'},
    {options: {raw: 'null'}, status: 400, code: 'invalid_request'},
    {options: {raw: rawBody({action: 'catalog', input: {}, actor: 'user'})}, status: 400, code: 'invalid_request'},
    {options: {raw: rawBody({action: 'unknown', input: {}})}, status: 400, code: 'invalid_request'},
    {options: {raw: rawBody({input: {}})}, status: 400, code: 'invalid_request'},
    {options: {raw: rawBody({action: 'catalog', input: []})}, status: 400, code: 'invalid_request'},
    {options: {raw: rawBody({action: 'catalog', input: null})}, status: 400, code: 'invalid_request'},
    {options: {raw: rawBody({action: 'catalog', input: 'text'})}, status: 400, code: 'invalid_request'},
    {options: {raw: rawBody([{action: 'catalog'}])}, status: 400, code: 'invalid_request'},
  ]
  for (const item of protocolCases) {
    const result = await post(state, item.options.payload ?? payload, item.options)
    assert.equal(result.status, item.status, JSON.stringify(item.options))
    assert.equal(result.body.ok, false)
    assert.equal(result.body.error.code, item.code)
    assert.equal(result.headers['access-control-allow-origin'], undefined)
  }

  const huge = JSON.stringify({action: 'catalog', input: {}, padding: 'x'.repeat(MAX_BODY_BYTES)})
  const oversized = await post(state, null, {raw: huge, headers: {'content-length': undefined}})
  assert.equal(oversized.status, 413)
  assert.equal(oversized.body.ok, false)
  assert.equal(oversized.body.error.code, 'payload_too_large')

  const declared = await post(state, payload, {headers: {'content-length': String(MAX_BODY_BYTES + 1)}})
  assert.equal(declared.status, 413)
  assert.equal(declared.body.error.code, 'payload_too_large')

  // Ordinary service failures stay JSON errors rather than crashing the bridge.
  const initial = await post(state, payload)
  const stale = await post(state, {
    action: 'configure',
    input: {configVersion: '0'.repeat(64), global: {maxPendingGlobal: 4}},
  })
  assert.equal(stale.status, 400)
  assert.equal(stale.body.ok, false)
  assert.equal(stale.body.error.code, 'request_failed')
  assert.match(stale.body.error.message, /刷新/)
  assert.equal(initial.status, 200)
})

test('asset_plan captures trusted exec sessionId and parentSessionId and rejects model-supplied sessionId', async t => {
  const {state} = await fixture(t)
  await post(state, {action: 'catalog', input: {}})
  const agent = agentScope(state)
  await agent.open()
  const planTool = agent.tool('asset_plan')
  const searchTool = agent.tool('asset_search')
  const {dedupToken} = await searchTool.execute({groups: ['测试', '归属']})
  const spoofAgent = {id: 'real-ses', session: {}}
  await agentScope(state, spoofAgent).open()
  await assert.rejects(
    (await agentScope(state, spoofAgent).tool('asset_plan')).execute(
      {op: 'create', library: 'ideas', patch: {name: '伪造归属'}, dedupToken, sessionId: 'spoof'},
      {agent: spoofAgent},
    ),
    /不支持参数/,
  )
  const sessionAgent = {id: 'agent-fallback', session: {id: 'ses-child-1', header: {id: 'ses-hdr-1', parentSession: 'ses-root-1'}}}
  const sessionScope = agentScope(state, sessionAgent)
  await sessionScope.open()
  const created = await sessionScope.tool('asset_plan').execute(
    {op: 'create', library: 'ideas', patch: {name: '归属测试资产'}, dedupToken},
    {agent: sessionAgent},
  )
  assert.equal(created.sessionId, undefined)
  assert.equal(created.parentSessionId, undefined)
  const cat = (await post(state, {action: 'catalog', input: {}})).body.result
  const matched = cat.pending.find(p => p.token === created.token)
  assert.ok(matched)
  assert.equal(matched.sessionId, 'ses-hdr-1')
  assert.equal(matched.parentSessionId, 'ses-root-1')
})

test('asset_search exposes id and match pagination options and validates combinations', async t => {
  const {state} = await fixture(t)
  await post(state, {action: 'catalog', input: {}})
  const agent = agentScope(state)
  await agent.open()
  const searchTool = agent.tool('asset_search')
  for (const key of ['id', 'matches', 'matchOffset', 'matchLimit']) {
    assert.ok(key in searchTool.parameters.properties, `asset_search exposes ${key}`)
  }
  await assert.rejects(searchTool.execute({groups: ['a', 'b'], id: 'x'}), /查重/)
  await assert.rejects(searchTool.execute({groups: ['a', 'b'], matches: false}), /查重/)
  await assert.rejects(searchTool.execute({groups: ['a', 'b'], matchOffset: 0}), /查重/)
  await assert.rejects(searchTool.execute({groups: ['a', 'b'], matchLimit: 5}), /查重/)
  await assert.rejects(searchTool.execute({q: 'x', matches: false, matchLimit: 5}), /片段分页/)
  await assert.rejects(searchTool.execute({q: 'x', matchLimit: 51}), /1～50/)
  await assert.rejects(searchTool.execute({q: 'x', matchOffset: -1}), /非负整数/)
  await assert.rejects(searchTool.execute({q: 'x', id: ''}), /非空字符串/)
})
