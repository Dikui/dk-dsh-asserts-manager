import {createHash,randomUUID} from 'node:crypto'
import {basename,join,isAbsolute,resolve,parse} from 'node:path'
import {constants as fs} from 'node:fs'
import {lstat,realpath,mkdir,open,readdir} from 'node:fs/promises'
import {Catalog} from './catalog.js'
import {load,publishWithTags,atomicConfig,readEntry,serializeRoot,readTags,saveTags} from './store.js'
import {fields,builtinIds,levels,flags,rank,grant,policy,presets,upgrade} from './rules.js'
import {initialize,lookup,canonical,visible,queryTags,normalizePlan,resolveTags,key,manage} from './tags.js'

const actions=['search','read','plan']
const digest=b=>createHash('sha256').update(b).digest('hex')
const check=(ok,msg='参数不合法')=>{if(!ok) throw Error(msg)}
const slug=s=>typeof s==='string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s) && s.length<=80
const text=(s,n=4096)=>typeof s==='string' && s.length<=n && !s.includes('\0')
function rule(r,library=false){
  check(r && text(r.instructions) && Array.isArray(r.required) && r.required.every(k=>fields.includes(k)) &&
    (r.level!==undefined || actions.every(k=>typeof r.permissions?.[k]==='boolean')),'规范格式不正确')
  const n=rank(r.level??r.permissions)
  for(const k of ['dimensions','seeds'])if(r[k]!==undefined)check(Array.isArray(r[k])&&r[k].length<=64&&r[k].every(v=>text(v,80)&&v.trim()),'标签推荐配置无效')
  if(library)for(const v of [r.tagPolicy?.allowCandidateTags,r.dedup?.enabled])check(v===undefined||typeof v==='boolean','库开关无效')
  if(library) check(slug(r.id) && text(r.name,100) && r.name.trim(),'库标识或名称不正确')
  return {...(library?{id:r.id,name:r.name}:{}),instructions:r.instructions, required:[...new Set(r.required)],
    ...Object.fromEntries(['dimensions','seeds'].filter(k=>r[k]!==undefined).map(k=>[k,[...new Set(r[k].map(v=>v.trim()))]])),
    ...(library&&r.tagPolicy?{tagPolicy:{allowCandidateTags:r.tagPolicy.allowCandidateTags===true}}:{}),
    ...(library&&r.dedup?{dedup:{enabled:r.dedup.enabled===true}}:{}),
    level:levels[n],permissions:flags(n)}
}
async function directory(path,create=false){
  if(create) await mkdir(path,{mode:0o700}).catch(e=>{if(e.code!=='EEXIST')throw e})
  check((await lstat(path)).isDirectory() && await realpath(path)===path,'请使用真实的独立本地目录，不能使用链接')
}
export async function validateRoot(root){
  check(root&&isAbsolute(root)&&resolve(root)===root&&root!==parse(root).root,'请先设置专用资产根目录')
  await directory(root)
  const names=await readdir(root)
  if(names.every(x=>x==='.DS_Store'))return
  check(names.includes('.system'),'请选择已创建的空目录或已有资产库根目录')
  await readConfig(root)
}
async function readConfig(root){
  const file=join(root,'.system','catalog.json')
  await directory(join(root,'.system'))
  const h=await open(file,fs.O_RDONLY|fs.O_NOFOLLOW|fs.O_NONBLOCK)
  try{
    const st=await h.stat();check(st.isFile()&&st.nlink===1&&st.size<=1024**2,'配置文件异常')
    const bytes=await h.readFile(), c=JSON.parse(bytes)
    check(c.schema_version===1 && Array.isArray(c.libraries) && new Set(c.libraries.map(x=>x.id)).size===c.libraries.length,'库配置版本或 ID 异常')
    rule(c.global); c.libraries.forEach(x=>rule(x,true))
    return {c,revision:digest(bytes)}
  }finally{await h.close()}
}
async function sourceInfo(file,evidence){
  check(isAbsolute(file)&&await realpath(file)===file,'仅允许本机真实绝对文件路径')
  const h=await open(file,fs.O_RDONLY|fs.O_NOFOLLOW|fs.O_NONBLOCK)
  try{
    const st=await h.stat();check(st.isFile() && st.nlink===1,'仅支持普通文件')
    check(!evidence || (st.size<=128*1024**2 && /\.zip$/i.test(file)),'请选择不超过 128 MiB 的日志 ZIP')
    const hash=createHash('sha256');for await(const chunk of h.createReadStream({autoClose:false}))hash.update(chunk)
    return {source:file,name:basename(file),digest:hash.digest('hex'),evidence}
  }finally{await h.close()}
}
function patchMeta(base,patch,create){
  const keys=[...fields,'name','custom','relations','kind',...(create?['library','storage','entry','lifecycle']:[])]
  check(patch&&Object.keys(patch).every(k=>keys.includes(k)),'不可修改系统字段')
  const m={...base,...patch}
  check(text(m.name,240)&&m.name.trim()&&slug(m.library),'缺少标题或库')
  check(['active','inbox','archived'].includes(m.lifecycle),'非法生命周期')
  for(const k of fields.slice(1)) if(k in m)check(text(m[k],k==='notes'?16000:2000),`字段 ${k} 无效`)
  check(Array.isArray(m.tags)&&m.tags.length<=64&&m.tags.every(t=>text(t,80)&&t.trim()),'标签无效')
  m.tags=[...new Set(m.tags.map(t=>t.trim()))]
  const safe=p=>text(p,1024)&&!/[\\:]/.test(p)&&p.split('/').every(x=>x&&x!=='.'&&x!=='..')
  const s=m.storage
  check(s && (s.mode==='managed' || (s.mode==='reference'&&slug(s.root)&&safe(s.path))),'存储模式或引用路径无效')
  if(m.entry!==undefined) check(safe(m.entry),'入口无效')
  check(Buffer.byteLength(JSON.stringify(m))<128*1024,'元数据过大')
  return m
}

