// Large interview regression. Exercise registered tools, owner bridge, disk and SQLite;
// only the Session policy and model are synthetic. Never read user assets or call a provider.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {link, mkdir, readFile, rename, stat, symlink, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {zipSync, strToU8} from 'fflate'
import {fixture, agentScope, post} from './host-fixture.js'
import {createService} from '../service.js'
import {consumeVerifiedSource} from '../store.js'

const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const patch = {name:'街区出行访谈',summary:'换乘体验归纳',source:'合成访谈记录',status:'未核实',notes:'要点是换乘时间波动'}
const file = '访谈.md'
const original = '\uFEFF# 开场记录\r\n'.padEnd(16381, '甲') + '越过分块边界🔎' + '乙'.repeat(600) +
  '\r\n受访者：如果提前看到下一班车到站时间，我就可以少等几分钟。'.repeat(6650) + '\r\n最后一班蓝色电车'

async function setup(t, mode='active') {
  const {base, root, state, ctx} = await fixture(t)
  const session = {header:{id:'test-text-session',cwd:base}}
  const exec = {agent:{session}}
  const services = {sandboxPolicy:{resolve(request){
    assert.equal(request.session, session)
    return {mode:'workspace-write',workspaceRoot:base}
  }}}
  ctx.get = key => services[key]
  const scope = agentScope(state, exec.agent)
  await scope.open()
  const tool = (name, args, override = exec) => scope.tool('asset_'+name).execute(args, override)
  async function owner(action,input={}) {
    const {body} = await post(state,{action,input})
    assert.ok(body.ok, body.error?.message)
    return body.result
  }
  const {configVersion} = await owner('catalog')
  await owner('configure',{configVersion,global:{agentCreateMode:mode}})
  async function request(source_file=file) {
    const {dedupToken} = await tool('search',{groups:['街区','换乘']})
    return {op:'create',library:'market',source_file,patch,existingTags:['通勤观察'],dedupToken}
  }
  return {base, root, state, owner, services, tool, request, scope}
}

