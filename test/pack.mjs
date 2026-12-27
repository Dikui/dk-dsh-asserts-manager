// Regression: pnpm rejected the 0.0.23 tarball even though a linked plugin worked.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join, resolve, sep} from 'node:path'
import {pathToFileURL} from 'node:url'

const project = resolve(import.meta.dirname, '..')
const pkg = JSON.parse(readFileSync(join(project, 'package.json'), 'utf8'))
const root = mkdtempSync(join(realpathSync(tmpdir()), 'local-assets-pack-'))
try {
  const env = {PATH: process.env.PATH, HOME: root, TMPDIR: root, CI: 'true'}
  if (process.versions.electron) env.ELECTRON_RUN_AS_NODE = '1'
  const run = (cmd, args, cwd = root) => execFileSync(cmd, args, {cwd, env, stdio: 'inherit', timeout: 180000})
  run('npm', ['pack', '--ignore-scripts', '--silent', '--pack-destination', root], project)
  const tarball = `${pkg.name}-${pkg.version}.tgz`
  writeFileSync(join(root, 'package.json'), JSON.stringify({private: true, dependencies: {[pkg.name]: `file:./${tarball}`}}))
  writeFileSync(join(root, 'pnpm-workspace.yaml'), 'strictDepBuilds: true\nignoreScripts: false\n')
  run('pnpm', ['install', '--no-frozen-lockfile'])
  const installed = realpathSync(join(root, 'node_modules', pkg.name))
  assert.ok(installed.startsWith(root + sep), 'Expected a temporary installation, not a source link')
  const load = file => import(pathToFileURL(join(installed, file)))
  await load('index.js')
  // Surface native loader diagnostics before the optional codec fallback masks them.
  run(process.execPath, ['--input-type=module', '-e', "await import('sharp')"], installed)
  const {processImage, renderImage} = await load('images.js')
  const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
  const {item, data} = await processImage(pixel)
  assert.deepEqual([item.format, item.width, item.height], ['png', 1, 1])
  const thumb = await renderImage(item, data, true)
  assert.equal(thumb.bytes.toString('ascii', 8, 12), 'WEBP')
  console.log(`PASS: ${tarball} strict installation, plugin import, PNG decode and WebP thumbnail`)
} finally {
  rmSync(root, {recursive: true, force: true})
}
