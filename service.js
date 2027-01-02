import {createHash,randomUUID} from 'node:crypto'
import {basename,join,isAbsolute,resolve,parse} from 'node:path'
import {constants as fs} from 'node:fs'
import {lstat,realpath,mkdir,open,readdir} from 'node:fs/promises'
import {Catalog,indexableBody} from './catalog.js'
import {readSource,workspaceFile,isConsumableStagingRelPath,canIndexText,locateBodyMatches} from './text-source.js'
import {coverOf,editVisuals,validateVisuals,photos,validId} from './visuals.js'
import {imagesEnabled,processImage,renderImage} from './images.js'
import {stageImage,discardImages,pruneImages,recoverImages,imageBytes} from './store.js'
import {load,publishWithTags,atomicConfig,readEntry,serializeRoot,readTags,saveTags,readPending,savePending,consumeVerifiedSource} from './store.js'
import {agentCreateMode,createModes,fields,builtinIds,catalogLibrary,policy,presets,upgrade} from './rules.js'
import {initialize,lookup,canonical,visible,queryTags,normalizePlan,resolveTags,stats,key,manage} from './tags.js'

const PROPOSAL_TTL_MS = 24 * 60 * 60 * 1000
const digest=b=>createHash('sha256').update(b).digest('hex')
const check=(ok,msg='参数不合法')=>{if(!ok) throw Error(msg)}
const slug=s=>typeof s==='string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s) && s.length<=80
const text=(s,n=4096)=>typeof s==='string' && s.length<=n && !s.includes('\0')
const ruleKeys=['instructions','required','dimensions','seeds','tagPolicy','dedup']
const globalRuleKeys=[...ruleKeys,'allowAgentDirectInbox','agentCreateMode']
const readOnlyGlobalKeys=new Set(['requireUserConfirmation','allowAgentDirectCommit','decisionTree','boundaries'])
function validateRule(r,library=false){
  check(r && text(r.instructions) && Array.isArray(r.required) && r.required.every(k=>fields.includes(k)),'规范格式不正确')
  for(const k of ['dimensions','seeds'])if(r[k]!==undefined)check(Array.isArray(r[k])&&r[k].length<=64&&r[k].every(v=>text(v,80)&&v.trim()),'标签推荐配置无效')
  if(!library && r.allowAgentDirectInbox!==undefined)check(typeof r.allowAgentDirectInbox==='boolean','收集箱直写策略无效')
  if(r.agentCreateMode!==undefined)check(!library&&createModes.includes(r.agentCreateMode),'Agent 新建资产写入策略无效')
  if(library)for(const v of [r.tagPolicy?.allowCandidateTags,r.dedup?.enabled])check(v===undefined||v===null||typeof v==='boolean','库开关无效')
  if(library) check(slug(r.id) && text(r.name,100) && r.name.trim(),'库标识或名称不正确')
}
function normalizeRule(r,library=false){
  validateRule(r,library)
  return {...(library?{id:r.id,name:r.name}:{}),instructions:r.instructions,required:[...new Set(r.required)],
    ...Object.fromEntries(['dimensions','seeds'].filter(k=>r[k]!==undefined).map(k=>[k,[...new Set(r[k].map(v=>v.trim()))]])),
    ...(library&&typeof r.tagPolicy?.allowCandidateTags==='boolean'?{tagPolicy:{allowCandidateTags:r.tagPolicy.allowCandidateTags}}:{}),
    ...(library&&typeof r.dedup?.enabled==='boolean'?{dedup:{enabled:r.dedup.enabled}}:{})}
}
function globalRule(base,patch){
  check(patch && typeof patch==='object' && !Array.isArray(patch),'规范格式不正确')
  for(const k of ['permissions','level','name','id'])check(!Object.hasOwn(patch,k),'编辑规则不接受权限或名称')
  check(Object.keys(patch).every(k=>globalRuleKeys.includes(k)||readOnlyGlobalKeys.has(k)),'规范包含不支持字段')
  check(globalRuleKeys.some(k=>Object.hasOwn(patch,k)),'规范格式不正确')
  const merged={...base}
  for(const k of ['instructions','required','dimensions','seeds'])if(Object.hasOwn(patch,k))merged[k]=patch[k]
  const normalized=normalizeRule(merged)
  const tagPolicy={...base.tagPolicy}, dedup={...base.dedup}
  if(Object.hasOwn(patch,'allowAgentDirectInbox'))check(typeof patch.allowAgentDirectInbox==='boolean','收集箱直写策略无效')
  if(Object.hasOwn(patch,'agentCreateMode'))check(createModes.includes(patch.agentCreateMode),'Agent 新建资产写入策略无效')
  const changesMode=Object.hasOwn(patch,'agentCreateMode')||Object.hasOwn(patch,'allowAgentDirectInbox')
  const mode=agentCreateMode(changesMode?patch:base)
  if(Object.hasOwn(patch,'tagPolicy')){
    const tp=patch.tagPolicy
    check(tp && typeof tp==='object' && !Array.isArray(tp),'标签或查重策略无效')
    if(Object.hasOwn(tp,'allowCandidateTags')){check(typeof tp.allowCandidateTags==='boolean','标签或查重策略无效');tagPolicy.allowCandidateTags=tp.allowCandidateTags}
    if(Object.hasOwn(tp,'visibility'))tagPolicy.visibility=tp.visibility
  }
  if(Object.hasOwn(patch,'dedup')){
    const d=patch.dedup
    check(d && typeof d==='object' && !Array.isArray(d),'标签或查重策略无效')
    if(Object.hasOwn(d,'enabled')){check(typeof d.enabled==='boolean','标签或查重策略无效');dedup.enabled=d.enabled}
  }
  return {...normalized,tagPolicy,dedup,agentCreateMode:mode}
}
function libraryRule(base,patch){
  check(patch && typeof patch==='object' && !Array.isArray(patch),'规范格式不正确')
  for(const k of ['permissions','level','name','allowAgentDirectInbox'])check(!Object.hasOwn(patch,k),'编辑规则不接受权限或名称')
  check(Object.keys(patch).every(k=>k==='id'||ruleKeys.includes(k)),'规范包含不支持字段')
  check(ruleKeys.some(k=>Object.hasOwn(patch,k)),'规范格式不正确')
  const merged={...base}
  for(const k of ['instructions','required','dimensions','seeds'])if(Object.hasOwn(patch,k))merged[k]=patch[k]
  if(Object.hasOwn(patch,'tagPolicy')){
    const tp=patch.tagPolicy
    check(tp && typeof tp==='object' && !Array.isArray(tp),'库开关无效')
    const policy={...base.tagPolicy}
    if(Object.hasOwn(tp,'allowCandidateTags')){
      check(tp.allowCandidateTags===null||tp.allowCandidateTags===undefined||typeof tp.allowCandidateTags==='boolean','库开关无效')
      if(typeof tp.allowCandidateTags==='boolean')policy.allowCandidateTags=tp.allowCandidateTags
      else delete policy.allowCandidateTags
    }
    if(Object.keys(policy).length)merged.tagPolicy=policy
    else delete merged.tagPolicy
  }
  if(Object.hasOwn(patch,'dedup')){
    const d=patch.dedup
    check(d && typeof d==='object' && !Array.isArray(d),'库开关无效')
    const dedup={...base.dedup}
    if(Object.hasOwn(d,'enabled')){
      check(d.enabled===null||d.enabled===undefined||typeof d.enabled==='boolean','库开关无效')
      if(typeof d.enabled==='boolean')dedup.enabled=d.enabled
      else delete dedup.enabled
    }
    if(Object.keys(dedup).length)merged.dedup=dedup
    else delete merged.dedup
  }
  const next={...base,...normalizeRule(merged,true)}
  if(typeof merged.tagPolicy?.allowCandidateTags!=='boolean')delete next.tagPolicy
  if(typeof merged.dedup?.enabled!=='boolean')delete next.dedup
  return next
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
    validateRule(c.global); c.libraries.forEach(x=>validateRule(x,true))
    // Ignore retired settings without rewriting the file and invalidating unrelated proposals.
    for(const rule of [c.global,...c.libraries])delete rule.visualMode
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
  return m
}