test('the same large Markdown round-trips byte for byte through asset_plan and owner intake', async t => {
  const {base, root, owner, tool, request} = await setup(t)
  const sourceFile = join(base,file), bytes = Buffer.from(original)
  assert.ok([...original].length >= 190000 && bytes.length >= 431*1024)
  t.diagnostic(`synthetic Markdown: ${[...original].length} characters, ${bytes.length} bytes, SHA-256 ${hash(bytes)}`)
  await writeFile(sourceFile,bytes)
  const args = await request()
  const {dedupToken, ...withoutDedup} = args
  assert.ok(dedupToken)
  await assert.rejects(tool('plan',withoutDedup), /查重/)
  const result = await tool('plan',{...args,patch:{...patch,custom:{nested:['仅限自定义词']}}})
  assert.equal(result.committed,true)
  assert.equal(result.after.lifecycle,'active')
  assert.equal(result.sourceDigest,hash(bytes))
  assert.ok(!JSON.stringify(result).includes(base))
  const {id,rel,indexed} = result.receipt
  assert.equal(indexed,true)
  const receiptFor = ({token}) => tool('receipt',{token})
  assert.deepEqual(await receiptFor(result),result.receipt)
  assert.ok((await readFile(join(root,rel,'content',file))).equals(bytes))
  let offset=0, text=''
  do {
    const page = await tool('read',{id,content:true,offset})
    assert.equal(page.health,'ok')
    assert.equal(page.sha256,hash(bytes))
    assert.equal(page.totalBytes,bytes.length)
    assert.ok(Buffer.byteLength(page.text)<=16384)
    text+=page.text
    offset=page.nextOffset
    if(offset!==null)assert.equal(offset,Buffer.byteLength(text))
  } while(offset!==null)
  assert.ok(Buffer.from(text).equals(bytes))
  await assert.rejects(tool('read',{id,content:true,offset:1}),/nextOffset/)
  await assert.rejects(tool('read',{id,content:true,limit:3}),/limit/)
  for(const q of ['换乘体验归纳','通勤观察','换乘时间波动','越过分块边界🔎','甲甲越过分块边界🔎'+'乙'.repeat(550),'开场记录 蓝色电车']) {
    assert.equal((await tool('search',{q})).items[0]?.meta.id,id)
  }
  assert.equal((await tool('search',{q:'仅限自定义词'})).total,0)
  assert.equal((await owner('search',{q:'仅限自定义词'})).total,1)
  const duplicate=await tool('plan',{...await request(),relatedAssets:[id],patch:{...patch,name:'另一份材料',source:'不同出处',relations:[{type:'related',id}]}})
  assert.ok(duplicate.token&&!duplicate.committed)
  assert.deepEqual(duplicate.reviewReasons,[{code:'BODY_IDENTICAL',message:'正文 SHA-256 相同',assetId:id,assetName:patch.name}])
  assert.equal(duplicate.relatedAssets[0].id,id)
  assert.equal(duplicate.relatedAssets[0].canUpdate,false)
  await assert.rejects(receiptFor(duplicate),/确认/)

  // Separate empty library, same source. A real second import in the first library would need review.
  const ui=await setup(t,'review')
  let prompt
  ui.services.agentDefaultModel={currentSelection:()=>({provider:'fixture',model:'fixture'})}
  ui.services.llm={prepareCall:async config=>({config,async *stream(options){
    prompt=options.messages[0].content[0].text
    yield {type:'text-delta',text:JSON.stringify({...patch,library:'market',existingTags:['通勤观察'],groups:['街区','出行'],classificationReason:'用户访谈'})}
    yield {type:'finish',reason:{kind:'stop'}}
  }})}
  const saved=await ui.owner('intake',{sourceFile,library:'market'})
  assert.ok(saved.committed&&saved.receipt.indexed)
  assert.ok(prompt.length<40000 && prompt.includes('分段节选') && prompt.includes('开场记录') && prompt.includes('蓝色电车'))
  assert.ok(!prompt.includes(base) && !prompt.includes('越过分块边界'))
  assert.ok((await readFile(join(ui.root,saved.receipt.rel,'content',file))).equals(bytes))
  assert.equal((await ui.tool('search',{q:'越过分块边界'})).total,1)
  assert.equal(hash((await ui.owner('read',{id:saved.receipt.id,content:true})).text),hash(bytes))
})

for (const [folder,sub] of [['dk-dsh-bots/workspace','.bot-inbox'],['other/workspace','staging/ingest']]) {
  test(`asset_plan imports from ${folder}/${sub} under the DSH home`, async t => {
    const {base,services,tool,request} = await setup(t)
    const home = join(base,'home'), dir = join(home,'.dsh',folder)
    for (const key of ['HOME','USERPROFILE']) {
      const previous = process.env[key]
      t.after(() => {
        if (previous === undefined) delete process.env[key]
        else process.env[key] = previous
      })
      process.env[key] = home
    }
    services.workingDirectory = {get:()=>dir}
    services.sandboxPolicy = {resolve:()=>({mode:'workspace-write',workspaceRoot:dir})}
    const path = `${sub}/${file}`
    await mkdir(join(dir,sub),{recursive:true})
    await writeFile(join(dir,path),original)
    const result = await tool('plan',await request(path))
    assert.equal(result.committed,true)
    assert.equal(result.receipt.indexed,true)
    assert.equal(result.sourceDigest,hash(original))
    assert.equal((await tool('search',{q:'最后一班蓝色电车'})).items[0].meta.id,result.receipt.id)
  })
}

test('asset_plan accepts a user-selected text inside a workspace asset directory', async t => {
  const {root,tool,request} = await setup(t)
  await writeFile(join(root,'copy.md'),'库内文本')
  const result = await tool('plan',await request('assets/copy.md'))
  assert.equal(result.committed,true)
  assert.equal(result.sourceDigest,hash('库内文本'))
})

