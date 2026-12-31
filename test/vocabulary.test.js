// Acceptance A: all data is synthetic. Agent calls go through registered Host tools;
// owner-only actions use the same synthetic transport as the bridge security suite.
import test from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {readFile,writeFile} from 'node:fs/promises'
import {fixture,agentScope,post} from './host-fixture.js'
import {Config} from '../host.js'
import {builtinIds} from '../rules.js'
import {initialize} from '../tags.js'
import {readTags,saveTags,load} from '../store.js'
import {createService} from '../service.js'

async function start(t,{empty=false,grants=builtinIds}={}){
  const {state,root}=await fixture(t,undefined,grants)
  const scope=agentScope(state)
  await scope.open()
  const agent=(name,input={})=>scope.tool('asset_'+name).execute(input)
  async function owner(action,input={}){
    const {body}=await post(state,{action,input})
    if(!body.ok)throw Error(body.error.message)
    return body.result
  }
  await owner('catalog')
  if(!empty){
    const state=await readTags(root)
    const aliases={AI:['人工智能'],Prompt:['系统提示词']}
    const names=['AI','Prompt','知识管理','CLI','脚本','插件','增长','文案','模板','功能构想','设计素材','产品设计']
    while(names.length<35)names.push('历史词'+names.length)
    state.tags=names.map(name=>({name,library:'tools',private:false,aliases:aliases[name]??[]}))
    await saveTags(root,state)
  }
  async function change(input){return owner('manageTags',{tagVersion:(await owner('tags')).tagVersion,...input})}
  // Simulate catalogs persisted by older versions.
  async function config(delta,editLibraries=()=>{}){
    const path=join(root,'.system/catalog.json')
    const legacy=JSON.parse(await readFile(path,'utf8'))
    Object.assign(legacy.global,delta)
    editLibraries(legacy.libraries)
    await writeFile(path,JSON.stringify(legacy))
    await owner('catalog')
    return legacy.libraries
  }
  const search=()=>agent('search',{groups:['本地 并发','写锁'],tags:['AI']})
  async function propose(extra={}){
    const {dedupToken}=await search()
    return agent('plan',{op:'create',library:'tools',patch:{name:'并发'},dedupToken,...extra})
  }
  async function add(library,name,tags){
    const {token}=await owner('plan',{op:'create',patch:{library,name,tags}})
    return owner('commit',{token})
  }
  async function clearRules(){
    await config({level:'none'},libs=>libs.forEach(l=>{l.level='none'}))
  }
  return {root,agent,owner,change,config,search,propose,add,clearRules}
}
const candidates=(...names)=>names.map(name=>({name,reason:'预计多个工程会复用'}))

test('A1: legacy empty rules gain defaults, custom wording and requirements survive without grants',async t=>{
  const {root,owner,agent}=await start(t)
  const permissions={search:false,read:false,plan:true}
  const file=join(root,'.system/catalog.json')
  const legacy={schema_version:1,global:{instructions:'团队规则',permissions,required:[]},libraries:builtinIds.map(id=>({id,name:id,permissions,required:id==='market'?['status']:[],instructions:id==='insights'?'原有观点说明':''}))}
  await writeFile(file,JSON.stringify(legacy))
  const {configVersion}=await owner('catalog'), c=await agent('catalog')
  assert.equal(c.global.instructions,'团队规则');assert.equal(c.global.requireUserConfirmation,true);assert.equal(c.global.allowAgentDirectCommit,false)
  assert.equal(c.global.decisionTree.length,4);assert.equal(c.global.boundaries.length,5)
  assert.ok(c.libraries.every(l=>l.instructions&&!('level' in l)&&!('permissions' in l)&&l.dimensions.length===3))
  assert.equal(c.libraries.at(-1).instructions,'原有观点说明')
  assert.deepEqual(c.libraries.find(l=>l.id==='market').required,['status'])
  const stored=JSON.parse(await readFile(file,'utf8'))
  assert.deepEqual(stored.libraries.find(l=>l.id==='market').required,['status'])
  const {token}=await owner('plan',{op:'create',patch:{library:'market',name:'观察',status:'已核实',lifecycle:'active'}})
  const saved=await owner('commit',{token})
  assert.equal((await owner('read',saved)).meta.lifecycle,'active')
  assert.equal((await owner('catalog')).configVersion,configVersion)
  assert.equal((await agent('catalog')).libraries.length,6)
  const normalized=Config['~standard'].validate({agentLibraries:{tools:permissions,market:false,ideas:{read:true},insights:{search:true},experience:{discover:true}}})
  assert.equal(normalized.value.agentLibraries,undefined)
  assert.ok(stored.libraries.every(l=>!('level' in l)&&!('permissions' in l)))
})

