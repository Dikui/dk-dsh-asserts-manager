import {readFile, writeFile, stat} from 'node:fs/promises'
import {dirname, join, basename} from 'node:path'
import {createHash} from 'node:crypto'
import {unzipSync} from 'fflate'

// Inspect the central directory only. Never inflate, execute, or extract log data.
export async function inspectEvidence(file) {
  if ((await stat(file)).size > 128 * 1024 ** 2) throw Error('日志包超过 128 MiB')
  const bytes = await readFile(file)
  const entries = new Set()
  let missing = false, logs = 0, root = false
  unzipSync(bytes, {filter({name}) {
    if (entries.size >= 20000 || name.length > 1024 || entries.has(name) ||
        /(^[a-z]:|^\/|\\|\0|(?:^|\/)\.\.(?:\/|$))/i.test(name)) throw Error('日志包目录异常')
    entries.add(name)
    if (name === 'attachments-missing.txt') missing = true
    if (/^(subagents\/[^/]+\/)?session(?:\.v\d+)?\.jsonl$/.test(name)) {
      logs++
      if (!name.includes('/')) root = true
    }
    return false
  }})
  if (!root) throw Error('未发现 DSH 主会话日志')
  const info = {manifest:'evidence/manifest.json', sensitivity:'restricted',
    completeness:missing ? 'partial' : 'pending', logs, missing,
    sha256:createHash('sha256').update(bytes).digest('hex')}
  await writeFile(join(dirname(file),'manifest.json'), JSON.stringify({...info, archive:basename(file),
    scope:'ZIP directory only; session contents and attachment completeness not verified.'}, null, 2)+'\n',
    {flag:'wx',mode:0o600})
  return info
}
