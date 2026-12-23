/**
 * Decide whether an `asset_plan` create call was explicitly requested by the
 * user for the very materials in this turn, using only the trusted DSH rc.4
 * session log of the tool execution. Model self-reports, arguments, tool
 * output and injected context are never treated as user authorization.
 * Every uncertainty or ambiguity falls back to `false`, so the service keeps
 * the ordinary agent-proposal path.
 *
 * Trusted log facts verified against rc.4 sources:
 * - `turn/start` is appended before the step and its `user/message`
 *   (dsh-agent-loop/src/agent.ts:324, :449), and `turn/end` only after the step
 *   settles (:410), so an executing tool of a live turn still sees an open turn.
 * - Direct user input is the `user/message` whose `source.kind === 'user'`
 *   (dsh-llm/src/message.ts:136). Injected runtime context is appended in the
 *   same turn with `source.kind === 'runtime-context'`
 *   (dsh-agent-loop/src/agent.ts:447, runtime-context.ts:11-19, 76) and must
 *   end the matching prompt; tool results are `tool/result` (not user/message).
 * - `tool/call` is appended before the tool body executes
 *   (dsh-tools/src/batch.ts:157 -> :247).
 * - Subagent sessions carry `session.header.origin === 'subagent'`
 *   (dsh-session/src/types.ts:154). Root sessions do NOT have an `agentTeam`
 *   service (`dsh-agent-team` provides `agentTeams`, not `agentTeam`); do not
 *   infer delegation from a non-existent service.
 */

const MAX_LOG_EVENTS = 400

function nt(value) {
  return String(value).normalize('NFKC').trim()
}

