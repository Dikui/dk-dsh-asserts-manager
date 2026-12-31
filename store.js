import {createHash, randomUUID} from 'node:crypto'
import {constants as fsConstants} from 'node:fs'
import {lstat, link, mkdir, mkdtemp, open, readdir, realpath, rename, rm, unlink} from 'node:fs/promises'
import {dirname, isAbsolute, join, relative, sep} from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import {parseDocument, stringify as yamlStringify} from 'yaml'
import {inspectEvidence} from './evidence.js'
import {createModes} from './rules.js'
import {validateVisuals, validId, photos, imageLimit} from './visuals.js'

// Hard limits are intentionally small enough to bound memory use on every read.
export const MAX_ENTRY_BYTES = 4 * 1024 * 1024
export const MAX_META_BYTES = 4 * 1024 * 1024
export const MAX_CONFIG_BYTES = 1024 * 1024
export const MAX_EVIDENCE_BYTES = 128 * 1024 * 1024

const O_NOFOLLOW = fsConstants.O_NOFOLLOW ?? 0
const O_NONBLOCK = fsConstants.O_NONBLOCK ?? 0
const READ_FLAGS = fsConstants.O_RDONLY | O_NOFOLLOW | O_NONBLOCK
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const DIGEST = /^[0-9a-f]{64}$/
const ATTACHMENT_DIGEST = /^[0-9a-f]{64}$/i
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/
const CONTROL = /[\x00-\x1f\x7f]/
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
const MAX_DEPTH = 40
const MAX_COLLECTION = 10000
const REQUIRED_VALUES = new Set(['tags', 'summary', 'status', 'source', 'notes'])
const PERMISSIONS = ['search', 'read', 'plan']
const KNOWN_META = new Set([
  'schema_version', 'id', 'library', 'name', 'lifecycle', 'tags', 'summary',
  'status', 'source', 'notes', 'storage', 'entry', 'relations', 'custom',
  'evidence', 'visuals', 'created_at', 'updated_at',
])
const locks = new Map()

/** Stable error surface for service/caller translation. */
export class StoreError extends Error {
  constructor(code, message, options) {
    super(message, options)
    this.name = 'StoreError'
    this.code = code
  }
}

function fail(code, message, options) {
  throw new StoreError(code, message, options)
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key)
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

// Clone only strict JSON-like data. This rejects functions, undefined, bigint,
// cycles, aliases to dangerous prototype keys, non-finite numbers, and deep or
// oversized structures before any YAML serialization or filesystem write.
function cloneData(value, label = 'value', depth = 0, ancestors = new WeakSet()) {
  if (depth > MAX_DEPTH) fail('STORE_VALIDATION', `${label} 嵌套过深`)
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) fail('STORE_VALIDATION', `${label} 含非有限数值`)
    return value
  }
  if (typeof value !== 'object') fail('STORE_VALIDATION', `${label} 含不支持的数据类型`)
  if (ancestors.has(value)) fail('STORE_VALIDATION', `${label} 含循环引用`)
  ancestors.add(value)
  try {
    if (Array.isArray(value)) {
      if (value.length > MAX_COLLECTION) fail('STORE_VALIDATION', `${label} 列表过长`)
      const out = new Array(value.length)
      for (let i = 0; i < value.length; i++) {
        if (!hasOwn(value, i)) fail('STORE_VALIDATION', `${label} 列表不能有空位`)
        out[i] = cloneData(value[i], `${label}[${i}]`, depth + 1, ancestors)
      }
      return out
    }
    if (!isPlainObject(value)) fail('STORE_VALIDATION', `${label} 必须是普通对象`)
    const descriptors = Object.getOwnPropertyDescriptors(value)
    const keys = Reflect.ownKeys(descriptors)
    if (keys.length > MAX_COLLECTION) fail('STORE_VALIDATION', `${label} 字段过多`)
    const out = {}
    for (const key of keys) {
      if (typeof key !== 'string' || FORBIDDEN_KEYS.has(key) || !descriptors[key].enumerable) {
        fail('STORE_VALIDATION', `${label} 含非法字段`)
      }
      out[key] = cloneData(value[key], `${label}.${key}`, depth + 1, ancestors)
    }
    return out
  } finally {
    ancestors.delete(value)
  }
}

function validateSlug(value, label, max = 80) {
  if (typeof value !== 'string' || value.length > max || !SLUG.test(value)) {
    fail('STORE_VALIDATION', `${label} 必须是小写字母、数字、短横线组成的标识`)
  }
  return value
}

function parseRel(rel) {
  if (typeof rel !== 'string' || !rel || Buffer.byteLength(rel) > 1024 ||
      rel.includes('\\') || CONTROL.test(rel)) {
    fail('STORE_VALIDATION', '资产相对目录无效')
  }
  const segments = rel.split('/')
  if (segments.length < 2 || segments.length > 16) {
    fail('STORE_VALIDATION', '资产相对目录必须包含库目录和资产目录')
  }
  for (const segment of segments) validateSlug(segment, '资产目录')
  return segments
}

function splitRelative(value, label, {rejectColon = false} = {}) {
  if (typeof value !== 'string' || !value || Buffer.byteLength(value) > 1024 ||
      value.includes('\\') || CONTROL.test(value) || (rejectColon && value.includes(':'))) {
    fail('STORE_VALIDATION', `${label} 必须是安全的相对 POSIX 路径`)
  }
  const segments = value.split('/')
  for (const segment of segments) {
    if (!segment || segment === '.' || segment === '..' || Buffer.byteLength(segment) > 255) {
      fail('STORE_VALIDATION', `${label} 含非法路径片段`)
    }
  }
  return segments
}

function validateEntry(entry, mode) {
  const segments = splitRelative(entry, 'entry')
  if (mode === 'managed' && (segments.length < 2 || segments[0] !== 'content')) {
    fail('STORE_VALIDATION', '托管资产 entry 只能指向 content/ 下的显式文件')
  }
  return segments
}

function validateTime(value, label) {
  if (typeof value !== 'string' || !ISO_TIME.test(value) || Number.isNaN(Date.parse(value))) {
    fail('STORE_VALIDATION', `${label} 必须是带时区的 ISO-8601 时间`)
  }
}

function validateText(value, max, label, {trimmed = false} = {}) {
  if (typeof value !== 'string' || value.length > max || value.includes('\0')) {
    fail('STORE_VALIDATION', `${label} 必须是不超过 ${max} 字符的文本`)
  }
  if (trimmed && value !== value.trim()) fail('STORE_VALIDATION', `${label} 不能有首尾空白`)
}

/**
 * Validate and clone asset metadata. `rel` is checked against meta.library.
 * Unknown JSON-compatible top-level fields are allowed and returned intact.
 */