test('workspace import fails closed on forged roots, unsafe files, secrets outside the sample and oversize', async t => {
  const {base,root,state,tool,request,services,owner,scope}=await setup(t)
  const args=await request()
  await writeFile(join(base,file),'示例')
  await symlink(join(base,file),join(base,'link.txt'))
  await mkdir(join(base,'sub'))
  await symlink(base,join(base,'sub','up'))
  await link(join(base,file),join(base,'hard.txt'))
  await writeFile(join(base,'bad.txt'),Buffer.from([0xff]))
  await writeFile(join(base,'binary.md'),'\0binary')
  await writeFile(join(base,'large.md'),Buffer.alloc(4*1024**2+1,65))
  const password = 'fake'
  await writeFile(join(base,'unsafe.md'),original.replace('越过分块边界',` password: ${password} `))
  // A call without the activated Agent identity is rejected by the on-demand entry.
  const rawPlan = scope.raw('asset_plan')
  await assert.rejects(rawPlan.execute(args, {}),/Call open_assets first/)
  await assert.rejects(tool('plan', args, {host:{id:'remote'}}), /本地 DSH/)
  // The host still fails closed when the active Agent has no resolvable sandbox policy.
  const policy = services.sandboxPolicy
  services.sandboxPolicy = undefined
  await assert.rejects(tool('plan',args),/本地 DSH/)
  services.sandboxPolicy = policy
  await assert.rejects(tool('plan',{...args,workspace:base}),/不支持/)
  for(const source_file of ['../a.md','sub/../a.md','/tmp/a.md','.hidden/../../a.md','link.txt','sub/up/unsafe.md','hard.txt','bad.txt','binary.md','large.md','unsafe.md','demo.zip','',null]) {
    await assert.rejects(tool('plan',{...args,source_file}),/工作区|链接|UTF-8|敏感|超过/)
  }
  await assert.rejects(tool('plan',{...args,patch:{...patch,entry:'content/foo'}}),/仅能/)
  services.sandboxPolicy={resolve:()=>({mode:'danger-full-access',workspaceRoot:root})}
  await assert.rejects(tool('plan',args),/工作区/)
  services.sandboxPolicy={resolve:()=>({mode:'read-only',workspaceRoot:base})}
  await assert.rejects(tool('plan',args),/可写/)
  delete services.sandboxPolicy
  await assert.rejects(tool('plan',args),/可写/)
  assert.equal((await tool('search',{})).total,0)
  assert.deepEqual((await owner('catalog')).pending,[])
})

test('review binds original bytes and rejects a replaced parent even with identical bytes',async t=>{
  const {base,tool,owner,request,state}=await setup(t,'review')
  const dir=join(base,'input'), path=join(dir,'test.md')
  await mkdir(dir);await writeFile(path,'unchanged')
  const proposal=await tool('plan',await request('input/test.md'))
  assert.ok(!proposal.committed&&proposal.token)
  assert.equal((await owner('catalog')).pending[0].sourceFile,path)
  const {token}=proposal
  const commit=()=>post(state,{action:'commit',input:{token}})
  await writeFile(path,'changed')
  assert.equal((await commit()).body.ok,false)
  await writeFile(path,'unchanged')
  await rename(dir,dir+'-original');await symlink(dir+'-original',dir)
  assert.equal((await commit()).body.ok,false)
  assert.equal((await tool('search',{})).total,0)
})

test('review survives a restart and only owner confirmation publishes the proposed file',async t=>{
  const {base,root,tool,request}=await setup(t,'review')
  await writeFile(join(base,file),'这是重启后核对的原文')
  const {token}=await tool('plan',await request())
  const reopened=createService({root})
  try{
    await assert.rejects(reopened('commit',{token}),/确认/)
    const {id,indexed}=await reopened('commit',{token},'user')
    assert.ok(indexed)
    assert.equal((await reopened('read',{id,content:true})).text,'这是重启后核对的原文')
  }finally{await reopened.close()}
})

