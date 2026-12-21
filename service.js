import {createHash,randomUUID} from 'node:crypto'
import {basename,join,isAbsolute,resolve,parse} from 'node:path'
import {constants as fs} from 'node:fs'
import {lstat,realpath,mkdir,open,readdir} from 'node:fs/promises'
import {Catalog} from './catalog.js'
import {load,publish,atomicConfig,readEntry} from './store.js'

const fields=['tags','summary','status','source','notes']
const actions=['search','read','plan']
const flags={search:true,read:true,plan:true}
const insights={id:'insights',name:'认知库',instructions:'收录个人理解、观点、思维模型、团队讨论与头脑风暴记录。以未来行动为主的创意归灵感库，以实践结果为主的复盘归经验库。',required:[],permissions:flags}
const preset={experience:'经验库',tools:'工具库',materials:'素材库',ideas:'灵感库',market:'市场库'}
const defaults={schema_version:1,global:{instructions:'',required:[],permissions:flags},
  libraries:[...Object.entries(preset).map(([id,name])=>({id,name,instructions:'',required:[],permissions:flags})),insights]}
const digest=b=>createHash('sha256').update(b).digest('hex')
const check=(ok,msg='参数不合法')=>{if(!ok) throw Error(msg)}
const slug=s=>typeof s==='string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s) && s.length<=80
const text=(s,n=4096)=>typeof s==='string' && s.length<=n && !s.includes('\0')
function rule(r,library=false){
  check(r && text(r.instructions) && Array.isArray(r.required) && r.required.every(k=>fields.includes(k)) &&
    actions.every(k=>typeof r.permissions?.[k]==='boolean'),'规范格式不正确')
  if(library) check(slug(r.id) && text(r.name,100) && r.name.trim(),'库标识或名称不正确')
  return {...(library?{id:r.id,name:r.name}:{}),instructions:r.instructions, required:[...new Set(r.required)],
    permissions:Object.fromEntries(actions.map(k=>[k,r.permissions[k]]))}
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

export function createService({root,bindings={},agentLibraries=[]}={}){
  let catalog, issues=[], indexedRevision, queue=Promise.resolve()
  const pending=new Map(), receipts=new Map()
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
    check(user||['catalog','search','read','plan','commit'].includes(action),'仅用户可操作')
    if(!user && !agentLibraries.length)return action==='catalog'?{configured:true,libraries:[],issues:[],pending:[]} : Promise.reject(Error('未授权资产库'))
    await directory(root)
    if(user && action==='catalog' && (await readdir(root)).every(x=>x==='.DS_Store')){
      await directory(join(root,'.system'),true)
      await atomicConfig(root,defaults,null)
      for(const l of defaults.libraries)await directory(join(root,l.id),true)
    }
    let {c,revision}=await readConfig(root)
    if(user && action==='catalog' && !c.libraries.some(l=>l.id===insights.id)){
      await directory(join(root,insights.id),true)
      c.libraries.push(structuredClone(insights))
      try{revision=await atomicConfig(root,c,revision)}catch(error){
        if(error.code!=='STORE_CONFLICT')throw error
        ;({c,revision}=await readConfig(root))
        if(!c.libraries.some(l=>l.id===insights.id))throw error
      }
      pending.clear()
    }
    const effective=c.libraries.map(l=>({...l,required:[...new Set([...c.global.required,...l.required])],
      permissions:Object.fromEntries(actions.map(k=>[k,c.global.permissions[k]&&l.permissions[k]]))}))
    const allowed=effective.filter(l=>user || (agentLibraries.includes(l.id)&&l.permissions.search))
    const ids=allowed.map(l=>l.id)
    const authorize=(id,key)=>{const l=allowed.find(x=>x.id===id);check(l&&(user||l.permissions[key]),'资产不可用或无权访问');return l}
    for(const [token,p] of pending)if(Date.parse(p.view.expiresAt)<=Date.now())pending.delete(token)
    if(action==='configure'){
      check(revision===input.configVersion,'规范已更新，请刷新')
      if(input.library){
        const l=rule(input.library,true), i=c.libraries.findIndex(x=>x.id===l.id)
        if(i<0){await directory(join(root,l.id),true);c.libraries.push(l)}else c.libraries[i]={...c.libraries[i],...l}
      }else c.global={...c.global,...rule(input.global)}
      check(Buffer.byteLength(JSON.stringify(c,null,2))<1024**2,'库配置过大')
      await atomicConfig(root,c,revision);pending.clear();return {ok:true}
    }
    if(action==='reject'){check(pending.delete(input.token),'提案不存在');return {ok:true}}
    if(action==='rebuild')return refresh(c,revision)
    if(action==='catalog'&&!user)return {configured:true,global:c.global,libraries:allowed,issues:[],pending:[]}
    if(action==='commit'&&receipts.has(input.token)){
      const r=receipts.get(input.token);authorize(r.library,'plan');return r.result
    }
    if(action==='commit')check(user,'请在资产中心确认后再查询回执')
    if(indexedRevision!==revision||action==='commit')await refresh(c,revision)
    if(action==='catalog')return {configured:true,global:c.global,libraries:c.libraries,bindingKeys:Object.keys(bindings),configVersion:revision,issues,pending:[...pending.values()].map(p=>p.view)}
    if(action==='search'){
      const {q,library,tags,status,source,category,lifecycle,offset}=input
      const result=catalog.search({q,library,tags,status,source,category,lifecycle,offset,limit:Math.min(user?100:20,Math.max(1,Number(input.limit)||20)),discoveryOnly:!user,allowedLibraries:ids})
      if(user)return result
      const items=[]
      for(const row of result.items){
        const {id,name,library,tags,summary,status,lifecycle}=row.meta
        try{if((await load(root,row.rel)).version===row.version && ids.includes(library))items.push({meta:{id,name,library,tags:tags?.slice(0,10),summary:summary?.slice(0,300),status,lifecycle},version:row.version})}catch{/* stale: omit */}
      }
      return {items,total:result.total}
    }
    if(action==='commit'){
      const p=pending.get(input.token);check(p&&revision===p.revision&&Date.parse(p.view.expiresAt)>Date.now(),'提案已过期或规范已变更')
      const {after,rel}=p.view
      if(p.version)check(catalog.get(after.id)?.rel===rel,'资产已移动或冲突')
      else check(!catalog.get(after.id),'资产 ID 已存在')
      const {revision:latest}=await readConfig(root);check(latest===revision,'规范已更新')
      await publish(root,{rel,meta:after,version:p.version,attachment:p.attachment})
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
    const lib=authorize(create?input.patch?.library:row.meta.library,action==='read'?'read':'plan')
    if(action==='read'){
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
    const patch=input.patch??{}
    if(['archive','restore','promote'].includes(input.op))check(!Object.keys(patch).length)
    if(create)check(patch.lifecycle!=='archived','不能直接创建已归档资产')
    if(input.op==='promote')check(base.lifecycle==='inbox','仅收集箱可正式入库')
    if(input.op==='restore')check(base.lifecycle==='archived','只能恢复已归档资产')
    const after=patchMeta(base,patch,create);after.updated_at=now
    if(!user && create)check(after.storage.mode==='managed' && !after.entry,'Agent 仅能新建描述')
    if(input.op==='archive')after.lifecycle='archived'
    if(input.op==='restore')after.lifecycle='inbox'
    if(input.op==='promote')after.lifecycle='active'
    if(after.lifecycle==='active'){
      for(const k of lib.required)check(k==='tags'?after.tags.length:after[k]?.trim(),`缺少必填字段 ${k}`)
      if(lib.id==='experience')check(input.evidence||after.evidence,'经验库正式记录需要原件。请新建附带日志 ZIP 的记录，核对后再归档无原件草稿。')
    }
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
    if(create&&catalog.search({q:after.name,allowedLibraries:ids,discoveryOnly:!user,limit:1}).total)warnings.push('可能存在同名资产，请先核对。')
    const nonce=randomUUID()
    const view={token:nonce,op:input.op,before:row?.meta??null,after,rel,warnings,expiresAt:new Date(Date.now()+600000).toISOString(),sourceFile:attachment?.source,sourceDigest:attachment?.digest}
    pending.set(view.token,{view,revision,attachment,version:row?.version})
    if(user)return view
    return {...view,before:null,after:{id,name:after.name,library:after.library,lifecycle:after.lifecycle}}
  }
  function dispatch(action,input={},actor='agent'){
    const args=structuredClone(input)
    const task=queue.then(()=>run(action,args,actor)).then(v=>structuredClone(v))
    queue=task.catch(()=>{});return task
  }
  dispatch.close=()=>queue.then(()=>{catalog?.close();catalog=undefined;indexedRevision=undefined;pending.clear();receipts.clear()})
  return dispatch
}