function normalizeMeta(value, rel, relSegments) {
  const meta = cloneData(value, 'meta')
  if (!isPlainObject(meta)) fail('STORE_VALIDATION', '资产元数据必须是映射')
  if (meta.schema_version !== 1) fail('STORE_VALIDATION', '资产 schema_version 必须为 1')
  if (typeof meta.id !== 'string' || !UUID.test(meta.id)) {
    fail('STORE_VALIDATION', '资产 id 必须是小写 UUID')
  }
  validateSlug(meta.library, '资产 library')
  if (meta.library !== relSegments[0]) {
    fail('STORE_VALIDATION', '资产 library 与目录所属库不一致')
  }
  if (typeof meta.name !== 'string' || meta.name.length > 240 || !meta.name.trim() || meta.name.includes('\0')) {
    fail('STORE_VALIDATION', '资产 name 无效')
  }
  if (!['inbox', 'active', 'archived'].includes(meta.lifecycle)) {
    fail('STORE_VALIDATION', '资产 lifecycle 无效')
  }
  if (!Array.isArray(meta.tags) || meta.tags.length > 64) {
    fail('STORE_VALIDATION', '资产 tags 必须是最多 64 项的列表')
  }
  const tags = new Set()
  for (const tag of meta.tags) {
    if (typeof tag !== 'string' || !tag || tag.length > 80 || tag.includes('\0') || tag !== tag.trim()) {
      fail('STORE_VALIDATION', '资产 tag 无效')
    }
    if (tags.has(tag)) fail('STORE_VALIDATION', '资产 tag 不能重复')
    tags.add(tag)
  }
  for (const key of ['summary', 'status', 'source']) {
    if (hasOwn(meta, key)) validateText(meta[key], 2000, `资产 ${key}`)
  }
  if (hasOwn(meta, 'notes')) validateText(meta.notes, 16000, '资产 notes')
  if (!isPlainObject(meta.storage)) fail('STORE_VALIDATION', '资产 storage 必须是对象')
  const storage = meta.storage
  const storageKeys = Object.keys(storage).sort()
  let mode = storage.mode
  if (mode === 'managed') {
    if (storageKeys.length !== 1 || storageKeys[0] !== 'mode') {
      fail('STORE_VALIDATION', '托管 storage 只能含 mode')
    }
  } else if (mode === 'reference') {
    if (storageKeys.length !== 3 || storageKeys[0] !== 'mode' ||
        storageKeys[1] !== 'path' || storageKeys[2] !== 'root') {
      fail('STORE_VALIDATION', '引用 storage 必须且只能含 mode、root、path')
    }
    validateSlug(storage.root, '引用 storage.root')
    splitRelative(storage.path, '引用 storage.path', {rejectColon: true})
  } else {
    fail('STORE_VALIDATION', '资产 storage.mode 无效')
  }
  if (hasOwn(meta, 'entry')) validateEntry(meta.entry, mode)
  try { validateVisuals(meta) } catch (e) { fail('STORE_VALIDATION', e.message) }
  if (hasOwn(meta, 'evidence') && !isPlainObject(meta.evidence)) {
    fail('STORE_VALIDATION', '资产 evidence 必须是对象')
  }
  validateTime(meta.created_at, '资产 created_at')
  validateTime(meta.updated_at, '资产 updated_at')
  return meta
}

function parseAssetYaml(bytes, rel, relSegments) {
  let text
  try {
    text = new TextDecoder('utf-8', {fatal: true}).decode(bytes)
  } catch (error) {
    fail('STORE_VALIDATION', 'asset.yaml 不是有效 UTF-8', {cause: error})
  }
  let doc
  try {
    doc = parseDocument(text, {schema: 'core', uniqueKeys: true, maxAliasCount: 50})
  } catch (error) {
    fail('STORE_VALIDATION', `asset.yaml 解析失败: ${error.message}`, {cause: error})
  }
  if (doc.errors.length) {
    fail('STORE_VALIDATION', `asset.yaml 无效: ${doc.errors[0].message}`)
  }
  let raw
  try {
    raw = doc.toJS({maxAliasCount: 50})
  } catch (error) {
    fail('STORE_VALIDATION', `asset.yaml 解析失败: ${error.message}`, {cause: error})
  }
  return normalizeMeta(raw, rel, relSegments)
}

function serializeMeta(meta) {
  let text = yamlStringify(meta, {lineWidth: 0, indent: 2})
  if (!text.endsWith('\n')) text += '\n'
  return Buffer.from(text, 'utf8')
}

function validateConfig(value) {
  const config = cloneData(value, 'config')
  if (!isPlainObject(config)) fail('STORE_VALIDATION', '配置必须是对象')
  const topKeys = Object.keys(config).sort()
  if (topKeys.length !== 3 || topKeys[0] !== 'global' || topKeys[1] !== 'libraries' ||
      topKeys[2] !== 'schema_version') {
    fail('STORE_VALIDATION', '配置必须且只能含 schema_version、libraries、global')
  }
  if (config.schema_version !== 1) fail('STORE_VALIDATION', '配置 schema_version 必须为 1')
  if (!Array.isArray(config.libraries) || config.libraries.length > 512) {
    fail('STORE_VALIDATION', '配置 libraries 必须是列表')
  }
  const ids = new Set()
  const checkRule = (rule, library) => {
    if (!isPlainObject(rule)) fail('STORE_VALIDATION', '规范必须是对象')
    const keys = ['instructions', 'required', ...(library ? ['id', 'name'] : [])].sort()
    const optional = ['permissions','level','dimensions','seeds','tagPolicy','dedup',...(library?['examples']:['allowAgentDirectInbox','agentCreateMode'])]
    const own = Object.keys(rule).filter(k=>!optional.includes(k)).sort()
    if (hasOwn(rule,'level') && !['none','discover','search','read','propose'].includes(rule.level)) fail('STORE_VALIDATION','权限档位无效')
    if (keys.length !== own.length || keys.some((key, i) => key !== own[i])) {
      fail('STORE_VALIDATION', library ? '库规范字段不完整' : '全局规范字段不完整')
    }
    if (!library && hasOwn(rule,'allowAgentDirectInbox') && typeof rule.allowAgentDirectInbox !== 'boolean') {
      fail('STORE_VALIDATION','收集箱直写策略无效')
    }
    if (!library && hasOwn(rule,'agentCreateMode') && !createModes.includes(rule.agentCreateMode)) {
      fail('STORE_VALIDATION','Agent 新建资产写入策略无效')
    }
    if (library && hasOwn(rule,'tagPolicy')) {
      if (!isPlainObject(rule.tagPolicy) || (hasOwn(rule.tagPolicy,'allowCandidateTags') && rule.tagPolicy.allowCandidateTags !== undefined && typeof rule.tagPolicy.allowCandidateTags !== 'boolean')) {
        fail('STORE_VALIDATION','库标签策略无效')
      }
    }
    if (library && hasOwn(rule,'dedup')) {
      if (!isPlainObject(rule.dedup) || (hasOwn(rule.dedup,'enabled') && rule.dedup.enabled !== undefined && typeof rule.dedup.enabled !== 'boolean')) {
        fail('STORE_VALIDATION','库查重策略无效')
      }
    }
    validateText(rule.instructions, 4096, 'instructions')
    if (!Array.isArray(rule.required) || rule.required.length > REQUIRED_VALUES.size ||
        new Set(rule.required).size !== rule.required.length ||
        rule.required.some(key => !REQUIRED_VALUES.has(key))) {
      fail('STORE_VALIDATION', 'required 必须是允许字段的不重复子集')
    }
    if (hasOwn(rule,'permissions') && (!isPlainObject(rule.permissions) || Object.keys(rule.permissions).length !== PERMISSIONS.length ||
        PERMISSIONS.some(key => !hasOwn(rule.permissions, key) || typeof rule.permissions[key] !== 'boolean'))) {
      fail('STORE_VALIDATION', 'permissions 必须明确包含 search/read/plan 布尔值')
    }
    if (library) {
      validateSlug(rule.id, '库 id')
      if (ids.has(rule.id)) fail('STORE_VALIDATION', '库 id 不能重复')
      ids.add(rule.id)
      if (typeof rule.name !== 'string' || rule.name.length > 100 || !rule.name.trim() || rule.name.includes('\0')) {
        fail('STORE_VALIDATION', '库 name 无效')
      }
    }
  }
  config.libraries.forEach(rule => checkRule(rule, true))
  checkRule(config.global, false)
  return config
}

