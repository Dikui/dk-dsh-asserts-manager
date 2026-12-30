import {createHash, randomBytes} from 'node:crypto'
import {lstatSync} from 'node:fs'
import {chmod, lstat, mkdir, readdir, realpath, rename, unlink} from 'node:fs/promises'
import path from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {load, readEntry, StoreError} from './store.js'
import {canIndexText} from './text-source.js'
import {key} from './tags.js'

const DB_FILE = 'catalog.sqlite'
const SCHEMA_VERSION = 5
const CHUNK = 16384, OVERLAP = 512
const MAX_DEPTH = 32
const SIDE_CARS = ['-journal', '-wal', '-shm']

const fail = (message, code, extra = {}) => Object.assign(new Error(message), {code, ...extra})

const isSafeSegment = value => typeof value === 'string' && value.length > 0 &&
  !value.includes('\0') && !value.includes('/') && !value.includes('\\') && value !== '.' && value !== '..'

async function ensureCacheDir(root) {
  const dir = path.join(root, '.cache')
  let st
  try {
    st = await lstat(dir)
  } catch (err) {
    if (err.code !== 'ENOENT') throw err
    try {
      await mkdir(dir, {mode: 0o700})
    } catch (err2) {
      if (err2.code !== 'EEXIST') throw err2
    }
    st = await lstat(dir)
  }
  if (st.isSymbolicLink() || !st.isDirectory()) throw fail('索引缓存目录异常，拒绝使用', 'UNSAFE_CACHE')
  return dir
}

async function removeIfPresent(file) {
  try {
    await unlink(file)
  } catch (err) {
    if (err.code !== 'ENOENT') throw err
  }
}

async function removeStaleSidecars(dbFile) {
  for (const suffix of SIDE_CARS) {
    const file = dbFile + suffix
    let st
    try {
      st = await lstat(file)
    } catch (err) {
      if (err.code === 'ENOENT') continue
      throw err
    }
    if (st.isDirectory()) throw fail('索引缓存辅助路径被目录占用', 'UNSAFE_CACHE')
    // Unlinking a symlink removes only the link itself; its target is never touched.
    await unlink(file)
  }
}

export async function indexableBody(root, row) {
  const {meta, health} = row
  if (health !== 'ok' || meta.storage.mode !== 'managed' || !meta.entry || meta.evidence || meta.library === 'experience') return
  try {
    const body = await readEntry(root, row)
    if (canIndexText(path.basename(meta.entry), body)) return body
  } catch (error) {
    // Unreadable, binary and oversized legacy attachments must not hide their metadata.
    if (!(error instanceof StoreError)) throw error
  }
}