function checkMetaSize(meta){
  check(Buffer.byteLength(JSON.stringify(meta))<=2*1024**2,'元数据过大（最多 2 MiB，请将正文作为原件导入）')
}

const MAX_PAGE_BYTES=256*1024
const DEFAULT_AGENT_PAGE_BYTES=16*1024
function contentPage(text, {offset=0,limit}, user){
  const bytes=Buffer.from(text)
  if(limit===undefined)limit=user?bytes.length:DEFAULT_AGENT_PAGE_BYTES
  else check(Number.isSafeInteger(limit)&&limit>=4&&limit<=MAX_PAGE_BYTES,'正文 limit 必须为 4～262144 字节')
  const continuation=i=>(bytes[i]&0xc0)===0x80
  check(Number.isSafeInteger(offset)&&offset>=0&&offset<=bytes.length&&!continuation(offset),'请使用返回的 nextOffset 续读')
  let end=Math.min(bytes.length,offset+limit)
  while(continuation(end))end--
  return {text:bytes.toString('utf8',offset,end),totalBytes:bytes.length,sha256:digest(bytes),nextOffset:end<bytes.length?end:null}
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
  if(typeof p.sessionId==='string'&&p.sessionId.trim())view.sessionId=p.sessionId.trim()
  if(typeof p.parentSessionId==='string'&&p.parentSessionId.trim())view.parentSessionId=p.parentSessionId.trim()
  return view
}