test('legacy files with sensitive, non-text or oversized bodies keep metadata but are not searchable by body',async t=>{
  const {base,owner,tool}=await setup(t)
  const marker='synthetic-marker'
  const sensitive='x'.repeat(300000)+'\n'+JSON.stringify({password:marker})
  for(const [name,body] of [['manual.txt',sensitive],['other.bin','\0'+marker],['huge.txt',marker+'x'.repeat(4*1024**2)]]){
    const sourceFile=join(base,name)
    await writeFile(sourceFile,body)
    const {token}=await owner('plan',{op:'create',library:'ideas',sourceFile,patch:{name,notes:'保留描述'}})
    const {id}=await owner('commit',{token})
    await assert.rejects(tool('read',{id,content:true}))
  }
  assert.equal((await tool('search',{q:'保留描述'})).total,3)
  assert.equal((await tool('search',{q:marker})).total,0)
  assert.equal((await owner('search',{q:marker})).total,0)
})

test('inbox keeps a 4 MiB file; adding an attachment on update is forbidden',async t=>{
  const {base,tool,request}=await setup(t,'inbox')
  const bytes=Buffer.alloc(4*1024**2,65)
  await writeFile(join(base,file),bytes)
  const saved=await tool('plan',await request())
  assert.ok(saved.committed&&saved.receipt.indexed)
  assert.equal(saved.after.lifecycle,'inbox')
  const {id}=saved.receipt
  const page=await tool('read',{id,content:true,offset:bytes.length-4})
  assert.equal(page.text,'AAAA');assert.equal(page.nextOffset,null)
  assert.equal(page.sha256,hash(bytes))
  const update={op:'update',id,version:page.version,patch:{notes:'新备注'}}
  await assert.rejects(tool('plan',{...update,source_file:file}),/新建/)
  const proposal=await tool('plan',update)
  assert.ok(proposal.token&&!proposal.committed)
})

test('legacy managed text is discovered after idempotent v4 cache replacement without rewriting manifests or state',async t=>{
  const {base,root,owner}=await setup(t)
  const sourceFile=join(base,'old.txt')
  await writeFile(sourceFile,'遗留正文关键句')
  const {token}=await owner('plan',{op:'create',library:'ideas',patch:{name:'历史资产',notes:'旧笔记'},sourceFile})
  const {rel,id}=await owner('commit',{token})
  const paths=[join(root,rel,'asset.yaml'),join(root,rel,'content','old.txt'),...['catalog','tags','pending'].map(n=>join(root,'.system',n+'.json'))]
  const snapshot=()=>Promise.all(paths.map(async p=>hash(await readFile(p))))
  const before=await snapshot()
  const db=new DatabaseSync(join(root,'.cache','catalog.sqlite'))
  try{db.exec('DROP TABLE bodies; DROP INDEX idx_assets_digest; ALTER TABLE assets DROP COLUMN body_digest; PRAGMA user_version=4')}finally{db.close()}
  const reopened=createService({root})
  try{
    for(let i=0;i<2;i++){
      assert.equal((await reopened('search',{q:'旧笔记 遗留正文关键句'})).items[0]?.meta.id,id)
      assert.deepEqual(await reopened('rebuild',{},'user'),{count:1,issues:[]})
      assert.deepEqual(await snapshot(),before)
    }
  }finally{await reopened.close()}
})

test('metadata above the old JSON and YAML limits can be approved, but remains bounded',async t=>{
  const {tool,owner,request}=await setup(t,'review')
  const {source_file,...args}=await request()
  const build=n=>({...args,patch:{...patch,custom:{value:'x'.repeat(n)}}})
  await assert.rejects(tool('plan',build(2*1024**2)),/元数据过大/)
  const n=1024**2+128
  const {token}=await tool('plan',build(n))
  const {id,indexed}=await owner('commit',{token})
  assert.ok(indexed)
  assert.equal((await tool('read',{id})).meta.custom.value.length,n)
})