function mapFs(error, context) {
  if (error instanceof StoreError) return error
  if (error?.code === 'ENOENT') return new StoreError('STORE_NOT_FOUND', `文件或目录不存在: ${context}`, {cause: error})
  if (error?.code === 'ELOOP') return new StoreError('STORE_UNSAFE', `拒绝跟随链接: ${context}`, {cause: error})
  return new StoreError('STORE_IO', `${context}: ${error?.message ?? '文件系统错误'}`, {cause: error})
}

async function optionalLstat(path) {
  try {
    return await lstat(path)
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw mapFs(error, path)
  }
}

async function safeRoot(root) {
  if (typeof root !== 'string' || !isAbsolute(root) || root.includes('\0') || CONTROL.test(root)) {
    fail('STORE_VALIDATION', '资产根必须是绝对本地路径')
  }
  let stat
  try {
    stat = await lstat(root)
  } catch (error) {
    if (error?.code === 'ENOENT') fail('STORE_NOT_FOUND', '资产根不存在', {cause: error})
    throw mapFs(error, '资产根')
  }
  if (stat.isSymbolicLink() || !stat.isDirectory()) {
    fail('STORE_UNSAFE', '资产根必须是真实目录，不能是链接或文件')
  }
  try {
    return await realpath(root)
  } catch (error) {
    throw mapFs(error, '资产根')
  }
}

async function childDirectory(base, segment, {create = false, canonical = false} = {}) {
  const next = join(base, segment)
  let stat = await optionalLstat(next)
  if (!stat) {
    if (!create) fail('STORE_NOT_FOUND', `目录不存在: ${segment}`)
    try {
      await mkdir(next, {mode: 0o700})
    } catch (error) {
      if (error?.code !== 'EEXIST') throw mapFs(error, segment)
    }
    stat = await optionalLstat(next)
  }
  if (!stat || stat.isSymbolicLink() || !stat.isDirectory()) {
    fail('STORE_UNSAFE', `路径不是安全目录: ${segment}`)
  }
  if (canonical) {
    let actual
    try {
      actual = await realpath(next)
    } catch (error) {
      throw mapFs(error, segment)
    }
    if (actual !== next) fail('STORE_UNSAFE', `目录经过链接或未规范化: ${segment}`)
  }
  return next
}

async function resolveDirectories(base, segments, {create = false, canonical = false} = {}) {
  let current = base
  for (const segment of segments) {
    current = await childDirectory(current, segment, {create, canonical})
  }
  return current
}

// No new asset may be placed inside an existing asset package. The check uses
// lstat only: even a malformed manifest or a dangling link named asset.yaml
// marks the directory as a package boundary.
async function assertOutsideAssetPackages(rootDir, segments) {
  let current = rootDir
  for (const segment of segments) {
    const next = join(current, segment)
    const stat = await optionalLstat(next)
    if (!stat) return
    if (stat.isSymbolicLink() || !stat.isDirectory()) {
      fail('STORE_UNSAFE', `路径不是安全目录: ${segment}`)
    }
    let actual
    try {
      actual = await realpath(next)
    } catch (error) {
      throw mapFs(error, segment)
    }
    if (actual !== next) fail('STORE_UNSAFE', `目录经过链接或未规范化: ${segment}`)
    current = next
    if (await optionalLstat(join(current, 'asset.yaml'))) {
      fail('STORE_VALIDATION', '不允许在资产包内部继续发布')
    }
  }
}

async function ensureSystemDirs(rootDir) {
  const system = await childDirectory(rootDir, '.system', {create: true, canonical: true})
  const tmp = await childDirectory(system, 'tmp', {create: true, canonical: true})
  return {system, tmp}
}

/**
 * Read a regular, single-link, non-symlink file with a hard byte ceiling.
 * The open file descriptor is checked again against lstat to narrow races.
 */
async function readRegularBytes(file, maxBytes, {label, baseDir, hash} = {}) {
  let before
  try {
    before = await lstat(file, {bigint: true})
  } catch (error) {
    throw mapFs(error, label ?? file)
  }
  if (before.isSymbolicLink() || !before.isFile()) {
    fail('STORE_UNSAFE', `${label ?? '文件'} 必须是普通文件，不能是链接`)
  }
  if (before.nlink !== 1n) fail('STORE_UNSAFE', `${label ?? '文件'} 不能是硬链接`)
  if (before.size > BigInt(maxBytes)) fail('STORE_TOO_LARGE', `${label ?? '文件'} 超过读取上限`)
  let handle
  try {
    handle = await open(file, READ_FLAGS)
  } catch (error) {
    throw mapFs(error, label ?? file)
  }
  try {
    const first = await handle.stat({bigint: true})
    if (!first.isFile() || first.nlink !== 1n) {
      fail('STORE_UNSAFE', `${label ?? '文件'} 必须是单链接普通文件`)
    }
    if (first.dev !== before.dev || first.ino !== before.ino || first.size !== before.size) {
      fail('STORE_CONFLICT', `${label ?? '文件'} 在打开时发生变化`)
    }
    if (baseDir) {
      let actual
      try {
        actual = await realpath(file)
      } catch (error) {
        throw mapFs(error, label ?? file)
      }
      const rel = relative(baseDir, actual)
      if (!rel || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
        fail('STORE_UNSAFE', `${label ?? '文件'} 越出允许目录`)
      }
      if (hash && actual !== file) fail('STORE_UNSAFE', '文本源路径含链接或已变化')
    }
    const chunks = []
    const buffer = Buffer.allocUnsafe(64 * 1024)
    let total = 0
    while (true) {
      const {bytesRead} = await handle.read(buffer, 0, buffer.length, null)
      if (bytesRead === 0) break
      total += bytesRead
      if (total > maxBytes) fail('STORE_TOO_LARGE', `${label ?? '文件'} 超过读取上限`)
      hash?.update(buffer.subarray(0, bytesRead))
      chunks.push(Buffer.from(buffer.subarray(0, bytesRead)))
    }
    const last = await handle.stat({bigint: true})
    if (last.dev !== first.dev || last.ino !== first.ino || last.nlink !== 1n ||
        last.size !== first.size || last.mtimeNs !== first.mtimeNs || BigInt(total) !== first.size) {
      fail('STORE_CONFLICT', `${label ?? '文件'} 在读取期间发生变化`)
    }
    if (hash) await verifySourcePath(file, last)
    return Buffer.concat(chunks, total)
  } catch (error) {
    if (error instanceof StoreError) throw error
    throw mapFs(error, label ?? file)
  } finally {
    await handle.close().catch(() => {})
  }
}

