import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {link, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, unlink, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {dirname, join} from 'node:path'
import {stringify} from 'yaml'
import {Catalog} from '../catalog.js'

const UUID = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const STAMP = '2026-01-02T03:04:05.000Z'

async function fixture(t) {
  const parent = await realpath(tmpdir())
  const base = await mkdtemp(join(parent, 'local-assets-catalog-'))
  const root = join(base, 'root')
  await mkdir(root)
  const catalogs = []
  t.after(async () => {
    for (const catalog of catalogs) {
      try { catalog.close() } catch { /* already closed */ }
    }
    await rm(base, {recursive: true, force: true})
  })
  const open = (r = root) => {
    const catalog = new Catalog(r)
    catalogs.push(catalog)
    return catalog
  }
  return {base, root, open}
}

function meta(library, overrides = {}) {
  return {
    schema_version: 1,
    id: randomUUID(),
    library,
    name: '未命名资产',
    lifecycle: 'inbox',
    tags: [],
    summary: '',
    status: 'ready',
    source: 'manual',
    notes: '',
    storage: {mode: 'managed'},
    created_at: STAMP,
    updated_at: STAMP,
    ...overrides,
  }
}

async function putAsset(root, rel, value) {
  const dir = join(root, ...rel.split('/'))
  await mkdir(dir, {recursive: true})
  const manifest = typeof value === 'string' ? value : stringify(value)
  await writeFile(join(dir, 'asset.yaml'), manifest, 'utf8')
  return dir
}

async function exists(file) {
  try {
    await lstat(file)
    return true
  } catch (err) {
    if (err.code === 'ENOENT') return false
    throw err
  }
}

test('rebuild indexes nested categories with health, versions and clean issues', async t => {
  const {root, open} = await fixture(t)
  await mkdir(join(root, 'ideas'))
  await mkdir(join(root, 'tools'))

  const alphaId = UUID(1)
  const betaId = UUID(2)
  const gammaId = UUID(3)
  const alphaDir = await putAsset(root, 'ideas/alpha-notes', meta('ideas', {
    id: alphaId,
    name: 'Alpha Notes',
    lifecycle: 'inbox',
    tags: ['AI', 'Writing'],
    summary: 'First idea',
    status: 'draft',
    source: 'manual',
    notes: 'Contains 100% detail',
  }))
  const betaIdMeta = meta('ideas', {
    id: betaId,
    name: 'Beta Button',
    lifecycle: 'active',
    tags: ['UI', 'Design'],
    summary: '界面组件',
    status: 'ready',
    source: 'import',
    notes: 'beta notes',
    custom: {author: 'Lin', palette: ['cobalt', 'sand']},
  })
  await putAsset(root, 'ideas/design/ui/beta-button', betaIdMeta)
  await putAsset(root, 'tools/gamma-tool', meta('tools', {
    id: gammaId,
    name: 'Gamma Tool',
    lifecycle: 'archived',
    tags: ['AI'],
    summary: 'CLI helper',
    status: 'ready',
    source: 'manual',
    notes: 'tool notes',
    evidence: {sha256: 'deadbeefcafe', sensitivity: 'restricted', completeness: 'partial'},
  }))
  // A nested package inside an asset directory is not another asset.
  await putAsset(root, 'ideas/alpha-notes/vendor/pkg', meta('ideas', {name: 'Nested Package'}))

  const catalog = open()
  const result = await catalog.rebuild(['ideas', 'tools'])
  assert.equal(result.count, 3)
  assert.deepEqual(result.issues, [])

  const all = catalog.search({})
  assert.equal(all.total, 3)
  assert.deepEqual(all.items.map(item => item.rel), ['ideas/alpha-notes', 'ideas/design/ui/beta-button', 'tools/gamma-tool'])
  for (const item of all.items) {
    assert.deepEqual(Object.keys(item).sort(), ['health', 'meta', 'rel', 'version'])
    assert.equal(item.health, 'ok')
    assert.match(item.version, /^[0-9a-f]{64}$/)
  }
  const alpha = catalog.get(alphaId)
  assert.deepEqual(alpha, all.items[0])
  assert.equal(alpha.meta.name, 'Alpha Notes')
  assert.equal(catalog.get(UUID(99)), null)

  assert.equal(catalog.search({library: 'ideas'}).total, 2)
  assert.equal(catalog.search({tags: ['ai']}).total, 2)
  assert.deepEqual(catalog.search({tags: ['AI', 'Writing']}).items.map(i => i.meta.id), [alphaId])
  assert.equal(catalog.search({tags: ['ai', 'missing']}).total, 0)
  assert.equal(catalog.search({tags: []}).total, 3)
  assert.deepEqual(catalog.search({lifecycle: 'active'}).items.map(i => i.meta.id), [betaId])
  assert.deepEqual(catalog.search({status: 'draft'}).items.map(i => i.meta.id), [alphaId])
  assert.deepEqual(catalog.search({source: 'import'}).items.map(i => i.meta.id), [betaId])
  assert.deepEqual(catalog.search({category: 'design/ui'}).items.map(i => i.meta.id), [betaId])
  assert.deepEqual(catalog.search({category: ''}).items.map(i => i.meta.id), [alphaId, gammaId])

  assert.deepEqual(catalog.search({q: 'ALPHA'}).items.map(i => i.meta.id), [alphaId])
  assert.deepEqual(catalog.search({q: 'alpha notes'}).items.map(i => i.meta.id), [alphaId])
  assert.deepEqual(catalog.search({q: '100%'}).items.map(i => i.meta.id), [alphaId])
  assert.deepEqual(catalog.search({q: 'cobalt'}).items.map(i => i.meta.id), [betaId])
  // Evidence content and stored entry names are not part of the description index.
  assert.equal(catalog.search({q: 'deadbeefcafe'}).total, 0)
  assert.equal(catalog.search({q: 'restricted'}).total, 0)
  assert.equal(catalog.search({q: 'contains missing'}).total, 0)
  // Discovery search includes notes and source, excludes custom/evidence, and supports empty group tags.
  assert.deepEqual(catalog.search({q: '100%', discoveryOnly: true}).items.map(i => i.meta.id), [alphaId])
  assert.deepEqual(catalog.search({q: 'import', discoveryOnly: true}).items.map(i => i.meta.id), [betaId])
  assert.equal(catalog.search({q: 'cobalt', discoveryOnly: true}).total, 0)
  assert.deepEqual(catalog.search({groups: ['alpha notes', 'missing'], anyTags: []}).items.map(i => i.meta.id), [alphaId])

  assert.equal(catalog.search({allowedLibraries: ['ideas']}).total, 2)
  assert.deepEqual(catalog.search({allowedLibraries: ['tools']}).items.map(i => i.meta.id), [gammaId])
  assert.equal(catalog.search({allowedLibraries: []}).total, 0)
  assert.equal(catalog.search({library: 'tools', allowedLibraries: ['ideas']}).total, 0)
  assert.equal(catalog.search({library: 'ideas', allowedLibraries: ['ideas', 'tools']}).total, 2)

  const page = catalog.search({limit: 1, offset: 1})
  assert.equal(page.total, 3)
  assert.deepEqual(page.items.map(i => i.rel), ['ideas/design/ui/beta-button'])
  const limited = catalog.search({limit: 0})
  assert.deepEqual(limited, {items: [], total: 3})
  const beyond = catalog.search({offset: 99})
  assert.deepEqual(beyond, {items: [], total: 3})

  assert.throws(() => catalog.search({q: 5}), TypeError)
  assert.throws(() => catalog.search({tags: [1]}), TypeError)
  assert.throws(() => catalog.search({allowedLibraries: 'ideas'}), TypeError)
  assert.throws(() => catalog.search({allowedLibraries: [1]}), TypeError)
  assert.throws(() => catalog.search({library: 1}), TypeError)
  assert.throws(() => catalog.search({limit: -1}), RangeError)
  assert.throws(() => catalog.search({limit: 1.5}), RangeError)
  assert.throws(() => catalog.search({offset: -1}), RangeError)
  assert.throws(() => catalog.search(null), TypeError)

  // The asset package and its nested contents were never modified.
  assert.equal(await exists(join(alphaDir, 'vendor', 'pkg', 'asset.yaml')), true)
})

test('search ranks title matches first and sorts ties by updated_at desc then rel asc', async t => {
  const {root, open} = await fixture(t)
  await mkdir(join(root, 'ideas'))
  const oldTitle = UUID(11), newNotes = UUID(12), newTitle = UUID(13)
  await putAsset(root, 'ideas/a-old-title', meta('ideas', {
    id: oldTitle, name: 'Redis cache guide', notes: '', updated_at: '2026-01-01T00:00:00Z',
  }))
  await putAsset(root, 'ideas/b-new-notes', meta('ideas', {
    id: newNotes, name: 'Backend notes', notes: 'Mentions redis cache', updated_at: '2026-03-01T00:00:00Z',
  }))
  await putAsset(root, 'ideas/c-new-title', meta('ideas', {
    id: newTitle, name: 'Redis cache v2', notes: '', updated_at: '2026-02-01T00:00:00Z',
  }))
  const catalog = open()
  await catalog.rebuild(['ideas'])
  assert.deepEqual(catalog.search({}).items.map(i => i.meta.id), [newNotes, newTitle, oldTitle])
  assert.deepEqual(catalog.search({q: 'redis cache', discoveryOnly: true}).items.map(i => i.meta.id), [newTitle, oldTitle, newNotes])
})

test('free-text search escapes LIKE wildcards and requires every token', async t => {
  const {root, open} = await fixture(t)
  await mkdir(join(root, 'ideas'))
  await putAsset(root, 'ideas/percent', meta('ideas', {name: '100% pure'}))
  await putAsset(root, 'ideas/under', meta('ideas', {name: '100X pure'}))
  await putAsset(root, 'ideas/score', meta('ideas', {name: 'a_b score'}))
  await putAsset(root, 'ideas/score-x', meta('ideas', {name: 'axb score'}))
  await putAsset(root, 'ideas/phrase', meta('ideas', {name: 'multi word phrase', summary: 'second token'}))
  await putAsset(root, 'ideas/backslash', meta('ideas', {name: 'back\\slash literal'}))

  const catalog = open()
  const built = await catalog.rebuild(['ideas'])
  assert.equal(built.count, 6)
  assert.deepEqual(built.issues, [])

  assert.deepEqual(catalog.search({q: '100%'}).items.map(i => i.rel), ['ideas/percent'])
  assert.deepEqual(catalog.search({q: 'a_b'}).items.map(i => i.rel), ['ideas/score'])
  assert.deepEqual(catalog.search({q: 'score'}).items.map(i => i.rel), ['ideas/score', 'ideas/score-x'])
  assert.deepEqual(catalog.search({q: 'MULTI token'}).items.map(i => i.rel), ['ideas/phrase'])
  assert.equal(catalog.search({q: 'multi missing'}).total, 0)
  assert.equal(catalog.search({q: '   '}).total, 6)
  assert.deepEqual(catalog.search({q: 'back\\slash'}).items.map(i => i.rel), ['ideas/backslash'])
})

test('health reflects managed entry and reference binding paths without reading content', async t => {
  const {base, root, open} = await fixture(t)
  await mkdir(join(root, 'ideas'))
  const bound = join(base, 'bound')
  const outside = join(base, 'outside')
  await mkdir(join(bound, 'project'), {recursive: true})
  await mkdir(outside, {recursive: true})
  await writeFile(join(bound, 'project', 'doc.md'), 'PRIVATE-BOUND-CONTENT')
  await writeFile(join(outside, 'secret.txt'), 'PRIVATE-OUTSIDE-CONTENT')
  await symlink(join(outside, 'secret.txt'), join(bound, 'project', 'link.txt'))
  await symlink(join(outside, 'gone.txt'), join(bound, 'project', 'broken.txt'))
  await symlink(outside, join(bound, 'project', 'escape-dir'))

  const ids = {}
  const add = async (name, metaValue) => {
    const value = meta('ideas', metaValue)
    ids[name] = value.id
    await putAsset(root, `ideas/${name}`, value)
  }
  const reference = (name, storage, extra = {}) => add(name, {storage: {mode: 'reference', ...storage}, ...extra})

  await reference('ref-ok', {root: 'work', path: 'project'}, {entry: 'doc.md'})
  await reference('ref-dir-ok', {root: 'work', path: 'project'})
  await reference('ref-unbound', {root: 'elsewhere', path: 'project'})
  await reference('ref-missing', {root: 'work', path: 'project/nope.md'})
  await reference('ref-entry-missing', {root: 'work', path: 'project'}, {entry: 'nope.md'})
  await reference('ref-symlink', {root: 'work', path: 'project/link.txt'})
  await reference('ref-broken-link', {root: 'work', path: 'project/broken.txt'})
  await reference('ref-escape-link', {root: 'work', path: 'project/escape-dir/secret.txt'})
  await reference('ref-bad-binding', {root: 'relative-binding', path: 'project'})
  await reference('ref-missing-root', {root: 'gone', path: 'project'})

  const managedDir = await putAsset(root, 'ideas/managed-ok', meta('ideas', {
    id: UUID(201),
    storage: {mode: 'managed'},
    entry: 'content/file.txt',
  }))
  await mkdir(join(managedDir, 'content'))
  await writeFile(join(managedDir, 'content', 'file.txt'), 'managed text')
  ids['managed-ok'] = UUID(201)
  const missingDir = await putAsset(root, 'ideas/managed-missing', meta('ideas', {
    id: UUID(202),
    storage: {mode: 'managed'},
    entry: 'content/nope.txt',
  }))
  ids['managed-missing'] = UUID(202)
  assert.equal(await exists(missingDir), true)
  const linkDir = await putAsset(root, 'ideas/managed-link', meta('ideas', {
    id: UUID(203),
    storage: {mode: 'managed'},
    entry: 'content/link.txt',
  }))
  await mkdir(join(linkDir, 'content'))
  await symlink(join(outside, 'secret.txt'), join(linkDir, 'content', 'link.txt'))
  ids['managed-link'] = UUID(203)
  await add('managed-no-entry', {storage: {mode: 'managed'}, name: 'plain managed'})

  const bindings = {
    work: bound,
    'relative-binding': 'relative/dir',
    gone: join(base, 'does-not-exist'),
  }
  const catalog = open()
  const built = await catalog.rebuild(['ideas'], bindings)
  assert.equal(built.count, Object.keys(ids).length)
  assert.deepEqual(built.issues, [])

  const expected = {
    'ref-ok': 'ok',
    'ref-dir-ok': 'ok',
    'ref-unbound': 'unbound',
    'ref-missing': 'missing',
    'ref-entry-missing': 'missing',
    'ref-symlink': 'unsafe',
    'ref-broken-link': 'unsafe',
    'ref-escape-link': 'unsafe',
    'ref-bad-binding': 'unsafe',
    'ref-missing-root': 'missing',
    'managed-ok': 'ok',
    'managed-missing': 'missing',
    'managed-link': 'unsafe',
    'managed-no-entry': 'ok',
  }
  for (const [name, health] of Object.entries(expected)) {
    assert.equal(catalog.get(ids[name]).health, health, `${name} health`)
  }
  // Output of the referenced file is never copied into the index.
  assert.equal(catalog.search({q: 'PRIVATE'}).total, 0)
  assert.equal(catalog.search({q: 'secret'}).total, 0)

  // Without bindings every configured external root is reported as unbound.
  const fresh = open()
  const unbound = await fresh.rebuild(['ideas'])
  assert.equal(unbound.count, Object.keys(ids).length)
  assert.equal(fresh.get(ids['ref-ok']).health, 'unbound')
  assert.equal(fresh.get(ids['managed-ok']).health, 'ok')
  assert.deepEqual(unbound.issues, [])
})

test('structural anomalies are reported as issues and never indexed', async t => {
  const {base, root, open} = await fixture(t)
  await mkdir(join(root, 'ideas'))
  await mkdir(join(root, 'tools'))

  const good = meta('ideas', {id: UUID(301), name: 'Good Asset'})
  await putAsset(root, 'ideas/good', good)

  await putAsset(root, 'ideas/bad-yaml', ': : [\nnot: valid: yaml')
  await putAsset(root, 'ideas/bad-shape', 'schema_version: 1\nname: missing everything\n')
  await putAsset(root, 'ideas/wrong-library', meta('tools', {id: UUID(302), name: 'Misfiled'}))

  // Symlinked content is skipped, never followed.
  const outside = join(base, 'outside')
  await mkdir(join(outside, 'project'), {recursive: true})
  const outsideAsset = meta('tools', {id: UUID(303), name: 'Outside Asset'})
  await writeFile(join(outside, 'project', 'asset.yaml'), stringify(outsideAsset))
  await symlink(join(outside, 'project'), join(root, 'tools', 'linked'))
  await mkdir(join(root, 'tools', 'sym-manifest'))
  await symlink(join(outside, 'project', 'asset.yaml'), join(root, 'tools', 'sym-manifest', 'asset.yaml'))

  // A hardlinked manifest is not a single-link regular package file.
  const hardlinkSource = join(base, 'hardlink-source.yaml')
  await writeFile(hardlinkSource, stringify(meta('tools', {id: UUID(305), name: 'Hardlinked Asset'})))
  await mkdir(join(root, 'tools', 'hardlinked'))
  await link(hardlinkSource, join(root, 'tools', 'hardlinked', 'asset.yaml'))

  // A symlinked library directory itself must not be traversed.
  await mkdir(join(outside, 'whole-lib'), {recursive: true})
  await writeFile(join(outside, 'whole-lib', 'asset.yaml'), stringify(meta('custom', {id: UUID(304)})))
  await symlink(join(outside, 'whole-lib'), join(root, 'custom'))

  const catalog = open()
  const built = await catalog.rebuild(['ideas', 'tools', 'custom', 'absent', '../outside'])
  assert.equal(built.count, 1)
  assert.deepEqual(catalog.search({}).items.map(i => i.meta.id), [good.id])
  assert.equal(catalog.get(UUID(302)), null)
  assert.equal(catalog.get(UUID(303)), null)
  assert.equal(catalog.get(UUID(304)), null)

  for (const issue of built.issues) {
    assert.equal(typeof issue.rel, 'string')
    assert.equal(typeof issue.reason, 'string')
    assert.match(issue.reason, /[\u3400-\u9fff]/u)
  }
  const has = (rel, pattern) => built.issues.some(issue => issue.rel === rel && pattern.test(issue.reason))
  assert.equal(has('ideas/bad-yaml', /清单无效/), true)
  assert.equal(has('ideas/bad-shape', /清单无效/), true)
  // store.load validates library placement and rejects the mismatched manifest;
  // catalog also keeps its own defensive mismatch check.
  assert.equal(has('ideas/wrong-library', /库标识与目录不一致|清单无效/), true)
  assert.equal(has('tools/linked', /符号链接/), true)
  assert.equal(has('tools/sym-manifest', /清单文件是符号链接/), true)
  assert.equal(has('tools/hardlinked', /清单无效/), true)
  assert.equal(has('custom', /符号链接/), true)
  assert.equal(has('absent', /库目录不存在/), true)
  assert.equal(has('../outside', /库标识无效/), true)
  assert.equal(built.issues.some(issue => issue.rel === 'ideas/good'), false)

  // Nothing outside the root was touched.
  assert.equal(await readFile(join(outside, 'project', 'asset.yaml'), 'utf8'), stringify(outsideAsset))
})

test('duplicate IDs hide every conflicting row and get throws conflict error', async t => {
  const {root, open} = await fixture(t)
  await mkdir(join(root, 'ideas'))
  await mkdir(join(root, 'tools'))
  const dupId = UUID(401)
  const dupId2 = UUID(403)
  const uniqueId = UUID(402)
  await putAsset(root, 'ideas/dup-one', meta('ideas', {id: dupId, name: 'Duplicate One'}))
  await putAsset(root, 'tools/group/dup-two', meta('tools', {id: dupId, name: 'Duplicate Two'}))
  await putAsset(root, 'ideas/unique', meta('ideas', {id: uniqueId, name: 'Unique Asset'}))

  const catalog = open()
  const built = await catalog.rebuild(['ideas', 'tools'])
  assert.equal(built.count, 1)
  assert.deepEqual(catalog.search({}).items.map(i => i.meta.id), [uniqueId])
  assert.equal(catalog.search({q: 'duplicate'}).total, 0)
  assert.equal(catalog.search({library: 'tools'}).total, 0)
  assert.equal(catalog.get(uniqueId).meta.name, 'Unique Asset')
  assert.equal(built.issues.filter(i => i.reason === '资产 ID 重复').length, 2)
  assert.throws(() => catalog.get(dupId), err => {
    assert.equal(err.code, 'CONFLICT')
    assert.equal(err.id, dupId)
    assert.deepEqual(err.rels, ['ideas/dup-one', 'tools/group/dup-two'])
    return true
  })

  // Removing one copy externally resolves the conflict after a rebuild.
  await rm(join(root, 'tools', 'group', 'dup-two'), {recursive: true})
  const next = await catalog.rebuild(['ideas', 'tools'])
  assert.equal(next.count, 2)
  assert.deepEqual(next.issues, [])
  assert.equal(catalog.get(dupId).rel, 'ideas/dup-one')
  assert.equal(catalog.search({}).total, 2)

  // A different duplicate pair in the same library is also excluded.
  await putAsset(root, 'ideas/pair-a', meta('ideas', {id: dupId2, name: 'Untitled Pair'}))
  await putAsset(root, 'ideas/pair-b', meta('ideas', {id: dupId2, name: 'Untitled Pair'}))
  const paired = await catalog.rebuild(['ideas', 'tools'])
  assert.equal(paired.count, 2)
  assert.throws(() => catalog.get(dupId2), err => err.code === 'CONFLICT')
  assert.equal(catalog.search({q: 'untitled'}).total, 0)
})

test('external modifications appear only after rebuild and stale cache is replaced', async t => {
  const {root, open} = await fixture(t)
  await mkdir(join(root, 'ideas'))
  const idA = UUID(501)
  const idB = UUID(502)
  const idC = UUID(503)
  await putAsset(root, 'ideas/alpha', meta('ideas', {id: idA, name: 'Original Title', tags: ['old']}))
  const dirB = await putAsset(root, 'ideas/beta', meta('ideas', {id: idB, name: 'Removed Later'}))
  const catalog = open()
  const first = await catalog.rebuild(['ideas'])
  assert.equal(first.count, 2)
  const oldVersion = catalog.get(idA).version
  assert.equal(catalog.search({q: 'original'}).total, 1)
  assert.equal(catalog.search({q: 'renamed'}).total, 0)

  // Modify one manifest outside the plugin, delete another and add a third.
  const renamed = meta('ideas', {id: idA, name: 'Renamed Title', tags: ['fresh']})
  await writeFile(join(root, 'ideas', 'alpha', 'asset.yaml'), stringify(renamed), 'utf8')
  await rm(dirB, {recursive: true})
  await putAsset(root, 'ideas/gamma', meta('ideas', {id: idC, name: 'Newcomer'}))
  assert.equal(catalog.search({q: 'renamed'}).total, 0)

  const second = await catalog.rebuild(['ideas'])
  assert.equal(second.count, 2)
  assert.deepEqual(second.issues, [])
  assert.equal(catalog.search({q: 'original'}).total, 0)
  assert.deepEqual(catalog.search({q: 'renamed'}).items.map(i => i.meta.id), [idA])
  assert.equal(catalog.get(idA).meta.name, 'Renamed Title')
  assert.notEqual(catalog.get(idA).version, oldVersion)
  assert.deepEqual(catalog.search({tags: ['fresh']}).items.map(i => i.meta.id), [idA])
  assert.equal(catalog.get(idB), null)
  assert.equal(catalog.get(idC).meta.name, 'Newcomer')

  // A new Catalog instance sees the same rebuilt index.
  const reader = open()
  assert.equal(reader.search({}).total, 2)
  assert.equal(reader.get(idA).meta.name, 'Renamed Title')
})

test('cache symlinks are never opened or written through', async t => {
  const {base, root, open} = await fixture(t)
  await mkdir(join(root, 'ideas'))
  const id = UUID(601)
  await putAsset(root, 'ideas/item', meta('ideas', {id, name: 'Cached Item'}))

  // 1. .cache itself is a symlink to an outside directory.
  const outsideCache = join(base, 'outside-cache')
  await mkdir(outsideCache)
  const sentinel = join(outsideCache, 'sentinel.txt')
  await writeFile(sentinel, 'UNCHANGED')
  await symlink(outsideCache, join(root, '.cache'))
  const catalog = open()
  await assert.rejects(catalog.rebuild(['ideas']), err => err.code === 'UNSAFE_CACHE')
  assert.throws(() => catalog.search({}), err => err.code === 'UNSAFE_CACHE')
  assert.deepEqual(await readdir(outsideCache), ['sentinel.txt'])
  assert.equal(await readFile(sentinel, 'utf8'), 'UNCHANGED')
  await unlink(join(root, '.cache'))

  // 2. Build a real cache, then replace the database file with a symlink.
  const built = await catalog.rebuild(['ideas'])
  assert.equal(built.count, 1)
  const dbPath = join(root, '.cache', 'catalog.sqlite')
  assert.equal((await lstat(dbPath)).isFile(), true)
  await unlink(dbPath)
  const outsideDb = join(base, 'outside.sqlite')
  await writeFile(outsideDb, 'NOT A REAL DATABASE')
  await symlink(outsideDb, dbPath)
  const reader = open()
  assert.throws(() => reader.search({}), err => err.code === 'UNSAFE_CACHE')
  assert.throws(() => reader.get(id), err => err.code === 'UNSAFE_CACHE')
  assert.equal(await readFile(outsideDb, 'utf8'), 'NOT A REAL DATABASE')

  // Rebuild replaces the link entry itself; the outside target is untouched.
  const rebuilt = await catalog.rebuild(['ideas'])
  assert.equal(rebuilt.count, 1)
  assert.equal((await lstat(dbPath)).isFile(), true)
  assert.equal(await readFile(outsideDb, 'utf8'), 'NOT A REAL DATABASE')
  assert.equal(catalog.search({}).total, 1)

  // A symlinked SQLite sidecar is unlinked itself, never followed or written.
  const sidecarTarget = join(base, 'outside-sidecar')
  await writeFile(sidecarTarget, 'SIDECAR SENTINEL')
  const sidecarLink = join(root, '.cache', 'catalog.sqlite-wal')
  await symlink(sidecarTarget, sidecarLink)
  const rebuiltAgain = await catalog.rebuild(['ideas'])
  assert.equal(rebuiltAgain.count, 1)
  assert.equal(await exists(sidecarLink), false)
  assert.equal(await readFile(sidecarTarget, 'utf8'), 'SIDECAR SENTINEL')
  assert.equal(catalog.search({}).total, 1)

  // 3. A directory occupying the database path is refused.
  const root3 = join(base, 'root3')
  await mkdir(root3)
  await mkdir(join(root3, '.cache'))
  await mkdir(join(root3, '.cache', 'catalog.sqlite'))
  await assert.rejects(open(root3).rebuild([]), err => err.code === 'UNSAFE_CACHE')

  // 4. .cache being a regular file is refused.
  const root4 = join(base, 'root4')
  await mkdir(root4)
  await writeFile(join(root4, '.cache'), 'plain file')
  await assert.rejects(open(root4).rebuild([]), err => err.code === 'UNSAFE_CACHE')
  assert.equal(await readFile(join(root4, '.cache'), 'utf8'), 'plain file')
})

test('a failed cache write leaves the previous index intact', async t => {
  const {root, open} = await fixture(t)
  await mkdir(join(root, 'ideas'))
  const id = UUID(701)
  await putAsset(root, 'ideas/item', meta('ideas', {id, name: 'Stable Before Failure'}))
  const catalog = open()
  assert.equal((await catalog.rebuild(['ideas'])).count, 1)
  assert.equal(catalog.search({}).total, 1)
  const dbPath = join(root, '.cache', 'catalog.sqlite')
  const previousBytes = await readFile(dbPath)

  // Externally change the manifest, then make a sidecar path impossible to clear.
  await writeFile(join(root, 'ideas', 'item', 'asset.yaml'), stringify(meta('ideas', {id, name: 'Changed After Failure'})), 'utf8')
  await mkdir(join(root, '.cache', 'catalog.sqlite-wal'))
  await assert.rejects(catalog.rebuild(['ideas']), err => err.code === 'UNSAFE_CACHE')
  const cacheEntries = await readdir(join(root, '.cache'))
  assert.equal(cacheEntries.filter(name => name.endsWith('.tmp')).length, 0)
  assert.deepEqual(await readFile(dbPath), previousBytes)

  await rm(join(root, '.cache', 'catalog.sqlite-wal'), {recursive: true})
  assert.equal(catalog.search({}).total, 1)
  assert.equal(catalog.get(id).meta.name, 'Stable Before Failure')
  const reader = open()
  assert.equal(reader.search({}).total, 1)
  assert.equal(reader.get(id).meta.name, 'Stable Before Failure')
})

test('empty catalog, input validation and closed lifecycle', async t => {
  const {root, open} = await fixture(t)
  const catalog = open()
  assert.deepEqual(catalog.search({}), {items: [], total: 0})
  assert.equal(catalog.get(UUID(801)), null)

  await assert.rejects(catalog.rebuild('ideas'), TypeError)
  await assert.rejects(catalog.rebuild(['ideas'], []), TypeError)
  const empty = await catalog.rebuild([])
  assert.deepEqual(empty, {count: 0, issues: []})
  assert.deepEqual(catalog.search({}), {items: [], total: 0})
  assert.equal(catalog.get(UUID(801)), null)

  // Rebuilding the same library set is idempotent.
  await mkdir(join(root, 'ideas'))
  const built = await catalog.rebuild(['ideas', 'ideas'])
  assert.deepEqual(built, {count: 0, issues: []})

  catalog.close()
  catalog.close()
  assert.throws(() => catalog.search({}), err => err.code === 'CLOSED')
  assert.throws(() => catalog.get(UUID(801)), err => err.code === 'CLOSED')
  await assert.rejects(catalog.rebuild([]), err => err.code === 'CLOSED')
})

test('corrupt cache requires rebuild and is not silently treated as empty', async t => {
  const {root, open} = await fixture(t)
  await mkdir(join(root, 'ideas'))
  const id = UUID(901)
  await putAsset(root, 'ideas/item', meta('ideas', {id, name: 'Before Corruption'}))
  const builder = open()
  assert.equal((await builder.rebuild(['ideas'])).count, 1)

  await writeFile(join(root, '.cache', 'catalog.sqlite'), 'garbage that is not sqlite')
  const reader = open()
  assert.throws(() => reader.search({}), err => err.code === 'CACHE_ERROR')
  assert.throws(() => reader.get(id), err => err.code === 'CACHE_ERROR')

  const repaired = await reader.rebuild(['ideas'])
  assert.equal(repaired.count, 1)
  assert.equal(reader.get(id).meta.name, 'Before Corruption')
})

test('search filters by single or multiple asset ids while keeping item shape unchanged', async t => {
  const {root, open} = await fixture(t)
  await mkdir(join(root, 'ideas'))
  await mkdir(join(root, 'tools'))
  const idA = UUID(911)
  const idB = UUID(912)
  const idC = UUID(913)
  await putAsset(root, 'ideas/a', meta('ideas', {id: idA, name: 'Shared Alpha', notes: 'needle'}))
  await putAsset(root, 'ideas/b', meta('ideas', {id: idB, name: 'Shared Beta', notes: 'needle'}))
  await putAsset(root, 'tools/c', meta('tools', {id: idC, name: 'Shared Gamma', notes: 'needle'}))

  const catalog = open()
  assert.equal((await catalog.rebuild(['ideas', 'tools'])).count, 3)

  const single = catalog.search({id: idA, q: 'needle'})
  assert.equal(single.total, 1)
  assert.deepEqual(single.items.map(i => i.meta.id), [idA])
  assert.deepEqual(Object.keys(single.items[0]).sort(), ['health', 'meta', 'rel', 'version'])

  const multi = catalog.search({id: [idA, idC], q: 'needle'})
  assert.equal(multi.total, 2)
  assert.deepEqual(multi.items.map(i => i.meta.id).sort(), [idA, idC])

  const empty = catalog.search({id: [], q: 'needle'})
  assert.deepEqual(empty, {items: [], total: 0})

  assert.throws(() => catalog.search({id: 123}), TypeError)
  assert.throws(() => catalog.search({id: [idA, 456]}), TypeError)
})