test('A1: empty catalog starts without tags, aliases or suggested words',async t=>{
  const {owner,agent,config}=await start(t,{empty:true})
  assert.ok((await owner('catalog')).libraries.every(l=>l.seeds.length===0))
  await config({seeds:['建议词']})
  assert.deepEqual((await owner('tags')).tags,[])
  assert.equal((await agent('tags')).total,0)
})

test('A1: recovery uses asset labels without assigning historical aliases',()=>{
  const rows=[{meta:{library:'ideas',tags:['人工智能','AI']}},{meta:{library:'tools',tags:['ai','自定义']}}]
  const {tags}=initialize(rows)
  assert.deepEqual(tags.map(t=>t.name),['人工智能','AI','自定义'])
  assert.ok(tags.every(t=>t.aliases.length===0))
})

test('A1: existing tags and custom aliases survive without reinserting deleted names',async t=>{
  const {root,owner,change}=await start(t)
  await change({op:'aliases',name:'AI',aliases:['ai']});await change({op:'delete',name:'增长'})
  await owner('catalog');const again=createService({root});t.after(()=>again.close())
  await again('catalog',{},'user');const result=await again('tags')
  assert.equal(result.total,34);assert.deepEqual(result.tags.find(x=>x.name==='AI').aliases,['ai'])
  assert.ok(!result.tags.some(x=>x.name==='增长'))
})

test('A2: private and strict vocabulary scopes apply to library queries without access levels',async t=>{
  const {agent,add,config,change}=await start(t)
  await add('market','条目',['市场词','普通词'])
  await change({op:'visibility',name:'市场词',private:true,library:'market'})
  const names=async library=>(await agent('tags',{library})).tags.map(t=>t.name)
  assert.ok((await names('market')).includes('市场词'))
  assert.ok(!(await names('tools')).includes('市场词'))
  assert.ok((await names('tools')).includes('普通词'))
  await config({tagPolicy:{visibility:'strict_per_library'}})
  assert.ok(!(await names('tools')).includes('普通词'))
  assert.ok((await names('market')).includes('普通词'))
})

test('A2: legacy none grants no longer hide libraries; writes still require confirmation',async t=>{
  const {agent,add,clearRules,propose}=await start(t,{grants:[]})
  await add('ideas','只共享标签',['AI'])
  const exact=await add('tools','排查并发写锁',['脚本'])
  const hits=await agent('search',{groups:['并发 写锁','数据库'],tags:['人工智能'],limit:1})
  assert.equal(hits.total,2);assert.equal(hits.items[0].meta.id,exact.id)
  await clearRules()
  assert.equal((await agent('catalog')).libraries.length,6)
  assert.equal((await agent('search')).total,2)
  assert.equal((await agent('read',{id:exact.id})).meta.name,'排查并发写锁')
  const {token}=await propose()
  await assert.rejects(agent('receipt',{token}),/确认/)
})

test('library policies and tag suggestions still combine with global defaults',async t=>{
  const {agent,config,clearRules,propose}=await start(t,{grants:[]})
  await clearRules()
  await config({dimensions:['领域','平台'],seeds:['AI','CLI'],tagPolicy:{allowCandidateTags:false},dedup:{enabled:false}})
  const stored=await config({},libs=>Object.assign(libs.find(l=>l.id==='tools'),{
    seeds:['脚本'],tagPolicy:{allowCandidateTags:true},dedup:{enabled:true}
  }))
  const tools=stored.find(l=>l.id==='tools')
  const {libraries}=await agent('catalog');const effective=libraries.find(l=>l.id==='tools')
  assert.deepEqual(effective.dimensions,['领域','平台','功能','用途'])
  assert.deepEqual(effective.seeds,['AI','CLI',...tools.seeds.filter(x=>x!=='CLI')])
  await assert.rejects(agent('plan',{op:'create',library:'tools',patch:{name:'测试'}}),/dedupToken/)
  assert.equal((await propose({candidateTags:candidates('新技术')})).candidateTags.length,1)
  await config({dedup:{enabled:true}},libs=>Object.assign(libs.find(l=>l.id==='ideas'),{dedup:{enabled:false}}))
  assert.equal((await agent('catalog')).libraries.find(l=>l.id==='ideas').dedup.enabled,false)
  assert.equal((await agent('plan',{op:'create',library:'ideas',patch:{name:'免查重灵感'}})).after.library,'ideas')
})