async function verifySourcePath(file, opened) {
  const current = await lstat(file, {bigint: true})
  if (current.dev !== opened.dev || current.ino !== opened.ino || await realpath(file) !== file) {
    fail('STORE_UNSAFE', '文本源路径含链接或已变化')
  }
}

export async function readSourceBytes(file, baseDir) {
  const hash = createHash('sha256')
  const bytes = await readRegularBytes(file, MAX_ENTRY_BYTES, {label: '源文件', baseDir, hash})
  return {bytes, digest: hash.digest('hex')}
}

export async function consumeVerifiedSource(attachment, workspace) {
  let handle
  try {
    const valid = validateAttachment(attachment)
    if (!valid || !valid.textOnly || valid.evidence || typeof workspace !== 'string' || !isAbsolute(workspace)) {
      return false
    }
    const realWs = await realpath(workspace)
    const allowedDir = join(realWs, 'staging', 'ingest')
    if (await realpath(allowedDir) !== allowedDir) return false
    if (dirname(valid.source) !== allowedDir) return false
    if (await realpath(valid.source) !== valid.source) return false
    handle = await open(valid.source, READ_FLAGS)
    const first = await handle.stat({bigint: true})
    if (!first.isFile() || first.nlink !== 1n) return false
    await verifySourcePath(valid.source, first)
    const hash = createHash('sha256')
    const buffer = Buffer.allocUnsafe(64 * 1024)
    let total = 0
    while (true) {
      const {bytesRead} = await handle.read(buffer, 0, buffer.length, null)
      if (bytesRead === 0) break
      total += bytesRead
      if (total > MAX_ENTRY_BYTES) return false
      hash.update(buffer.subarray(0, bytesRead))
    }
    const last = await handle.stat({bigint: true})
    if (last.dev !== first.dev || last.ino !== first.ino || last.nlink !== 1n ||
        last.size !== first.size || last.mtimeNs !== first.mtimeNs || BigInt(total) !== first.size) {
      return false
    }
    if (hash.digest('hex') !== valid.digest) return false
    await handle.close()
    handle = undefined
    const cur = await lstat(valid.source, {bigint: true})
    if (!cur.isFile() || cur.isSymbolicLink() || cur.dev !== first.dev || cur.ino !== first.ino || cur.nlink !== 1n) {
      return false
    }
    await unlink(valid.source)
    return true
  } catch {
    return false
  } finally {
    if (handle) await handle.close().catch(() => {})
  }
}

function decodeText(bytes, preserveBOM = false) {
  if (bytes.includes(0)) fail('STORE_VALIDATION', '入口不是文本（含 NUL 字节）')
  try {
    return new TextDecoder('utf-8', {fatal: true, ignoreBOM: preserveBOM}).decode(bytes)
  } catch (error) {
    fail('STORE_VALIDATION', '入口不是有效的 UTF-8 文本', {cause: error})
  }
}

async function loadAt(rootDir, rel, relSegments) {
  const assetDir = await resolveDirectories(rootDir, relSegments, {canonical: true})
  const bytes = await readRegularBytes(join(assetDir, 'asset.yaml'), MAX_META_BYTES, {
    label: 'asset.yaml', baseDir: assetDir,
  })
  const meta = parseAssetYaml(bytes, rel, relSegments)
  return {meta, rel: relSegments.join('/'), version: sha256(bytes)}
}

/** Load and validate one asset manifest. `version` hashes the raw YAML bytes. */
export async function load(root, rel) {
  const rootDir = await safeRoot(root)
  const relSegments = parseRel(rel)
  return loadAt(rootDir, relSegments.join('/'), relSegments)
}

function validateAttachment(attachment) {
  if (attachment === undefined) return undefined
  if (!isPlainObject(attachment)) fail('STORE_VALIDATION', 'attachment 必须是对象')
  const keys = Object.keys(attachment).sort()
  const wanted = ['digest', 'evidence', 'name', 'source']
  if (attachment.textOnly === true && attachment.evidence === false) wanted.push('textOnly')
  if (keys.length !== wanted.length || keys.some((key, i) => key !== wanted[i])) {
    fail('STORE_VALIDATION', 'attachment 必须含 source、name、digest、evidence；仅普通文本可指定 textOnly:true')
  }
  const {source, name, digest, evidence} = attachment
  if (typeof source !== 'string' || !isAbsolute(source) || source.includes('\0')) {
    fail('STORE_VALIDATION', 'attachment.source 必须是绝对文件路径')
  }
  if (typeof name !== 'string' || !name || Buffer.byteLength(name) > 255 ||
      name === '.' || name === '..' || name.includes('/') || name.includes('\\') ||
      CONTROL.test(name)) {
    fail('STORE_VALIDATION', 'attachment.name 必须是安全的 basename')
  }
  if (typeof digest !== 'string' || !ATTACHMENT_DIGEST.test(digest)) {
    fail('STORE_VALIDATION', 'attachment.digest 必须是 SHA-256 十六进制值')
  }
  if (typeof evidence !== 'boolean') fail('STORE_VALIDATION', 'attachment.evidence 必须是布尔值')
  return {source, name, digest: digest.toLowerCase(), evidence, textOnly: attachment.textOnly === true}
}