function required(after,lib,evidence){
  if(after.lifecycle!=='active')return
  for(const k of lib.required)check(k==='tags'?after.tags.length:after[k]?.trim(),`缺少必填字段 ${k}`)
  if(lib.id==='experience')check(evidence||after.evidence,'经验库正式记录需要原件。请新建附带日志 ZIP 的记录，核对后再归档无原件草稿。')
}

function ownerView(p,state){
  const view=structuredClone(p.view), map=lookup(state.tags)
  // Resolve hidden or concurrently created names only on the owner's side.
  view.candidateTags=view.candidateTags.filter(t=>{
    const known=map.get(key(t.name))
    if(!known)return true
    if(!view.existingTags.includes(known.name))view.existingTags.push(known.name)
    return false
  })
  view.after.tags=canonical(view.after.tags,map)
  return view
}

export function createService({root,bindings={},agentLibraries=builtinIds}={}){
  let catalog, issues=[], indexedRevision, queue=Promise.resolve()
  const pending=new Map(), receipts=new Map(), searches=new Map()
  async function refresh(c,revision){
    indexedRevision=undefined
    catalog??=new Catalog(root)
    const result=await catalog.rebuild(c.libraries.map(l=>l.id),bindings)
    issues=result.issues; indexedRevision=revision;return result
  }
  async function run(action,input,actor){
    const user=actor==='user'
    check(user||actor==='agent','未知调用者')
    if(!root && action==='catalog')return {configured:false,libraries:[],issues:[],pending:[]}
    check(root&&isAbsolute(root)&&resolve(root)===root&&root!==parse(root).root,'请先设置专用资产根目录')
    check(user||['catalog','tags','search','read','plan','commit'].includes(action),'仅用户可操作')
    await directory(root)
    if(user && action==='catalog' && (await readdir(root)).every(x=>x==='.DS_Store')){
      await directory(join(root,'.system'),true)
      await atomicConfig(root,upgrade(),null)
    }
    let {c,revision}=await readConfig(root)
    const original=JSON.stringify(c)
    upgrade(c)
    if(user && action==='catalog'){
      for(const id of builtinIds)await directory(join(root,id),true)
      if(original!==JSON.stringify(c)){
        revision=await atomicConfig(root,c,revision);pending.clear()
      }
    }
    const effective=c.libraries.map(l=>{
      const n=Math.max(rank(c.global.level),rank(l.level),grant(agentLibraries,l.id))
      const union=k=>[...new Set([...(c.global[k]??[]),...(l[k]??[])])]
      return {...l,required:union('required'),dimensions:union('dimensions'),seeds:union('seeds'),
        tagPolicy:{allowCandidateTags:c.global.tagPolicy.allowCandidateTags||!!l.tagPolicy?.allowCandidateTags},
        dedup:{enabled:c.global.dedup.enabled||!!l.dedup?.enabled},level:levels[n],permissions:flags(n)}
    })
    const allowed=effective.filter(l=>user||l.level!=='none')
    const ids=allowed.filter(l=>user||l.permissions.search).map(l=>l.id)
    const authorize=(id,key)=>{const l=allowed.find(x=>x.id===id);check(l&&(user||l.permissions[key]),'资产不可用或无权访问');return l}
    for(const [token,p] of pending)if(Date.parse(p.view.expiresAt)<=Date.now())pending.delete(token)
    if(action==='configure'){
      check(revision===input.configVersion,'规范已更新，请刷新')
      if(input.library){
        const l=rule(input.library,true), i=c.libraries.findIndex(x=>x.id===l.id)
        if(i<0){await directory(join(root,l.id),true);c.libraries.push(l)}else c.libraries[i]={...c.libraries[i],...l}
      }else {
        const {tagPolicy,dedup}=input.global
        c.global={...c.global,...rule(input.global),tagPolicy:{allowCandidateTags:tagPolicy?.allowCandidateTags??c.global.tagPolicy.allowCandidateTags,
          visibility:tagPolicy?.visibility??c.global.tagPolicy.visibility},dedup:{enabled:dedup?.enabled??c.global.dedup.enabled}}
        upgrade(c)
      }
      check(Buffer.byteLength(JSON.stringify(c,null,2))<1024**2,'库配置过大')
      await atomicConfig(root,c,revision);pending.clear();searches.clear();return {ok:true}
    }
    if(action==='reject'){check(pending.delete(input.token),'提案不存在');return {ok:true}}
    if(action==='rebuild')return refresh(c,revision)
    if(action==='commit'&&receipts.has(input.token)){
      const r=receipts.get(input.token);authorize(r.library,'plan');return r.result
    }
    if(action==='commit')check(user,'请在资产中心确认后再查询回执')
    if(!user&&!ids.length&&action!=='catalog')throw Error('未授权检索资产库')
    if(indexedRevision!==revision||action==='commit'||action==='manageTags')await refresh(c,revision)
    let state=await readTags(root)
    if(!state){
      state=initialize(catalog.search({}).items)
      if(user)await saveTags(root,state)
    }
    check(state.seedVersion===1,'不支持的词表版本')
    const vocabulary=user?state.tags:visible(state.tags,ids,c.global.tagPolicy.visibility)
    const map=lookup(vocabulary), all=lookup(state.tags)
    const project=names=>canonical(names.filter(n=>user||map.has(key(n))),map)
    const global={...c.global,...policy(c.global,vocabulary.length)}
    if(!user&&global.seeds)global.seeds=project(global.seeds)
    const tagVersion=digest(JSON.stringify(state))
    if(action==='catalog'){
      if(!user)return {configured:true,global,libraries:allowed.map(lib=>{
        const {id,name,level,required,instructions,dimensions,seeds,examples,tagPolicy,dedup}=lib
        return {id,name,level,required,instructions,dimensions,examples,dedup,
          seeds:canonical(seeds.filter(s=>map.has(key(s))),map),
          tagPolicy:{...tagPolicy,effectiveMax:policy(lib,vocabulary.length).tagPolicy.effectiveMax}}
      })}
      return {configured:true,global,libraries:c.libraries,hostLevels:Object.fromEntries(effective.map(l=>[l.id,levels[grant(agentLibraries,l.id)]])),
        recommendedInsights:presets.find(l=>l.id==='insights').instructions,bindingKeys:Object.keys(bindings),configVersion:revision,issues,
        tagNames:state.tags.map(t=>t.name),pending:[...pending.values()].map(p=>ownerView(p,state))}
    }
    if(action==='tags'){
      if(input.library)authorize(input.library,'search')
      const rows=user||input.includeStats||vocabulary.length>150?catalog.search({allowedLibraries:ids}).items:[]
      return {...queryTags(vocabulary,rows,input,user),...(user?{tagVersion}:{})}
    }
    if(action==='manageTags'){
      check(input.tagVersion===tagVersion,'词表已更新，请刷新')
      if(['cleanup','delete'].includes(input.op))check(!issues.length,'存在未核实的资产，请先修复索引问题')
      const result=manage(state,input,catalog.search({}).items,ids)
      if(!input.preview){await saveTags(root,state);pending.clear();searches.clear()}
      return result
    }
    if(action==='search'){
      const {q,library,tags,status,source,category,lifecycle,offset,groups}=input
      if(groups!==undefined)check(Array.isArray(groups)&&groups.length>=2&&groups.length<=3&&groups.every(g=>text(g,100)&&g.trim())&&new Set(groups.map(g=>g.trim().toLowerCase())).size===groups.length&&Array.isArray(tags)&&tags.length&&tags.length<=64&&[q,library,status,source,category,lifecycle,offset].every(v=>v===undefined),'查重请提供 2～3 组不同核心词及标签，不加范围过滤')
      function expand(word,partial=false){
        if(partial&&word.length>80)return []
        const k=key(word), t=map.get(k)
        if(!partial&&!t)return user?[k]:['']
        const found=partial?vocabulary.filter(x=>[x.name,...x.aliases].some(n=>key(n).includes(k))):[t]
        return [...new Set(found.flatMap(x=>[x.name,...x.aliases,...(x.redirects??[])]).map(key))]
      }
      const result=catalog.search({q,library,groups,expand,tags:groups?undefined:tags,anyTags:tags,status,source,category,lifecycle,offset,limit:Math.min(user?100:20,Math.max(1,Number(input.limit)||20)),discoveryOnly:!user,allowedLibraries:ids})
      if(user){for(const r of result.items)r.meta.tags=project(r.meta.tags);return result}
      const items=[]
      for(const row of result.items){
        const {id,name,library,tags,summary,status,lifecycle}=row.meta
        try{if((await load(root,row.rel)).version===row.version && ids.includes(library))items.push({meta:{id,name,library,tags:project(tags).slice(0,10),summary:summary?.slice(0,300),status,lifecycle},version:row.version})}catch{/* stale: omit */}
      }
      if(!groups)return {items,total:result.total}
      const id=randomUUID()
      searches.set(id,{items,revision,expires:Date.now()+600000})
      if(searches.size>256)searches.delete(searches.keys().next().value)
      return {items,total:result.total,dedupToken:id}
    }
    if(action==='commit'||action==='preview'){
      const p=pending.get(input.token);check(p&&revision===p.revision&&Date.parse(p.view.expiresAt)>Date.now(),'提案已过期或规范已变更')
      const view=ownerView(p,state), next=structuredClone(state)
      let {after,rel}=view, version=p.version
      const {targetLibrary,updateId,decisions}=input.review??{}
      if(targetLibrary||updateId)check(view.op==='create'&&!p.attachment&&after.storage.mode==='managed'&&!after.entry&&!(targetLibrary&&updateId),'该提案不能切换目标')
      if(targetLibrary){
        check(targetLibrary===view.alternativeLibrary,'备选库无效')
        after.library=targetLibrary;rel=[targetLibrary,...rel.split('/').slice(1)].join('/')
      }
      if(updateId){
        const hit=view.relatedAssets.find(a=>a.id===updateId&&a.canUpdate)
        const current=catalog.get(updateId)
        check(hit&&current&&current.version===hit.version,'相似记录已变更或不允许更新')
        const original=(await load(root,current.rel))
        check(original.version===hit.version,'原资产已修改，请重新查重')
        const {library,lifecycle,storage,entry,tags,...changes}=p.patch
        view.before=original.meta;view.op='update';rel=current.rel;version=original.version
        after=patchMeta(original.meta,changes,false);after.updated_at=view.after.updated_at
      }
      if(p.withTags){
        const names=canonical([...resolveTags(next.tags,p.view,after.library,decisions),...p.retained],lookup(next.tags))
        after.tags=updateId?[...new Set([...canonical(after.tags,all),...names])]:names
        check(after.tags.length<=64,'标签超过 64 个')
      }
      const dest=authorize(after.library,'plan')
      if(p.agent)check(dest.permissions.plan,'目标库无提案权限')
      if(version)check(catalog.get(after.id)?.rel===rel,'资产已移动或冲突')
      else check(!catalog.get(after.id),'资产 ID 已存在')
      if(action==='preview')return {...view,after,rel}
      required(after,dest,p.attachment?.evidence)
      const {revision:latest}=await readConfig(root);check(latest===revision,'规范已更新')
      await publishWithTags(root,{rel,meta:after,version,attachment:p.attachment},state,next)
      pending.delete(input.token)
      const result={id:after.id,rel,indexed:false}
      receipts.set(input.token,{library:after.library,result});if(receipts.size>256)receipts.delete(receipts.keys().next().value)
      try{await refresh(c,revision);result.indexed=catalog.get(after.id)?.rel===rel}catch{indexedRevision=undefined}
      return result
    }
    const create=action==='plan'&&input.op==='create'
    let row=create?null:catalog.get(input.id)
    check(create||row,'资产不可用或无权访问')
    if(row){
      const current=await load(root,row.rel)
      check(current.meta.id===input.id && current.meta.library===row.rel.split('/')[0] && current.version===row.version,'资产已变更，请重建索引')
      row={...row,...current}
    }
    const lib=authorize(create?(input.library??input.patch?.library):row.meta.library,action==='read'?'read':'plan')
    if(action==='read'){
      row.meta.tags=project(row.meta.tags)
      if(input.content){check(!row.meta.evidence && !row.rel.startsWith('experience/') && (user||row.meta.storage.mode==='managed'),'原件或外部内容不可通过此入口读取');row.text=await readEntry(root,row,bindings)}
      if(!user){delete row.rel;delete row.meta.evidence;delete row.meta.storage}
      return row
    }
    check(action==='plan'&&['create','update','archive','restore','promote'].includes(input.op),'操作无效')
    check(create||row.version===input.version,'资产已修改，请重新读取')
    check(user||create||lib.permissions.read,'无详情权限')
    check(!input.sourceFile || (user&&create),'文件导入仅限用户新建')
    check(!input.evidence || (input.sourceFile&&lib.id==='experience'),'请选择经验库和日志包')
    check(pending.size<100,'待确认提案过多')
    const now=new Date().toISOString(), id=create?randomUUID():row.meta.id
    const base=create?{id,schema_version:1,created_at:now,tags:[],storage:{mode:'managed'},lifecycle:'inbox'}:row.meta
    const patch={...input.patch}
    check((input.library===undefined||input.library===lib.id)&&(!create||patch.library===undefined||patch.library===lib.id),'所属库不一致')
    if(create)patch.library=lib.id
    if(!user)check(!('storage' in patch||'entry' in patch),'Agent 仅能新建描述')
    const {alternativeLibrary,classificationReason='',relatedAssets=[]}=input
    if(alternativeLibrary!==undefined){check(create&&alternativeLibrary!==lib.id&&!input.sourceFile,'备选库无效');authorize(alternativeLibrary,'plan')}
    check(text(classificationReason,1000)&&Array.isArray(relatedAssets)&&relatedAssets.length<=20,'分类说明或相似记录无效')
    const withTags=create||Object.hasOwn(patch,'tags')||input.existingTags!==undefined||input.candidateTags!==undefined
    const normalized=normalizePlan(input,vocabulary,user?64:policy(lib,vocabulary.length).tagPolicy.effectiveMax)
    // A replacement of the visible tags must not remove the owner's hidden bindings.
    const retained=user||create?[]:base.tags.filter(n=>!map.has(key(n)))
    if(withTags)patch.tags=[...normalized.existingTags,...normalized.candidateTags.map(t=>t.name),...retained]
    const dedup=searches.get(input.dedupToken)
    if(!user&&lib.dedup.enabled&&(create||input.op==='update')){
      check(dedup&&dedup.revision===revision&&dedup.expires>Date.now(),'请先用 asset_search 的 groups 和 tags 查重，并传入有效 dedupToken')
    }
    if(['archive','restore','promote'].includes(input.op))check(!Object.keys(patch).length)
    if(create)check(patch.lifecycle!=='archived','不能直接创建已归档资产')
    if(input.op==='promote')check(base.lifecycle==='inbox','仅收集箱可正式入库')
    if(input.op==='restore')check(base.lifecycle==='archived','只能恢复已归档资产')
    const after=patchMeta(base,patch,create);after.updated_at=now
    if(!user && create)check(after.storage.mode==='managed' && !after.entry,'Agent 仅能新建描述')
    if(input.op==='archive')after.lifecycle='archived'
    if(input.op==='restore')after.lifecycle='inbox'
    if(input.op==='promote')after.lifecycle='active'
    required(after,lib,input.evidence)
    const category=input.category||'';check(!category||(text(category,256)&&category.split('/').every(slug)),'分类目录格式不正确')
    const rel=create?[lib.id,category,id].filter(Boolean).join('/'):row.rel
    const warnings=[]
    let attachment
    if(input.sourceFile){
      check(after.storage.mode==='managed','外部引用不可附加导入文件')
      attachment=await sourceInfo(input.sourceFile,!!input.evidence)
      if(input.evidence){delete after.entry;warnings.push('原始 ZIP 受限，仅检查目录与缺件标记，不能证明完整。')}
      else after.entry=`content/${attachment.name}`
    }
    const similar=[]
    const hits=new Set(relatedAssets.map(x=>typeof x==='string'?x:x?.id))
    if(create&&lib.dedup.enabled){
      for(const r of catalog.search({q:after.name,allowedLibraries:ids,discoveryOnly:!user,limit:5}).items)hits.add(r.meta.id)
      if(hits.size>relatedAssets.length)warnings.push('可能存在同名资产，请先核对。')
    }
    for(const hit of hits){
      const r=catalog.get(hit)
      check(r&&ids.includes(r.meta.library),'相似资产不可用或无权访问')
      const match=dedup?.items.find(x=>x.meta.id===hit)
      check(!match||match.version===r.version,'相似记录已变更，请重新查重')
      similar.push({id:hit,name:r.meta.name,library:r.meta.library,version:r.version,canUpdate:create&&!attachment&&after.storage.mode==='managed'&&!after.entry&&(user||authorize(r.meta.library,'search').permissions.plan)})
    }
    const nonce=randomUUID()
    const view={token:nonce,op:input.op,before:row?.meta??null,after,rel,warnings,expiresAt:new Date(Date.now()+600000).toISOString(),
      ...(attachment?{sourceFile:attachment.source,sourceDigest:attachment.digest}:{}),...normalized,classificationReason,relatedAssets:similar,...(alternativeLibrary?{alternativeLibrary}:{})}
    const proposal={view,revision,attachment,version:row?.version,patch,withTags,agent:!user,retained}
    pending.set(view.token,proposal)
    if(dedup)searches.delete(input.dedupToken)
    if(user)return ownerView(proposal,state)
    return {...view,before:null,after:{id,name:after.name,library:after.library,lifecycle:after.lifecycle}}
  }
  function dispatch(action,input={},actor='agent'){
    const args=structuredClone(input)
    const task=queue.then(()=>serializeRoot(root,()=>run(action,args,actor))).then(v=>structuredClone(v))
    queue=task.catch(()=>{});return task
  }
  dispatch.close=()=>queue.then(()=>{catalog?.close();catalog=undefined;indexedRevision=undefined;pending.clear();receipts.clear();searches.clear()})
  return dispatch
}
