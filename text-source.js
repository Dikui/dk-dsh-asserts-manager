import {realpath} from 'node:fs/promises'
import {homedir} from 'node:os'
import {basename, dirname, isAbsolute, join, parse, resolve, sep} from 'node:path'
import {MAX_ENTRY_BYTES, readSourceBytes} from './store.js'

const fail = (message, code) => Object.assign(new Error(message), {code})
const SENSITIVE_NAME = /^(?:\.env(?:\..*)?|\.git-credentials|id_rsa|id_dsa|id_ecdsa|id_ed25519)$|\.(?:pem|key|p12|pfx|jks|keystore|kdbx)$/i
// Match the last three characters before ':' without retrying a long run at every offset.
const SENSITIVE_TEXT = /-----BEGIN [A-Z ]*(?:PRIVATE KEY|CERTIFICATE|PGP PRIVATE KEY BLOCK)-----|[A-Za-z0-9_-]{3}:[A-Za-z0-9_-]{12}/i
const SECRET_ASSIGN = /\b(?:password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key|private[_-]?key|client[_-]?secret|auth[_-]?token)\b["']?\s*[:=]\s*["']?[^\s"']{4,}/i
const BINARY = /[\u0000-\u0008\u000B\u000E-\u001F]/

export function canIndexText(name, text) {
  return !BINARY.test(text) && !SENSITIVE_NAME.test(name) && !SENSITIVE_TEXT.test(text) && !SECRET_ASSIGN.test(text)
}

export function workspaceFile(workspace, path, root) {
  if (typeof workspace !== 'string' || !isAbsolute(workspace) || resolve(workspace) !== workspace || workspace === parse(workspace).root || workspace === homedir()) {
    throw fail('需要专用工作区', 'INTAKE_UNSAFE_SOURCE')
  }
  if (typeof path !== 'string' || /[:\\\x00-\x1f\x7f]/.test(path) || path.split('/').some(p => !p || p.startsWith('.')) || !/\.(md|markdown|txt)$/i.test(path)) {
    throw fail('仅支持工作区内非隐藏的 Markdown 或 TXT 相对路径', 'INTAKE_UNSAFE_SOURCE')
  }
  const file = resolve(workspace, path)
  const {DSH_HOME, DSH_PROFILE_DIR} = process.env
  const denied = [root, join(homedir(), '.dsh'), DSH_PROFILE_DIR, DSH_HOME && join(DSH_HOME, 'profiles')]
  if (!file.startsWith(workspace + sep) || denied.some(dir => dir && (file === dir || file.startsWith(resolve(dir) + sep)))) {
    throw fail('不能从资产目录或 DSH 配置目录导入', 'INTAKE_UNSAFE_SOURCE')
  }
  return file
}

export async function readSource(file, evidence, workspace) {
  if (typeof file !== 'string' || file.length > 4096 || file.includes('\0') || !isAbsolute(file) || resolve(file) !== file || file === parse(file).root) {
    throw fail('请提供本机真实文件的绝对路径', 'INTAKE_INVALID_SOURCE')
  }
  if (evidence) throw fail('自动分类只支持普通文本，不支持证据或日志包', 'INTAKE_UNSUPPORTED_SOURCE')
  const actual = await realpath(file).catch(() => null)
  if (!actual) throw fail('源文件不存在或无法访问', 'INTAKE_SOURCE_NOT_FOUND')
  if (actual !== file) throw fail('仅接受未被链接或改写的真实绝对文件路径', 'INTAKE_UNSAFE_SOURCE')
  const {bytes, digest} = await readSourceBytes(file, workspace ?? dirname(file)).catch(error => {
    if (error.code === 'STORE_TOO_LARGE') throw fail(`文本文件超过 ${MAX_ENTRY_BYTES} 字节，请拆分或手工整理后再试`, 'INTAKE_UNSUPPORTED_SOURCE')
    throw fail('源文件必须是未发生变化的单链接普通文件', 'INTAKE_UNSUPPORTED_SOURCE')
  })
  let text
  try {
    text = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(bytes)
  } catch {
    throw fail('仅支持可读的 UTF-8 文本，文件编码无法识别', 'INTAKE_UNSUPPORTED_SOURCE')
  }
  if (!text.trim() || BINARY.test(text)) {
    throw fail('仅支持非空的 UTF-8 文本，不能含二进制或不可读控制字符', 'INTAKE_UNSUPPORTED_SOURCE')
  }
  if (!canIndexText(basename(file), text)) {
    throw fail('检测到可能的敏感文件（私钥、密钥或凭据），拒绝自动分类与入库', 'INTAKE_SENSITIVE')
  }
  return {text, digest, name: basename(file)}
}

// Keep short documents intact. Only the model sees excerpts; storage always uses the verified file.
export function modelSample(text) {
  const width = 4096, count = 6
  if (text.length <= width * count) return text
  return Array.from({length: count}, (_, i) => {
    const start = Math.floor(i * (text.length - width) / (count - 1))
    return text.slice(start, start + width).toWellFormed()
  }).join('\n[…中间省略…]\n')
}