async function copyVerifiedSource(attachment, destination) {
  const {source, digest: expectedDigest, textOnly, evidence} = attachment
  const maxBytes = evidence ? MAX_EVIDENCE_BYTES : textOnly ? MAX_ENTRY_BYTES : undefined
  let before
  try {
    before = await lstat(source, {bigint: true})
  } catch (error) {
    throw mapFs(error, '附件源文件')
  }
  if (before.isSymbolicLink() || !before.isFile()) {
    fail('STORE_UNSAFE', '附件源必须是普通文件，不能是链接')
  }
  if (before.nlink !== 1n) fail('STORE_UNSAFE', '附件源不能是硬链接')
  if (maxBytes !== undefined && before.size > BigInt(maxBytes)) {
    fail('STORE_TOO_LARGE', '附件超过大小上限')
  }
  let input
  try {
    input = await open(source, READ_FLAGS)
  } catch (error) {
    throw mapFs(error, '附件源文件')
  }
  let output
  try {
    const first = await input.stat({bigint: true})
    if (!first.isFile() || first.nlink !== 1n) fail('STORE_UNSAFE', '附件源必须是单链接普通文件')
    if (first.dev !== before.dev || first.ino !== before.ino || first.size !== before.size) {
      fail('STORE_CONFLICT', '附件源在打开时发生变化')
    }
    if (textOnly) await verifySourcePath(source, first)
    try {
      output = await open(destination, 'wx', 0o600)
    } catch (error) {
      throw mapFs(error, '附件暂存文件')
    }
    const hash = createHash('sha256')
    const buffer = Buffer.allocUnsafe(64 * 1024)
    let total = 0
    while (true) {
      const {bytesRead} = await input.read(buffer, 0, buffer.length, null)
      if (bytesRead === 0) break
      total += bytesRead
      if (maxBytes !== undefined && total > maxBytes) fail('STORE_TOO_LARGE', '附件超过大小上限')
      hash.update(buffer.subarray(0, bytesRead))
      let offset = 0
      while (offset < bytesRead) {
        const {bytesWritten} = await output.write(buffer, offset, bytesRead - offset, null)
        if (!bytesWritten) fail('STORE_IO', '附件暂存写入未取得进展')
        offset += bytesWritten
      }
    }
    await output.sync()
    const last = await input.stat({bigint: true})
    if (last.dev !== first.dev || last.ino !== first.ino || last.nlink !== 1n ||
        last.size !== first.size || last.mtimeNs !== first.mtimeNs || BigInt(total) !== first.size) {
      fail('STORE_CONFLICT', '附件源在复制期间发生变化')
    }
    if (textOnly) await verifySourcePath(source, last)
    if (hash.digest('hex') !== expectedDigest) {
      fail('STORE_DIGEST_MISMATCH', '附件源 SHA-256 与计划不一致')
    }
  } catch (error) {
    if (error instanceof StoreError) throw error
    throw mapFs(error, '复制附件')
  } finally {
    if (output) await output.close().catch(() => {})
    await input.close().catch(() => {})
  }
}

async function writeNewFile(path, bytes) {
  let handle
  try {
    handle = await open(path, 'wx', 0o600)
    await handle.writeFile(bytes)
    await handle.sync()
  } catch (error) {
    // Only remove files we actually created. A failed exclusive open may be an existing file.
    if (handle) {
      await handle.close().catch(() => {})
      handle = null
      await unlink(path).catch(() => {})
    }
    throw mapFs(error, path)
  } finally {
    if (handle) await handle.close().catch(() => {})
  }
}

async function writeTemp(tmpDir, prefix, bytes) {
  const temp = join(tmpDir, `${prefix}-${randomUUID()}.tmp`)
  try {
    await writeNewFile(temp, bytes)
  } catch (error) {
    await rm(temp, {force: true}).catch(() => {})
    throw error
  }
  return temp
}

async function withLock(name, fn) {
  const previous = locks.get(name) ?? Promise.resolve()
  let release
  const gate = new Promise(resolve => { release = resolve })
  const tail = previous.then(() => gate)
  locks.set(name, tail)
  await previous
  try {
    return await fn()
  } finally {
    release()
    if (locks.get(name) === tail) locks.delete(name)
  }
}

const imageName = item => `${item.id}.${item.format}`
async function stagingDir(root) {
  const {system}=await ensureSystemDirs(await safeRoot(root))
  return childDirectory(system,'image-uploads',{create:true,canonical:true})
}
export async function stageImage(root,item,bytes) {
  if (!validId(item.id)) fail('STORE_VALIDATION','无效的图片 ID')
  await writeNewFile(join(await stagingDir(root),item.id),bytes)
}
export async function discardImages(root,ids) {
  if(!ids.length) return
  const dir=await stagingDir(root)
  for (const id of ids) if(validId(id)) await unlink(join(dir,id)).catch(()=>{})
}
export async function pruneImages(root,keep) {
  const dir=await stagingDir(root)
  for(const id of await readdir(dir)) {
    if(!validId(id)||keep.has(id)) continue
    const file=join(dir,id), st=await optionalLstat(file)
    if(st?.isFile()&&st.nlink===1&&st.mtimeMs<Date.now()-1800000) await unlink(file).catch(()=>{})
  }
}
export async function imageBytes(root,item,rel) {
  if(!validId(item?.id)||!['png','jpeg','webp'].includes(item.format)) fail('STORE_VALIDATION','无效的图片')
  const dir=rel===undefined ? await stagingDir(root) :
    await resolveDirectories(await safeRoot(root),[...parseRel(rel),'images'],{canonical:true})
  const data=await readRegularBytes(join(dir,rel===undefined?item.id:imageName(item)),imageLimit,{baseDir:dir,label:'图片'})
  if(data.length!==item.size||sha256(data)!==item.sha256) fail('STORE_CONFLICT','图片已变化，请重新选择')
  return data
}
async function installImages(root,assetDir,meta,previous,written) {
  const prior=new Map(photos(previous).map(x=>[x.id,x]))
  for(const item of photos(meta)) {
    const existing=prior.get(item.id)
    if(existing) {
      if(!isDeepStrictEqual({...existing,caption:item.caption},item)) fail('STORE_VALIDATION','已存图片不可替换')
      continue
    }
    const bytes=await imageBytes(root,item)
    const dir=await childDirectory(assetDir,'images',{create:true,canonical:true})
    const file=join(dir,imageName(item))
    await writeNewFile(file,bytes)
    written.push(file)
  }
}

// Recovery only considers plugin-created names in an interrupted transaction, never arbitrary files.
export async function recoverImages(root) {
  const {system}=await ensureSystemDirs(await safeRoot(root))
  const record=join(system,'image-transaction.json')
  if(!await optionalLstat(record)) return
  const {rel,items}=JSON.parse(await readRegularBytes(record,16384,{baseDir:system}))
  const current=await load(root,rel)
  const keep=new Set(photos(current.meta).map(imageName))
  for(const item of items) {
    if(keep.has(imageName(item))) continue
    try {
      await imageBytes(root,item,rel)
      const dir=await resolveDirectories(root,[...parseRel(rel),'images'],{canonical:true})
      await unlink(join(dir,imageName(item)))
    } catch(e) {
      // A changed or unsafe file no longer belongs to this transaction. Leave it
      // alone instead of blocking subsequent photo edits across the entire root.
      if(!['STORE_NOT_FOUND','STORE_CONFLICT','STORE_UNSAFE','STORE_TOO_LARGE'].includes(e.code)) throw e
    }
  }
  await unlink(record)
}

