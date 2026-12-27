import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile,writeFile,readdir,symlink,unlink} from 'node:fs/promises'
import {join} from 'node:path'
import {fixture,post} from './host-fixture.js'
import {createService} from '../service.js'
import {load,publish} from '../store.js'
import {imageLimit,validateVisuals} from '../visuals.js'
import {randomUUID} from 'node:crypto'
import {imagesEnabled} from '../images.js'

const diagram={kind:'steps',title:'核对清单',steps:['打开文件','检查尺寸','保存结果']}
const create={op:'create',library:'ideas',patch:{name:'测试清单'}}
const headers={'content-type':'application/octet-stream','x-local-assets-upload':'image'}
function approval({token},review){
  assert.ok(token,'expected a pending proposal')
  return review?{token,review}:{token}
}
async function setup(t){
  const {state,root}=await fixture(t)
  const agent=(name,input={})=>state.tools.get('asset_'+name).execute(input)
  async function user(action,input={}){
    const {body}=await post(state,{action,input})
    if(!body.ok)throw Error(body.error.message)
    return body.result
  }
  const config=async changes=>user('configure',{configVersion:(await user('catalog')).configVersion,...changes})
  const plan=async extra=>agent('plan',{...create,dedupToken:(await agent('search',{groups:['测试','清单']})).dedupToken,diagram,...extra})
  const upload=async raw=>{
    const {body}=await post(state,null,{headers,raw})
    assert.equal(body.ok,true,body.error?.message)
    return body.result
  }
  const catalog=await user('catalog')
  return {agent,user,config,root,state,catalog,plan,upload}
}

test('legacy off, fresh smart, library override and fail-closed step validation',async t=>{
  const {root,agent,plan,config}=await setup(t)
  const mode=async()=>(await agent('catalog')).libraries.find(l=>l.id==='ideas').visualPolicy.mode
  assert.equal(await mode(),'smart')
  const path=join(root,'.system/catalog.json'), legacy=JSON.parse(await readFile(path))
  delete legacy.global.visualMode
  await writeFile(path,JSON.stringify(legacy))
  assert.equal(await mode(),'off')
  await assert.rejects(plan(),/关闭/)
  await config({library:{id:'ideas',visualMode:'manual'}})
  assert.equal(await mode(),'manual')
  for(const d of [null,{...diagram,kind:'svg'},{...diagram,url:'x'},{...diagram,steps:['一','二']},{...diagram,steps:Array(7).fill('一')},
    ...['','x'.repeat(41),'https://a','<svg>','data:image/png','[x](a)','\u0000'].map(title=>({...diagram,title}))]){
    await assert.rejects(plan({diagram:d}))
  }
  await assert.rejects(plan({visuals:{items:[]}}))
  await config({library:{id:'ideas',visualMode:null}})
  assert.equal(await mode(),'off')
})

test('manual approval keeps inbox destination; skip, switch, smart direct, replace and duplicate',async t=>{
  const {agent,user,config,plan}=await setup(t)
  await config({global:{agentCreateMode:'inbox',visualMode:'manual'}})
  await config({library:{id:'tools',visualMode:'off'}})
  const p=await plan({alternativeLibrary:'tools'})
  assert.ok(!p.committed&&p.hasDiagramRequest)
  const changed=await user('preview',{token:p.token,review:{targetLibrary:'tools'}})
  assert.ok(changed.diagramBlocked&&!changed.after.visuals)
  const skipped=await user('commit',{token:p.token,review:{includeDiagram:false}})
  assert.equal(skipped.diagramSaved,false)
  assert.equal((await agent('read',{id:skipped.id})).hasDiagram,false)
  await config({global:{visualMode:'smart'}})
  const saved=await plan({patch:{name:'独立操作'}})
  assert.ok(saved.committed&&saved.receipt.diagramSaved)
  const {id}=saved.receipt, row=await agent('read',{id})
  assert.equal(row.meta.lifecycle,'inbox')
  assert.ok(row.hasDiagram&&!row.meta.visuals)
  const change={op:'update',id,version:row.version,diagram:{...diagram,title:'修正步骤'}}
  await assert.rejects(agent('plan',{...change,patch:{summary:'文字'}}),/单独/)
  const {token}=await agent('plan',change)
  await assert.rejects(agent('receipt',{token}),/确认/)
  assert.ok((await user('commit',{token})).diagramSaved)
  await assert.rejects(agent('plan',change),/修改/)
  const dup=await plan({patch:{name:'独立操作'}})
  assert.ok(!dup.committed)
  const receipt=await user('commit',approval(dup,{updateId:id}))
  assert.equal(receipt.diagramSaved,false)
  assert.equal((await user('read',{id})).meta.visuals.items[0].title,'修正步骤')
})