test('asset_search locates body matches with exact counts, byte offsets, pagination, unicode folding and security gates', async t => {
  const {base,root,tool,owner,request} = await setup(t)
  const transcriptName = 'interview-matches.md'
  const transcript = [
    '# 播客逐字稿',
    '甲'.repeat(16380) + '越过分块边界🔎',
    '开场提到 CuiMao 一次，同一行再提 cuimao 一次。',
    '土耳其字母 İ 大小写展开测试。',
    '最后一段再次提到 CUIMAO 收尾。',
    '常规填充行。',
    '另一处 cuiMao 出现。',
    '结尾 CuiMao 核对。',
  ].join('\r\n')
  await writeFile(join(base,transcriptName),transcript)
  const saved = await tool('plan',{
    ...await request(transcriptName),
    patch:{...patch,name:'逐字稿主记录',notes:'含关键词摘要',custom:{ownerNote:'隐藏自定义标记'}},
  })
  assert.equal(saved.committed,true)
  const targetId = saved.receipt.id

  // Second asset also mentions cuimao so `id` scoping is verified.
  const otherName = 'other-matches.md'
  await writeFile(join(base,otherName),'另一篇也提到了 cuimao。')
  const {dedupToken:d2} = await tool('search',{groups:['另一篇','核对']})
  const otherSaved = await tool('plan',{
    op:'create',library:'market',source_file:otherName,dedupToken:d2,existingTags:['通勤观察'],
    patch:{...patch,name:'次要记录',source:'其他来源',notes:'另一篇笔记'},
  })
  assert.equal(otherSaved.committed,true)

  // Scoped single-token search with match counts and offset pagination.
  const page1 = await tool('search',{q:'cuimao',id:targetId,matchOffset:0,matchLimit:2})
  assert.equal(page1.total,1)
  assert.equal(page1.items.length,1)
  const m1 = page1.items[0].matches
  assert.equal(m1.bodyTotal,5)
  assert.deepEqual(m1.tokenCounts,{cuimao:5})
  assert.equal(m1.windowTotal,4)
  assert.equal(m1.truncated,true)
  assert.equal(m1.items.length,2)
  assert.equal(m1.items[0].line,3)
  assert.equal(m1.items[0].endLine,3)
  assert.equal(m1.items[0].count,2)
  assert.deepEqual(m1.items[0].tokens,['cuimao'])
  assert.match(m1.items[0].snippet,/CuiMao.*cuimao/)
  assert.equal(m1.items[1].line,5)
  assert.equal(m1.items[1].count,1)

  const page2 = await tool('search',{q:'cuimao',id:targetId,matchOffset:2,matchLimit:2})
  const m2 = page2.items[0].matches
  assert.equal(m2.bodyTotal,5)
  assert.equal(m2.windowTotal,4)
  assert.equal(m2.truncated,false)
  assert.deepEqual(m2.items.map(i=>i.line),[7,8])

  // Every returned byte offset passes straight into asset_read and matches snippet verbatim.
  for (const hit of [...m1.items,...m2.items]) {
    const read = await tool('read',{id:targetId,content:true,offset:hit.offset,limit:1024})
    assert.ok(read.text.startsWith(hit.snippet),`expected offset ${hit.offset} text to start with snippet`)
  }

  // Cross-chunk token + multi-token search and metadataFields.
  const multi = await tool('search',{q:'cuimao 越过分块边界🔎',id:targetId})
  assert.equal(multi.total,1)
  assert.equal(multi.items[0].matches.bodyTotal,6)
  assert.deepEqual(multi.items[0].matches.tokenCounts,{cuimao:5,'越过分块边界🔎':1})
  assert.equal(multi.items[0].matches.items[0].line,2)
  const boundaryHit = multi.items[0].matches.items[0]
  const boundaryRead = await tool('read',{id:targetId,content:true,offset:boundaryHit.offset,limit:1024})
  assert.ok(boundaryRead.text.startsWith(boundaryHit.snippet))

  // Unicode case-folding length expansion ('İ'.toLowerCase() === 'i\u0307').
  const turkish = await tool('search',{q:'i\u0307',id:targetId})
  assert.equal(turkish.total,1)
  assert.equal(turkish.items[0].matches.bodyTotal,1)
  assert.equal(turkish.items[0].matches.items[0].line,4)
  assert.match(turkish.items[0].matches.items[0].snippet,/土耳其字母 İ/)
  const turkishRead = await tool('read',{id:targetId,content:true,offset:turkish.items[0].matches.items[0].offset,limit:1024})
  assert.ok(turkishRead.text.startsWith(turkish.items[0].matches.items[0].snippet))

  // matches: false omits matches for Agent; owner omits by default and opts in with matches: true.
  const suppressed = await tool('search',{q:'cuimao',id:targetId,matches:false})
  assert.equal(suppressed.total,1)
  assert.equal(Object.hasOwn(suppressed.items[0],'matches'),false)

  const ownerDefault = await owner('search',{q:'隐藏自定义标记',id:targetId})
  assert.equal(ownerDefault.total,1)
  assert.equal(Object.hasOwn(ownerDefault.items[0],'matches'),false)

  const ownerWithMatches = await owner('search',{q:'隐藏自定义标记',id:targetId,matches:true})
  assert.equal(ownerWithMatches.total,1)
  assert.deepEqual(ownerWithMatches.items[0].matches.metadataFields,['custom'])
  assert.equal(ownerWithMatches.items[0].matches.bodyTotal,0)

  assert.equal((await tool('search',{q:'隐藏自定义标记',id:targetId})).total,0)

  // Security gates: sensitive legacy body, experience evidence asset, and external reference asset never leak snippets.
  const sensitiveName = 'legacy-secret.txt'
  const sensitivePath = join(base,sensitiveName)
  const marker = 'fake12'
  await writeFile(sensitivePath,'含秘词 safeprobe\n'+JSON.stringify({password:marker}))
  const {token:t1} = await owner('plan',{op:'create',library:'ideas',sourceFile:sensitivePath,patch:{name:'敏感旧件',notes:'safeprobe 备注'}})
  const {id:sensId} = await owner('commit',{token:t1})
  const sensAgent = await tool('search',{q:'safeprobe',id:sensId})
  assert.equal(sensAgent.total,1)
  assert.deepEqual(sensAgent.items[0].matches.metadataFields,['notes'])
  assert.equal(sensAgent.items[0].matches.bodyTotal,0)
  assert.deepEqual(sensAgent.items[0].matches.items,[])

  const zipPath = join(base,'session.zip')
  await writeFile(zipPath,zipSync({'session.v4.jsonl':strToU8('safeprobe secret log')}))
  const {token:t2} = await owner('plan',{
    op:'create',library:'experience',sourceFile:zipPath,evidence:true,
    patch:{name:'经验记录',tags:['排障'],summary:'safeprobe 排查',status:'完成',source:'日志',notes:'已核实'},
  })
  const {id:expId} = await owner('commit',{token:t2})
  const expOwner = await owner('search',{q:'safeprobe',id:expId,matches:true})
  assert.equal(expOwner.total,1)
  assert.equal(expOwner.items[0].matches.bodyTotal,0)
  assert.deepEqual(expOwner.items[0].matches.items,[])

  const extDir = join(base,'ext'), extSub = join(extDir,'demo')
  await mkdir(extSub,{recursive:true})
  await writeFile(join(extSub,'ref.md'),'safeprobe external body')
  const bound = createService({root,bindings:{ext:extDir}})
  t.after(()=>bound.close())
  const {token:t3} = await bound('plan',{
    op:'create',library:'ideas',
    patch:{name:'外部引用',storage:{mode:'reference',root:'ext',path:'demo'},entry:'ref.md',notes:'safeprobe 描述'},
  },'user')
  const {id:refId} = await bound('commit',{token:t3},'user')
  const refAgent = await bound('search',{q:'safeprobe',id:refId})
  assert.equal(refAgent.total,1)
  assert.equal(refAgent.items[0].matches.bodyTotal,0)
  assert.deepEqual(refAgent.items[0].matches.items,[])
})

