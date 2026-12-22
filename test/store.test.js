import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash, randomUUID} from 'node:crypto'
import {
  chmod, link, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rm, stat,
  symlink, unlink, writeFile,
} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {stringify as yamlStringify} from 'yaml'
import {zipSync, strToU8} from 'fflate'
import {
  MAX_ENTRY_BYTES, StoreError, atomicConfig, load, publish, readEntry, readPending, savePending,
} from '../store.js'

const NOW = '2026-01-02T03:04:05.678Z'
const LATER = '2026-01-02T04:05:06.789Z'
const sha = value => createHash('sha256').update(value).digest('hex')

async function setup(t) {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'dsh-local-assets-store-')))
  t.after(() => rm(base, {recursive: true, force: true}))
  const root = join(base, 'root')
  const outside = join(base, 'outside')
  await mkdir(root)
  await mkdir(outside)
  return {base, root, outside}
}

function meta(overrides = {}) {
  return {
    schema_version: 1,
    id: randomUUID(),
    library: 'ideas',
    name: 'Synthetic idea',
    lifecycle: 'inbox',
    tags: [],
    storage: {mode: 'managed'},
    created_at: NOW,
    updated_at: NOW,
    ...overrides,
  }
}

function config() {
  const all = {search: true, read: true, plan: true}
  return {
    schema_version: 1,
    libraries: [
      {id: 'ideas', name: 'Ideas', instructions: '', required: [], permissions: {...all}},
      {id: 'experience', name: 'Experience', instructions: 'cite evidence', required: ['summary'],
        permissions: {search: true, read: false, plan: false}},
    ],
    global: {instructions: 'local only', required: [], permissions: {...all}},
  }
}

async function rejectsCode(fn, code) {
  await assert.rejects(fn, error => {
    assert.ok(error instanceof StoreError, `expected StoreError, got ${error}`)
    assert.equal(error.code, code, error.message)
    return true
  })
}

async function missing(path) {
  await assert.rejects(() => lstat(path), error => {
    assert.equal(error.code, 'ENOENT')
    return true
  })
}

async function writeAsset(root, rel, value) {
  const dir = join(root, ...rel.split('/'))
  await mkdir(dir, {recursive: true})
  const bytes = typeof value === 'string' || Buffer.isBuffer(value)
    ? value
    : yamlStringify(value)
  await writeFile(join(dir, 'asset.yaml'), bytes)
  return dir
}

