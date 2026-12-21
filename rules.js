export const levels = ['none', 'discover', 'search', 'read', 'propose']
export const fields = ['tags', 'summary', 'status', 'source', 'notes']
export const modes = ['shared_vocabulary_isolated_stats', 'strict_per_library']
export const flags = level => ({search:level>=2, read:level>=3, plan:level>=4})
export function rank(value) {
  if (typeof value === 'string') value = levels.indexOf(value)
  if (Number.isInteger(value) && levels[value]) return value
  if (typeof value === 'boolean') return value ? 4 : 0
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.entries(value).some(([k,v])=>!['discover','search','read','plan','propose'].includes(k)||typeof v!=='boolean')) throw Error('Agent 权限档位无效')
  return value.plan || value.propose ? 4 : value.read ? 3 : value.search ? 2 : value.discover ? 1 : 0
}
export function grant(grants,id) {
  if (Array.isArray(grants)) return grants.includes(id) ? 4 : 0
  return Object.hasOwn(grants,id) ? rank(grants[id]) : 0
}
const tree = [
  {layer:'拿来即用', tools:'自用软件、插件、CLI、可执行脚本、API、服务；产品用途不明选 tools，备选 market', materials:'可复制改写的 Prompt、模板、文案、视觉/音频/3D 原料'},
  {layer:'外部情报', market:'竞品、用户真实痛点、商业模式、定价、趋势、商业机会'},
  {layer:'已验证实操', experience:'亲手验证的排查、踩坑、解法与项目复盘'},
  {layer:'个人思考', insights:'规律、观点、方法、模型、讨论共识', ideas:'尚未落地的创意、功能构思、发散点子、未来计划'}
]
const boundaries = [
  ['insights','ideas','结论与规律 / 待做点子与功能'],
  ['insights','experience','抽象原则 / 有背景和结果的复盘'],
  ['tools','materials','可执行 / 文本、模板与视觉原料'],
  ['tools','market','自用 / 研究定价、模式、竞品'],
  ['ideas','market','个人构想 / 外部痛点和趋势']
]
function library(id,name,instructions,dimensions,seeds,positive,negative) {
  return {id,name,instructions,dimensions:dimensions.split('、'),seeds:seeds.split(' '),examples:{positive,negative},
    required:fields.slice(0,['tools','ideas','materials'].includes(id)?4:5),level:'propose',permissions:flags(4)}
}
export const presets = [
  library('experience','经验库','收录已亲手实践并验证的问题排查、踩坑记录、落地解法与项目复盘（需有具体场景、原因或解法）。脱离具体案例的抽象原则与观点归认知库（insights）；可直接运行的软件或独立脚本归工具库（tools）。','技术栈、问题类型、解决方式','踩坑记录 排障 性能优化 工程实践 项目复盘 配置调试','修复构建超时','通用原则'),
  library('tools','工具库','收录打算拿来自己用、可直接安装、运行或调用的软件、插件、CLI、可执行脚本与在线服务。用于竞品拆解或商业模式研究的产品归市场库（market）；纯文本提示词、模板与视觉文案素材归素材库（materials）。','平台、功能、用途','效率工具 开发工具 插件 脚本 CLI 自动化','批处理脚本','提示词模板'),
  library('materials','素材库','收录可直接复用或改写的创作原料、文档/设计模板、高质量 Prompt、文案样例与视觉/音频/3D参考。可直接运行的软件、插件或代码脚本归工具库（tools）；尚未成型、只有方向构思的点子归灵感库（ideas）。','素材类型、风格、用途','Prompt 模板 UI参考 文案 设计素材 3D素材','海报配色样例','可执行插件'),
  library('ideas','灵感库','收录尚未落地的产品创意、功能构思、头脑风暴发散点子与未来想做的事情（核心特征是“以后可以做/试试”）。对现状规律的判断与讨论定论归认知库（insights）；客观存在的外部用户痛点、竞品与行业趋势归市场库（market）。','领域、应用场景、创意方向','产品创意 功能构想 SideProject 选题灵感 实验想法','想开发离线助手','用户原声'),
  library('market','市场库','收录外部世界的竞品分析、用户真实痛点、商业模式、定价策略、行业趋势与商业机会。打算自己日常使用的工具归工具库（tools）；基于市场观察衍生的个人产品构想归灵感库（ideas）。','行业、产品/竞品、商业维度','竞品分析 商业模式 用户需求 行业趋势 定价策略 增长','同类产品订阅拆解','日常自用服务'),
  library('insights','认知库','收录个人理解、核心观点、通用方法论、思维模型及团队讨论得出的结论与共识。偏向未来想做的点子或头脑风暴发散创意归灵感库（ideas）；绑定具体实践过程与结果的复盘归经验库（experience）；聚焦外部竞品与商业分析的归市场库（market）。','领域、主题、思维模型','AI 产品设计 架构思维 方法论 知识管理 工作流','评审共识','待尝试的产品')
]
export const builtinIds = presets.map(l=>l.id)
export const aliases = {
  AI:['ai','人工智能','AIGC'], Prompt:['prompt','提示词','系统提示词'], CLI:['cli','命令行工具'],
  工作流:['Workflow','workflow'], UI参考:['ui参考','界面参考','UI灵感'], 效率工具:['生产力工具','提效工具'],
  踩坑记录:['踩坑','避坑','填坑'], 排障:['Debug','debug','排查','Bug修复'], 项目复盘:['复盘','复盘总结'],
  竞品分析:['竞品','竞品拆解','竞品调研'], 商业模式:['变现模式','盈利模式'], 产品创意:['产品点子','想法点子']
}
export function policy(global,total) {
  return {requireUserConfirmation:true,allowAgentDirectCommit:false,decisionTree:tree,boundaries,
    dedup:{enabled:global.dedup.enabled,groups:[2,3]},tagPolicy:{...global.tagPolicy,recommended:[3,5],maxNew:2,coldThreshold:30,coldMax:4,
      effectiveMax:global.tagPolicy.allowCandidateTags?(total<30?4:2):0,
      naming:'2～6 字名词或专名，不用动宾短语或句子；预计覆盖 ≥3 条才新建。通用缩写用英文 AI、LLM、CLI、Prompt，概念用中文。'}}
}
export function upgrade(c={schema_version:1,global:{instructions:'',required:[],permissions:flags(4)},libraries:[]}) {
  const g=c.global
  g.tagPolicy ??= {}
  g.tagPolicy.allowCandidateTags ??= true
  g.tagPolicy.visibility ??= modes[0]
  g.dedup ??= {}
  g.dedup.enabled ??= true
  if (!modes.includes(g.tagPolicy.visibility)||typeof g.tagPolicy.allowCandidateTags!=='boolean'||typeof g.dedup.enabled!=='boolean') throw Error('标签或查重策略无效')
  for (const template of presets) {
    const l=c.libraries.find(x=>x.id===template.id)
    if (!l) { c.libraries.push(structuredClone(template)); continue }
    if (l.level===undefined) {
      if (!l.instructions.trim()) l.instructions=template.instructions
      if (!l.required.length) l.required=template.required.slice()
    }
    for(const k of ['examples','dimensions','seeds']) l[k]??=structuredClone(template[k])
  }
  for(const rule of [g,...c.libraries]) {
    const n=rank(rule.level??rule.permissions)
    rule.level=levels[n];rule.permissions=flags(n)
  }
  return c
}