async function createAsset(rootDir, rel, relSegments, rawMeta, attachment, prepare) {
  let meta = normalizeMeta(rawMeta, rel, relSegments)
  if (hasOwn(meta, 'evidence')) {
    fail('STORE_VALIDATION', 'evidence 只能由证据检查生成')
  }
  if (attachment) {
    if (meta.storage.mode !== 'managed') {
      fail('STORE_VALIDATION', '引用资产不能附加导入文件或证据')
    }
    if (attachment.evidence) {
      if (hasOwn(meta, 'entry')) fail('STORE_VALIDATION', '证据附件不能作为 entry 暴露')
      if (attachment.name.toLowerCase() === 'manifest.json') {
        fail('STORE_VALIDATION', '证据附件名不能占用 manifest.json')
      }
    } else {
      const entry = `content/${attachment.name}`
      if (hasOwn(meta, 'entry')) {
        if (meta.entry !== entry) fail('STORE_VALIDATION', 'entry 必须与附件路径一致')
      } else {
        meta.entry = entry
      }
      meta = normalizeMeta(meta, rel, relSegments)
    }
  } else if (meta.storage.mode === 'managed' && hasOwn(meta, 'entry')) {
    fail('STORE_VALIDATION', '托管资产没有附件时不能声明 entry')
  }

  // Fast conflict check before staging. commit still uses exclusive mkdir.
  const parentSegments = relSegments.slice(0, -1)
  await assertOutsideAssetPackages(rootDir, parentSegments)
  let existingParent = null
  try {
    existingParent = await resolveDirectories(rootDir, parentSegments, {canonical: true})
  } catch (error) {
    if (!(error instanceof StoreError) || error.code !== 'STORE_NOT_FOUND') throw error
  }
  if (existingParent && await optionalLstat(join(existingParent, relSegments.at(-1)))) {
    fail('STORE_CONFLICT', '资产目录已存在，不能覆盖')
  }

  const {tmp} = await ensureSystemDirs(rootDir)
  const stage = await mkdtemp(join(tmp, 'asset-'))
  let finalDir = null
  let createdFinal = false
  try {
    await installImages(rootDir,stage,meta,null,[])
    if (attachment) {
      const kind = attachment.evidence ? 'evidence' : 'content'
      const folder = join(stage, kind)
      await mkdir(folder, {mode: 0o700})
      const copied = join(folder, attachment.name)
      await copyVerifiedSource(attachment, copied)
      if (attachment.evidence) {
        let info
        try {
          info = await inspectEvidence(copied)
        } catch (error) {
          fail('STORE_EVIDENCE', `证据检查失败: ${error?.message ?? '未知错误'}`, {cause: error})
        }
        if (!isPlainObject(info)) fail('STORE_VALIDATION', '证据检查结果必须是对象')
        meta.evidence = info
        meta = normalizeMeta(meta, rel, relSegments)
      }
    }
    const bytes = serializeMeta(meta)
    if (bytes.length > MAX_META_BYTES) fail('STORE_TOO_LARGE', '资产元数据超过大小上限')
    const parsed = parseAssetYaml(bytes, rel, relSegments)
    await writeNewFile(join(stage, 'asset.yaml'), bytes)

    await assertOutsideAssetPackages(rootDir, parentSegments)
    const parent = await resolveDirectories(rootDir, parentSegments, {create: true, canonical: true})
    await assertOutsideAssetPackages(rootDir, parentSegments)
    const candidate = join(parent, relSegments.at(-1))
    try {
      await mkdir(candidate, {mode: 0o700})
    } catch (error) {
      if (error?.code === 'EEXIST') fail('STORE_CONFLICT', '资产目录已存在，不能覆盖', {cause: error})
      throw mapFs(error, '创建资产目录')
    }
    finalDir = candidate
    createdFinal = true

    // asset.yaml moves last; readers never accept a committed asset before its manifest exists.
    const entries = await readdir(stage)
    for (const name of entries) {
      if (name === 'asset.yaml') continue
      await rename(join(stage, name), join(finalDir, name))
    }
    if (prepare) await prepare(sha256(bytes))
    await rename(join(stage, 'asset.yaml'), join(finalDir, 'asset.yaml'))
    createdFinal = false
    return {meta: parsed, rel: rel, version: sha256(bytes)}
  } catch (error) {
    if (error instanceof StoreError) throw error
    throw mapFs(error, '提交资产')
  } finally {
    if (createdFinal && finalDir) await rm(finalDir, {recursive: true, force: true}).catch(() => {})
    await rm(stage, {recursive: true, force: true}).catch(() => {})
  }
}