test('A3: NFKC, spaces, aliases in either list, hallucinations and similar-name warnings',async t=>{
  const {propose,agent,search,config}=await start(t)
  const p=await propose({existingTags:['ai',' 人工智能 ','知识管里'],candidateTags:candidates('系统提示词','Ａ Ｉ','知识管理库')})
  assert.deepEqual(p.existingTags,['Prompt','AI']);assert.deepEqual(p.candidateTags.map(t=>t.name),['知识管理库','知识管里'])
  assert.ok(p.candidateTags.every(t=>t.similarExistingTags.includes('知识管理')))
  assert.deepEqual(p.normalizedFrom.map(t=>t.to),['Prompt','AI','AI','AI'])
  await assert.rejects(propose({candidateTags:candidates('甲甲','乙乙','丙丙','丁丁','戊戊')}),/最多 4/)
  await assert.rejects(propose({patch:{name:'绕过',tags:['甲甲','乙乙']},existingTags:['丙丙','丁丁','戊戊']}),/最多 4/)
  await assert.rejects(agent('plan',{op:'create',library:'tools',patch:{name:'跳过查重'}}),/dedupToken/)
  await assert.rejects(agent('search',{groups:['同词','同词'],tags:['AI']}))
  const {dedupToken}=await search();await propose({dedupToken});await assert.rejects(propose({dedupToken}),/dedupToken/)
  await config({tagPolicy:{allowCandidateTags:false}});await assert.rejects(propose({existingTags:['幻觉']}),/最多 0/)
})

test('A3: exact cold-start cutoff counts only referenced visible tags (29 vs 30)',async t=>{
  const {propose,add,agent}=await start(t)
  assert.equal((await agent('tags')).total,35)
  const list=['甲甲','乙乙','丙丙','丁丁']
  assert.equal((await propose({existingTags:list})).candidateTags.length,4,'unused tags keep cold-start cap at 4')
  const {tags}=await agent('tags')
  await add('tools','批量引用',tags.slice(0,29).map(x=>x.name))
  assert.equal((await propose({existingTags:list})).candidateTags.length,4,'29 referenced tags keep cap at 4')
  await add('tools','第30个',[tags[29].name])
  await assert.rejects(propose({existingTags:['甲甲','乙乙','丙丙']}),/最多 2/)
})

test('A4: concurrent pending proposals share one standard SQLite, receipts are idempotent',async t=>{
  const {agent,owner,propose}=await start(t)
  const plans=await Promise.all(['SQLite','ＳＱＬｉｔｅ'].map(name=>propose({candidateTags:candidates(name)})))
  const before=await agent('tags');assert.equal(before.total,35)
  const replies=await Promise.all(plans.map(({token})=>owner('commit',{token})))
  assert.notEqual(replies[0].id,replies[1].id);assert.ok(replies.every(r=>r.indexed))
  assert.deepEqual(await agent('receipt',{token:plans[0].token}),replies[0])
  const {tags}=await agent('tags',{includeStats:true});assert.equal(tags.length,36);assert.equal(tags.find(x=>x.name==='SQLite').count,2)
})

test('A4: alias_of, removal, alternative switching and preview use the same committed diff',async t=>{
  const {root,agent,owner,propose}=await start(t)
  const p=await propose({classificationReason:'目的未明',alternativeLibrary:'market',candidateTags:candidates('智能计算','临时候选')})
  const review={targetLibrary:'market',decisions:[{name:'智能计算',action:'alias_of',target:'AI'},{name:'临时候选',action:'remove'}]}
  const input={token:p.token,review};const preview=await owner('preview',input)
  assert.deepEqual(preview.after.tags,['AI']);assert.equal(preview.after.library,'market');assert.equal((await agent('search')).total,0)
  await assert.rejects(agent('receipt',{token:p.token}),/确认/)
  const r=await owner('commit',input);assert.deepEqual((await load(root,r.rel)).meta,preview.after)
  assert.equal((await agent('search',{tags:['智能计算']})).total,1)
  const {tags}=await agent('tags');assert.ok(tags.find(x=>x.name==='AI').aliases.includes('智能计算'));assert.equal(tags.length,35)
})

test('A4: duplicate converts to update, retains original ID, tags and path without an extra row',async t=>{
  const {agent,owner,propose,add,search}=await start(t)
  const r=await add('insights','本地并发写锁',['AI']);const result=await search();assert.equal(result.items[0].meta.id,r.id)
  const {dedupToken}=result
  const p=await propose({dedupToken,relatedAssets:[r.id],patch:{name:'并发记录',summary:'新增说明'},existingTags:['脚本']})
  const input={token:p.token,review:{updateId:r.id}};const preview=await owner('preview',input)
  assert.equal(preview.op,'update');assert.equal(preview.before.name,'本地并发写锁')
  assert.deepEqual(await owner('commit',input),r);assert.equal((await agent('search')).total,1)
  const {meta}=await agent('read',{id:r.id});assert.deepEqual(meta.tags,['AI','脚本']);assert.equal(meta.summary,'新增说明')
})

