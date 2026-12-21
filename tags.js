import {aliases,presets,modes} from './rules.js'

function requireThat(ok,message='标签无效') { if(!ok) throw Error(message) }
export function clean(value) {
  requireThat(typeof value==='string' && value.length<=80 && !value.includes('\0'))
  const name=value.normalize('NFKC').replace(/\s+/gu,'')
  requireThat(name.length && name.length<=80)
  return name
}
export const key=value=>clean(value).toLowerCase()
export function lookup(tags) {
  const map=new Map()
  for(const t of tags) {
    requireThat(Array.isArray(t.aliases)&&typeof t.library==='string'&&typeof t.private==='boolean','词表损坏')
    for(const word of [t.name,...t.aliases,...(t.redirects??[])]) {
      const k=key(word)
      requireThat(!map.has(k)||map.get(k)===t,'标签名或别名已存在')
      map.set(k,t)
    }
  }
  return map
}
const entry=(name,library)=>({name:clean(name),library,aliases:[],private:false})
// The seed version, not the presence of a word, decides whether to import it.
export function initialize(rows) {
  const tags=presets.flatMap(l=>l.seeds.map(name=>({...entry(name,l.id),aliases:aliases[name]?.slice()??[]})))
  const map=lookup(tags)
  for(const {meta} of rows) for(const name of meta.tags) {
    if(!map.has(key(name))) {
      const t=entry(name,meta.library); map.set(key(name),t); tags.push(t)
    }
  }
  return {seedVersion:1,tags}
}
export function visible(tags,ids,mode) {
  return tags.filter(t=>ids.includes(t.library)||(!t.private && mode===modes[0] && ids.length))
}
export function canonical(names,map) {
  return [...new Set(names.map(n=>map.get(key(n))?.name??n))]
}
export function stats(tags,rows) {
  const map=lookup(tags), counts=new Map(tags.map(t=>[t,{count:0,distribution:new Map()}]))
  for(const {meta} of rows) {
    for(const t of new Set(meta.tags.map(n=>map.get(key(n))).filter(Boolean))) {
      const s=counts.get(t), d=s.distribution
      s.count++; d.set(meta.library,(d.get(meta.library)??0)+1)
    }
  }
  return tags.map(t=>({...t,count:counts.get(t).count,distribution:Object.fromEntries(counts.get(t).distribution)}))
}
// Bounded edit distance for short names; do not suggest every unrelated two-letter acronym.
function near(a,b) {
  if(a.includes(b)||b.includes(a)) return true
  if(Math.abs(a.length-b.length)>1||Math.max(a.length,b.length)<3) return false
  if(a.length>b.length) return near(b,a)
  let i=0
  while(a[i]===b[i] && i<a.length) i++
  return a.slice(i+Number(a.length===b.length))===b.slice(i+1)
}
function score(t,words) {
  let best=0
  for(const name of [t.name,...t.aliases]) for(const w of words) {
    const n=key(name)
    best=Math.max(best,n===w?4:n.startsWith(w)?3:n.includes(w)||w.includes(n)?2:near(n,w)?1:0)
  }
  return best
}
export function queryTags(tags,rows,input,user) {
  const {library,keywords=[],includeStats=false}=input
  requireThat(Array.isArray(keywords)&&keywords.length<=20&&typeof includeStats==='boolean','词表检索参数无效')
  const words=keywords.map(key)
  const list=user||includeStats||tags.length>150?stats(tags,rows):tags
  const project=({name,aliases,count,distribution})=>({name,aliases,...(includeStats?{count,distribution}:{})})
  const total=list.length
  if(user) return {total,tags:list}
  if(total<=150) return {total,tags:list.map(project)}
  const freq=t=>library?Number(t.distribution[library]||0):t.count
  const top=list.slice().sort((a,b)=>freq(b)-freq(a)).slice(0,30)
  const matches=list.map(t=>({t,s:score(t,words)})).filter(x=>x.s)
    .sort((a,b)=>b.s-a.s||freq(b.t)-freq(a.t)).slice(0,30).map(x=>x.t)
  return {total,top:top.map(project),matches:matches.map(project)}
}
export function normalizePlan(input,tags,max) {
  const {existingTags=[],candidateTags=[],patch={}}=input, raw=patch.tags??[]
  requireThat([raw,existingTags,candidateTags].every(a=>Array.isArray(a)&&a.length<=64)&&patch.tags!==null)
  const map=lookup(tags), existing=new Set(), candidates=new Map(), normalizedFrom=[]
  function add(value,reason) {
    const name=clean(value), k=key(name), known=map.get(k)
    if(known) {
      existing.add(known.name)
      if(value!==known.name) normalizedFrom.push({from:value,to:known.name})
    } else if(!candidates.has(k)) {
      candidates.set(k,{name,reason:reason||'未在可见词表中找到，请核对',similarExistingTags:tags.filter(t=>score(t,[k])).slice(0,5).map(t=>t.name)})
    }
  }
  for(const t of candidateTags) {
    requireThat(t&&typeof t.reason==='string'&&t.reason.trim()&&t.reason.length<=500,'候选标签需要理由')
    add(t.name,t.reason.trim())
  }
  for(const name of [...existingTags,...raw]) add(name)
  requireThat(candidates.size<=max,`候选标签最多 ${max} 个，请精简后重试`)
  requireThat(existing.size+candidates.size<=64)
  return {existingTags:[...existing],candidateTags:[...candidates.values()],normalizedFrom}
}
export function resolveTags(tags,plan,library,decisions=[]) {
  const map=lookup(tags), names=canonical(plan.existingTags,map)
  requireThat(Array.isArray(decisions)&&decisions.every(d=>plan.candidateTags.some(t=>t.name===d.name)),'无效的候选标签决定')
  for(const {name} of plan.candidateTags) {
    const {action='create',target}=decisions.find(d=>d.name===name)??{}
    if(action==='remove') continue
    let t=map.get(key(name))
    if(action==='alias_of') {
      const dest=map.get(key(target))
      requireThat(dest&&(!t||t===dest),'别名目标无效或标签已被占用，请重新预览')
      if(!t) dest.aliases.push(name)
      t=dest
    } else {
      requireThat(action==='create','未知的标签操作')
      if(!t) { t=entry(name,library); tags.push(t) }
    }
    map.set(key(name),t); names.push(t.name)
  }
  return [...new Set(names)]
}
export function manage(state,input,rows,ids) {
  const {op,name,target,library}=input, tags=state.tags, map=lookup(tags)
  const usage=stats(tags,rows)
  if(op==='cleanup') {
    const unused=usage.filter(t=>!t.count).map(t=>t.name)
    state.tags=tags.filter(t=>!unused.includes(t.name));return {unused}
  }
  if(op==='create') {
    requireThat(ids.includes(library)&&!map.has(key(name)),'库不存在或标签已存在')
    tags.push(entry(name,library)); return {ok:true}
  }
  const t=map.get(key(name));requireThat(t&&t.name===name,'标准标签不存在')
  if(op==='delete') {
    const impact=usage.find(x=>x.name===name)
    requireThat(!impact.count,'仍有关联资产，请先合并或移除引用')
    tags.splice(tags.indexOf(t),1)
  } else if(op==='merge'||op==='rename') {
    const dest=op==='merge'?map.get(key(target)):entry(target,t.library)
    requireThat(dest&&dest!==t&&(op==='merge'||!map.has(key(target))||map.get(key(target))===t),'合并或重命名目标无效')
    dest.private ||= t.private
    dest.aliases=[...new Set([...dest.aliases,t.name,...t.aliases])].filter(x=>x!==dest.name)
    dest.redirects=[...new Set([...(dest.redirects??[]),...(t.redirects??[]),t.name])]
    tags.splice(tags.indexOf(t),1,...(op==='rename'?[dest]:[]))
  } else if(op==='aliases') {
    requireThat(Array.isArray(input.aliases)&&input.aliases.length<=500)
    t.aliases=[...new Set(input.aliases.map(clean))].filter(x=>x!==t.name)
  } else if(op==='visibility') {
    requireThat(typeof input.private==='boolean'&&ids.includes(library)); t.private=input.private;t.library=library
  } else throw Error('未知的标签操作')
  lookup(tags);return {ok:true}
}