async function updateAsset(rootDir, rel, relSegments, rawMeta, expectedVersion, attachment, prepare) {
  const current = await loadAt(rootDir, rel, relSegments)
  if (current.version !== expectedVersion) {
    fail('STORE_CONFLICT', '资产已被修改，version 不匹配')
  }
  const incoming = normalizeMeta(rawMeta, rel, relSegments)
  for (const key of ['schema_version', 'id', 'library', 'created_at', 'storage']) {
    if (!isDeepStrictEqual(current.meta[key], incoming[key])) {
      fail('STORE_VALIDATION', `不可通过更新修改系统字段 ${key}`)
    }
  }
  if (attachment) {
    if (attachment.evidence !== true) fail('STORE_VALIDATION', '更新只替换元数据，不能添加或替换普通附件')
    if (hasOwn(incoming, 'evidence')) fail('STORE_VALIDATION', 'evidence 只能由证据检查生成且不可修改')
    if (current.meta.library !== 'experience') fail('STORE_VALIDATION', '仅经验库支持附加受限证据')
    if (hasOwn(current.meta, 'evidence')) fail('STORE_VALIDATION', '已有受限证据不可替换')
    if (current.meta.storage.mode !== 'managed') fail('STORE_VALIDATION', '引用资产不能附加受限证据')
    if (hasOwn(current.meta, 'entry') || hasOwn(incoming, 'entry')) fail('STORE_VALIDATION', '证据附件不能与入口文件共存')
    if (attachment.name.toLowerCase() === 'manifest.json') fail('STORE_VALIDATION', '证据附件名不能占用 manifest.json')
  } else if (!isDeepStrictEqual(current.meta.evidence, incoming.evidence)) {
    fail('STORE_VALIDATION', 'evidence 只能由证据检查生成且不可修改')
  }

  // A complete new metadata object replaces known fields. Unknown top-level
  // fields omitted by the caller survive; fields explicitly supplied win.
  const merged = {...incoming}
  for (const [key, value] of Object.entries(current.meta)) {
    if (!KNOWN_META.has(key) && !hasOwn(incoming, key)) merged[key] = value
  }

  const assetDir = join(rootDir, ...relSegments)
  const {tmp} = await ensureSystemDirs(rootDir)
  let stage = null
  let temp = null
  let movedEvidence = false
  const written=[]
  const changed=[...photos(current.meta),...photos(incoming)].filter(x=>
    !photos(current.meta).some(a=>a.id===x.id)||!photos(incoming).some(a=>a.id===x.id))
  try {
    if(changed.length){
      await recoverImages(rootDir)
      const {system}=await ensureSystemDirs(rootDir)
      const log=await writeTemp(tmp,'images',Buffer.from(JSON.stringify({rel,items:changed.map(({id,format,sha256,size})=>({id,format,sha256,size}))})))
      await rename(log,join(system,'image-transaction.json'))
    }
    await installImages(rootDir,assetDir,incoming,current.meta,written)
    if (attachment) {
      if (await optionalLstat(join(assetDir, 'evidence'))) {
        fail('STORE_CONFLICT', '证据目录已存在，不能覆盖')
      }
      stage = await mkdtemp(join(tmp, 'evidence-'))
      const folder = join(stage, 'evidence')
      await mkdir(folder, {mode: 0o700})
      const copied = join(folder, attachment.name)
      await copyVerifiedSource(attachment, copied)
      let info
      try {
        info = await inspectEvidence(copied)
      } catch (error) {
        fail('STORE_EVIDENCE', `证据检查失败: ${error?.message ?? '未知错误'}`, {cause: error})
      }
      if (!isPlainObject(info)) fail('STORE_VALIDATION', '证据检查结果必须是对象')
      merged.evidence = info
    }
    const finalMeta = normalizeMeta(merged, rel, relSegments)
    const bytes = serializeMeta(finalMeta)
    if (bytes.length > MAX_META_BYTES) fail('STORE_TOO_LARGE', '资产元数据超过大小上限')
    const parsed = parseAssetYaml(bytes, rel, relSegments)
    temp = await writeTemp(tmp, 'asset', bytes)
    const latest = await loadAt(rootDir, rel, relSegments)
    if (latest.version !== expectedVersion) {
      fail('STORE_CONFLICT', '资产已被修改，version 不匹配')
    }
    if (attachment) {
      if (await optionalLstat(join(assetDir, 'evidence'))) {
        fail('STORE_CONFLICT', '证据目录已存在，不能覆盖')
      }
      await rename(join(stage, 'evidence'), join(assetDir, 'evidence'))
      movedEvidence = true
    }
    if (prepare) await prepare(sha256(bytes))
    await rename(temp, join(assetDir, 'asset.yaml'))
    movedEvidence = false
    if(changed.length) await recoverImages(rootDir).catch(()=>{})
    return {meta: parsed, rel: rel, version: sha256(bytes)}
  } catch (error) {
    for(const file of written) await unlink(file).catch(()=>{})
    if (movedEvidence) await rm(join(assetDir, 'evidence'), {recursive: true, force: true}).catch(() => {})
    if (error instanceof StoreError) throw error
    throw mapFs(error, '提交资产元数据')
  } finally {
    if (temp) await rm(temp, {force: true}).catch(() => {})
    if (stage) await rm(stage, {recursive: true, force: true}).catch(() => {})
  }
}

/**
 * Create an asset (version absent; never overwrites), or compare-and-replace
 * metadata (version = raw manifest SHA-256). Attachments are create-only,
 * except experience drafts may attach an evidence ZIP when promoted.
 */
export async function publish(root, input, prepare) {
  if (!isPlainObject(input)) fail('STORE_VALIDATION', 'publish 参数必须是对象')
  const keys = Object.keys(input)
  if (keys.some(key => !['attachment', 'meta', 'rel', 'version'].includes(key))) {
    fail('STORE_VALIDATION', 'publish 参数含未知字段')
  }
  if (!hasOwn(input, 'meta')) fail('STORE_VALIDATION', 'publish 缺少 meta')
  const relSegments = parseRel(input.rel)
  const rel = relSegments.join('/')
  const rootDir = await safeRoot(root)
  const version = input.version
  if (version !== undefined && (typeof version !== 'string' || !DIGEST.test(version))) {
    fail('STORE_VALIDATION', 'version 必须是原始 SHA-256 十六进制值')
  }
  const attachment = validateAttachment(input.attachment)
  if (version !== undefined && attachment !== undefined && attachment.evidence !== true) {
    fail('STORE_VALIDATION', '更新只替换元数据，不能添加或替换普通附件')
  }
  // One writer per root: serializes create/update CAS and prevents a category
  // from racing from "directory" to "asset package" under another publish.
  const key = `${rootDir}\0asset`
  return withLock(key, () => version === undefined
    ? createAsset(rootDir, rel, relSegments, input.meta, attachment, prepare)
    : updateAsset(rootDir, rel, relSegments, input.meta, version, attachment, prepare))
}

// A single writer per root, including distinct service instances in this process.
export const serializeRoot = (root,fn) => withLock(`${root}\0service`,fn)
const PENDING_BYTES = 8 * 1024 * 1024
export async function readPending(root) {
  const rootDir = await safeRoot(root)
  const sysPath = join(rootDir, '.system')
  if (!await optionalLstat(sysPath)) return []
  const system = await childDirectory(rootDir, '.system', {canonical: true})
  const file = join(system, 'pending.json')
  if (!await optionalLstat(file)) return []
  const data = JSON.parse(decodeText(await readRegularBytes(file, PENDING_BYTES, {label: 'pending.json', baseDir: system})))
  if (!Array.isArray(data)) fail('STORE_VALIDATION', '待确认提案缓存格式无效')
  return data
}
export async function savePending(root, list) {
  if (!Array.isArray(list)) fail('STORE_VALIDATION', '待确认提案列表必须是数组')
  const {system, tmp} = await ensureSystemDirs(await safeRoot(root))
  const bytes = Buffer.from(JSON.stringify(list))
  if (bytes.length > PENDING_BYTES) fail('STORE_TOO_LARGE', '待确认提案过大')
  const temp = await writeTemp(tmp, 'pending', bytes)
  try { await rename(temp, join(system, 'pending.json')) }
  finally { await rm(temp, {force: true}).catch(() => {}) }
}
const TAG_BYTES = 8 * 1024 * 1024
async function writeTags(root, record) {
  const {system,tmp}=await ensureSystemDirs(await safeRoot(root))
  const bytes=Buffer.from(JSON.stringify(record))
  if (bytes.length>TAG_BYTES) fail('STORE_TOO_LARGE','词表过大')
  const temp=await writeTemp(tmp,'vocabulary',bytes)
  try { await rename(temp,join(system,'tags.json')) }
  finally { await rm(temp,{force:true}).catch(()=>{}) }
}
export async function readTags(root) {
  const system=await childDirectory(await safeRoot(root),'.system',{canonical:true})
  const file=join(system,'tags.json')
  if (!await optionalLstat(file)) return null
  const {current,prepared}=JSON.parse(decodeText(await readRegularBytes(file,TAG_BYTES,{baseDir:system})))
  if (!current || !Array.isArray(current.tags)) fail('STORE_VALIDATION','词表格式无效')
  if (!prepared) return current
  // The manifest rename is the commit point. Never infer success from a partial directory.
  let version=null
  try { version=(await load(root,prepared.rel)).version }
  catch(e) { if(e.code!=='STORE_NOT_FOUND') throw e }
  const resolved=version===prepared.version?prepared.next:version===prepared.before?current:null
  if(!resolved)fail('STORE_CONFLICT','词表事务对应的资产已在外部变更，请核对清单')
  // Finish recovery before another update can advance the same manifest again.
  await saveTags(root,resolved)
  return resolved
}
export const saveTags=(root,current)=>writeTags(root,{current})
export async function publishWithTags(root,input,current,next) {
  if (JSON.stringify(current)===JSON.stringify(next)) return publish(root,input)
  let staged=false
  try {
    await publish(root,input,async version=>{
      await writeTags(root,{current,prepared:{rel:input.rel,before:input.version??null,version,next}})
      staged=true
    })
  } catch(error) {
    if(staged) await saveTags(root,current).catch(()=>{}) // readTags also resolves an interrupted rollback
    throw error
  }
  // Compaction is optional; a prepared record is already durable and readable.
  await saveTags(root,next).catch(()=>{})
}