test('consume_source_file deletes verified staging/ingest copies on direct and approved commits only', async t => {
  const {base, root, owner, tool, request} = await setup(t, 'active')
  const staging = join(base, 'staging', 'ingest')
  await mkdir(staging, {recursive: true})

  // 1. Direct active commit removes staging/ingest copy and reports sourceConsumed: true.
  const directPath = join(staging, 'post.md')
  const directBytes = Buffer.from('# 标题\n正文内容 A\n', 'utf8')
  await writeFile(directPath, directBytes)
  const directArgs = await request('staging/ingest/post.md')
  const direct = await tool('plan', {...directArgs, consume_source_file: true})
  assert.equal(direct.committed, true)
  assert.equal(direct.sourceConsumed, true)
  assert.equal(direct.receipt.sourceConsumed, true)
  const {token: t4} = direct
  assert.deepEqual(await tool('receipt', {token: t4}), direct.receipt)
  assert.ok((await readFile(join(root, direct.receipt.rel, 'content', 'post.md'))).equals(directBytes))
  await assert.rejects(stat(directPath), {code: 'ENOENT'})

  // 2. Paths outside staging/ingest/<file> or without source_file are rejected before writing.
  await writeFile(join(base, file), '# 根目录原件\n')
  await mkdir(join(base, '.bot-inbox'), {recursive: true})
  await writeFile(join(base, '.bot-inbox', 'a.md'), '# 收件箱\n')
  await mkdir(join(staging, 'nested'), {recursive: true})
  await writeFile(join(staging, 'nested', 'a.md'), '# 嵌套\n')
  for (const bad of [file, '.bot-inbox/a.md', 'staging/ingest/nested/a.md']) {
    const args = await request(bad)
    await assert.rejects(tool('plan', {...args, consume_source_file: true}), /staging\/ingest/)
  }
  const {dedupToken} = await tool('search', {groups: ['街区', '换乘']})
  await assert.rejects(
    tool('plan', {op: 'create', library: 'market', patch, existingTags: ['通勤观察'], dedupToken, consume_source_file: true}),
    /source_file/,
  )
  await stat(join(base, file))
  await stat(join(base, '.bot-inbox', 'a.md'))
  await stat(join(staging, 'nested', 'a.md'))

  // 3. Review mode preserves staging file until commit, survives reload via pending.json, and reject keeps it.
  const reviewEnv = await setup(t, 'review')
  const reviewStaging = join(reviewEnv.base, 'staging', 'ingest')
  await mkdir(reviewStaging, {recursive: true})
  const rejectedPath = join(reviewStaging, 'reject-me.md')
  await writeFile(rejectedPath, '# 待驳回\n')
  const rejPlan = await reviewEnv.tool('plan', {
    ...await reviewEnv.request('staging/ingest/reject-me.md'),
    patch: {...patch, name: '待驳回资产'},
    consume_source_file: true,
  })
  assert.equal(rejPlan.committed, false)
  assert.equal(rejPlan.sourceConsumed, false)
  await stat(rejectedPath)
  const {token: t5} = rejPlan
  await reviewEnv.owner('reject', {token: t5})
  await stat(rejectedPath)

  const commitPath = join(reviewStaging, 'commit-me.md')
  const commitBytes = Buffer.from('# 待审批通过\n正文内容 B\n', 'utf8')
  await writeFile(commitPath, commitBytes)
  const appPlan = await reviewEnv.tool('plan', {
    ...await reviewEnv.request('staging/ingest/commit-me.md'),
    patch: {...patch, name: '待审批资产'},
    consume_source_file: true,
  })
  assert.equal(appPlan.committed, false)
  assert.equal(appPlan.sourceConsumed, false)
  await stat(commitPath)

  // Simulate restart: new service instance loads proposal from .system/pending.json.
  const restarted = createService({root: reviewEnv.root})
  t.after(() => restarted.close())
  const {token: t6} = appPlan
  const receipt = await restarted('commit', {token: t6}, 'user')
  assert.equal(receipt.sourceConsumed, true)
  assert.ok((await readFile(join(reviewEnv.root, receipt.rel, 'content', 'commit-me.md'))).equals(commitBytes))
  await assert.rejects(stat(commitPath), {code: 'ENOENT'})

  // 4. consumeVerifiedSource fails safely without deleting when hard links or content digest diverge.
  const linkedPath = join(staging, 'linked.md')
  const linkedAlias = join(base, 'linked-alias.md')
  const linkedBytes = Buffer.from('# 硬链接保护\n', 'utf8')
  await writeFile(linkedPath, linkedBytes)
  await link(linkedPath, linkedAlias)
  assert.equal(
    await consumeVerifiedSource({source: linkedPath, name: 'linked.md', digest: hash(linkedBytes), evidence: false, textOnly: true}, base),
    false,
  )
  await stat(linkedPath)
  const changedPath = join(staging, 'changed.md')
  await writeFile(changedPath, '# 已改动\n')
  assert.equal(
    await consumeVerifiedSource({source: changedPath, name: 'changed.md', digest: hash(linkedBytes), evidence: false, textOnly: true}, base),
    false,
  )
  await stat(changedPath)
  assert.equal(owner !== undefined, true)
})

