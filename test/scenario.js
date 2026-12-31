// Interactive, synthetic-only evaluation of the plugin's registered skill and tools.
// Run `node test/scenario.js`; one JSON array of [tool, input] pairs per line.
import {createInterface} from 'node:readline'
import {fixture,agentScope,post} from './host-fixture.js'
import {builtinIds} from '../rules.js'
import assert from 'node:assert/strict'
const {state,cleanup}=await fixture({after(){}},undefined,builtinIds)
const scope=agentScope(state);await scope.open()
const owner=async (action,input={})=>{
  const {body}=await post(state,{action,input});assert.ok(body.ok,body.error?.message);return body.result
}
const call=(name,input)=>scope.tool(name).execute(input)
try {
  await owner('catalog')
  console.log(state.skills.get('asset-manager').content)
  console.log(await call('asset_catalog',{}).then(JSON.stringify))
  console.log(await call('asset_tags',{}).then(JSON.stringify))
  let first,latest
  for await(const line of createInterface({input:process.stdin})) {
    if(line==='exit')break
    try {
      for(const [name,input] of JSON.parse(line)) {
        if(name==='asset_plan'&&input.dedupToken==='$last')input.dedupToken=latest
        const result=await call(name,input)
        if(name==='asset_search')latest=result.dedupToken
        console.log(name,JSON.stringify(result))
        // Only the first proposal enters this disposable test root for a later recall task.
        if(name==='asset_plan'&&!first){
          const {token}=result
          first=await owner('commit',{token})
          assert.deepEqual(await call('asset_receipt',{token}),first)
          console.log('fixture:confirmed',first.id)
        }
      }
    } catch(e){console.error(e.message)}
  }
} finally {await cleanup()}