test('all nine create/diagram policy combinations enforce approval without changing destination',async t=>{
  const {agent,user,config,plan}=await setup(t)
  for(const agentCreateMode of ['review','inbox','active'])for(const visualMode of ['off','manual','smart']){
    await config({global:{agentCreateMode,visualMode}})
    const name=`${agentCreateMode}-${visualMode}`
    const patch={name,source:name,summary:'核对文件尺寸',status:'未验证',notes:diagram.steps.join(' → ')}
    const input={patch,existingTags:['尺寸']}
    if(visualMode==='off')await assert.rejects(plan(input),/关闭/)
    const p=await plan({...input,...(visualMode==='off'?{diagram:undefined}:{})})
    assert.equal(!!p.committed,agentCreateMode!=='review'&&visualMode!=='manual',name)
    if(!p.committed)await assert.rejects(agent('receipt',{token:p.token}),/确认/)
    const result=p.receipt??await user('commit',{token:p.token})
    const row=await agent('read',{id:result.id})
    assert.equal(row.meta.lifecycle,agentCreateMode==='active'?'active':'inbox',name)
    assert.equal(row.hasDiagram,visualMode!=='off',name)
    assert.equal(row.meta.notes,patch.notes)
  }
  await assert.rejects(plan({library:'experience',patch:{name:'未附日志',summary:'说明',status:'未验证',source:'日志',notes:'复现步骤'},existingTags:['尺寸']}),/原件/)
})

test('binary transport rejects non-owner, cross-origin, JSON substitution, oversize, SVG and broken data',async t=>{
  const {state}=await setup(t),raw=Buffer.from('<svg/>')
  for(const [options,status] of [[{peer:null},403],[{headers:{...headers,origin:'https://example.org'}},403],
    [{headers:{...headers,'content-length':'8388609'}},413],[{},400],[{raw:Buffer.from([255,216,255])},400]]){
    assert.equal((await post(state,null,{headers,raw,...options})).status,status)
  }
  assert.equal((await post(state,{action:'uploadImage',input:{bytes:[1]}})).status,400)
  const png=Buffer.from('89504e470d0a1a0a000000006163544c00000000','hex')
  const webp=Buffer.from('RIFF0000WEBPANIM0000')
  for(const raw of [png,webp])assert.match((await post(state,null,{headers,raw})).body.error.message,/动态图片/)
})

test('manifest limits cover count, aggregate bytes, dimensions, attribution and foreign cover IDs',()=>{
  const items=Array.from({length:8},()=>({kind:'image',id:randomUUID(),source:'user',caption:'',format:'png',
    width:4000,height:4000,sha256:'f'.repeat(64),size:imageLimit/2}))
  const validate=(list,coverId)=>validateVisuals({storage:{mode:'managed'},visuals:{items:list,coverId}})
  validate(items,items[0].id)
  assert.throws(()=>validate(items,randomUUID()),/封面/)
  assert.throws(()=>validate([...items,{...items[0],id:randomUUID(),size:1}]),/8 张/)
  assert.throws(()=>validate([{...items[0],size:imageLimit},...items.slice(1)]),/32 MiB/)
  for(const change of [{width:4001},{size:imageLimit+1},{source:'agent'},{caption:'x'.repeat(201)},{path:'file.png'}]){
    assert.throws(()=>validate([{...items[0],...change}]))
  }
})