test('agent asset_read defaults to 16 KiB pages for medium files, while explicit limit and owner may read in full', async t => {
  const {base, owner, tool, request} = await setup(t, 'active')
  const name = 'medium.md'
  // 16382 ASCII bytes + 4-byte emoji forces continuation-byte backoff on default 16 KiB page 1.
  const body = 'a'.repeat(16382) + '🔎中文' + '丙'.repeat(7000)
  const bytes = Buffer.from(body, 'utf8')
  assert.ok(bytes.length > 20 * 1024 && bytes.length < 50 * 1024)
  await writeFile(join(base, name), bytes)
  const saved = await tool('plan', await request(name))
  assert.equal(saved.committed, true)
  const {id} = saved.receipt

  let offset = 0
  let stitched = ''
  let pages = 0
  while (true) {
    const page = await tool('read', {id, content: true, ...(pages ? {offset} : {})})
    pages += 1
    assert.equal(page.totalBytes, bytes.length)
    assert.equal(page.sha256, hash(bytes))
    assert.ok(Buffer.byteLength(page.text) <= 16384)
    if (pages === 1) {
      assert.equal(Buffer.byteLength(page.text), 16382)
      assert.equal(page.nextOffset, 16382)
    }
    stitched += page.text
    if (page.nextOffset === null) break
    assert.equal(page.nextOffset, Buffer.byteLength(stitched))
    offset = page.nextOffset
  }
  assert.equal(pages, 3)
  assert.ok(Buffer.from(stitched, 'utf8').equals(bytes))

  for (const limit of [65536, 262144]) {
    const full = await tool('read', {id, content: true, limit})
    assert.equal(full.nextOffset, null)
    assert.equal(full.totalBytes, bytes.length)
    assert.equal(full.sha256, hash(bytes))
    assert.equal(full.text, body)
  }
  await assert.rejects(tool('read', {id, content: true, limit: 3}), /4～262144/)
  await assert.rejects(tool('read', {id, content: true, limit: 262145}), /4～262144/)

  const ownerFull = await owner('read', {id, content: true})
  assert.equal(ownerFull.nextOffset, null)
  assert.equal(ownerFull.totalBytes, bytes.length)
  assert.equal(ownerFull.sha256, hash(bytes))
  assert.equal(ownerFull.text, body)
})