function blocksText(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content.map(block => {
    if (!block || typeof block !== 'object') return ''
    if (typeof block.text === 'string') return block.text
    if (typeof block.content === 'string') return block.content
    return ''
  }).join('')
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Concrete, exact identifiers the user can name: the asset name, or the
 * source URL/full path/complete filename. Never a classification reason, a
 * basename of a path, or a single generic word.
 */
export function materialTargets(input) {
  const patch = input?.patch ?? {}
  const targets = []
  const name = typeof patch.name === 'string' ? nt(patch.name) : ''
  if (name.length >= 2) targets.push(name)
  const source = typeof patch.source === 'string' ? nt(patch.source) : ''
  if (source.length >= 2) {
    targets.push(source)
    if (/^(?:https?|ftp):\/\//i.test(source) && source.length >= 12) {
      try { targets.push(new URL(source).href) } catch { /* keep raw source */ }
    }
  }
  return [...new Set(targets)]
}

const VERBS = [
  '入库', '存入库', '存进资产库', '存入资产库', '保存到资产库', '添加到资产库', '加入资产库', '加到资产库', '加入本地资产库',
  '收录', '收录进', '收录到', '保存到资产', '保存进资产', '放进资产', '放到资产', '纳入资产',
  '整理进资产', '归档到资产', '归档进资产', '存到资产', '存入资产', '录入资产', '建个资产',
  '建成资产', '创建资产', '建一条资产', '加一条资产', '放到本地资产', '载入资产', '记录到资产',
  '记录进资产', '整理到资产', '归档进库', '存到库', '放进库', '写入资产', '写进资产',
  '保存为资产', '整理成资产', '收录为资产',
]
const VERB_ALT = [...VERBS].sort((a, b) => b.length - a.length).map(escapeRegExp).join('|')

function verbPattern() {
  return `(?:${VERB_ALT})`
}

function targetPattern(target) {
  return escapeRegExp(target)
}

/**
 * Only a strict single-sentence command that names exactly one concrete
 * target and stores it is accepted. Forms (after trimming):
 *   `<verb> <target>` / `<verb>：<target>` / `<Target> <入库等动词>`
 *   / `<target>` followed by exactly one qualifier clause (`，`).
 * Anything else — questions, past tense, multiple materials, `和/以及/并/、`
 * lists, quotes, negations, hypotheticals, extra requirements — returns false.
 */
export function strictCommand(text, targets) {
  const raw = nt(text)
  if (!raw || /不要|暂不|不许|不要执行|别把|不入库|先不|禁止|取消|为什么|如何|是否|假如|如果|仅预览|只预览/.test(raw)) return null
  // Reject multi-line, multi-sentence, or list-bearing prompts.
  if (/[\n\r;；!?！？。]/.test(raw)) return null
  if (/[和及与并、]/.test(raw)) return null
  if (/[「」『』“”‘’"'`]/.test(raw)) return null
  const verb = verbPattern()
  const clauses = raw.split(/[，,]/)
  if (clauses.length > 2) return null
  // A single target must be named in the sentence, exactly.
  const present = targets.filter(target => raw.includes(target))
  if (present.length !== 1) return null
  const target = present[0]
  if (/^(这个|那个|资料|文件|全部|所有|它|该资料)$/.test(target)) return null
  const t = targetPattern(target)
  // Leading polite prefixes are allowed before the verb.
  const head = clauses[0].replace(/^(?:请|麻烦|请帮我把|帮我把|帮我|请把)+/u, '').trim()
  const headPatterns = [
    new RegExp(`^${verb}\\s*[:：]?\\s*${t}$`),
    new RegExp(`^${t}\\s*${verb}$`),
    new RegExp(`^${verb}\\s+${t}$`),
    new RegExp(`^把\\s*${t}\\s*${verb}$`),
  ]
  if (!headPatterns.some(re => re.test(head))) return null
  // Optional trailing clause: exactly one bounded qualifier, no second action.
  if (clauses.length === 2) {
    const tail = clauses[1].trim()
    if (!/^(方便|便于|用于)(以后|后续|日后)?(查阅|复用|参考|检索)$/.test(tail)) return null
    if (new RegExp(verb).test(tail)) return null
    if (/(?:分析|处理|检查|解释|总结|看看|读|打|删|改|移|重命名)/.test(tail)) return null
  }
  return target
}

/**
 * Exposed for tests: the strict decision plus the reason it failed.
 */
export function evaluateStrict(text, input) {
  const targets = materialTargets(input)
  if (targets.length === 0) return {ok: false, reason: 'no-target'}
  const target = strictCommand(text, targets)
  return target ? {ok: true, target} : {ok: false, reason: 'not-a-strict-command'}
}

/**
 * @param {object} exec DSH tool execution context (`ToolRunContext`): has
 *   `callId`, `agent.session.readEvents()`.
 * @param {object} input the validated `asset_plan` arguments.
 * @returns {Promise<boolean>} true only for a trusted, specific, same-turn
 *   strict explicit user command.
 */
export async function isUserRequestedPlan(exec, input) {
  if (!input || typeof input !== 'object' || input.op !== 'create') return false
  try {
    const agent = exec?.agent
    const session = agent?.session
    if (!session || typeof session.readEvents !== 'function') return false
    if (typeof session.isOwnSeq !== 'function') return false
    if (session.header?.origin === 'subagent' || session.header?.origin === 'side' || session.header?.origin === 'rewind') return false
    const events = await session.readEvents()
    if (!Array.isArray(events) || events.length === 0) return false
    const tail = events.slice(-MAX_LOG_EVENTS)
    const call = [...tail].reverse().find(e =>
      e?.type === 'tool/call' && e.data?.callId === exec.callId && e.data?.name === 'asset_plan')
    if (!call || typeof call.seq !== 'number') return false
    if (!session.isOwnSeq(call.seq)) return false
    const turn = call.data.turn
    if (typeof turn !== 'number') return false
    // The turn must be open: latest turn/start for this turn is after its last turn/end,
    // and no turn/end for this turn appears after the call.
    let open = false
    let startSeq = -1
    for (const e of tail) {
      if (typeof e.seq !== 'number') continue
      if (e.seq <= call.seq) {
        if (e.type === 'turn/start' && e.data?.turn === turn) { open = true; startSeq = e.seq }
        if (e.type === 'turn/end' && e.data?.turn === turn) { open = false; startSeq = -1 }
      } else if (e.type === 'turn/end' && e.data?.turn === turn) {
        return false
      }
    }
    if (!open || startSeq < 0) return false
    // Every event between the turn start and the call must be part of this
    // turn's input. Intermediate tool calls/results and assistant messages are
    // normal (catalog/search/tags must run first) and are ignored; runtime
    // context is injected and never an instruction. Only direct human prompts
    // (`user/message` with `source.kind === 'user'`) are counted, and exactly
    // one is allowed; a second human message, injected context of any other kind,
    // or a team/agent message ends the match as ambiguous.
    const humans = []
    for (const e of tail) {
      if (typeof e.seq !== 'number' || e.seq <= startSeq || e.seq >= call.seq) continue
      if (!session.isOwnSeq(e.seq)) return false
      if (e.type !== 'user/message') continue
      const source = e.data?.source
      if (source?.kind === 'runtime-context') continue
      if (!source || source.kind !== 'user') return false
      if (source.origin !== undefined || source.agentId !== undefined || source.sessionId !== undefined) return false
      humans.push(e)
    }
    if (humans.length !== 1) return false
    const humanText = blocksText(humans[0].data?.content)
    return evaluateStrict(humanText, input).ok
  } catch {
    return false
  }
}