const media={skip:!await imagesEnabled()&&'optional sharp unavailable'}
async function sample(format='png'){
  const {default:sharp}=await import('sharp')
  return sharp({create:{width:12,height:7,channels:3,background:'red'}}).withMetadata({orientation:6}).toFormat(format).toBuffer()
}
test('managed photos: orientation, metadata stripping, bound preview, cover, privacy, updates and removal',media,async t=>{
  const {agent,user,root,state,upload,catalog}=await setup(t)
  assert.ok(catalog.imagesEnabled)
  const a=await upload(await sample('jpeg')), b=await upload(await sample('webp'))
  assert.deepEqual([a.width,a.height],[7,12])
  const visuals={items:[{uploadId:a.id,caption:'私有图注'},{uploadId:b.id}],coverId:b.id}
  const {token}=await user('plan',{...create,visuals})
  await assert.rejects(user('plan',{...create,visuals}),/临时图片/)
  const image=input=>post(state,{action:'image',input})
  assert.equal((await image({token,imageId:b.id,thumbnail:true})).headers['content-type'],'image/webp')
  const {id,rel,indexed}=await user('commit',{token})
  assert.ok(indexed)
  assert.deepEqual(await readdir(join(root,'.system/image-uploads')),[])
  const res=await image({id,imageId:a.id})
  assert.equal(res.headers['content-type'],'image/jpeg')
  const {default:sharp}=await import('sharp')
  assert.equal((await sharp(res.raw).metadata()).exif,undefined)
  const list=(await user('search')).items[0]
  assert.deepEqual(list.cover,{id:b.id,count:2,kind:'image'})
  assert.ok(!list.meta.visuals)
  const row=await agent('read',{id})
  assert.doesNotMatch(JSON.stringify([row,await agent('search')]),/私有图注|sha256|visuals/)
  const update=await agent('plan',{op:'update',id,version:row.version,diagram})
  assert.doesNotMatch(JSON.stringify(update),/私有图注|sha256/)
  await user('commit',approval(update))
  const withDiagram=(await user('read',{id})).meta.visuals
  assert.equal(withDiagram.coverId,b.id)
  assert.deepEqual((await user('search')).items[0].cover,{id:b.id,count:3,kind:'image'})
  const c=await upload(await sample())
  const duplicate=await user('plan',{...create,relatedAssets:[id],visuals:{items:[{uploadId:c.id}]}})
  const decision=approval(duplicate,{updateId:id})
  const preview=await user('preview',decision)
  assert.deepEqual(preview.after.visuals,withDiagram)
  assert.match(preview.warnings.join(' '),/不导入新图片/)
  await user('commit',decision)
  assert.deepEqual(await readdir(join(root,'.system/image-uploads')),[])
  for(const op of ['archive','restore']){
    const {version}=await user('read',{id})
    await user('commit',await user('plan',{op,id,version}))
    assert.deepEqual((await user('read',{id})).meta.visuals,withDiagram)
    assert.equal((await image({id,imageId:b.id})).status,200)
  }
  const edit=async items=>{
    const {version}=await user('read',{id})
    const p=await user('plan',{op:'update',id,version,visuals:{items}})
    await user('commit',{token:p.token})
  }
  await edit([{id:b.id,caption:'首图'},{id:a.id}])
  assert.equal((await user('read',{id})).meta.visuals.items[0].caption,'首图')
  await edit([])
  assert.deepEqual(await readdir(join(root,rel,'images')),[])
  assert.ok(!(await user('read',{id})).meta.visuals)
  assert.notEqual((await image({id,imageId:a.id})).status,200)
})

test('staged photo cannot be swapped with changed bytes or a symlink; rejection cleans it',media,async t=>{
  const {user,upload,root}=await setup(t)
  const a=await upload(await sample()), dir=join(root,'.system/image-uploads'),file=join(dir,a.id)
  const {token}=await user('plan',{...create,visuals:{items:[{uploadId:a.id}]}})
  await writeFile(file,'broken')
  await assert.rejects(user('commit',{token}),/图片/)
  await unlink(file);await symlink(join(root,'.system/catalog.json'),file)
  await assert.rejects(user('preview',{token}))
  await user('reject',{token})
  assert.deepEqual(await readdir(dir),[])
  assert.equal((await user('search')).total,0)
})

