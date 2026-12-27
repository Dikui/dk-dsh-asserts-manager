import {randomUUID} from 'node:crypto'

export const visualModes = ['off', 'manual', 'smart']
export const imageLimit = 8 * 1024 ** 2
export const pixelLimit = 16_000_000
export const validId = id => typeof id === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)
export const photos = meta => meta?.visuals?.items.filter(x => x.kind === 'image') ?? []
export const diagramOf = meta => meta?.visuals?.items.find(x => x.kind === 'steps')
export function coverOf(meta) {
  return meta.visuals?.items.find(x => x.id === meta.visuals.coverId) ?? photos(meta)[0] ?? diagramOf(meta)
}
export function visualPolicy(mode = 'off') {
  return {mode, kinds: mode === 'off' ? [] : ['steps'], maxDiagrams: mode === 'off' ? 0 : 1,
    minSteps: 3, maxSteps: 6, maxTitle: 40, maxStep: 24}
}

function check(ok, message = '配图格式无效') { if (!ok) throw Error(message) }
function keys(value, allowed) {
  check(value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).every(k => allowed.includes(k)), '配图含未知字段或格式无效')
}
function label(value, limit) {
  check(typeof value === 'string' && value.trim() && [...value].length <= limit &&
    !/[<>`\p{Cc}\p{Cf}]|(?:https?|data|file|javascript|blob|mailto|ftp):|\/\/|www\.|\[[^\]]*\]\(|base64|^[a-z0-9+/]{24,}={0,2}$/iu.test(value.normalize('NFKC')),
  `步骤图只接受非空纯文本（最多 ${limit} 字），请移除链接、标记或编码数据`)
  return value.trim()
}
function steps({kind, title, steps}) {
  check(kind === 'steps' && Array.isArray(steps) && steps.length >= 3 && steps.length <= 6, '步骤图须包含 3–6 步')
  return {kind, title: label(title, 40), steps: Array.from(steps, s => label(s, 24))}
}
export function addDiagram(meta, input) {
  keys(input, ['kind','title','steps'])
  const previous = diagramOf(meta)
  const item = {...steps(input), id: previous?.id ?? randomUUID(), source: 'agent', template: 1}
  const items = meta.visuals?.items ?? []
  meta.visuals = {...meta.visuals, items: previous ? items.map(x => x === previous ? item : x) : [...items, item]}
}
export function validateVisuals(meta) {
  if (!Object.hasOwn(meta, 'visuals')) return
  const v = meta.visuals
  keys(v, ['items', 'coverId'])
  check(Array.isArray(v.items) && v.items.length > 0 && v.items.length <= 9)
  const ids = new Set()
  let count = 0, total = 0, diagrams = 0
  for (const item of v.items) {
    check(validId(item?.id) && !ids.has(item.id), '配图 ID 无效或重复')
    ids.add(item.id)
    if (item.kind === 'steps') {
      keys(item, ['kind','title','steps','id','source','template'])
      check(++diagrams === 1 && item.source === 'agent' && item.template === 1)
      steps(item)
    } else {
      keys(item, ['kind','id','source','caption','format','width','height','sha256','size'])
      check(meta.storage.mode === 'managed' && item.kind === 'image' && item.source === 'user')
      check(typeof item.caption === 'string' && item.caption.length <= 200 && !/[\p{Cc}]/u.test(item.caption), '图注最多 200 字且不能含控制字符')
      check(['png','jpeg','webp'].includes(item.format) && typeof item.sha256 === 'string' && /^[a-f0-9]{64}$/.test(item.sha256))
      check([item.width,item.height,item.size].every(n => Number.isSafeInteger(n) && n > 0) && item.width * item.height <= pixelLimit && item.size <= imageLimit)
      total += item.size
      check(++count <= 8 && total <= 4 * imageLimit, '每项最多 8 张图片，共 32 MiB')
    }
  }
  check(v.coverId === undefined || ids.has(v.coverId), '封面必须属于该资产')
}

// Owner edits reference only existing IDs or short-lived uploads, never file paths or trusted attributes.
export async function editVisuals(meta, edit, resolveUpload) {
  keys(edit, ['items','coverId'])
  check(Array.isArray(edit.items) && edit.items.length <= 9)
  const items = [], uploads = []
  for (const ref of edit.items) {
    keys(ref, ['id','uploadId','caption'])
    check(validId(ref.id ?? ref.uploadId) && (ref.id === undefined) !== (ref.uploadId === undefined))
    let item
    if (ref.uploadId) {
      check(meta.storage.mode === 'managed', '引用资产不可上传图片')
      item = await resolveUpload(ref.uploadId)
      uploads.push(item.id)
    } else item = meta.visuals?.items.find(x => x.id === ref.id)
    check(item, '配图不属于该资产')
    if (ref.caption !== undefined) {
      check(item.kind === 'image', '步骤图不支持图注')
      item = {...item, caption: ref.caption}
    }
    items.push(item)
  }
  if (items.length) meta.visuals = {items, ...(edit.coverId !== undefined ? {coverId:edit.coverId} : {})}
  else { check(edit.coverId === undefined); delete meta.visuals }
  validateVisuals(meta)
  return uploads
}