test('B17 regression: a follow-up uses the original version, appends notes and preserves all tags',async t=>{
  const {agent,owner}=await start(t)
  const tags=['AI','产品设计','知识管理']
  const notes='未来 AI 产品真正的壁垒不是模型，而是用户长期积累的上下文和个人资产。'
  const lookup=()=>agent('search',{groups:['AI 壁垒','上下文 个人资产'],tags})
  const {token}=await agent('plan',{op:'create',library:'insights',existingTags:tags,
    patch:{name:'AI 产品的壁垒',notes,summary:notes},dedupToken:(await lookup()).dedupToken})
  const receipt=await owner('commit',{token})
  const {items}=await lookup();assert.equal(items.length,1)
  const {meta,version}=await agent('read',{id:items[0].meta.id});assert.equal(meta.id,receipt.id)
  const extended=meta.notes+'\n补充：跨设备同步会进一步放大壁垒。'
  const change=await agent('plan',{op:'update',id:meta.id,version,patch:{notes:extended}})
  assert.equal(change.after.id,receipt.id);assert.equal(change.op,'update')
  assert.equal((await agent('read',{id:meta.id})).meta.notes,notes)
  const {token:next}=change
  assert.deepEqual(await owner('commit',{token:next}),receipt)
  const after=await agent('read',{id:meta.id});assert.equal(after.meta.notes,extended)
  assert.notEqual(after.version,version);assert.deepEqual(after.meta.tags,tags);assert.equal((await agent('search')).total,1)
})

test('A4: failed write leaves no tags or aliases, interrupted transaction resolves by actual manifest version',async t=>{
  const {root,owner,agent}=await start(t)
  const file=join(root,'.system/tags.json'),src=join(root,'synthetic.txt');await writeFile(src,'first')
  const p=await owner('plan',{op:'create',sourceFile:src,patch:{name:'文件',library:'tools',tags:['新标准','新别名']}})
  const current=await readTags(root);await writeFile(src,'changed')
  const input={token:p.token,review:{decisions:[{name:'新别名',action:'alias_of',target:'AI'}]}}
  await assert.rejects(owner('commit',input));assert.deepEqual(await readTags(root),current);assert.equal((await agent('search')).total,0)
  await writeFile(src,'first');const r=await owner('commit',input);const {version}=await load(root,r.rel)
  const next=await readTags(root);assert.equal(next.tags.length,current.tags.length+1)
  const prepared={rel:r.rel,before:null,version,next}
  await writeFile(file,JSON.stringify({current,prepared}));assert.deepEqual(await readTags(root),next)
  prepared.before=version;prepared.version='0'.repeat(64);await writeFile(file,JSON.stringify({current,prepared}));assert.deepEqual(await readTags(root),current)
})

test('A5: 150 entries stay compact, 235 support frequency, exact alias, substring and fuzzy recall',async t=>{
  const {root,agent,add}=await start(t)
  const state=await readTags(root)
  for(let i=0;i<200;i++){
    state.tags.push({name:'演示标签'+i,library:'tools',private:false,aliases:['别名'+i]})
    if(i===114){await saveTags(root,state);const r=await agent('tags');assert.equal(r.tags.length,150);assert.ok(r.tags.every(x=>Object.keys(x).join(',')==='name,aliases'))}
  }
  await saveTags(root,state);await add('tools','高频工具',['演示标签198']);await add('ideas','不计入目标库',['演示标签197'])
  const r=await agent('tags',{library:'tools',keywords:['别名199','示标签18','知识管里']})
  assert.equal(r.total,235);assert.equal(r.top.length,30);assert.equal(r.top[0].name,'演示标签198');assert.ok(r.matches.length<=30)
  for(const n of ['演示标签199','演示标签18','知识管理'])assert.ok(r.matches.some(x=>x.name===n),n)
})

test('P1: rename and merge retain lookup, distribution and deletion safety; cleanup respects references',async t=>{
  const {agent,owner,change,add}=await start(t)
  await add('tools','工具演示',['脚本']);await add('ideas','构思',['脚本','插件'])
  await change({op:'rename',name:'脚本',target:'程序脚本'});await change({op:'merge',name:'程序脚本',target:'插件'})
  const info=(await owner('tags')).tags.find(t=>t.name==='插件');assert.deepEqual(info.distribution,{tools:1,ideas:1});assert.ok(info.aliases.includes('脚本'))
  const result=await agent('search',{tags:['脚本']});assert.equal(result.total,2);assert.ok(result.items.every(x=>x.meta.tags.join()==='插件'))
  await assert.rejects(change({op:'delete',name:'插件'}),/仍有关联/)
  const before=await change({op:'cleanup',preview:true});assert.equal(before.unused.length,33)
  await change({op:'cleanup'});assert.equal((await agent('tags')).total,1)
})
