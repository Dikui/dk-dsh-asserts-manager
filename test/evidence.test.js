import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtempDisposable,writeFile,readFile,readdir} from 'node:fs/promises'
import {zipSync,strToU8} from 'fflate'
import {inspectEvidence} from '../evidence.js'

async function archive(t,entries){
  const tmp=await mkdtempDisposable(join(tmpdir(),'log-package-'))
  t.after(()=>tmp.remove())
  const file=join(tmp.path,'test.zip')
  await writeFile(file,zipSync(Object.fromEntries(entries.map(name=>[name,strToU8('synthetic private content')]))))
  return {file,dir:tmp.path}
}
test('ZIP directory scan counts exported descendants without claiming verified or extracting text',async t=>{
  const {file,dir}=await archive(t,['session.v4.jsonl','subagents/a/session.jsonl','attachments/one.png'])
  const info=await inspectEvidence(file)
  assert.equal(info.logs,2);assert.equal(info.completeness,'pending')
  assert.deepEqual((await readdir(dir)).sort(),['manifest.json','test.zip'])
  assert.doesNotMatch(await readFile(join(dir,'manifest.json'),'utf8'),/private content/)
})
test('a descendant alone does not stand for a full work log',async t=>{
  const {file}=await archive(t,['subagents/a/session.jsonl']);await assert.rejects(inspectEvidence(file),/主会话/)
})
test('a directory escape marker prevents ingest even though the importer never extracts',async t=>{
  const {file}=await archive(t,['session.jsonl','../conflict']);await assert.rejects(inspectEvidence(file),/目录异常/)
})