/**
 * Read only the explicit entry of a row. Managed entries must be under
 * content/; evidence never crosses this boundary. Returns bounded UTF-8 text.
 */
export async function readEntry(root, row, bindings) {
  if (!isPlainObject(row)) fail('STORE_VALIDATION', '资产 row 必须是对象')
  const relSegments = parseRel(row.rel)
  const rel = relSegments.join('/')
  if (!isPlainObject(row.meta)) fail('STORE_VALIDATION', '资产 row.meta 必须是对象')
  const meta = normalizeMeta(row.meta, rel, relSegments)
  if (hasOwn(meta, 'evidence')) fail('STORE_FORBIDDEN', '证据内容不可通过入口读取')
  if (!hasOwn(meta, 'entry')) fail('STORE_NOT_FOUND', '资产没有显式 entry')
  const rootDir = await safeRoot(root)
  const entrySegments = validateEntry(meta.entry, meta.storage.mode)
  let baseDir
  if (meta.storage.mode === 'managed') {
    baseDir = await resolveDirectories(rootDir, relSegments, {canonical: true})
  } else {
    if (!isPlainObject(bindings) || !hasOwn(bindings, meta.storage.root)) {
      fail('STORE_NOT_FOUND', `未配置引用根: ${meta.storage.root}`)
    }
    const binding = bindings[meta.storage.root]
    if (typeof binding !== 'string' || !isAbsolute(binding) || binding.includes('\0')) {
      fail('STORE_VALIDATION', '引用绑定必须是绝对目录')
    }
    let stat
    try {
      stat = await lstat(binding)
    } catch (error) {
      throw mapFs(error, '引用绑定目录')
    }
    if (stat.isSymbolicLink() || !stat.isDirectory()) {
      fail('STORE_UNSAFE', '引用绑定必须是真实目录，不能是链接')
    }
    let bindingDir
    try {
      bindingDir = await realpath(binding)
    } catch (error) {
      throw mapFs(error, '引用绑定目录')
    }
    const pathSegments = splitRelative(meta.storage.path, '引用 storage.path', {rejectColon: true})
    baseDir = await resolveDirectories(bindingDir, pathSegments, {canonical: false})
    try {
      baseDir = await realpath(baseDir)
    } catch (error) {
      throw mapFs(error, '引用目录')
    }
  }
  const parentDir = await resolveDirectories(baseDir, entrySegments.slice(0, -1), {canonical: false})
  const file = join(parentDir, entrySegments.at(-1))
  const bytes = await readRegularBytes(file, MAX_ENTRY_BYTES, {label: 'entry', baseDir})
  return decodeText(bytes, true)
}

async function currentConfigVersion(systemDir) {
  const file = join(systemDir, 'catalog.json')
  const stat = await optionalLstat(file)
  if (!stat) return null
  if (stat.isSymbolicLink() || !stat.isFile() || stat.nlink !== 1) {
    fail('STORE_UNSAFE', 'catalog.json 必须是单链接普通文件')
  }
  const bytes = await readRegularBytes(file, MAX_CONFIG_BYTES, {label: 'catalog.json', baseDir: systemDir})
  return sha256(bytes)
}

/**
 * Atomically write .system/catalog.json with optimistic concurrency. Pass
 * expectedVersion=null only for create-only writes; otherwise pass the raw
 * SHA-256 hex of the currently stored bytes. Returns the new raw version.
 */
export async function atomicConfig(root, config, expectedVersion) {
  if (!(expectedVersion === null || (typeof expectedVersion === 'string' && DIGEST.test(expectedVersion)))) {
    fail('STORE_VALIDATION', 'expectedVersion 必须是 SHA-256 十六进制值或 null')
  }
  const rootDir = await safeRoot(root)
  const normalized = validateConfig(config)
  const bytes = Buffer.from(`${JSON.stringify(normalized, null, 2)}\n`, 'utf8')
  if (bytes.length > MAX_CONFIG_BYTES) fail('STORE_TOO_LARGE', '配置超过大小上限')

  const key = `${rootDir}\0config`
  return withLock(key, async () => {
    const {system, tmp} = await ensureSystemDirs(rootDir)
    const target = join(system, 'catalog.json')
    const exists = await currentConfigVersion(system)
    if (expectedVersion === null) {
      if (exists !== null) fail('STORE_CONFLICT', '配置已存在，不能用 null 覆盖')
    } else if (exists === null || exists !== expectedVersion) {
      fail('STORE_CONFLICT', '配置已修改，expectedVersion 不匹配')
    }

    const temp = await writeTemp(tmp, 'config', bytes)
    try {
      const again = await currentConfigVersion(system)
      if (expectedVersion === null) {
        if (again !== null) fail('STORE_CONFLICT', '配置已存在，不能用 null 覆盖')
        try {
          // link is an atomic no-clobber publish for the create-only case.
          await link(temp, target)
        } catch (error) {
          if (error?.code === 'EEXIST') fail('STORE_CONFLICT', '配置已存在，不能用 null 覆盖')
          throw mapFs(error, '提交配置')
        }
        await unlink(temp).catch(() => {})
      } else {
        if (again !== expectedVersion) fail('STORE_CONFLICT', '配置已修改，expectedVersion 不匹配')
        await rename(temp, target)
      }
    } catch (error) {
      if (error instanceof StoreError) throw error
      throw mapFs(error, '提交配置')
    } finally {
      await rm(temp, {force: true}).catch(() => {})
    }
    return sha256(bytes)
  })
}