export function createService({root,bindings={}}={}){
  let catalog, issues=[], indexedRevision, pendingLoaded=false, queue=Promise.resolve()
  const pending=new Map(), receipts=new Map(), searches=new Map(), drafts=new Map()
  let bound=new Set()
  const pendingIds=()=>new Set([...pending.values()].flatMap(p=>p.uploadIds??[]))
  async function persistPending(){
    await savePending(root,[...pending.values()])
    const keep=pendingIds()
    await discardImages(root,[...bound].filter(id=>!keep.has(id))).catch(()=>{})
    bound=keep
  }
  function draft(id){
    const d=drafts.get(id)
    check(d&&d.expires>Date.now(),'临时图片已过期或已提交，请重新选择')
    return d.item
  }
  async function verifyUploads(p){
    for(const id of p.uploadIds??[]){
      const item=photos(p.view.after).find(x=>x.id===id)
      await imageBytes(root,item)
    }
  }
  async function refresh(c,revision){
    indexedRevision=undefined
    catalog??=new Catalog(root)
    const result=await catalog.rebuild(c.libraries.map(l=>l.id),bindings)
    issues=result.issues; indexedRevision=revision;return result
  }
  async function run(action,input,actor,execMeta){
    const user=actor==='user'
    const upload=actor==='upload'
    check(user||actor==='agent'||upload,'未知调用者')
    if(upload){
      check(action==='plan'&&input.op==='create','自动入库仅支持新建')
      check(input.sourceFile&&!input.evidence,'自动整理仅支持普通文本文件')
    }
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
        revision=await atomicConfig(root,c,revision);pending.clear();pendingLoaded=true;await persistPending()
      }
    }
    if(!pendingLoaded){
      const saved=await readPending(root)
      bound=new Set(saved.flatMap(p=>p?.uploadIds??[]))
      let changed=false
      for(const p of saved){
        if(p&&p.view&&typeof p.view.token==='string'&&p.revision===revision&&Date.parse(p.view.expiresAt)>Date.now()){
          // Legacy Agent updates contained only a diagram; creates can still be reviewed as text.
          if(p.view.hasDiagramRequest){
            changed=true
            if(p.view.op!=='create')continue
            delete p.view.after.visuals
            delete p.view.hasDiagramRequest
            delete p.view.diagramIncluded
            p.view.warnings.push('旧版自动配图已停用，本次仅保存文字。')
          }
          pending.set(p.view.token,p)
        }else changed=true
      }
      if(changed)await persistPending()
      pendingLoaded=true
    }
    const effective=c.libraries.map(l=>{
      const union=k=>[...new Set([...(c.global[k]??[]),...(l[k]??[])])]
      return {...l,required:union('required'),dimensions:union('dimensions'),seeds:union('seeds'),
        tagPolicy:{allowCandidateTags:typeof l.tagPolicy?.allowCandidateTags==='boolean'?l.tagPolicy.allowCandidateTags:c.global.tagPolicy.allowCandidateTags},
        dedup:{enabled:typeof l.dedup?.enabled==='boolean'?l.dedup.enabled:c.global.dedup.enabled}}
    })
    const ids=effective.map(l=>l.id)
    const requireLibrary=id=>{const l=effective.find(x=>x.id===id);check(l,'资产不可用');return l}
    let expiredAny=false
    for(const [token,p] of pending)if(p.revision!==revision||Date.parse(p.view.expiresAt)<=Date.now()){pending.delete(token);expiredAny=true}
    if(expiredAny)await persistPending()
    if(user&&(action==='catalog'||action==='uploadImage')){
      for(const [id,d] of drafts)if(d.expires<=Date.now())drafts.delete(id)
      await pruneImages(root,new Set([...bound,...drafts.keys()])).catch(()=>{})
    }
    if(action==='uploadImage'){
      check(drafts.size<32,'待提交图片过多，请先完成编辑')
      const {item,data}=await processImage(Buffer.from(input.bytes))
      await stageImage(root,item,data)
      drafts.set(item.id,{item,expires:Date.now()+1800000})
      return item
    }
    if(action==='discardImage'){
      if(drafts.delete(input.uploadId))await discardImages(root,[input.uploadId])
      return {ok:true}
    }
    if(action==='image'){
      check(Object.keys(input).every(k=>['id','imageId','token','uploadId','thumbnail'].includes(k))&&
        [input.id,input.token,input.uploadId].filter(v=>v!==undefined).length===1,'图片请求无效')
      let item,rel
      if(input.uploadId!==undefined){
        check(input.thumbnail===true,'仅可预览临时缩略图')
        item=draft(input.uploadId)
      }else if(input.token!==undefined){
        const p=pending.get(input.token)
        check(p?.uploadIds?.includes(input.imageId),'提案图片不可用')
        requireLibrary(p.view.after.library)
        if(p.version)check((await load(root,p.view.rel)).version===p.version,'资产已被修改，version 不匹配')
        item=photos(p.view.after).find(x=>x.id===input.imageId)
      }else{
        if(!catalog||indexedRevision!==revision)await refresh(c,revision)
        const match=catalog.get(input.id);check(match,'资产不可用')
        rel=match.rel
        const {meta}=await load(root,rel)
        check(meta.id===input.id,'资产不可用');requireLibrary(meta.library)
        item=photos(meta).find(x=>x.id===input.imageId)
      }
      check(item&&validId(item.id),'图片不可用')
      return renderImage(item,await imageBytes(root,item,rel),input.thumbnail===true)
    }
    if(action==='configure'){
      check(input && typeof input==='object' && !Array.isArray(input),'配置参数无效')
      check(revision===input.configVersion,'规范已更新，请刷新')
      check(Object.keys(input).every(k=>['library','global','configVersion'].includes(k)),'配置参数无效')
      const hasLibrary=input.library!==undefined, hasGlobal=input.global!==undefined
      check(hasLibrary!==hasGlobal,'请选择全局或单个库规范')
      if(hasLibrary){
        const l=input.library
        check(l && typeof l==='object' && !Array.isArray(l),'规范格式不正确')
        for(const k of ['permissions','level'])check(!Object.hasOwn(l,k),'编辑规则不接受权限')
        check(Object.keys(l).every(k=>['id','name',...ruleKeys].includes(k)),'规范包含不支持字段')
        const hasName=Object.hasOwn(l,'name'), hasId=Object.hasOwn(l,'id')
        const edits=ruleKeys.some(k=>Object.hasOwn(l,k))
        let id
        if(hasName){
          check(!edits,'编辑规则不接受名称，重命名仅支持 id 和 name')
          check(text(l.name,100)&&l.name.trim(),'请填写有效的库名称（最多 100 字）')
          const name=l.name.trim(), nameKey=s=>s.trim().normalize('NFKC').toLowerCase()
          if(!hasId){
            check(Object.keys(l).every(k=>k==='name'),'创建资产库仅支持名称')
            check(c.libraries.length<512,'资产库数量已达上限')
            id=randomUUID()
            check(!c.libraries.some(x=>nameKey(x.name)===nameKey(name)),'已存在同名资产库')
            c.libraries.push({id,name,instructions:'',required:[]})
            await directory(join(root,id),true)
          }else{
            check(slug(l.id),'库标识或名称不正确')
            check(Object.keys(l).every(k=>k==='id'||k==='name'),'重命名仅支持 id 和 name')
            id=l.id
            const existing=c.libraries.find(x=>x.id===id)
            check(existing,'资产库不存在，请刷新')
            check(!c.libraries.some(x=>x.id!==id&&nameKey(x.name)===nameKey(name)),'已存在同名资产库')
            existing.name=name
          }
        }else{
          check(hasId && typeof l.id==='string' && slug(l.id),'规范格式不正确')
          id=l.id
          const i=c.libraries.findIndex(x=>x.id===id)
          check(i>=0,'资产库不存在，请刷新')
          c.libraries[i]=libraryRule(c.libraries[i],l)
        }
        check(Buffer.byteLength(JSON.stringify(c,null,2))<1024**2,'库配置过大')
        await atomicConfig(root,c,revision);pending.clear();searches.clear();await persistPending();return {ok:true,id}
      }
      c.global=globalRule(c.global,input.global)
      upgrade(c)
      check(Buffer.byteLength(JSON.stringify(c,null,2))<1024**2,'库配置过大')
      await atomicConfig(root,c,revision);pending.clear();searches.clear();await persistPending();return {ok:true}
    }
    if(action==='reject'){check(pending.delete(input.token),'提案不存在');await persistPending();return {ok:true}}
    if(action==='rebuild')return refresh(c,revision)
    if(action==='commit'&&receipts.has(input.token)){
      const r=receipts.get(input.token);requireLibrary(r.library);return r.result
    }
    if(action==='commit')check(user,'请在资产中心确认后再查询回执')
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
    const usedTagCount=stats(vocabulary,catalog.search({allowedLibraries:ids}).items).filter(t=>t.count>0).length
    const global={...c.global,...policy(c.global,usedTagCount)}
    if(!user&&global.seeds)global.seeds=project(global.seeds)
    const tagVersion=digest(JSON.stringify(state))
    if(action==='catalog'){
      if(!user)return {configured:true,global,libraries:effective.map(lib=>{
        const {id,name,required,instructions,dimensions,seeds,examples,tagPolicy,dedup}=catalogLibrary(lib)
        const direct=global.agentCreateMode==='active'
        return {id,name,required:direct?fields:required,instructions,dimensions,examples,dedup:direct?{enabled:true}:dedup,
          seeds:canonical(seeds.filter(s=>map.has(key(s))),map),
          tagPolicy:{...tagPolicy,effectiveMax:policy(lib,usedTagCount).tagPolicy.effectiveMax}}
      })}
      await recoverImages(root).catch(()=>{})
      return {configured:true,global,libraries:c.libraries.map(catalogLibrary),imagesEnabled:await imagesEnabled(),
        recommendedInsights:presets.find(l=>l.id==='insights').instructions,
        bindingKeys:Object.keys(bindings),configVersion:revision,issues,
        tagNames:state.tags.map(t=>t.name),pending:[...pending.values()].map(p=>ownerView(p,state))}
    }
    if(action==='tags'){
      if(input.library)requireLibrary(input.library)
      const scopedIds=user?ids:input.library?[input.library]:ids
      const scopedVocabulary=user?state.tags:visible(state.tags,scopedIds,c.global.tagPolicy.visibility)
      const rows=user||input.includeStats||scopedVocabulary.length>150?catalog.search({allowedLibraries:scopedIds}).items:[]
      return {...queryTags(scopedVocabulary,rows,input,user),...(user?{tagVersion}:{})}
    }
    if(action==='manageTags'){
      check(input.tagVersion===tagVersion,'词表已更新，请刷新')
      if(['cleanup','delete'].includes(input.op))check(!issues.length,'存在未核实的资产，请先修复索引问题')
      const result=manage(state,input,catalog.search({}).items,ids)
      if(!input.preview){await saveTags(root,state);pending.clear();searches.clear();await persistPending()}
      return result
    }
    if(action==='search'){
      const {q,id:assetId,matches,matchOffset,matchLimit,library,tags,status,source,category,lifecycle,offset,groups}=input
      if(groups!==undefined)check(Array.isArray(groups)&&groups.length>=2&&groups.length<=3&&groups.every(g=>text(g,100)&&g.trim())&&new Set(groups.map(g=>g.trim().toLowerCase())).size===groups.length&&(tags===undefined||(Array.isArray(tags)&&tags.length<=64))&&[q,assetId,matches,matchOffset,matchLimit,library,status,source,category,lifecycle,offset].every(v=>v===undefined),'查重请提供 2～3 组不同核心词（可选标签），不加范围过滤')
      if(assetId!==undefined)check((typeof assetId==='string'&&assetId.length>0)||(Array.isArray(assetId)&&assetId.every(x=>typeof x==='string'&&x.length>0)),'id 必须是非空字符串或非空字符串数组')
      if(matches!==undefined)check(typeof matches==='boolean','matches 必须是布尔值')
      if(matchOffset!==undefined)check(Number.isSafeInteger(matchOffset)&&matchOffset>=0,'matchOffset 必须是非负整数')
      if(matchLimit!==undefined)check(Number.isSafeInteger(matchLimit)&&matchLimit>=1&&matchLimit<=50,'matchLimit 必须为 1～50 的整数')
      if(matchOffset!==undefined||matchLimit!==undefined)check(matches!==false,'禁用 matches 时不能指定片段分页')
      function expand(word,partial=false){
        if(partial&&word.length>80)return []
        const k=key(word), t=map.get(k)
        if(!partial&&!t)return user?[k]:['']
        const found=partial?vocabulary.filter(x=>[x.name,...x.aliases].some(n=>key(n).includes(k))):[t]
        return [...new Set(found.flatMap(x=>[x.name,...x.aliases,...(x.redirects??[])]).map(key))]
      }
      const tokens=typeof q==='string'&&!groups?[...new Set(q.trim().toLowerCase().split(/\s+/).filter(Boolean))]:[]
      const wantMatches=tokens.length>0&&(user?matches===true:matches!==false)
      const expandKeys=wantMatches?new Set(tokens.flatMap(t=>expand(t,true))):null
      const hasCustomMatch=(value,depth=0)=>{
        if(depth>8||value===null||value===undefined)return false
        if(typeof value==='string'||typeof value==='number'||typeof value==='boolean'){
          const folded=String(value).toLowerCase()
          return tokens.some(t=>folded.includes(t))
        }
        if(Array.isArray(value))return value.some(item=>hasCustomMatch(item,depth+1))
        if(typeof value==='object')return Object.values(value).some(item=>hasCustomMatch(item,depth+1))
        return false
      }
      const metadataFieldsFor=(meta,rel,visibleTags,includeCustom)=>{
        const hit=[]
        for(const field of ['name','summary','notes','status','source']){
          const value=meta[field]
          if(typeof value==='string'||typeof value==='number'||typeof value==='boolean'){
            const folded=String(value).toLowerCase()
            if(tokens.some(t=>folded.includes(t)))hit.push(field)
          }
        }
        const cat=rel.split('/').slice(1,-1).join('/')
        if(cat&&tokens.some(t=>cat.toLowerCase().includes(t)))hit.push('category')
        const rawTags=Array.isArray(meta.tags)?meta.tags.filter(t=>typeof t==='string'):[]
        if(visibleTags.some(tag=>{const f=tag.toLowerCase();return tokens.some(t=>f.includes(t))})||rawTags.some(tag=>expandKeys.has(key(tag))))hit.push('tags')
        if(includeCustom&&hasCustomMatch(meta.custom))hit.push('custom')
        return hit
      }
      const result=catalog.search({q,id:assetId,library,groups,expand,tags:groups?undefined:tags,anyTags:tags,status,source,category,lifecycle,offset,limit:Math.min(user?100:20,Math.max(1,Number(input.limit)||20)),discoveryOnly:!user,allowedLibraries:ids})
      if(user){
        for(const r of result.items){
          const body=wantMatches?await indexableBody(root,r):undefined
          const rawTags=r.meta.tags
          r.meta.tags=project(r.meta.tags)
          if(wantMatches){
            r.matches={metadataFields:metadataFieldsFor(r.meta,r.rel,rawTags,true),...locateBodyMatches(body,tokens,{matchOffset,matchLimit})}
          }
          if(r.meta.visuals){
            const {id,kind}=coverOf(r.meta)
            r.cover={id,kind,count:r.meta.visuals.items.length}
            delete r.meta.visuals
          }
        }
        return result
      }
      const items=[]
      for(const row of result.items){
        const {id,name,library,tags,summary,status,lifecycle}=row.meta
        try{
          if((await load(root,row.rel)).version===row.version && ids.includes(library)){
            const visibleTags=project(tags)
            const item={meta:{id,name,library,tags:visibleTags.slice(0,10),summary:summary?.slice(0,300),status,lifecycle},version:row.version}
            if(wantMatches){
              const body=await indexableBody(root,row)
              item.matches={metadataFields:metadataFieldsFor(row.meta,row.rel,visibleTags,false),...locateBodyMatches(body,tokens,{matchOffset,matchLimit})}
            }
            items.push(item)
          }
        }catch{/* stale: omit */}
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
      check(Object.keys(input.review??{}).every(k=>['targetLibrary','updateId','decisions'].includes(k)),'审批选项无效')
      if(!updateId)await verifyUploads(p)
      if(targetLibrary||updateId)check(view.op==='create'&&after.storage.mode==='managed'&&
        ((!p.attachment&&!after.entry)||(updateId&&p.upload&&!p.attachment?.evidence))&&!(targetLibrary&&updateId),'该提案不能切换目标')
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
        if(p.upload)view.warnings.push('仅更新描述，保留原文件，不导入新文件。')
        if(p.uploadIds?.length)view.warnings.push('仅更新描述，保留原有配图，不导入新图片。')
      }
      if(p.withTags){
        const names=canonical([...resolveTags(next.tags,p.view,after.library,decisions),...p.retained],lookup(next.tags))
        after.tags=updateId?[...new Set([...canonical(after.tags,all),...names])]:names
        check(after.tags.length<=64,'标签超过 64 个')
      }
      const dest=requireLibrary(after.library)
      if(version){
        check(catalog.get(after.id)?.rel===rel,'资产已移动或冲突')
        check((await load(root,rel)).version===version,'资产已被修改，version 不匹配')
      }
      else check(!catalog.get(after.id),'资产 ID 已存在')
      validateVisuals(after)
      checkMetaSize(after)
      if(action==='preview')return {...view,after,rel}
      required(after,dest,p.attachment?.evidence)
      const {revision:latest}=await readConfig(root);check(latest===revision,'规范已更新')
      await publishWithTags(root,{rel,meta:after,version,attachment:updateId?undefined:p.attachment},state,next)
      pending.delete(input.token)
      await persistPending().catch(()=>{})
      const result={id:after.id,rel,indexed:false}
      if(p.consumeSource){
        result.sourceConsumed=!updateId&&p.attachment
          ?await consumeVerifiedSource(p.attachment,p.consumeWorkspace)
          :false
      }
      receipts.set(input.token,{library:after.library,result});if(receipts.size>256)receipts.delete(receipts.keys().next().value)
      try{await refresh(c,revision);result.indexed=catalog.get(after.id)?.rel===rel}catch{indexedRevision=undefined}
      return result
    }
    const create=action==='plan'&&input.op==='create'
    const mode=create&&actor==='agent'?global.agentCreateMode:'review'
    const intake=upload||mode==='active'
    let row=create?null:catalog.get(input.id)
    check(create||row,'资产不可用')
    if(row){
      const current=await load(root,row.rel)
      check(current.meta.id===input.id && current.meta.library===row.rel.split('/')[0] && current.version===row.version,'资产已变更，请重建索引')
      row={...row,...current}
    }
    const lib=requireLibrary(create?(input.library??input.patch?.library):row.meta.library)
    if(action==='read'){
      row.meta.tags=project(row.meta.tags)
      check(input.content===true||(input.offset===undefined&&input.limit===undefined),'正文分页需要 content:true')
      if(input.content){
        check(!row.meta.evidence && !row.rel.startsWith('experience/') && (user||row.meta.storage.mode==='managed'),'原件或外部内容不可通过此入口读取')
        const body=await readEntry(root,row,bindings)
        if(!user&&Buffer.byteLength(body)>MAX_PAGE_BYTES)check(canIndexText(basename(row.meta.entry),body),'大文件不是安全的普通文本')
        Object.assign(row,contentPage(body,input,user))
      }
      if(!user){delete row.meta.visuals;delete row.rel;delete row.meta.evidence;delete row.meta.storage}
      return row
    }
    check(action==='plan'&&['create','update','archive','restore','promote'].includes(input.op),'操作无效')
    check(!Object.hasOwn(input,'diagram'),'不支持参数：diagram')
    check(create||row.version===input.version,'资产已修改，请重新读取')
    const promoteEvidence=user&&input.op==='promote'&&lib.id==='experience'&&!row.meta.evidence&&!!input.evidence&&!!input.sourceFile
    check(!input.sourceFile || upload || (user&&(create||promoteEvidence)),'文件导入仅限用户新建或经验库草稿转正补附日志 ZIP')
    const agentFile=Object.hasOwn(input,'source_file')
    if(agentFile)check(actor==='agent'&&create&&lib.id!=='experience'&&!input.evidence&&!input.sourceFile,'工作区文本仅限 Agent 在非经验库新建时导入')
    const hasConsume=Object.hasOwn(input,'consume_source_file')&&input.consume_source_file!==undefined
    if(hasConsume)check(typeof input.consume_source_file==='boolean','consume_source_file 必须是布尔值')
    const consumeSource=input.consume_source_file===true
    if(consumeSource){
      check(agentFile,'consume_source_file 仅可与 source_file 同时使用')
      check(isConsumableStagingRelPath(input.source_file),'consume_source_file 仅支持工作区 staging/ingest/ 下的暂存文件')
    }
    check(!input.evidence || (input.sourceFile&&lib.id==='experience'&&(create||(input.op==='promote'&&!row.meta.evidence))),'请选择经验库和日志包')
    if(promoteEvidence)check(!row.meta.entry,'已有入口文件的草稿不能附加受限证据')
    const now=new Date().toISOString(), id=create?randomUUID():row.meta.id
    const base=create?{id,schema_version:1,created_at:now,tags:[],storage:{mode:'managed'},lifecycle:'inbox'}:row.meta
    const patch={...input.patch}
    if(mode!=='review'){
      check(patch.lifecycle===undefined||['inbox','active'].includes(patch.lifecycle),'非法生命周期')
      patch.lifecycle=mode
    }else if(upload){
      check(!patch.lifecycle||patch.lifecycle==='active','自动入库必须为正式资产')
      patch.lifecycle='active'
    }
    check((input.library===undefined||input.library===lib.id)&&(!create||patch.library===undefined||patch.library===lib.id),'所属库不一致')
    if(create)patch.library=lib.id
    if(!user)check(!('storage' in patch||'entry' in patch),'Agent 仅能新建描述')
    const {alternativeLibrary,classificationReason='',relatedAssets=[]}=input
    if(alternativeLibrary!==undefined){check(create&&alternativeLibrary!==lib.id&&!input.sourceFile&&!agentFile,'备选库无效');requireLibrary(alternativeLibrary)}
    check(text(classificationReason,1000)&&Array.isArray(relatedAssets)&&relatedAssets.length<=20,'分类说明或相似记录无效')
    const withTags=create||Object.hasOwn(patch,'tags')||input.existingTags!==undefined||input.candidateTags!==undefined
    const normalized=normalizePlan(input,vocabulary,user?64:policy(lib,usedTagCount).tagPolicy.effectiveMax)
    // A replacement of the visible tags must not remove the owner's hidden bindings.
    const retained=user||create?[]:base.tags.filter(n=>!map.has(key(n)))
    if(withTags)patch.tags=[...normalized.existingTags,...normalized.candidateTags.map(t=>t.name),...retained]
    const dedup=searches.get(input.dedupToken)
    if(!user&&(intake||lib.dedup.enabled)&&create){
      check(dedup&&dedup.revision===revision&&dedup.expires>Date.now(),'请先用 asset_search 的 groups 查重，并传入有效 dedupToken')
    }
    if(['archive','restore','promote'].includes(input.op))check(!Object.keys(patch).length)
    if(create)check(patch.lifecycle!=='archived','不能直接创建已归档资产')
    if(input.op==='promote')check(base.lifecycle==='inbox','仅收集箱可正式入库')
    if(input.op==='restore')check(base.lifecycle==='archived','只能恢复已归档资产')
    const after=patchMeta(base,patch,create);after.updated_at=now
    let uploadIds=[]
    if(input.visuals!==undefined){
      check(user&&(create||input.op==='update'),'仅用户新建或编辑时可管理配图')
      uploadIds=await editVisuals(after,input.visuals,async id=>{
        const item=draft(id);await imageBytes(root,item);return item
      })
    }
    validateVisuals(after)
    if(!user && create)check(after.storage.mode==='managed' && !after.entry,'Agent 仅能新建描述')
    if(input.op==='archive')after.lifecycle='archived'
    if(input.op==='restore')after.lifecycle='inbox'
    if(input.op==='promote')after.lifecycle='active'
    if(intake){
      required(after,{...lib,required:fields},false)
      for(const k of fields.slice(1))check(!/^(?:暂无|未知|待补充|无|未提供|n\/a|tbd|[-—]+)$/i.test(after[k].trim()),`请补充真实的 ${k}`)
      check(after.summary.trim()!==after.notes.trim(),'备注需要提供摘要以外的细节')
    }
    required(after,lib,input.evidence)
    const category=input.category||'';check(!category||(text(category,256)&&category.split('/').every(slug)),'分类目录格式不正确')
    const rel=create?[lib.id,category,id].filter(Boolean).join('/'):row.rel
    const warnings=[]
    let attachment
    if(agentFile||input.sourceFile){
      check(after.storage.mode==='managed','外部引用不可附加导入文件')
      if(agentFile||upload){
        const workspace=agentFile?execMeta?.workspace:undefined
        const source=agentFile?workspaceFile(workspace,input.source_file):input.sourceFile
        const {name,digest}=await readSource(source,false,workspace)
        if(upload)check(input.expectedDigest===digest,'文件内容已变化，请重新整理')
        attachment={source,name,digest,evidence:false,textOnly:true}
      }else attachment=await sourceInfo(input.sourceFile,!!input.evidence)
      if(input.evidence){delete after.entry;warnings.push('原始 ZIP 受限，仅检查目录与缺件标记，不能证明完整。')}
      else after.entry=`content/${attachment.name}`
    }
    checkMetaSize(after)
    const similar=[]
    // Candidates are hints, not evidence. Always check them for actual duplicates too.
    const hits=new Set(relatedAssets.map(x=>typeof x==='string'?x:x?.id))
    const reviewReasons=[]
    function recordMatches(filter,code,message){
      const {items}=catalog.search({...filter,allowedLibraries:ids,limit:5})
      for(const {meta} of items){
        hits.add(meta.id)
        reviewReasons.push({code,message,assetId:meta.id,assetName:meta.name})
      }
      return items.length>0
    }
    if(create&&(intake||lib.dedup.enabled)){
      if(recordMatches({exactName:after.name},'TITLE_IDENTICAL','资产标题相同')){
        warnings.push('已有同名资产，请核对是否重复。')
      }else if(catalog.search({q:after.name,allowedLibraries:ids,discoveryOnly:!user,metadataOnly:true,limit:0}).total){
        warnings.push('已有资产包含标题关键词，仅供参考。')
      }
      if(attachment?.textOnly&&recordMatches({bodyDigest:attachment.digest},'BODY_IDENTICAL','正文 SHA-256 相同')){
        warnings.push('已有相同 SHA-256 的正文，请核对是否重复。')
      }
      if(intake){
        if(catalog.search({source:after.source,allowedLibraries:ids,limit:0}).total)warnings.push('已有相同来源的资产，来源相同不单独判重。')
        if(upload&&reviewReasons.length)warnings.push('选择更新时仅更新描述，保留原文件，不导入新文件。')
      }
    }
    for(const hit of hits){
      const r=catalog.get(hit)
      check(r&&ids.includes(r.meta.library),'相似资产不可用')
      const match=dedup?.items.find(x=>x.meta.id===hit)
      check(!match||match.version===r.version,'相似记录已变更，请重新查重')
      if(intake&&!reviewReasons.some(reason=>reason.assetId===hit))continue
      similar.push({id:hit,name:r.meta.name,library:r.meta.library,version:r.version,canUpdate:create&&(upload||(!attachment&&after.storage.mode==='managed'&&!after.entry))})
    }
    const nonce=randomUUID()
    const view={token:nonce,op:input.op,before:row?.meta??null,after,rel,warnings,expiresAt:new Date(Date.now()+PROPOSAL_TTL_MS).toISOString(),
      ...(attachment?{sourceFile:attachment.source,sourceDigest:attachment.digest}:{}),...normalized,classificationReason,relatedAssets:similar,...(alternativeLibrary?{alternativeLibrary}:{})}
    if((intake&&!reviewReasons.length)||mode==='inbox'){
      const next=structuredClone(state)
      const names=canonical([...resolveTags(next.tags,view,after.library,[]),...retained],lookup(next.tags))
      after.tags=names
      check(after.tags.length<=64,'标签超过 64 个')
      checkMetaSize(after)
      required(after,lib,undefined)
      const {revision:latest}=await readConfig(root);check(latest===revision,'规范已更新')
      await publishWithTags(root,{rel,meta:after,version:undefined,attachment},state,next)
      const sourceConsumed=consumeSource
        ?await consumeVerifiedSource(attachment,execMeta?.workspace)
        :undefined
      const result={id:after.id,rel,indexed:false,...(consumeSource?{sourceConsumed}:{})}
      receipts.set(view.token,{library:after.library,result});if(receipts.size>256)receipts.delete(receipts.keys().next().value)
      try{await refresh(c,revision);result.indexed=catalog.get(after.id)?.rel===rel}catch{indexedRevision=undefined}
      if(dedup)searches.delete(input.dedupToken)
      if(agentFile)delete view.sourceFile
      return {...view,committed:true,...(consumeSource?{sourceConsumed}:{}),receipt:result,before:null,after:{id,name:after.name,library:after.library,lifecycle:after.lifecycle}}
    }
    check(pending.size<100,'待确认提案过多')
    if(!intake)reviewReasons.unshift(create
      ?{code:'MANUAL_REVIEW',message:'当前新建流程需要人工确认'}
      :{code:'EXISTING_ASSET',message:'变更已有资产需要人工确认',assetId:id,assetName:base.name})
    Object.assign(view,{committed:false,reviewRequired:true,reviewReasons,...(consumeSource?{sourceConsumed:false}:{})})
    const sessionId=!user&&typeof execMeta?.sessionId==='string'&&execMeta.sessionId.trim()?execMeta.sessionId.trim():undefined
    const parentSessionId=!user&&typeof execMeta?.parentSessionId==='string'&&execMeta.parentSessionId.trim()?execMeta.parentSessionId.trim():undefined
    const proposal={view,revision,attachment,version:row?.version,patch,withTags,agent:!user,retained,upload,...(consumeSource?{consumeSource:true,consumeWorkspace:execMeta?.workspace}:{}),...(sessionId?{sessionId}:{}),...(parentSessionId?{parentSessionId}:{})}
    if(uploadIds.length)proposal.uploadIds=uploadIds
    pending.set(view.token,proposal)
    try{await persistPending()}catch(e){pending.delete(view.token);throw e}
    for(const id of uploadIds)drafts.delete(id)
    if(dedup)searches.delete(input.dedupToken)
    if(upload)return ownerView(proposal,state)
    if(user)return ownerView(proposal,state)
    const agentView={...view,before:null,after:{id,name:after.name,library:after.library,lifecycle:after.lifecycle}}
    delete agentView.sourceFile
    return agentView
  }
  function dispatch(action,input={},actor='agent',execMeta){
    const args=structuredClone(input)
    const meta=execMeta&&typeof execMeta==='object'?{sessionId:execMeta.sessionId,parentSessionId:execMeta.parentSessionId,workspace:execMeta.workspace}:undefined
    const task=queue.then(()=>serializeRoot(root,()=>run(action,args,actor,meta))).then(v=>structuredClone(v))
    queue=task.catch(()=>{});return task
  }
  dispatch.close=()=>queue.then(()=>serializeRoot(root,async()=>{
    catalog?.close();catalog=undefined;indexedRevision=undefined;pending.clear();receipts.clear();searches.clear()
    await discardImages(root,[...drafts.keys()]).catch(()=>{})
    drafts.clear()
  }))
  return dispatch
}