async function writeIndex(root, rows, issues) {
  const cacheDir = await ensureCacheDir(root)
  const dbFile = path.join(cacheDir, DB_FILE)
  try {
    const existing = await lstat(dbFile)
    if (existing.isDirectory()) throw fail('索引缓存路径被目录占用', 'UNSAFE_CACHE')
  } catch (err) {
    if (err.code !== 'ENOENT') throw err
  }
  const tmpFile = path.join(cacheDir, `.${DB_FILE}.${process.pid}.${randomBytes(8).toString('hex')}.tmp`)
  let db
  try {
    db = new DatabaseSync(tmpFile)
    await chmod(tmpFile, 0o600) // The cache will include plaintext; restrict it before inserting anything.
    db.exec('PRAGMA journal_mode = OFF')
    db.exec('PRAGMA synchronous = OFF')
    db.exec(`
      CREATE TABLE assets (
        rel TEXT PRIMARY KEY,
        id TEXT NOT NULL,
        version TEXT NOT NULL,
        meta TEXT NOT NULL,
        library TEXT NOT NULL,
        category TEXT NOT NULL,
        lifecycle TEXT,
        status TEXT,
        source TEXT,
        name TEXT,
        summary TEXT,
        notes TEXT,
        search_text TEXT NOT NULL,
        discovery_text TEXT NOT NULL,
        body_digest TEXT,
        updated_at TEXT,
        health TEXT NOT NULL
      );
      CREATE INDEX idx_assets_id ON assets(id);
      CREATE INDEX idx_assets_library ON assets(library);
      CREATE INDEX idx_assets_updated_at ON assets(updated_at);
      CREATE INDEX idx_assets_digest ON assets(body_digest);
      CREATE TABLE bodies (
        rel TEXT NOT NULL, seq INTEGER NOT NULL, chunk TEXT NOT NULL, tail TEXT NOT NULL,
        PRIMARY KEY (rel, seq)
      ) WITHOUT ROWID;
      CREATE TABLE tags (
        rel TEXT NOT NULL,
        tag TEXT NOT NULL,
        PRIMARY KEY (rel, tag)
      );
      CREATE INDEX idx_tags_tag ON tags(tag);
      CREATE TABLE issues (
        rel TEXT NOT NULL,
        reason TEXT NOT NULL
      );
      PRAGMA user_version = ${SCHEMA_VERSION};
    `)
    const insertAsset = db.prepare(`INSERT INTO assets
      (rel, id, version, meta, library, category, lifecycle, status, source, name, summary, notes, search_text, discovery_text, updated_at, health, body_digest)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    const insertBody = db.prepare('INSERT INTO bodies VALUES (?, ?, ?, ?)')
    const insertTag = db.prepare('INSERT OR IGNORE INTO tags (rel, tag) VALUES (?, ?)')
    const insertIssue = db.prepare('INSERT INTO issues (rel, reason) VALUES (?, ?)')
    db.exec('BEGIN')
    try {
      for (const row of rows) {
        const {meta, rel, version, health} = row
        const scalar = value => {
          if (value === undefined || value === null) return null
          if (typeof value === 'string') return value
          if (typeof value === 'number' || typeof value === 'boolean') return String(value)
          try {
            return JSON.stringify(value)
          } catch {
            return null
          }
        }
        const category = rel.split('/').slice(1, -1).join('/')
        const body = await indexableBody(root, row)
        if (body) {
          const folded = body.toLowerCase()
          // Keep complete code points at both boundaries. The tail covers phrases spanning chunks.
          const boundary = i => /[\udc00-\udfff]/.test(folded.charAt(i)) ? i - 1 : i
          for (let start = 0; start < folded.length;) {
            const end = boundary(start + CHUNK)
            insertBody.run(rel, start, folded.slice(start, end), folded.slice(end, boundary(end + OVERLAP)))
            start = end
          }
        }
        insertAsset.run(
          rel,
          meta.id,
          version,
          JSON.stringify(meta),
          meta.library,
          category,
          scalar(meta.lifecycle),
          scalar(meta.status),
          scalar(meta.source),
          scalar(meta.name),
          scalar(meta.summary),
          scalar(meta.notes),
          buildSearchText(meta, category),
          buildSearchText({name:meta.name,summary:meta.summary,notes:meta.notes,status:meta.status,source:meta.source}, category),
          scalar(meta.updated_at),
          health,
          body === undefined ? null : createHash('sha256').update(body).digest('hex'),
        )
        for (const tag of tagsOf(meta)) {
          const folded = key(tag)
          if (folded) insertTag.run(rel, folded)
        }
      }
      for (const issue of issues) insertIssue.run(issue.rel, issue.reason)
      db.exec('COMMIT')
    } catch (err) {
      try { db.exec('ROLLBACK') } catch { /* temp database is discarded */ }
      throw err
    }
    db.close()
    db = undefined
    await removeStaleSidecars(dbFile)
    // rename(2) replaces the directory entry itself. It never follows a symlink
    // at the destination, so an attacker-placed link cannot redirect this write.
    await rename(tmpFile, dbFile)
  } catch (err) {
    if (db) {
      try { db.close() } catch { /* already closed */ }
    }
    for (const file of [tmpFile, ...SIDE_CARS.map(s => tmpFile + s)]) await removeIfPresent(file).catch(() => {})
    throw err
  }
}

function tagsOf(meta) {
  if (!Array.isArray(meta.tags)) return []
  return meta.tags.filter(tag => typeof tag === 'string')
}

function customText(value, out, depth = 0) {
  if (depth > 8 || value === null || value === undefined) return
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    out.push(String(value))
    return
  }
  if (Array.isArray(value)) {
    for (const item of value) customText(item, out, depth + 1)
    return
  }
  if (typeof value === 'object') {
    for (const item of Object.values(value)) customText(item, out, depth + 1)
  }
}

// Owner search includes custom values. Discovery passes only its explicit fields;
// visible tags and eligible managed bodies are matched separately.
function buildSearchText(meta, category) {
  const parts = []
  const add = value => {
    if (typeof value === 'string') parts.push(value)
    else if (typeof value === 'number' || typeof value === 'boolean') parts.push(String(value))
  }
  for (const key of ['name', 'summary', 'notes', 'status', 'source']) {
    if (typeof meta[key] === 'string' || typeof meta[key] === 'number' || typeof meta[key] === 'boolean') add(meta[key])
  }
  if (category) parts.push(category)
  for (const tag of tagsOf(meta)) parts.push(tag)
  customText(meta.custom, parts)
  return parts.join('\n').toLowerCase()
}

function manifestReason(err) {
  const message = err && typeof err.message === 'string' ? err.message.trim() : ''
  if (!message) return '清单无效'
  const brief = message.length > 120 ? message.slice(0, 120) + '…' : message
  return /[\u3400-\u9fff]/u.test(brief) ? `清单无效：${brief}` : '清单无效'
}

function safeRelative(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 1024) return null
  if (value.includes('\0') || value.includes('\\') || value.includes(':') || value.startsWith('/')) return null
  const segments = value.split('/')
  if (segments.some(segment => !segment || segment === '.' || segment === '..')) return null
  return segments
}

async function probePath(base, segments) {
  let current = base
  for (const segment of segments) {
    current = path.join(current, segment)
    let st
    try {
      st = await lstat(current)
    } catch (err) {
      if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return 'missing'
      return 'unsafe'
    }
    // Never follow a symlink below the trusted base: it may be broken or escape.
    if (st.isSymbolicLink()) return 'unsafe'
  }
  return 'ok'
}

async function computeHealth(root, rel, meta, bindings) {
  const storage = meta.storage
  if (!storage || typeof storage !== 'object' || Array.isArray(storage)) return 'unsafe'
  if (storage.mode === 'managed') {
    if (meta.entry === undefined) return 'ok'
    const entry = safeRelative(meta.entry)
    if (!entry) return 'unsafe'
    const base = path.join(root, ...rel.split('/'))
    return probePath(base, entry)
  }
  if (storage.mode !== 'reference') return 'unsafe'
  const target = safeRelative(storage.path)
  if (!target) return 'unsafe'
  let entry = []
  if (meta.entry !== undefined) {
    entry = safeRelative(meta.entry)
    if (!entry) return 'unsafe'
  }
  const key = storage.root
  if (typeof key !== 'string' || key.length === 0) return 'unsafe'
  if (!bindings || typeof bindings !== 'object' || Array.isArray(bindings) || !Object.hasOwn(bindings, key)) {
    return 'unbound'
  }
  const configured = bindings[key]
  if (typeof configured !== 'string' || configured.length === 0 || configured.includes('\0') || !path.isAbsolute(configured)) {
    return 'unsafe'
  }
  let base
  try {
    base = await realpath(configured)
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return 'missing'
    return 'unsafe'
  }
  return probePath(base, [...target, ...entry])
}

function describeLoadError(err) {
  return manifestReason(err)
}

async function scanLibrary(root, library, bindings, issues, rows) {
  if (!isSafeSegment(library)) {
    issues.push({rel: String(library), reason: '库标识无效'})
    return
  }
  const libraryDir = path.join(root, library)
  let st
  try {
    st = await lstat(libraryDir)
  } catch (err) {
    if (err.code === 'ENOENT') issues.push({rel: library, reason: '库目录不存在'})
    else issues.push({rel: library, reason: '库目录无法访问'})
    return
  }
  if (st.isSymbolicLink()) {
    issues.push({rel: library, reason: '库目录是符号链接'})
    return
  }
  if (!st.isDirectory()) {
    issues.push({rel: library, reason: '库目录不是目录'})
    return
  }
  let entries
  try {
    entries = await readdir(libraryDir, {withFileTypes: true})
  } catch {
    issues.push({rel: library, reason: '库目录无法读取'})
    return
  }
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  for (const entry of entries) {
    const rel = `${library}/${entry.name}`
    if (entry.isSymbolicLink()) {
      issues.push({rel, reason: '符号链接已跳过'})
      continue
    }
    if (!entry.isDirectory()) continue
    if (entry.name.startsWith('.')) continue
    await scanCategory(root, library, path.join(libraryDir, entry.name), rel, 1, bindings, issues, rows)
  }
}

async function scanCategory(root, library, absDir, rel, depth, bindings, issues, rows) {
  let entries
  try {
    entries = await readdir(absDir, {withFileTypes: true})
  } catch {
    issues.push({rel, reason: '目录无法读取'})
    return
  }
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  const manifest = entries.find(entry => entry.name === 'asset.yaml')
  if (manifest) {
    // An asset directory is a package boundary. Never descend into it.
    let st
    try {
      st = await lstat(path.join(absDir, 'asset.yaml'))
    } catch {
      issues.push({rel, reason: '清单文件无法访问'})
      return
    }
    if (st.isSymbolicLink()) {
      issues.push({rel, reason: '清单文件是符号链接'})
      return
    }
    if (!st.isFile()) {
      issues.push({rel, reason: '清单文件不是普通文件'})
      return
    }
    let row
    try {
      row = await load(root, rel)
    } catch (err) {
      issues.push({rel, reason: describeLoadError(err)})
      return
    }
    if (!row || typeof row !== 'object' || !row.meta || typeof row.meta !== 'object' || Array.isArray(row.meta) ||
        typeof row.meta.id !== 'string' || row.meta.id.length === 0 ||
        typeof row.meta.library !== 'string' || typeof row.rel !== 'string' || typeof row.version !== 'string') {
      issues.push({rel, reason: '清单无效'})
      return
    }
    if (row.rel !== rel) {
      issues.push({rel, reason: '清单路径不一致'})
      return
    }
    if (row.meta.library !== library) {
      issues.push({rel, reason: '库标识与目录不一致'})
      return
    }
    let health
    try {
      health = await computeHealth(root, rel, row.meta, bindings)
    } catch {
      health = 'unsafe'
    }
    rows.push({meta: row.meta, rel: row.rel, version: row.version, health})
    return
  }
  if (depth >= MAX_DEPTH) {
    issues.push({rel, reason: '分类目录层级过深'})
    return
  }
  for (const entry of entries) {
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue
    const childRel = `${rel}/${entry.name}`
    if (entry.isSymbolicLink()) {
      issues.push({rel: childRel, reason: '符号链接已跳过'})
      continue
    }
    if (!entry.isDirectory()) continue
    if (entry.name.startsWith('.')) continue
    await scanCategory(root, library, path.join(absDir, entry.name), childRel, depth + 1, bindings, issues, rows)
  }
}

function escapeLike(value) {
  return value.replace(/[\\%_]/g, '\\$&')
}

function toItem(row) {
  let meta
  try {
    meta = JSON.parse(row.meta)
  } catch {
    throw fail('索引缓存损坏，请重建', 'CACHE_ERROR')
  }
  return {meta, rel: row.rel, version: row.version, health: row.health}
}

export class Catalog {
  #root
  #db = null
  #closed = false

  constructor(root) {
    if (typeof root !== 'string' || root.length === 0 || root.includes('\0')) {
      throw new TypeError('资产根目录不能为空')
    }
    this.#root = path.resolve(root)
  }

  get root() {
    return this.#root
  }

  async rebuild(libraryIds, bindings = {}) {
    if (this.#closed) throw fail('索引已关闭', 'CLOSED')
    if (!Array.isArray(libraryIds)) throw new TypeError('libraryIds 必须是数组')
    if (bindings === null || bindings === undefined) bindings = {}
    if (typeof bindings !== 'object' || Array.isArray(bindings)) throw new TypeError('bindings 必须是对象')
    const issues = []
    const rows = []
    const seen = new Set()
    for (const library of libraryIds) {
      if (typeof library !== 'string') {
        issues.push({rel: String(library), reason: '库标识无效'})
        continue
      }
      if (seen.has(library)) continue
      seen.add(library)
      await scanLibrary(this.#root, library, bindings, issues, rows)
    }
    const counts = new Map()
    for (const row of rows) counts.set(row.meta.id, (counts.get(row.meta.id) ?? 0) + 1)
    const conflicts = new Set()
    for (const [id, count] of counts) {
      if (count > 1) conflicts.add(id)
    }
    for (const row of rows) {
      if (conflicts.has(row.meta.id)) issues.push({rel: row.rel, reason: '资产 ID 重复'})
    }
    issues.sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : a.reason < b.reason ? -1 : a.reason > b.reason ? 1 : 0))
    if (this.#db) {
      try { this.#db.close() } catch { /* ignore */ }
      this.#db = null
    }
    await writeIndex(this.#root, rows, issues)
    return {count: rows.length - rows.filter(row => conflicts.has(row.meta.id)).length, issues}
  }

  #openRead() {
    if (this.#closed) throw fail('索引已关闭', 'CLOSED')
    if (this.#db) return this.#db
    const cacheDir = path.join(this.#root, '.cache')
    let st
    try {
      st = lstatSync(cacheDir)
    } catch (err) {
      if (err.code === 'ENOENT') return null
      throw err
    }
    if (st.isSymbolicLink() || !st.isDirectory()) throw fail('索引缓存目录异常，拒绝使用', 'UNSAFE_CACHE')
    const file = path.join(cacheDir, DB_FILE)
    try {
      st = lstatSync(file)
    } catch (err) {
      if (err.code === 'ENOENT') return null
      throw err
    }
    // Never open a symlink or special file as a database: it could point outside.
    if (st.isSymbolicLink() || !st.isFile()) throw fail('索引缓存文件异常，拒绝打开', 'UNSAFE_CACHE')
    let db
    try {
      db = new DatabaseSync(file, {readOnly: true})
      const version = db.prepare('PRAGMA user_version').get()
      if (!version || Number(version.user_version) !== SCHEMA_VERSION) {
        throw fail('索引缓存版本不匹配，请重建', 'CACHE_ERROR')
      }
      db.prepare('SELECT rel FROM assets LIMIT 0').all()
    } catch (err) {
      if (db) {
        try { db.close() } catch { /* ignore */ }
      }
      if (err && (err.code === 'CACHE_ERROR' || err.code === 'UNSAFE_CACHE')) throw err
      throw fail('索引缓存损坏，请重建', 'CACHE_ERROR')
    }
    this.#db = db
    return db
  }

  search(input = {}) {
    if (this.#closed) throw fail('索引已关闭', 'CLOSED')
    if (input === null || typeof input !== 'object' || Array.isArray(input)) {
      throw new TypeError('检索参数必须是对象')
    }
    const {q, library, tags, status, source, category, lifecycle, allowedLibraries} = input
    let {limit, offset} = input
    const where = []
    const params = []
    const addExact = (column, value, name) => {
      if (value === undefined) return
      if (Array.isArray(value)) {
        if (!value.every(item => typeof item === 'string')) throw new TypeError(`${name} 必须是字符串或字符串数组`)
        if (value.length === 0) { where.push('1 = 0'); return }
        where.push(`a.${column} IN (${value.map(() => '?').join(', ')})`)
        params.push(...value)
        return
      }
      if (typeof value !== 'string') throw new TypeError(`${name} 必须是字符串`)
      where.push(`a.${column} = ?`)
      params.push(value)
    }
    addExact('id', input.id, 'id')
    addExact('library', library, 'library')
    addExact('status', status, 'status')
    addExact('source', source, 'source')
    addExact('lifecycle', lifecycle, 'lifecycle')
    addExact('category', category, 'category')
    addExact('body_digest', input.bodyDigest, 'bodyDigest')
    // Match before pagination: newer keyword matches must not displace a duplicate.
    if (input.exactName !== undefined) {
      where.push('trim(a.name) = trim(?) COLLATE NOCASE')
      params.push(input.exactName)
    }

    const tagMatch = words => {
      params.push(...words)
      return `EXISTS (SELECT 1 FROM tags t WHERE t.rel = a.rel AND t.tag IN (${words.map(()=>'?').join(',')}))`
    }
    const matchText = token => {
      params.push(`%${escapeLike(token)}%`)
      let text = input.discoveryOnly ? "a.discovery_text LIKE ? ESCAPE '\\'" : "a.search_text LIKE ? ESCAPE '\\'"
      if (!input.metadataOnly) {
        params.push(token)
        const body = token.length <= OVERLAP
          ? 'EXISTS (SELECT 1 FROM bodies b WHERE b.rel=a.rel AND instr(b.chunk || b.tail, ?) > 0)'
          : "instr((SELECT group_concat(b.chunk, '' ORDER BY b.seq) FROM bodies b WHERE b.rel=a.rel), ?) > 0"
        text = `(${text} OR ${body})`
      }
      const words = input.expand?.(token,true)
      return words?.length ? `(${text} OR ${tagMatch(words)})` : text
    }
    let order='a.updated_at DESC, a.rel ASC', orderParams=[]
    if (input.groups) {
      // Rank concept matches ahead of records that merely share a common tag.
      const start=params.length
      const concepts=input.groups.map(g=>'('+g.toLowerCase().trim().split(/\s+/).map(matchText).join(' AND ')+')').join(' OR ')
      orderParams=params.slice(start)
      order=`CASE WHEN (${concepts}) THEN 0 ELSE 1 END, a.updated_at DESC, a.rel ASC`
      const words=[...new Set((input.anyTags??[]).flatMap(t=>input.expand?input.expand(t):[key(t)]))]
      if (words.length) where.push(`(${concepts} OR ${tagMatch(words)})`)
      else where.push(`(${concepts})`)
    }
    if (q !== undefined) {
      if (typeof q !== 'string') throw new TypeError('q 必须是字符串')
      const tokens = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
      for (const token of tokens) {
        where.push(matchText(token))
      }
      if (tokens.length && !input.groups) {
        const nameConds = tokens.map(() => "LOWER(COALESCE(a.name, '')) LIKE ? ESCAPE '\\'").join(' AND ')
        order = `CASE WHEN (${nameConds}) THEN 0 ELSE 1 END, a.updated_at DESC, a.rel ASC`
        orderParams = tokens.map(token => `%${escapeLike(token)}%`)
      }
    }
    if (tags !== undefined && tags !== null) {
      const list = Array.isArray(tags) ? tags : [tags]
      if (!list.every(tag => typeof tag === 'string')) throw new TypeError('tags 必须是字符串数组')
      for (const raw of list) {
        where.push(tagMatch(input.expand?input.expand(raw):[key(raw)]))
      }
    }
    if (limit === undefined || limit === null) limit = -1
    else if (!Number.isInteger(limit) || limit < 0) throw new RangeError('limit 必须是非负整数')
    if (offset === undefined || offset === null) offset = 0
    else if (!Number.isInteger(offset) || offset < 0) throw new RangeError('offset 必须是非负整数')
    if (allowedLibraries !== undefined && allowedLibraries !== null) {
      if (!Array.isArray(allowedLibraries) || !allowedLibraries.every(id => typeof id === 'string')) {
        throw new TypeError('allowedLibraries 必须是字符串数组')
      }
      if (allowedLibraries.length === 0) return {items: [], total: 0}
      where.push(`a.library IN (${allowedLibraries.map(() => '?').join(', ')})`)
      params.push(...allowedLibraries)
    }

    const db = this.#openRead()
    if (!db) return {items: [], total: 0}
    // Duplicate IDs are conflicts: neither row is searchable.
    where.push('NOT EXISTS (SELECT 1 FROM assets d WHERE d.id = a.id AND d.rel <> a.rel)')
    const condition = where.length ? `WHERE ${where.join(' AND ')}` : ''
    let totalRow
    try {
      totalRow = db.prepare(`SELECT COUNT(*) AS total FROM assets a ${condition}`).get(...params)
    } catch (err) {
      if (err && (err.code === 'CACHE_ERROR' || err.code === 'UNSAFE_CACHE')) throw err
      throw fail('索引缓存损坏，请重建', 'CACHE_ERROR')
    }
    const total = Number(totalRow?.total ?? 0)
    const items = []
    if (total > 0 && limit !== 0) {
      let rows
      try {
        rows = db.prepare(`SELECT a.meta AS meta, a.rel AS rel, a.version AS version, a.health AS health
          FROM assets a ${condition} ORDER BY ${order} LIMIT ? OFFSET ?`).all(...params,...orderParams, limit, offset)
      } catch (err) {
        if (err && (err.code === 'CACHE_ERROR' || err.code === 'UNSAFE_CACHE')) throw err
        throw fail('索引缓存损坏，请重建', 'CACHE_ERROR')
      }
      for (const row of rows) items.push(toItem(row))
    }
    return {items, total}
  }

  get(id) {
    if (this.#closed) throw fail('索引已关闭', 'CLOSED')
    if (typeof id !== 'string' || id.length === 0) return null
    const db = this.#openRead()
    if (!db) return null
    let rows
    try {
      rows = db.prepare('SELECT meta, rel, version, health FROM assets WHERE id = ? ORDER BY rel ASC').all(id)
    } catch (err) {
      if (err && (err.code === 'CACHE_ERROR' || err.code === 'UNSAFE_CACHE')) throw err
      throw fail('索引缓存损坏，请重建', 'CACHE_ERROR')
    }
    if (rows.length === 0) return null
    if (rows.length > 1) {
      throw fail(`资产 ID 冲突：${id}`, 'CONFLICT', {id, rels: rows.map(row => row.rel)})
    }
    return toItem(rows[0])
  }

  close() {
    if (this.#db) {
      const db = this.#db
      this.#db = null
      db.close()
    }
    this.#closed = true
  }
}