async function tempIsEmpty(root) {
  try {
    assert.deepEqual(await readdir(join(root, '.system', 'tmp')), [])
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
}

test('load returns a validated row with raw manifest digest and unknown fields', async t => {
  const {root} = await setup(t)
  const valid = meta({
    library: 'ideas',
    name: 'Load fixture',
    tags: ['one', 'two'],
    kind: 'note',
    custom: {nested: {flag: true, count: 2}, list: ['a', 'b']},
    relations: [{type: 'related', id: randomUUID()}],
  })
  const bytes = Buffer.from(`# comment participates in raw digest\n${yamlStringify(valid)}`, 'utf8')
  await writeAsset(root, 'ideas/design/fixture', bytes)
  const row = await load(root, 'ideas/design/fixture')
  assert.equal(row.rel, 'ideas/design/fixture')
  assert.equal(row.version, sha(bytes))
  assert.deepEqual(row.meta, valid)
})

test('load rejects invalid rel, malformed metadata, and duplicate YAML keys', async t => {
  const {root} = await setup(t)
  await mkdir(join(root, 'ideas'))
  for (const rel of ['', 'ideas', '/ideas/x', '../ideas/x', 'ideas/../x', 'ideas/a/b\\c',
    'Ideas/x', 'ideas/a_b', 'ideas//x', 'ideas/x/']) {
    await rejectsCode(() => load(root, rel), 'STORE_VALIDATION')
  }

  const cases = [
    meta({schema_version: 2}),
    meta({id: 'not-a-uuid'}),
    meta({id: randomUUID().toUpperCase()}),
    meta({library: 'tools'}),
    meta({name: ''}),
    meta({name: '   '}),
    meta({lifecycle: 'deleted'}),
    meta({tags: ['dup', 'dup']}),
    meta({tags: [' padded ']}),
    meta({summary: 12}),
    meta({notes: 'x'.repeat(16001)}),
    meta({storage: {mode: 'managed', extra: true}}),
    meta({storage: {mode: 'reference', root: 'work', path: '../escape'}}),
    meta({storage: {mode: 'reference', root: 'Work', path: 'project'}}),
    meta({storage: {mode: 'reference', root: 'work', path: 'project', extra: 1}}),
    meta({entry: 'asset.yaml'}),
    meta({entry: 'evidence/manifest.json'}),
    meta({entry: 'content/../asset.yaml'}),
    meta({created_at: '2026-01-02'}),
    meta({updated_at: 'not-a-time'}),
  ]
  for (let i = 0; i < cases.length; i++) {
    const rel = `ideas/invalid-${i}`
    await writeAsset(root, rel, cases[i])
    await rejectsCode(() => load(root, rel), 'STORE_VALIDATION')
  }

  const dup = 'schema_version: 1\nschema_version: 1\n'
  await writeAsset(root, 'ideas/duplicate-yaml', dup)
  await rejectsCode(() => load(root, 'ideas/duplicate-yaml'), 'STORE_VALIDATION')

  await writeAsset(root, 'ideas/not-utf8', Buffer.from([0xff, 0xfe, 0x00, 0x61]))
  await rejectsCode(() => load(root, 'ideas/not-utf8'), 'STORE_VALIDATION')

  await mkdir(join(root, 'ideas', 'missing-manifest'))
  await rejectsCode(() => load(root, 'ideas/missing-manifest'), 'STORE_NOT_FOUND')
})

test('load refuses symlinked paths and hardlinked manifests', async t => {
  const {root, outside} = await setup(t)
  const valid = meta({name: 'Filesystem fixture'})
  await writeAsset(root, 'ideas/good', valid)
  assert.equal((await load(root, 'ideas/good')).meta.name, valid.name)

  await symlink(join(root, 'ideas'), join(root, 'alias-library'))
  await rejectsCode(() => load(root, 'alias-library/good'), 'STORE_UNSAFE')

  await symlink(join(root, 'ideas', 'good'), join(root, 'ideas', 'alias-asset'))
  await rejectsCode(() => load(root, 'ideas/alias-asset'), 'STORE_UNSAFE')

  const external = join(outside, 'external.yaml')
  await writeFile(external, yamlStringify(valid))
  const symDir = join(root, 'ideas', 'symlink-manifest')
  await mkdir(symDir)
  await symlink(external, join(symDir, 'asset.yaml'))
  await rejectsCode(() => load(root, 'ideas/symlink-manifest'), 'STORE_UNSAFE')

  const hardDir = join(root, 'ideas', 'hardlink-manifest')
  await mkdir(hardDir)
  await writeFile(join(hardDir, 'asset.yaml'), yamlStringify(valid))
  await link(join(hardDir, 'asset.yaml'), join(outside, 'manifest-second-link'))
  await rejectsCode(() => load(root, 'ideas/hardlink-manifest'), 'STORE_UNSAFE')
})

test('publish create is exclusive, builds category dirs, and supports metadata-only assets', async t => {
  const {root} = await setup(t)
  const rel = 'tools/design/deep/note-one'
  const input = meta({
    library: 'tools',
    name: 'Metadata only',
    kind: 'note',
    x_legacy: {keep: 'yes'},
    custom: {nested: [1, 2, 3]},
  })
  const row = await publish(root, {rel, meta: input})
  const manifest = join(root, ...rel.split('/'), 'asset.yaml')
  const bytes = await readFile(manifest)
  assert.equal(row.rel, rel)
  assert.equal(row.version, sha(bytes))
  assert.deepEqual(row.meta, input)
  assert.deepEqual(await load(root, rel), row)
  await missing(join(root, ...rel.split('/'), 'content'))

  // A second create with the same rel must never replace the winner.
  await rejectsCode(() => publish(root, {
    rel, meta: meta({library: 'tools', name: 'Unexpected overwrite'}),
  }), 'STORE_CONFLICT')
  assert.deepEqual(await readFile(manifest), bytes)
  assert.equal((await load(root, rel)).meta.name, 'Metadata only')

  // A pre-existing directory is not ours to overwrite either.
  const occupied = 'tools/occupied'
  await mkdir(join(root, ...occupied.split('/')), {recursive: true})
  await rejectsCode(() => publish(root, {rel: occupied, meta: meta({library: 'tools'})}), 'STORE_CONFLICT')
  assert.deepEqual(await readdir(join(root, ...occupied.split('/'))), [])

  await rejectsCode(() => publish(root, {
    rel: 'tools/invalid-create', meta: meta({schema_version: 9, library: 'tools'}),
  }), 'STORE_VALIDATION')
  await missing(join(root, 'tools', 'invalid-create'))
})

test('publish refuses to nest inside a valid or malformed asset package', async t => {
  const {root} = await setup(t)
  const parentRel = 'ideas/parent'
  const parent = await publish(root, {rel: parentRel, meta: meta()})
  const parentBytes = await readFile(join(root, ...parentRel.split('/'), 'asset.yaml'))
  await rejectsCode(() => publish(root, {
    rel: `${parentRel}/child`, meta: meta(),
  }), 'STORE_VALIDATION')
  await missing(join(root, ...parentRel.split('/'), 'child'))
  assert.deepEqual(await readFile(join(root, ...parentRel.split('/'), 'asset.yaml')), parentBytes)
  assert.ok(parent.version)

  const badDir = join(root, 'ideas', 'bad-package')
  await mkdir(badDir)
  await writeFile(join(badDir, 'asset.yaml'), 'not: [valid yaml')
  await rejectsCode(() => publish(root, {
    rel: 'ideas/bad-package/child', meta: meta(),
  }), 'STORE_VALIDATION')
  await missing(join(badDir, 'child'))

  const linkDir = join(root, 'ideas', 'dangling-package')
  await mkdir(linkDir)
  await symlink(join(root, 'nowhere'), join(linkDir, 'asset.yaml'))
  await rejectsCode(() => publish(root, {
    rel: 'ideas/dangling-package/child', meta: meta(),
  }), 'STORE_VALIDATION')
  await missing(join(linkDir, 'child'))
})

test('regular attachments are copied, digest-checked, and explicit-entry bound', async t => {
  const {root, outside} = await setup(t)
  const body = '# Note\n你好\n'
  const source = join(outside, '我的 笔记.md')
  await writeFile(source, body)
  const digest = sha(body)
  const rel = 'ideas/regular'
  const row = await publish(root, {
    rel,
    meta: meta({name: 'Note with file'}),
    attachment: {source, name: '我的 笔记.md', digest, evidence: false},
  })
  assert.equal(row.meta.entry, 'content/我的 笔记.md')
  assert.equal(await readFile(join(root, ...rel.split('/'), 'content', '我的 笔记.md'), 'utf8'), body)
  assert.equal(await readFile(source, 'utf8'), body)
  assert.equal(await readEntry(root, row, {}), body)
  assert.deepEqual(await load(root, rel), row)

  const explicit = `content/${'explicit.txt'}`
  const explicitSource = join(outside, 'explicit.txt')
  await writeFile(explicitSource, 'explicit')
  const row2 = await publish(root, {
    rel: 'ideas/explicit',
    meta: meta({entry: explicit}),
    attachment: {source: explicitSource, name: 'explicit.txt', digest: sha('explicit'), evidence: false},
  })
  assert.equal(row2.meta.entry, explicit)

  await rejectsCode(() => publish(root, {
    rel: 'ideas/mismatch',
    meta: meta({entry: 'content/other.txt'}),
    attachment: {source: explicitSource, name: 'explicit.txt', digest: sha('explicit'), evidence: false},
  }), 'STORE_VALIDATION')
  await missing(join(root, 'ideas', 'mismatch'))

  await rejectsCode(() => publish(root, {
    rel: 'ideas/no-content-backing',
    meta: meta({entry: 'content/missing.txt'}),
  }), 'STORE_VALIDATION')
  await missing(join(root, 'ideas', 'no-content-backing'))

  const refMeta = meta({library: 'tools', storage: {mode: 'reference', root: 'work', path: 'project'}})
  await rejectsCode(() => publish(root, {
    rel: 'tools/ref-with-file',
    meta: refMeta,
    attachment: {source: explicitSource, name: 'explicit.txt', digest: sha('explicit'), evidence: false},
  }), 'STORE_VALIDATION')
  await missing(join(root, 'tools', 'ref-with-file'))
})

test('attachment failures leave no asset or staging residue', async t => {
  const {root, outside} = await setup(t)
  const source = join(outside, 'payload.txt')
  await writeFile(source, 'payload')
  const digest = sha('payload')

  await rejectsCode(() => publish(root, {
    rel: 'ideas/wrong-digest',
    meta: meta(),
    attachment: {source, name: 'payload.txt', digest: sha('different'), evidence: false},
  }), 'STORE_DIGEST_MISMATCH')
  await missing(join(root, 'ideas', 'wrong-digest'))
  await tempIsEmpty(root)

  const sourceLink = join(outside, 'source-link.txt')
  await symlink(source, sourceLink)
  await rejectsCode(() => publish(root, {
    rel: 'ideas/source-symlink',
    meta: meta(),
    attachment: {source: sourceLink, name: 'source-link.txt', digest, evidence: false},
  }), 'STORE_UNSAFE')

  const hardSource = join(outside, 'source-hard.txt')
  await link(source, hardSource)
  await rejectsCode(() => publish(root, {
    rel: 'ideas/source-hardlink',
    meta: meta(),
    attachment: {source: hardSource, name: 'source-hard.txt', digest, evidence: false},
  }), 'STORE_UNSAFE')
  await unlink(hardSource)

  await rejectsCode(() => publish(root, {
    rel: 'ideas/source-directory',
    meta: meta(),
    attachment: {source: outside, name: 'outside', digest, evidence: false},
  }), 'STORE_UNSAFE')
  await rejectsCode(() => publish(root, {
    rel: 'ideas/source-missing',
    meta: meta(),
    attachment: {source: join(outside, 'missing.txt'), name: 'missing.txt', digest, evidence: false},
  }), 'STORE_NOT_FOUND')
  await rejectsCode(() => publish(root, {
    rel: 'ideas/bad-attachment-shape',
    meta: meta(),
    attachment: {source, name: '../escape.txt', digest, evidence: false},
  }), 'STORE_VALIDATION')
  for (const rel of ['source-symlink', 'source-hardlink', 'source-directory', 'source-missing',
    'bad-attachment-shape']) {
    await missing(join(root, 'ideas', rel))
  }
  await tempIsEmpty(root)
})

test('evidence attachments use inspectEvidence, live under evidence/, and are never entries', async t => {
  const {root, outside} = await setup(t)
  const archive = zipSync({'session.jsonl': strToU8('{"role":"user","text":"synthetic"}\n')})
  const source = join(outside, 'logs.zip')
  await writeFile(source, archive)
  const digest = sha(archive)
  const rel = 'experience/2026/evidence-one'
  const row = await publish(root, {
    rel,
    meta: meta({library: 'experience', name: 'Synthetic logs', summary: 'Only directory inspection'}),
    attachment: {source, name: 'logs.zip', digest, evidence: true},
  })
  assert.equal(row.meta.entry, undefined)
  assert.deepEqual(row.meta.evidence, {
    manifest: 'evidence/manifest.json',
    sensitivity: 'restricted',
    completeness: 'pending',
    logs: 1,
    missing: false,
    sha256: digest,
  })
  const dir = join(root, ...rel.split('/'))
  assert.deepEqual(await readFile(join(dir, 'evidence', 'logs.zip')), Buffer.from(archive))
  const manifest = JSON.parse(await readFile(join(dir, 'evidence', 'manifest.json'), 'utf8'))
  assert.equal(manifest.archive, 'logs.zip')
  assert.equal(manifest.sha256, digest)
  assert.match(manifest.scope, /ZIP directory only/)
  assert.deepEqual(await load(root, rel), row)
  await rejectsCode(() => readEntry(root, row, {}), 'STORE_FORBIDDEN')

  // An evidence ZIP cannot be overwritten as an entry or as the generated manifest.
  await rejectsCode(() => publish(root, {
    rel: 'experience/with-entry',
    meta: meta({library: 'experience', entry: 'content/logs.zip'}),
    attachment: {source, name: 'logs.zip', digest, evidence: true},
  }), 'STORE_VALIDATION')
  await rejectsCode(() => publish(root, {
    rel: 'experience/manifest-name',
    meta: meta({library: 'experience'}),
    attachment: {source, name: 'manifest.json', digest, evidence: true},
  }), 'STORE_VALIDATION')

  const invalid = join(outside, 'invalid.zip')
  await writeFile(invalid, 'not a zip')
  await rejectsCode(() => publish(root, {
    rel: 'experience/invalid-evidence',
    meta: meta({library: 'experience'}),
    attachment: {source: invalid, name: 'invalid.zip', digest: sha('not a zip'), evidence: true},
  }), 'STORE_EVIDENCE')
  await missing(join(root, 'experience', 'invalid-evidence'))
  await tempIsEmpty(root)
})

test('updates compare versions, preserve unknown fields, and never touch content', async t => {
  const {root, outside} = await setup(t)
  const source = join(outside, 'note.txt')
  const body = 'original content'
  await writeFile(source, body)
  const rel = 'ideas/update-me'
  const created = await publish(root, {
    rel,
    meta: meta({name: 'Original', x_legacy: {keep: 1}, kind: 'note'}),
    attachment: {source, name: 'note.txt', digest: sha(body), evidence: false},
  })
  const manifestPath = join(root, ...rel.split('/'), 'asset.yaml')
  const contentPath = join(root, ...rel.split('/'), 'content', 'note.txt')
  const originalBytes = await readFile(manifestPath)
  const contentStat = await stat(contentPath)

  await rejectsCode(() => publish(root, {
    rel,
    version: '0'.repeat(64),
    meta: {...created.meta, name: 'Stale edit'},
  }), 'STORE_CONFLICT')
  assert.deepEqual(await readFile(manifestPath), originalBytes)

  const update = meta({
    id: created.meta.id,
    name: 'Updated title',
    tags: ['curated', 'text'],
    summary: 'New summary',
    status: 'reviewed',
    source: 'synthetic',
    notes: 'Detailed note',
    entry: created.meta.entry,
    updated_at: LATER,
    future_field: 'kept from update',
  })
  const updated = await publish(root, {rel, version: created.version, meta: update})
  assert.notEqual(updated.version, created.version)
  assert.equal(updated.meta.name, 'Updated title')
  assert.deepEqual(updated.meta.tags, ['curated', 'text'])
  assert.equal(updated.meta.summary, 'New summary')
  assert.deepEqual(updated.meta.x_legacy, {keep: 1})
  assert.equal(updated.meta.kind, 'note')
  assert.equal(updated.meta.future_field, 'kept from update')
  const afterBytes = await readFile(manifestPath)
  assert.equal(updated.version, sha(afterBytes))
  assert.deepEqual(await load(root, rel), updated)
  assert.equal(await readFile(contentPath, 'utf8'), body)
  const afterContentStat = await stat(contentPath)
  assert.equal(afterContentStat.ino, contentStat.ino)
  assert.equal(afterContentStat.mtimeMs, contentStat.mtimeMs)

  // Updates can never add/replace an attachment or rewrite a system field.
  await rejectsCode(() => publish(root, {
    rel, version: updated.version, meta: updated.meta,
    attachment: {source, name: 'note.txt', digest: sha(body), evidence: false},
  }), 'STORE_VALIDATION')
  assert.deepEqual(await readFile(manifestPath), afterBytes)

  const immutables = [
    {...updated.meta, created_at: '2020-01-01T00:00:00.000Z'},
    {...updated.meta, storage: {mode: 'reference', root: 'work', path: 'project'}},
    {...updated.meta, evidence: {manifest: 'evidence/manifest.json'}},
    {...updated.meta, id: randomUUID()},
    {...updated.meta, schema_version: 2},
  ]
  for (const bad of immutables) {
    await rejectsCode(() => publish(root, {rel, version: updated.version, meta: bad}), 'STORE_VALIDATION')
  }
  assert.deepEqual(await readFile(manifestPath), afterBytes)

  await rejectsCode(() => publish(root, {
    rel: 'ideas/not-created', version: updated.version, meta: update,
  }), 'STORE_NOT_FOUND')
})

test('concurrent create and update are serialized with one winner and no overwrite', async t => {
  const {root} = await setup(t)
  const rel = 'ideas/race'
  const results = await Promise.allSettled([
    publish(root, {rel, meta: meta({name: 'First'})}),
    publish(root, {rel, meta: meta({name: 'Second'})}),
  ])
  const fulfilled = results.filter(result => result.status === 'fulfilled')
  const rejected = results.filter(result => result.status === 'rejected')
  assert.equal(fulfilled.length, 1)
  assert.equal(rejected.length, 1)
  assert.ok(rejected[0].reason instanceof StoreError)
  assert.equal(rejected[0].reason.code, 'STORE_CONFLICT')
  const winner = fulfilled[0].value
  assert.equal((await load(root, rel)).meta.name, winner.meta.name)
  await tempIsEmpty(root)

  const updates = await Promise.allSettled([
    publish(root, {rel, version: winner.version, meta: {...winner.meta, name: 'Update A', updated_at: LATER}}),
    publish(root, {rel, version: winner.version, meta: {...winner.meta, name: 'Update B', updated_at: LATER}}),
  ])
  const ok = updates.filter(result => result.status === 'fulfilled')
  const conflicts = updates.filter(result => result.status === 'rejected')
  assert.equal(ok.length, 1)
  assert.equal(conflicts.length, 1)
  assert.equal(conflicts[0].reason.code, 'STORE_CONFLICT')
  const final = await load(root, rel)
  assert.equal(final.meta.name, ok[0].value.meta.name)
  assert.equal(final.version, ok[0].value.version)
  await tempIsEmpty(root)

  const distinct = await Promise.all([
    publish(root, {rel: 'ideas/parallel-one', meta: meta({name: 'One'})}),
    publish(root, {rel: 'ideas/parallel-two', meta: meta({name: 'Two'})}),
  ])
  assert.equal(distinct.length, 2)
  assert.equal((await load(root, 'ideas/parallel-one')).meta.name, 'One')
  assert.equal((await load(root, 'ideas/parallel-two')).meta.name, 'Two')
})

test('atomicConfig creates, compares raw bytes, serializes updates, and rejects invalid configs', async t => {
  const {root, base} = await setup(t)
  const first = config()
  const v1 = await atomicConfig(root, first, null)
  const file = join(root, '.system', 'catalog.json')
  const firstBytes = await readFile(file)
  assert.equal(firstBytes.toString('utf8'), `${JSON.stringify(first, null, 2)}\n`)
  assert.equal(v1, sha(firstBytes))

  await rejectsCode(() => atomicConfig(root, first, null), 'STORE_CONFLICT')
  await rejectsCode(() => atomicConfig(root, first, 'f'.repeat(64)), 'STORE_CONFLICT')
  assert.deepEqual(await readFile(file), firstBytes)

  const second = config()
  second.global.instructions = 'updated rules'
  second.libraries.push({
    id: 'materials', name: 'Materials', instructions: '', required: ['tags'],
    permissions: {search: true, read: true, plan: false},
  })
  const v2 = await atomicConfig(root, second, v1)
  const secondBytes = await readFile(file)
  assert.equal(v2, sha(secondBytes))
  assert.notEqual(v2, v1)
  assert.deepEqual(JSON.parse(secondBytes), second)
  await rejectsCode(() => atomicConfig(root, first, v1), 'STORE_CONFLICT')
  assert.deepEqual(await readFile(file), secondBytes)

  const fresh = join(base, 'fresh-root')
  await mkdir(fresh)
  await rejectsCode(() => atomicConfig(fresh, first, v1), 'STORE_CONFLICT')
  await missing(join(fresh, '.system', 'catalog.json'))
  await tempIsEmpty(fresh)

  const other = join(base, 'invalid-root')
  await mkdir(other)
  const invalidConfigs = []
  const mutate = fn => {
    const copy = structuredClone(first)
    fn(copy)
    invalidConfigs.push(copy)
  }
  mutate(c => { c.schema_version = 2 })
  mutate(c => { c.libraries = {} })
  mutate(c => { c.libraries.push(structuredClone(c.libraries[0])) })
  mutate(c => { c.extra = true })
  mutate(c => { delete c.global.instructions })
  mutate(c => { delete c.libraries[0].permissions.search })
  mutate(c => { c.libraries[0].permissions.read = 'yes' })
  mutate(c => { c.libraries[0].permissions.delete = false })
  mutate(c => { c.libraries[0].required = ['name'] })
  mutate(c => { c.libraries[0].required = ['tags', 'tags'] })
  mutate(c => { c.libraries[0].id = 'Bad_Id' })
  mutate(c => { c.libraries[0].name = ' ' })
  mutate(c => { c.libraries[0].extra = 1 })
  mutate(c => { c.global.instructions = 'x'.repeat(4097) })
  for (const bad of invalidConfigs) {
    await rejectsCode(() => atomicConfig(other, bad, null), 'STORE_VALIDATION')
  }
  for (const badVersion of [undefined, 'abc', 'A'.repeat(64), 123]) {
    await rejectsCode(() => atomicConfig(other, first, badVersion), 'STORE_VALIDATION')
  }
  await missing(join(other, '.system', 'catalog.json'))

  // Config files that are links are never followed, read, or overwritten.
  const symRoot = join(base, 'config-symlink-root')
  await mkdir(join(symRoot, '.system'), {recursive: true})
  const victim = join(base, 'config-victim.json')
  await writeFile(victim, 'untouched')
  await symlink(victim, join(symRoot, '.system', 'catalog.json'))
  await rejectsCode(() => atomicConfig(symRoot, first, null), 'STORE_UNSAFE')
  assert.equal(await readFile(victim, 'utf8'), 'untouched')

  const hardRoot = join(base, 'config-hardlink-root')
  await mkdir(join(hardRoot, '.system'), {recursive: true})
  const hardVictim = join(base, 'config-hard-victim.json')
  await writeFile(hardVictim, 'hardlinked')
  await link(hardVictim, join(hardRoot, '.system', 'catalog.json'))
  await rejectsCode(() => atomicConfig(hardRoot, first, null), 'STORE_UNSAFE')
  assert.equal(await readFile(hardVictim, 'utf8'), 'hardlinked')
})

test('concurrent config creation has one winner; config updates are compare-and-swap', async t => {
  const {root} = await setup(t)
  const first = config()
  const results = await Promise.allSettled([
    atomicConfig(root, first, null),
    atomicConfig(root, first, null),
  ])
  const ok = results.filter(result => result.status === 'fulfilled')
  const conflicts = results.filter(result => result.status === 'rejected')
  assert.equal(ok.length, 1)
  assert.equal(conflicts.length, 1)
  assert.equal(conflicts[0].reason.code, 'STORE_CONFLICT')
  const file = join(root, '.system', 'catalog.json')
  const bytes = await readFile(file)
  assert.equal(ok[0].value, sha(bytes))
  await tempIsEmpty(root)

  const revised = config()
  revised.global.required = ['summary']
  const updates = await Promise.allSettled([
    atomicConfig(root, revised, ok[0].value),
    atomicConfig(root, {...revised, global: {...revised.global, instructions: 'other'}}, ok[0].value),
  ])
  assert.equal(updates.filter(result => result.status === 'fulfilled').length, 1)
  const failed = updates.filter(result => result.status === 'rejected')
  assert.equal(failed.length, 1)
  assert.equal(failed[0].reason.code, 'STORE_CONFLICT')
  const finalBytes = await readFile(file)
  const finalConfig = JSON.parse(finalBytes)
  assert.equal(finalBytes.toString('utf8'), `${JSON.stringify(finalConfig, null, 2)}\n`)
  assert.equal(finalConfig.global.required[0], 'summary')
})

test('readEntry managed returns bounded UTF-8 text and rejects escapes, links, and evidence', async t => {
  const {root, outside} = await setup(t)
  const source = join(outside, 'note.txt')
  const body = 'hello\n你好\n'
  await writeFile(source, body)
  const rel = 'ideas/reader'
  const row = await publish(root, {
    rel, meta: meta(), attachment: {source, name: 'note.txt', digest: sha(body), evidence: false},
  })
  assert.equal(await readEntry(root, row, {}), body)

  const noEntry = await publish(root, {rel: 'ideas/no-entry', meta: meta()})
  await rejectsCode(() => readEntry(root, noEntry, {}), 'STORE_NOT_FOUND')

  for (const entry of ['../secret', 'content/../asset.yaml', 'asset.yaml', 'evidence/manifest.json',
    'content\\..\\secret', '/etc/passwd', 'content//note.txt', '', 'content/', 'content/.']) {
    const modified = structuredClone(row)
    modified.meta.entry = entry
    await rejectsCode(() => readEntry(root, modified, {}), 'STORE_VALIDATION')
  }

  // Exactly at the ceiling succeeds; one byte over is rejected before decode.
  const maxSource = join(outside, 'max.txt')
  await writeFile(maxSource, Buffer.alloc(MAX_ENTRY_BYTES, 0x61))
  const maxRow = await publish(root, {
    rel: 'ideas/max-entry', meta: meta(),
    attachment: {source: maxSource, name: 'max.txt', digest: sha(Buffer.alloc(MAX_ENTRY_BYTES, 0x61)), evidence: false},
  })
  assert.equal((await readEntry(root, maxRow, {})).length, MAX_ENTRY_BYTES)

  const bigSource = join(outside, 'big.txt')
  const bigBody = Buffer.alloc(MAX_ENTRY_BYTES + 1, 0x61)
  await writeFile(bigSource, bigBody)
  const bigRow = await publish(root, {
    rel: 'ideas/big-entry', meta: meta(),
    attachment: {source: bigSource, name: 'big.txt', digest: sha(bigBody), evidence: false},
  })
  await rejectsCode(() => readEntry(root, bigRow, {}), 'STORE_TOO_LARGE')

  for (const [name, bytes] of [['binary', Buffer.from([0xff, 0xfe, 0x61])], ['nul', Buffer.from('a\0b')]]) {
    const file = join(outside, `${name}.bin`)
    await writeFile(file, bytes)
    const binaryRow = await publish(root, {
      rel: `ideas/${name}-entry`, meta: meta(),
      attachment: {source: file, name: `${name}.bin`, digest: sha(bytes), evidence: false},
    })
    await rejectsCode(() => readEntry(root, binaryRow, {}), 'STORE_VALIDATION')
  }

  // Replacing a content file with a symlink or hardlink is detected on read.
  const secret = join(outside, 'secret.txt')
  await writeFile(secret, 'outside secret')
  for (const kind of ['symlink', 'hardlink']) {
    const linkRel = `ideas/content-${kind}`
    const linkRow = await publish(root, {
      rel: linkRel, meta: meta(),
      attachment: {source, name: 'note.txt', digest: sha(body), evidence: false},
    })
    const contentFile = join(root, ...linkRel.split('/'), 'content', 'note.txt')
    await unlink(contentFile)
    if (kind === 'symlink') await symlink(secret, contentFile)
    else await link(secret, contentFile)
    await rejectsCode(() => readEntry(root, linkRow, {}), 'STORE_UNSAFE')
  }

  const dirRel = 'ideas/content-symlink-dir'
  const dirRow = await publish(root, {
    rel: dirRel, meta: meta(),
    attachment: {source, name: 'note.txt', digest: sha(body), evidence: false},
  })
  const contentDir = join(root, ...dirRel.split('/'), 'content')
  await rm(contentDir, {recursive: true, force: true})
  const outsideDir = join(outside, 'redirected-content')
  await mkdir(outsideDir)
  await writeFile(join(outsideDir, 'note.txt'), body)
  await symlink(outsideDir, contentDir)
  await rejectsCode(() => readEntry(root, dirRow, {}), 'STORE_UNSAFE')

  const evidenceDir = join(root, 'ideas', 'evidence-row')
  const evidenceMeta = meta({evidence: {manifest: 'evidence/manifest.json'}, entry: 'content/note.txt'})
  await writeAsset(root, 'ideas/evidence-row', evidenceMeta)
  const evidenceRow = await load(root, 'ideas/evidence-row')
  await rejectsCode(() => readEntry(root, evidenceRow, {}), 'STORE_FORBIDDEN')
  assert.ok(evidenceDir)
})

test('readEntry reference mode uses explicit bindings, reads originals read-only, and refuses escapes', async t => {
  const {root, outside} = await setup(t)
  const bound = join(outside, 'workspace')
  const docs = join(bound, 'project', 'docs')
  const sub = join(docs, 'sub')
  await mkdir(sub, {recursive: true})
  await writeFile(join(docs, 'readme.md'), 'project readme')
  await writeFile(join(sub, 'info.txt'), 'nested info')
  // Set the synthetic fixture's precondition explicitly, independent of the runner's umask.
  await chmod(join(sub, 'info.txt'), 0o644)
  const bindings = {work: bound}

  const readmeRow = await publish(root, {
    rel: 'tools/ref-readme',
    meta: meta({library: 'tools', storage: {mode: 'reference', root: 'work', path: 'project/docs'}, entry: 'readme.md'}),
  })
  assert.equal(await readEntry(root, readmeRow, bindings), 'project readme')
  assert.equal(await readFile(join(docs, 'readme.md'), 'utf8'), 'project readme')

  const nestedRow = await publish(root, {
    rel: 'tools/ref-nested',
    meta: meta({library: 'tools', storage: {mode: 'reference', root: 'work', path: 'project/docs'}, entry: 'sub/info.txt'}),
  })
  assert.equal(await readEntry(root, nestedRow, bindings), 'nested info')

  const noEntry = await publish(root, {
    rel: 'tools/ref-no-entry',
    meta: meta({library: 'tools', storage: {mode: 'reference', root: 'work', path: 'project/docs'}}),
  })
  await rejectsCode(() => readEntry(root, noEntry, bindings), 'STORE_NOT_FOUND')
  await rejectsCode(() => readEntry(root, readmeRow, {}), 'STORE_NOT_FOUND')

  const badBinding = structuredClone(readmeRow)
  await rejectsCode(() => readEntry(root, badBinding, {work: 'relative/workspace'}), 'STORE_VALIDATION')
  const alias = join(outside, 'workspace-link')
  await symlink(bound, alias)
  await rejectsCode(() => readEntry(root, readmeRow, {work: alias}), 'STORE_UNSAFE')

  const pathEscape = structuredClone(readmeRow)
  pathEscape.meta.storage.path = '../outside'
  await rejectsCode(() => readEntry(root, pathEscape, bindings), 'STORE_VALIDATION')
  const entryEscape = structuredClone(readmeRow)
  entryEscape.meta.entry = '../secret.txt'
  await rejectsCode(() => readEntry(root, entryEscape, bindings), 'STORE_VALIDATION')

  const secret = join(outside, 'secret.txt')
  await writeFile(secret, 'secret')
  await symlink(secret, join(docs, 'entry-link.txt'))
  const entryLinkRow = await publish(root, {
    rel: 'tools/ref-entry-link',
    meta: meta({library: 'tools', storage: {mode: 'reference', root: 'work', path: 'project/docs'}, entry: 'entry-link.txt'}),
  })
  await rejectsCode(() => readEntry(root, entryLinkRow, bindings), 'STORE_UNSAFE')

  await symlink(docs, join(bound, 'project', 'linkdir'))
  const dirLinkRow = await publish(root, {
    rel: 'tools/ref-dir-link',
    meta: meta({library: 'tools', storage: {mode: 'reference', root: 'work', path: 'project/linkdir'}, entry: 'readme.md'}),
  })
  await rejectsCode(() => readEntry(root, dirLinkRow, bindings), 'STORE_UNSAFE')

  const hard = join(docs, 'hard.md')
  await link(join(docs, 'readme.md'), hard)
  const hardRow = await publish(root, {
    rel: 'tools/ref-hardlink',
    meta: meta({library: 'tools', storage: {mode: 'reference', root: 'work', path: 'project/docs'}, entry: 'hard.md'}),
  })
  await rejectsCode(() => readEntry(root, hardRow, bindings), 'STORE_UNSAFE')

  const big = Buffer.alloc(MAX_ENTRY_BYTES + 1, 0x62)
  await writeFile(join(docs, 'big.txt'), big)
  const bigRow = await publish(root, {
    rel: 'tools/ref-big',
    meta: meta({library: 'tools', storage: {mode: 'reference', root: 'work', path: 'project/docs'}, entry: 'big.txt'}),
  })
  await rejectsCode(() => readEntry(root, bigRow, bindings), 'STORE_TOO_LARGE')

  // Reading never writes or alters the original external file.
  assert.equal(await readFile(join(sub, 'info.txt'), 'utf8'), 'nested info')
  assert.equal(await readFile(join(docs, 'readme.md'), 'utf8'), 'project readme')
  assert.equal((await lstat(join(sub, 'info.txt'))).mode & 0o777, 0o644 & 0o777)
})

test('roots must be real absolute directories, not links, files, or missing paths', async t => {
  const {base, root} = await setup(t)
  const aliasRoot = join(base, 'root-link')
  await symlink(root, aliasRoot)
  const fileRoot = join(base, 'root-file')
  await writeFile(fileRoot, 'not a directory')
  const goodMeta = meta()
  for (const badRoot of [aliasRoot, fileRoot]) {
    await rejectsCode(() => load(badRoot, 'ideas/good'), 'STORE_UNSAFE')
    await rejectsCode(() => publish(badRoot, {rel: 'ideas/new', meta: goodMeta}), 'STORE_UNSAFE')
    await rejectsCode(() => atomicConfig(badRoot, config(), null), 'STORE_UNSAFE')
  }
  await rejectsCode(() => load(join(base, 'missing-root'), 'ideas/good'), 'STORE_NOT_FOUND')
  await rejectsCode(() => load('relative/root', 'ideas/good'), 'STORE_VALIDATION')
  await rejectsCode(() => atomicConfig(root, config(), 'bad-version'), 'STORE_VALIDATION')
})

test('publish update allows attaching evidence ZIP to an experience draft and rejects ordinary attachments', async t => {
  const {root, outside} = await setup(t)
  const rel = 'experience/draft-one'
  const draft = await publish(root, {rel, meta: meta({library: 'experience', lifecycle: 'inbox'})})
  const plain = join(outside, 'note.txt')
  await writeFile(plain, 'plain')
  await rejectsCode(() => publish(root, {
    rel, version: draft.version, meta: {...draft.meta, lifecycle: 'active'},
    attachment: {source: plain, name: 'note.txt', digest: sha('plain'), evidence: false},
  }), 'STORE_VALIDATION')
  const archive = zipSync({'session.v4.jsonl': strToU8('line')})
  const zipFile = join(outside, 'logs.zip')
  await writeFile(zipFile, archive)
  const updated = await publish(root, {
    rel, version: draft.version, meta: {...draft.meta, lifecycle: 'active', updated_at: LATER},
    attachment: {source: zipFile, name: 'logs.zip', digest: sha(archive), evidence: true},
  })
  assert.equal(updated.meta.evidence.completeness, 'pending')
  assert.deepEqual(await readFile(join(root, ...rel.split('/'), 'evidence', 'logs.zip')), Buffer.from(archive))
  await rejectsCode(() => publish(root, {
    rel, version: updated.version, meta: {...updated.meta, updated_at: LATER},
    attachment: {source: zipFile, name: 'logs2.zip', digest: sha(archive), evidence: true},
  }), 'STORE_VALIDATION')
})

test('readPending and savePending round-trip safely and default to empty', async t => {
  const {root} = await setup(t)
  assert.deepEqual(await readPending(root), [])
  const sample = [{view: {token: 'tok-1', expiresAt: LATER}, revision: 'a'.repeat(64)}]
  await savePending(root, sample)
  assert.deepEqual(await readPending(root), sample)
  await savePending(root, [])
  assert.deepEqual(await readPending(root), [])
})