test('only unbound drafts can be discarded; rule changes and expiry revoke staged access across restarts',media,async t=>{
  const {user,root,upload,config}=await setup(t)
  const bytes=await sample(),dir=join(root,'.system/image-uploads')
  const a=await upload(bytes)
  await user('discardImage',{uploadId:a.id})
  assert.deepEqual(await readdir(dir),[])
  const stage=async()=>{
    const {id}=await upload(bytes)
    const {token}=await user('plan',{...create,visuals:{items:[{uploadId:id}]}})
    await user('discardImage',{uploadId:id})
    await user('preview',{token})
    return {token,imageId:id}
  }
  const first=await stage()
  await config({global:{visualMode:'off'}})
  await assert.rejects(user('commit',first),/过期/)
  assert.deepEqual(await readdir(dir),[])
  const second=await stage()
  const restart=createService({root});t.after(()=>restart.close())
  assert.ok((await restart('image',second,'user')).bytes.length)
  t.mock.method(Date,'now',()=>new Date().getTime()+86400001)
  await assert.rejects(restart('image',second,'user'),/不可用/)
  await assert.rejects(restart('commit',second,'user'),/过期/)
  assert.deepEqual(await readdir(dir),[])
})

test('thumbnails recheck originals, reject other assets and never block reading text',media,async t=>{
  const {user,root,state,upload}=await setup(t)
  const a=await upload(await sample())
  const save=async input=>user('commit',await user('plan',input))
  const {id,rel}=await save({...create,visuals:{items:[{uploadId:a.id}]}})
  const other=await save({...create,patch:{name:'其他资产'}})
  const image=extra=>post(state,{action:'image',input:{id,imageId:a.id,thumbnail:true,...extra}})
  assert.equal((await image()).status,200)
  assert.equal((await image({id:other.id})).status,400)
  assert.equal((await image({path:'content/file'})).status,400)
  const file=join(root,rel,'images',a.id+'.png')
  await writeFile(file,Buffer.alloc(a.size))
  assert.equal((await image()).status,400)
  await unlink(file)
  assert.equal((await image()).status,400)
  assert.equal((await user('read',{id})).meta.name,create.patch.name)
})

test('a failed pre-commit hook keeps the old manifest and photo; retry publishes only the new photo',media,async t=>{
  const {user,root,upload}=await setup(t)
  const a=await upload(await sample()),b=await upload(await sample('jpeg'))
  const {id,rel}=await user('commit',await user('plan',{...create,visuals:{items:[{uploadId:a.id}]}}))
  const {version}=await user('read',{id})
  const p=await user('plan',{op:'update',id,version,visuals:{items:[{uploadId:b.id}]}})
  const dir=join(root,rel,'images')
  await assert.rejects(publish(root,{rel,meta:p.after,version},async()=>{throw Error('simulated interrupt')}),/simulated interrupt/)
  assert.equal((await load(root,rel)).version,version)
  assert.deepEqual(await readdir(dir),[a.id+'.png'])
  await user('commit',{token:p.token})
  assert.deepEqual(await readdir(dir),[b.id+'.jpeg'])
})

test('damaged files are not deleted and cannot block subsequent photo changes',media,async t=>{
  const {user,root,upload}=await setup(t)
  const a=await upload(await sample()),b=await upload(await sample('jpeg'))
  const {id,rel}=await user('commit',await user('plan',{...create,visuals:{items:[{uploadId:a.id}]}}))
  const file=join(root,rel,'images',a.id+'.png')
  await writeFile(file,'external change')
  for(const items of [[],[{uploadId:b.id}]]){
    const {version}=await user('read',{id})
    const p=await user('plan',{op:'update',id,version,visuals:{items}})
    await user('commit',{token:p.token})
  }
  assert.equal(await readFile(file,'utf8'),'external change')
  assert.equal((await user('search')).items[0].cover.id,b.id)
})

test('an obsolete image edit loses access to its preview and cannot overwrite a newer version',media,async t=>{
  const {user,state,upload}=await setup(t)
  const a=await upload(await sample())
  const {id}=await user('commit',await user('plan',create))
  const {version}=await user('read',{id}),base={op:'update',id,version}
  const {token}=await user('plan',{...base,visuals:{items:[{uploadId:a.id}]}})
  const image=()=>post(state,{action:'image',input:{token,imageId:a.id,thumbnail:true}})
  assert.equal((await image()).status,200)
  await user('commit',await user('plan',{...base,patch:{notes:'新版'}}))
  assert.equal((await image()).status,400)
  for(const action of ['preview','commit'])await assert.rejects(user(action,{token}),/修改/)
  await user('reject',{token})
  assert.equal((await user('read',{id})).meta.notes,'新版')
})
