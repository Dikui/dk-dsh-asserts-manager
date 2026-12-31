import {realpath} from 'node:fs/promises'
import {basename, dirname, isAbsolute, parse, resolve} from 'node:path'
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

export function workspaceFile(workspace, path) {
  if (typeof workspace !== 'string' || !isAbsolute(workspace)) {
    throw fail('需要本地会话工作区', 'INTAKE_UNSAFE_SOURCE')
  }
  if (typeof path !== 'string' || /[:\\\x00-\x1f\x7f]/.test(path) || path.split('/').some(p => !p || p === '.' || p === '..') || !/\.(md|markdown|txt)$/i.test(path)) {
    throw fail('仅支持工作区内的 Markdown 或 TXT 相对路径', 'INTAKE_UNSAFE_SOURCE')
  }
  return resolve(workspace, path)
}

export function isConsumableStagingRelPath(path) {
  if (typeof path !== 'string' || /[:\\\x00-\x1f\x7f]/.test(path) || !/\.(md|markdown|txt)$/i.test(path)) return false
  const parts = path.split('/')
  return parts.length === 3 && parts[0] === 'staging' && parts[1] === 'ingest' && Boolean(parts[2]) && parts[2] !== '.' && parts[2] !== '..'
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

export function locateBodyMatches(body, tokens, {matchOffset = 0, matchLimit = 10} = {}) {
  const uniqueTokens = [...new Set((tokens ?? []).map(t => String(t).toLowerCase()).filter(Boolean))]
  const tokenCounts = Object.fromEntries(uniqueTokens.map(t => [t, 0]))
  if (typeof body !== 'string' || !body || !uniqueTokens.length) {
    return {bodyTotal: 0, tokenCounts, windowTotal: 0, truncated: false, items: []}
  }
  const isLow = c => c >= 0xdc00 && c <= 0xdfff
  const isHigh = c => c >= 0xd800 && c <= 0xdbff
  const snapStart = i => (i > 0 && i < body.length && isLow(body.charCodeAt(i)) && isHigh(body.charCodeAt(i - 1)) ? i - 1 : i)
  const snapEnd = i => (i > 0 && i < body.length && isLow(body.charCodeAt(i)) && isHigh(body.charCodeAt(i - 1)) ? i + 1 : i)
  const folded = body.toLowerCase()
  let startMap = null
  let endMap = null
  if (folded.length !== body.length) {
    const sMap = new Int32Array(folded.length + 1)
    const eMap = new Int32Array(folded.length + 1)
    let fi = 0
    for (let oi = 0; oi < body.length;) {
      const cp = body.codePointAt(oi)
      const ow = cp > 0xffff ? 2 : 1
      const piece = body.slice(oi, oi + ow).toLowerCase()
      for (let k = 0; k < piece.length && fi < folded.length; k++, fi++) {
        sMap[fi] = oi
        eMap[fi] = oi + ow
      }
      oi += ow
    }
    if (fi === folded.length) {
      startMap = sMap
      endMap = eMap
    }
  }
  const mapRange = (fStart, fEnd) => {
    if (startMap && endMap) {
      return [startMap[fStart], endMap[fEnd - 1]]
    }
    const clampedStart = Math.min(body.length, Math.max(0, fStart))
    const clampedEnd = Math.min(body.length, Math.max(clampedStart, fEnd))
    return [snapStart(clampedStart), snapEnd(clampedEnd)]
  }
  const hits = []
  let bodyTotal = 0
  for (const token of uniqueTokens) {
    let pos = 0
    while ((pos = folded.indexOf(token, pos)) !== -1) {
      const [start, end] = mapRange(pos, pos + token.length)
      tokenCounts[token] += 1
      bodyTotal += 1
      hits.push({token, start, end})
      pos += token.length
    }
  }
  if (!bodyTotal) {
    return {bodyTotal: 0, tokenCounts, windowTotal: 0, truncated: false, items: []}
  }
  const lineStarts = [0]
  for (let p = body.indexOf('\n', 0); p !== -1; p = body.indexOf('\n', p + 1)) {
    lineStarts.push(p + 1)
  }
  const lineOf = charIdx => {
    let lo = 0
    let hi = lineStarts.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (lineStarts[mid] <= charIdx) lo = mid
      else hi = mid - 1
    }
    return lo + 1
  }
  const lineEndOf = lineNo => {
    const next = lineStarts[lineNo]
    if (next === undefined) return body.length
    return next > 1 && body.charCodeAt(next - 2) === 13 ? next - 2 : next - 1
  }
  hits.sort((a, b) => a.start - b.start || a.end - b.end || (a.token < b.token ? -1 : a.token > b.token ? 1 : 0))
  const windows = []
  for (const hit of hits) {
    const line = lineOf(hit.start)
    const endLine = lineOf(Math.max(hit.start, hit.end - 1))
    const lStart = lineStarts[line - 1]
    const lEnd = lineEndOf(endLine)
    const wStart = Math.min(hit.start, Math.max(0, hit.start - lStart <= 160 ? lStart : snapStart(hit.start - 120)))
    const wEnd = Math.max(hit.end, Math.min(body.length, lEnd - hit.end <= 200 ? lEnd : snapEnd(hit.end + 160)))
    const prev = windows[windows.length - 1]
    if (prev && prev.endLine === line && Math.max(prev.wEnd, wEnd) - prev.wStart <= 400) {
      prev.wEnd = Math.max(prev.wEnd, wEnd)
      prev.endLine = Math.max(prev.endLine, endLine)
      prev.count += 1
      prev.tokenSet.add(hit.token)
    } else {
      windows.push({line, endLine, wStart, wEnd, count: 1, tokenSet: new Set([hit.token])})
    }
  }
  const windowTotal = windows.length
  const selected = windows.slice(matchOffset, matchOffset + matchLimit)
  const truncated = matchOffset + selected.length < windowTotal
  const items = []
  let charCursor = 0
  let byteCursor = 0
  for (const w of selected) {
    if (w.wStart >= charCursor) byteCursor += Buffer.byteLength(body.slice(charCursor, w.wStart), 'utf8')
    else byteCursor -= Buffer.byteLength(body.slice(w.wStart, charCursor), 'utf8')
    const offset = byteCursor
    const snippet = body.slice(w.wStart, w.wEnd)
    const endOffset = offset + Buffer.byteLength(snippet, 'utf8')
    charCursor = w.wEnd
    byteCursor = endOffset
    items.push({line: w.line, endLine: w.endLine, offset, endOffset, count: w.count, tokens: [...w.tokenSet], snippet})
  }
  return {bodyTotal, tokenCounts, windowTotal, truncated, items}
}
