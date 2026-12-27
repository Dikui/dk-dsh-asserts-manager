/* dsh-local-assets · client half (native dynamic client bundle, no build step) */
(function () {
  'use strict'

  var NS = 'dsh-local-assets'
  var LOCALE_NS = 'dsh-local-assets'
  var BRIDGE_URL = '/local-assets/api/dispatch'
  var PAGE_SIZE = 20
  var BUILTIN_LIBRARIES = ['experience', 'tools', 'materials', 'ideas', 'market', 'insights']
  var REQUIRED_FIELDS = ['tags', 'summary', 'status', 'source', 'notes']
  var DEFAULT_LIBRARY_NAMES = { experience: '经验库', tools: '工具库', materials: '素材库', ideas: '灵感库', market: '市场库', insights: '认知库' }
  var DIFF_SKIP_ON_CREATE = ['id', 'schema_version', 'created_at', 'updated_at']

  /* ------------------------------------------------------------------ */
  /* Copy: zh / en complete dictionaries. The same keys are registered   */
  /* with ctx.locale; locale/zh.json and locale/en.json carry meta only. */
  /* ------------------------------------------------------------------ */
  var MESSAGES = {
    zh: {
      'app.title': '本地资产中心',
      'app.subtitle': '把散落的工作成果，收进自己的资产库。',
      'app.refresh': '刷新',
      'app.close': '关闭',
      'app.working': '处理中…',
      'tabs.label': '资产中心导航',
      'tab.assets': '资产',
      'tab.proposals': '提案',
      'tab.tags':'标签管理','tab.rules':'规则配置','v.search':'搜索标准名或别名','v.create':'新建标签','v.rename':'重命名','v.merge':'合并到','v.aliases':'维护别名','v.visibility':'可见范围','v.cleanup':'清理无引用标签','v.delete':'删除影响预览','v.name':'标准名称','v.owner':'所属库','v.private':'仅所属库私有','v.shared':'共享','v.count':'引用 {n} 条','v.apply':'确认变更','v.saved':'词表已更新','v.empty':'没有匹配的标签','v.block':'仍有引用，请先合并或移除引用。','v.warn':'保存会使待确认提案失效。删除后不会自动补回。','v.mergeHint':'旧名称将保留为别名，检索和统计合并；任一标签为私有时，结果为私有。','v.aliasHint':'用逗号分隔别名。','v.cleanHint':'以下 {n} 个无引用标签将被删除',
      'tab.health': '索引健康',
      'stat.libraries': '个资产库',
      'stat.pending': '条待确认提案',
      'stat.issues': '个索引异常',
      'stat.issuesLabel': '索引异常',
      'stat.librariesLabel': '已配置资产库',
      'stat.pendingLabel': '待确认提案',
      'stat.healthy': '索引健康',
      'stat.healthyLabel': '索引状态',
      'header.collect': '收集资产',
      'header.refreshTitle': '重新读取资产库、提案与索引状态',
      'setup.title': '连接你的资产根目录',
      'setup.desc': '本地资产中心需要一个专用目录保存资产描述、受管原件和派生索引。填写一个真实存在的空目录，或指向已有的资产根目录，即可完成首次配置。',
      'setup.step1': '在下方填写资产根目录的本地绝对路径：可以是空目录，或已经初始化过的资产根。',
      'setup.step2': '点击「初始化并连接」，让 DSH 保存本地资产中心的目录配置；插件会随即重载。',
      'setup.step3': '重载完成后，点击「重试连接」进入资产中心。',
      'setup.note': '你现有的文件不会被移动或修改。所有写入只发生在该专用目录内。',
      'setup.agentNote': 'Agent 默认可检索、读取和提案。新建资产默认需你确认，可在全局规则中更改写入策略。',
      'review.switch': '切换至备选库', 'review.update': '改为更新原资产', 'review.reset': '恢复原提案', 'review.near': '近似标签',
      'review.create': '同意新建', 'review.alias_of': '设为已有标签别名', 'review.remove': '移除', 'review.target': '选择标准标签',
      'review.reason': '分类理由', 'review.similar': '相似资产', 'review.candidates': '候选标签 · 与资产一起确认',
      'setup.rootLabel': '资产根目录（绝对路径）',
      'setup.rootPlaceholder': '/Users/you/LocalAssets',
      'setup.rootHint': '必须是本机真实存在、且当前用户可读写的绝对目录。空目录会被初始化为新的资产根；已有资产根会直接接入。',
      'setup.rootRequired': '请先填写资产根目录的绝对路径。',
      'setup.submit': '初始化并连接',
      'setup.submitting': '正在初始化并保存配置…',
      'setup.submitted': '初始化完成',
      'setup.success': '初始化成功，目录配置已保存。插件正在重载；请稍等片刻，然后点击「重试连接」。',
      'setup.retry': '重试连接',
      'setup.waiting': '正在检查配置…',
      'load.title': '正在载入资产中心',
      'load.desc': '正在读取资产库与待确认提案…',
      'error.title': '资产中心暂时无法打开',
      'error.desc': '读取目录时遇到问题：{message}',
      'error.retry': '重试',
      'assets.searchPlaceholder': '搜索名称、摘要、标签…',
      'assets.searchLabel': '搜索资产',
      'assets.clearSearch': '清除搜索',
      'assets.all': '全部',
      'assets.moreFilters': '更多筛选',
      'assets.lessFilters': '收起筛选',
      'assets.activeFilterCount': '{n} 个筛选条件',
      'assets.tagsLabel': '标签（需同时满足）',
      'assets.tagsPlaceholder': '输入标签后回车添加',
      'assets.addTag': '添加标签',
      'assets.removeTag': '移除标签 {tag}',
      'assets.categoryLabel': '分类',
      'assets.categoryPlaceholder': '如 guides/design',
      'assets.statusLabel': '状态',
      'assets.statusPlaceholder': '如 draft / verified',
      'assets.sourceLabel': '来源',
      'assets.sourcePlaceholder': '如 项目复盘 / 链接',
      'assets.lifecycleFilter': '生命周期',
      'assets.clearFilters': '清除全部筛选',
      'assets.resultCount': '共 {n} 项资产',
      'assets.resultRange': '第 {from}–{to} 项，共 {total} 项',
      'assets.loading': '正在检索资产…',
      'assets.empty.titleSearch': '没有符合条件的资产',
      'assets.empty.descSearch': '试试更换关键词，或清除部分筛选条件。',
      'assets.empty.title': '资产库还是空的',
      'assets.empty.desc': '点击右上角「收集资产」，保存第一条灵感或导入一份文件。',
      'assets.prev': '上一页',
      'assets.next': '下一页',
      'assets.healthWarn': '索引异常',
      'assets.healthMissing': '路径不存在',
      'assets.healthUnbound': '目录未绑定',
      'assets.healthUnsafe': '路径不安全',
      'assets.updatedAt': '更新于 {time}',
      'assets.noSummary': '暂无摘要',
      'assets.open': '查看详情',
      'assets.error': '资产检索失败：{message}',
      'assets.retry': '重试',
      'assets.page': '第 {page} / {pages} 页',
      'lifecycle.inbox': '收集箱',
      'lifecycle.active': '正式启用',
      'lifecycle.archived': '已归档',
      'lifecycleHint.inbox': '先收下，稍后再整理',
      'lifecycleHint.active': '立即作为可用资产',
      'lib.experience': '经验库',
      'lib.tools': '工具库',
      'lib.materials': '素材库',
      'lib.ideas': '灵感库',
      'lib.market': '市场库',
      'lib.insights': '认知库',
      'op.create': '新建资产',
      'op.update': '编辑描述',
      'op.archive': '归档',
      'op.restore': '恢复到收集箱',
      'op.promote': '转为正式资产',
      'detail.title': '资产详情',
      'detail.loading': '正在读取资产详情…',
      'detail.error': '读取详情失败：{message}',
      'detail.retry': '重试',
      'detail.edit': '编辑描述',
      'detail.archive': '归档',
      'detail.restore': '恢复到收集箱',
      'detail.promote': '转为正式资产',
      'detail.promoteHint': '转为正式资产会按当前库的规则校验必填项。',
      'detail.experiencePromoteBlocked': '填入 DSH 日志 ZIP 的本地绝对路径后，可发起转正提案并附加受限证据。',
      'detail.promoteEvidenceLabel': '转正并附加日志 ZIP',
      'detail.promoteEvidencePlaceholder': '/Users/you/path/to/session.zip',
      'detail.promoteEvidenceNeedZip': '请输入 .zip 格式的 DSH 日志包绝对路径。',
      'detail.promoteWithEvidence': '附 ZIP 转正',
      'detail.working': '正在生成提案…',
      'detail.archiveHint': '归档后资产仍保留在本地，可随时恢复到收集箱。',
      'detail.restoreHint': '恢复后资产回到收集箱，不会自动对 Agent 可见。',
      'detail.agentNote': '资产描述可被已授权的 Agent 检索与读取；原始证据与外部引用不会提供给 Agent。',
      'detail.summary': '摘要',
      'detail.noSummary': '暂无摘要',
      'detail.tags': '标签',
      'detail.noTags': '暂无标签',
      'detail.notes': '备注',
      'detail.noNotes': '暂无备注',
      'detail.meta': '元数据',
      'detail.custom': '自定义字段',
      'detail.relations': '关联资产',
      'detail.field.id': '资产 ID',
      'detail.field.library': '资产库',
      'detail.field.lifecycle': '生命周期',
      'detail.field.status': '状态',
      'detail.field.source': '来源',
      'detail.field.storage': '存储方式',
      'detail.field.entry': '入口文件',
      'detail.field.evidence': '受限证据',
      'detail.field.created': '创建时间',
      'detail.field.updated': '更新时间',
      'detail.field.rel': '资产目录',
      'detail.field.version': '版本摘要',
      'detail.storage.managed': '受管副本',
      'detail.storage.reference': '原位引用（{root}/{path}）',
      'detail.evidence.yes': '是 · 原始记录仅本地保存',
      'detail.evidence.no': '否',
      'detail.unset': '未填写',
      'detail.noEntry': '无',
      'detail.content': '文本预览',
      'detail.contentLoading': '正在读取预览…',
      'detail.contentEmpty': '该资产没有可预览的文本内容。',
      'detail.contentRestricted': '受限内容：原始记录或外部引用不会在此预览，也不会提供给 Agent。',
      'detail.contentError': '无法读取预览：{message}',
      'detail.contentRetry': '重试预览',
      'detail.copyId': '复制 ID',
      'detail.copied': '已复制资产 ID。',
      'detail.copyFailed': '复制失败，请手动选择资产 ID。',
      'detail.unavailable': '该资产已不存在或不可用。',
      'proposal.dialogTitle': '确认变更提案',
      'proposal.summary': '请核对以下差异；只有确认后才会写入资产库。',
      'proposal.op': '操作',
      'proposal.asset': '资产',
      'proposal.target': '目标目录',
      'proposal.expires': '有效期至 {time}',
      'proposal.expiredBadge': '已过期',
      'proposal.expiredHint': '该提案已超过有效期，无法提交。请关闭后重新操作生成新提案。',
      'proposal.newAsset': '这是一个新资产，将写入以下描述：',
      'proposal.changes': '变更差异',
      'proposal.noDiff': '没有字段差异。',
      'proposal.before': '变更前',
      'proposal.after': '变更后',
      'proposal.warnings': '注意事项',
      'proposal.source': '原始文件',
      'proposal.sourceDigest': '文件摘要（SHA-256）',
      'proposal.confirm': '确认提交',
      'proposal.confirmWorking': '正在提交…',
      'proposal.later': '稍后处理',
      'proposal.reject': '放弃提案',
      'proposal.rejectWorking': '正在放弃…',
      'proposal.error': '提交失败：{message}',
      'proposal.rejectError': '放弃失败：{message}',
      'proposal.committedIndexed': '已提交「{name}」，并已进入索引。',
      'proposal.committedPending': '已提交「{name}」，索引稍后更新，可在「索引健康」中重建。',
      'proposal.rejected': '已放弃该提案。',
      'proposal.dismiss': '关闭提案',
      'proposal.tabDesc': '这里列出所有尚未写入的变更提案，包括 Agent 的提议和你自己的编辑。逐条核对差异后再决定是否提交。',
      'proposal.empty.title': '暂无待确认提案',
      'proposal.empty.desc': '当 Agent 提议，或你编辑、归档、恢复资产时，提案会出现在这里等待确认。',
      'proposal.count': '{n} 条待确认',
      'proposal.refresh': '刷新提案',
      'proposal.sourceFileMissing': '提案未附带原始文件。',
      'field.name': '名称',
      'field.library': '资产库',
      'field.lifecycle': '生命周期',
      'field.tags': '标签',
      'field.visuals': '配图',
      'visual.mode': 'Agent 步骤图',
      'visual.inherit': '继承全局',
      'visual.off': '关闭',
      'visual.manual': '仅明确要求（需审批）',
      'visual.smart': '智能（仅自动判断新建资产）',
      'visual.hint': '仅将原文明确的 3–6 个连续步骤排成示意图。关闭不删除已有图，不影响手动上传。',
      'visual.steps': 'Agent 步骤示意图',
      'visual.user': '用户上传',
      'visual.current': '当前配图（未更改）',
      'visual.privacy': '图片会暂存到 DSH 主机，不会自动发给模型。请先遮盖账号、路径等敏感信息。',
      'visual.reference': '移除配图后才能切换到原位引用。',
      'visual.uploading': '正在上传第 {n} / {total} 张…',
      'visual.failure': '本次已添加 {n} 张，另有 {rest} 张未添加：{message}',
      'visual.defaultCover': '自动封面',
      'visual.include': '同时保存步骤图',
      'visual.before': '原配图',
      'visual.after': '提交后配图',
      'visual.cover': '封面',
      'visual.choose': '设为封面',
      'visual.auto': '自动选择封面',
      'visual.caption': '图注（可选）',
      'visual.remove': '移除',
      'visual.up': '前移',
      'visual.down': '后移',
      'visual.prev': '上一张',
      'visual.next': '下一张',
      'visual.missing': '图片不可用',
      'visual.disabled': '本机缺少图片解码组件，暂不可上传。',
      'visual.drop': '选择、粘贴或拖入静态 PNG、JPEG 或 WebP',
      'visual.limit': '最多 8 张，合计 32 MiB；单张不超过 8 MiB、1600 万像素。',
      'visual.zoom': '放大图片',
      'field.summary': '摘要',
      'field.status': '状态',
      'field.source': '来源',
      'field.notes': '备注',
      'field.storage': '存储方式',
      'field.entry': '入口文件',
      'field.evidence': '受限证据',
      'field.custom': '自定义字段',
      'field.relations': '关联资产',
      'field.kind': '类型',
      'field.id': '资产 ID',
      'field.created_at': '创建时间',
      'field.updated_at': '更新时间',
      'field.schema_version': '清单版本',
      'value.empty': '—',
      'value.yes': '是',
      'value.no': '否',
      'value.emptyTags': '无标签',
      'create.title.create': '收集资产',
      'create.title.update': '编辑资产',
      'create.subtitle.create': '先形成提案，确认差异后才会写入资产库。',
      'create.subtitle.update': '修改描述不会改动原件；保存前会生成差异提案供你确认。',
      'create.section.basic': '基本信息',
      'create.section.storage': '保存方式',
      'create.section.details': '描述与分类',
      'create.section.advanced': '高级字段',
      'create.mode.inspiration': '灵感速记',
      'create.mode.inspiration.desc': '只保存文字描述，适合随手记下想法。',
      'create.mode.file': '导入文件',
      'create.mode.file.desc': '把一份普通文件复制进资产库，原件保持不变。',
      'create.mode.reference': '原位引用',
      'create.mode.reference.desc': '只记录已有工程中某个文件的路径，不复制、不修改原件。',
      'create.mode.managed': '受管保存',
      'edit.originalName': '原名称：{name}',
      'create.field.library': '资产库',
      'create.field.libraryPlaceholder': '选择资产库',
      'create.field.name': '名称',
      'create.field.namePlaceholder': '给这份资产起个清晰的名字',
      'create.field.category': '分类目录（可选）',
      'create.field.categoryPlaceholder': '如 guides/design',
      'create.field.categoryHint': '每段只能包含小写字母、数字和短横线；会体现在资产目录中。',
      'create.field.lifecycle': '生命周期',
      'create.field.sourceFile': '文件绝对路径',
      'create.field.sourceFilePlaceholder': '/Users/you/Downloads/design-notes.md',
      'create.field.sourceFileHint': '填写本机真实存在的普通文件绝对路径；确认提案时才会复制并校验摘要。',
      'create.field.evidence': '作为受限证据保存',
      'create.field.evidenceHint': '仅经验库可用：选择不超过 128 MiB 的 DSH 日志 ZIP，保留原包与缺件清单；原件不会提供给 Agent。',
      'create.field.refRoot': '绑定根名称',
      'create.field.refRootPlaceholder': '选择已配置的绑定根',
      'create.field.refRootHint': '对应 Host 配置 bindings 中的键名。',
      'create.field.refPath': '相对路径',
      'create.field.refPathPlaceholder': '如 docs/architecture.md',
      'create.field.refPathHint': '相对于绑定根的路径，不会复制或修改内容。',
      'create.field.entry': '入口文件（可选）',
      'create.field.entryPlaceholder': '如 README.md 或 content/notes.md',
      'create.field.entryHint': '资产内可作为入口的相对路径。',
      'create.field.tags': '标签',
      'create.field.tagsPlaceholder': '输入标签后回车添加，可多个',
      'create.field.summary': '摘要',
      'create.field.summaryPlaceholder': '用一两句话说明它是什么、何时用得上',
      'create.field.status': '状态（可选）',
      'create.field.statusPlaceholder': '如 draft / verified',
      'create.field.source': '来源（可选）',
      'create.field.sourcePlaceholder': '如 项目复盘、访谈、链接',
      'create.field.notes': '备注（可选）',
      'create.field.notesPlaceholder': '补充使用注意事项、上下文或后续想法',
      'create.field.custom': '自定义字段（JSON，可选）',
      'create.field.customPlaceholder': '如 {"difficulty": "beginner"}',
      'create.submit.create': '生成新建提案',
      'create.submit.update': '生成修改提案',
      'create.working': '正在生成提案…',
      'create.noChanges': '没有需要保存的修改。',
      'create.nameRequired': '请填写资产名称。',
      'create.libraryRequired': '请选择资产库。',
      'create.sourceFileRequired': '导入文件需要填写文件绝对路径。',
      'create.refRequired': '原位引用需要选择绑定根并填写相对路径。',
      'create.refRootInvalid': '绑定根名称不正确，请从已配置的绑定根中选择。',
      'create.refPathInvalid': '相对路径不能为空，且不能包含 ..、反斜杠、冒号或以斜杠开头结尾。',
      'create.entryInvalid': '入口路径格式不正确，请使用不带 ..、反斜杠或冒号的相对路径。',
      'create.categoryInvalid': '分类目录格式不正确：每段只能包含小写字母、数字和短横线。',
      'create.customInvalid': '自定义字段必须是合法的 JSON 对象。',
      'create.evidenceNeedsExperience': '「受限证据」仅适用于经验库。',
      'create.evidenceNeedsFile': '已勾选受限证据，请填写日志 ZIP 的绝对路径。',
      'create.evidenceNeedsZip': '受限证据需要 .zip 格式的 DSH 日志包（不超过 128 MiB）。',
      'create.activeExperienceNeedsEvidence': '经验库的正式资产必须附带原始记录：请导入 ZIP 并勾选「作为受限证据保存」，或先保存到收集箱。',
      'create.missingRequired': '转为正式资产前需要填写必填项：{fields}。',
      'create.ruleHint.required': '当前生效的必填项：{fields}',
      'create.ruleHint.none': '当前库没有必填项。',
      'create.planError': '生成提案失败：{message}',
      'rules.title': '规则配置',
      'rules.desc': '在全局规则中设置 Agent 新建资产的写入策略。各库可单独设置必填项、标签和查重规则。',
      'rules.effectiveNote': '必填项、推荐维度与种子由全局与各库合并去重；单库候选标签与查重策略可继承全局、强制开启或强制关闭。',
      'rules.globalName': '全局规则',
      'rules.globalDesc': '设置所有资产库共用的 Agent 写入策略、规则说明、必填项和推荐配置。',
      'rules.builtinBadge': '内置库',
      'rules.customBadge': '自定义库',
      'rules.instructions': '规则说明',
      'rules.instructionsPlaceholder': '填写该范围的资产整理、分类与标签说明…',
      'rules.instructionsHint': '作为规则说明提供给 Agent，用于统一整理与分类习惯。',
      'rules.instructionsEmpty': '尚未填写规则说明。',
      'rules.required': '必填项',
      'rules.requiredHint': '转为正式资产前必须填写；草稿与提案不受限制。',
      'rules.requiredNone': '未设置必填项',
      'rules.effective': '生效',
      'rules.edit': '编辑规则',
      'rules.editGlobalTitle': '编辑全局规则',
      'rules.editLibraryTitle': '编辑库规则',
      'rules.editDesc': '调整该库的规则与推荐配置。',
      'rules.addLibrary': '新增库',
      'rules.dimensions': '推荐维度（逗号分隔）',
      'rules.seeds': '种子推荐（已有标准标签，逗号分隔）',
      'rules.vocab': '标准词表可见范围',
      'rules.shared': '共享名称与别名，隔离统计',
      'rules.strict': '按库严格隔离',
      'rules.candidates': '允许 Agent 提议新标签',
      'rules.dedup': '提案前强制跨库查重',
      'rules.createMode': 'Agent 新建资产写入策略',
      'rules.mode.review': '手动审批',
      'rules.mode.inbox': '直接写入收集箱',
      'rules.mode.active': '直接正式入库',
      'rules.hint.review': 'Agent 新建资产只生成提案，确认后才写入。',
      'rules.hint.inbox': 'Agent 新建的资产一律保存为收集箱草稿，转正仍需确认。',
      'rules.hint.active': 'Agent 新建资产无需逐条确认，不经过收集箱。始终跨库查重并校验标签、摘要、状态、来源和备注。疑似重复时转为提案。经验库不支持直写，请手动新建并附日志 ZIP。',
      'rules.saveHint': '修改已有资产仍需确认。保存规则会使原待确认提案失效。',
      'rules.inherit': '继承全局',
      'rules.tree': '跨库判定顺序与易混边界 · 命中即停',
      'rules.compare': '对比新版推荐说明',
      'rules.adopt': '采用推荐说明',
      'rules.limits': '推荐 3～5 个，不凑数。单次最多新增 2 个，已引用的可见标准标签不足 30 个时放宽至 4 个。',
      'rules.invalidatedNote': '保存规则会使所有待确认提案失效，需要重新生成。',
      'rules.save': '保存规则',
      'rules.saveWorking': '正在保存…',
      'rules.saved': '规则已保存，原待确认提案需重新生成。',
      'rules.saveError': '保存失败：{message}',
      'rules.on': '开启',
      'rules.off': '关闭',
      'v.destroy':'永久删除 {n} 个标签','v.deleted':'已删除 {n} 个标签',
      'library.add': '新增库',
      'library.rename': '重命名',
      'library.addTitle': '新增库',
      'library.addDesc': '输入名称创建新资产库。',
      'library.renameTitle': '重命名资产库',
      'library.renameDesc': '仅修改显示名称，库标识和内容保持不变。',
      'library.name': '库名称',
      'library.namePlaceholder': '如 研究笔记',
      'library.nameRequired': '请填写库名称。',
      'library.addSubmit': '创建资产库',
      'library.renameSubmit': '保存名称',
      'library.working': '正在保存…',
      'library.savedAdd': '已新增资产库「{name}」。',
      'library.savedRename': '已将资产库重命名为「{name}」。',
      'library.renameNamed': '重命名「{name}」',
      'library.invalidatesPending': '保存会清空 {n} 条待确认提案，需要重新生成。',
      'health.title': '索引健康',
      'health.desc': '索引由资产目录的清单重建而来，仅用于检索，不是主要数据源。发现异常时可手动重建；重建不会修改任何资产内容。',
      'health.rebuild': '重建索引',
      'health.rebuilding': '正在重建…',
      'health.rebuilt': '重建完成：已索引 {count} 项，发现 {issues} 个异常。',
      'health.rebuildError': '重建失败：{message}',
      'health.issuesTitle': '发现的异常',
      'health.issuesCount': '{n} 个异常',
      'health.healthyTitle': '索引状态良好',
      'health.healthyDesc': '所有可读资产都已正确纳入索引，没有发现异常。',
      'health.issueRel': '位置',
      'health.issueReason': '原因',
      'health.rebuildNote': '若异常涉及清单错误或重复 ID，请先修复对应资产目录，再重新建立索引。',
      'health.lastRebuild': '上次重建索引了 {count} 项资产。',
      'toast.catalogError': '刷新资产库失败：{message}',
      'toast.planCreated': '已生成提案，请核对差异后确认。',
      'toast.refreshed': '已刷新资产库。',
      'common.unknown': '未知错误',
      'common.dismiss': '关闭提示',
      'common.optional': '可选',
      'common.notSet': '—',
      'dock.title': '本地资产待确认提案（{n}）',
      'dock.confirm': '确认提交',
      'dock.detail': '查看详情',
      'dock.reject': '放弃',
      'dock.refresh': '刷新',
      'dock.more': '还有 {n} 条待处理',
      'dock.committed': '已提交「{name}」',
      'dock.rejected': '已放弃「{name}」',
      'dock.error': '操作失败：{message}',
      'intake.title': '收集资产文件',
      'intake.subtitle': '逐条自动分类、查重并提炼五要素：新内容直接正式入库；重复内容进入提案，由你选择更新、保留或跳过。',
      'intake.pathLabel': '主机上的文件绝对路径（每行一个，可批量）',
      'intake.pathPlaceholder': '/data/notes.md',
      'intake.pathHint': '文件读取和写入都发生在运行 DSH 的主机上；仅 UTF-8 文本（≤256 KiB），多个文件按行逐条处理，单个失败不影响其余文件。',
      'intake.libraryLabel': '目标库（可选）',
      'intake.libraryAuto': '自动分类',
      'intake.notice': '仅支持 UTF-8 编码的纯文本文件，单个不超过 256 KiB。可读文本内容会发送给你在 DSH 中配置的模型，用于自动分类和提炼五要素；点击下方按钮即表示你同意发送。其他格式（图片、压缩包、PDF、Office 文档等）或超限文件不会被自动归档或发送，请改用手动收集。',
      'intake.submit': '使用模型整理并入库',
      'intake.working': '正在处理 {done}/{total}…',
      'intake.noPath': '请至少填写一个文件的主机绝对路径。',
      'intake.manualLink': '需要手动填写字段、原位引用或受限证据 ZIP？改用手动收集',
      'intake.close': '关闭',
      'intake.summaryTitle': '处理结果：入库 {committed} 条，重复待定 {duplicate} 条，失败 {failed} 条',
      'intake.col.committed': '已直接入库',
      'intake.col.duplicate': '重复，待你决定',
      'intake.col.failed': '失败 / 异常',
      'intake.okCommitting': '正在处理…',
      'intake.okRow': '已入库 · {rel}{indexedText}',
      'intake.indexedYes': '（已建索引）',
      'intake.indexedNo': '（文件已落盘，索引待修复）',
      'intake.dupRow': '重复：{name} · {library}',
      'intake.dupEdit': '选择更新 / 保留 / 跳过',
      'intake.skipped': '已跳过，保持现有资产不变。',
      'intake.skip': '跳过',
      'intake.again': '继续收集',
      'intake.dupCleared': '已处理。',
      'intake.dupPending': '待你决定',
      'intake.dupNoToken': '重复，但未生成可处理的提案，本次未改动现有资产。',
      'intake.updateNote': '选择更新只会更新这条资产的描述信息，保留原文件，不会导入你这次选择的新文件。',
      'intake.skipWorking': '正在跳过…',
      'intake.skipFailed': '跳过失败：{message}',
      'intake.keep': '保留现有资产（不写入任何改动）。',
      'intake.summaryDecided': '；已跳过 {skipped} 条，已处理 {cleared} 条',
      'intake.failRow': '{path}：{message}',
      'intake.toastDone': '入库 {committed} 条，重复 {duplicate} 条，失败 {failed} 条'
    },
    en: {
      'app.title': 'Local Assets',
      'app.subtitle': 'Gather scattered work into a library you own.',
      'app.refresh': 'Refresh',
      'app.close': 'Close',
      'app.working': 'Working…',
      'tabs.label': 'Asset center navigation',
      'tab.assets': 'Assets',
      'tab.proposals': 'Proposals',
      'tab.tags':'Tags','tab.rules':'Rules','v.search':'Search names or aliases','v.create':'New tag','v.rename':'Rename','v.merge':'Merge into','v.aliases':'Edit aliases','v.visibility':'Visibility','v.cleanup':'Clean up unused tags','v.delete':'Preview deletion','v.name':'Canonical name','v.owner':'Owning library','v.private':'Private to owner library','v.shared':'Shared','v.count':'{n} references','v.apply':'Confirm changes','v.saved':'Vocabulary updated','v.empty':'No matching tags','v.block':'Merge or remove references before deleting.','v.warn':'Changes invalidate pending proposals. Deleted tags will not return automatically.','v.mergeHint':'Old names become aliases, searches and statistics are combined. Private status is preserved.','v.aliasHint':'Separate aliases with commas.','v.cleanHint':'These {n} unused tags will be deleted',
      'tab.health': 'Index health',
      'stat.libraries': 'libraries',
      'stat.pending': 'proposals to confirm',
      'stat.issues': 'index issues',
      'stat.issuesLabel': 'Index issues',
      'stat.librariesLabel': 'Configured libraries',
      'stat.pendingLabel': 'Pending proposals',
      'stat.healthy': 'Index healthy',
      'stat.healthyLabel': 'Index status',
      'header.collect': 'Collect asset',
      'header.refreshTitle': 'Reload libraries, proposals and index status',
      'setup.title': 'Connect your asset root',
      'setup.desc': 'Local Assets needs one dedicated directory for asset descriptions, managed originals and its derived index. Enter a real empty folder, or point to an existing asset root, to finish setup.',
      'setup.step1': 'Enter the absolute local path of the asset root below: either an empty folder or an already initialized asset root.',
      'setup.step2': 'Choose Initialize and connect so DSH saves the directory for Local Assets. The plugin reloads right after that.',
      'setup.step3': 'Once it has reloaded, choose Retry connection to enter Local Assets.',
      'setup.note': 'Your existing files are never moved or changed. All writes stay inside that dedicated directory.',
      'setup.agentNote': 'Agents can search, read and propose assets. New assets require approval by default. You can change this in global rules.',
      'review.switch': 'Switch to alternative', 'review.update': 'Update original instead', 'review.reset': 'Reset proposal', 'review.near': 'Similar tags',
      'review.create': 'Create tag', 'review.alias_of': 'Alias of existing tag', 'review.remove': 'Remove', 'review.target': 'Select canonical tag',
      'review.reason': 'Classification', 'review.similar': 'Similar assets', 'review.candidates': 'Suggested tags · confirm with asset',
      'setup.rootLabel': 'Asset root directory (absolute path)',
      'setup.rootPlaceholder': '/Users/you/LocalAssets',
      'setup.rootHint': 'Must be a real absolute directory on this computer that you can read and write. An empty folder is initialized as a new asset root; an existing root is connected as is.',
      'setup.rootRequired': 'Enter the absolute path of the asset root first.',
      'setup.submit': 'Initialize and connect',
      'setup.submitting': 'Initializing and saving…',
      'setup.submitted': 'Initialized',
      'setup.success': 'Initialization succeeded and the directory is saved. The plugin is reloading; wait a moment, then choose Retry connection.',
      'setup.retry': 'Retry connection',
      'setup.waiting': 'Checking configuration…',
      'load.title': 'Opening Local Assets',
      'load.desc': 'Reading libraries and pending proposals…',
      'error.title': 'Local Assets cannot open yet',
      'error.desc': 'Reading the catalog failed: {message}',
      'error.retry': 'Retry',
      'assets.searchPlaceholder': 'Search names, summaries and tags…',
      'assets.searchLabel': 'Search assets',
      'assets.clearSearch': 'Clear search',
      'assets.all': 'All',
      'assets.moreFilters': 'More filters',
      'assets.lessFilters': 'Fewer filters',
      'assets.activeFilterCount': '{n} filters active',
      'assets.tagsLabel': 'Tags (all must match)',
      'assets.tagsPlaceholder': 'Type a tag and press Enter',
      'assets.addTag': 'Add tag',
      'assets.removeTag': 'Remove tag {tag}',
      'assets.categoryLabel': 'Category',
      'assets.categoryPlaceholder': 'e.g. guides/design',
      'assets.statusLabel': 'Status',
      'assets.statusPlaceholder': 'e.g. draft / verified',
      'assets.sourceLabel': 'Source',
      'assets.sourcePlaceholder': 'e.g. retro / link',
      'assets.lifecycleFilter': 'Lifecycle',
      'assets.clearFilters': 'Clear all filters',
      'assets.resultCount': '{n} assets',
      'assets.resultRange': '{from}–{to} of {total}',
      'assets.loading': 'Searching assets…',
      'assets.empty.titleSearch': 'No assets match these filters',
      'assets.empty.descSearch': 'Try a different keyword or clear some filters.',
      'assets.empty.title': 'Your asset library is empty',
      'assets.empty.desc': 'Choose Collect asset above to save a first idea or import a file.',
      'assets.prev': 'Previous',
      'assets.next': 'Next',
      'assets.healthWarn': 'Index issue',
      'assets.healthMissing': 'Path missing',
      'assets.healthUnbound': 'Unbound folder',
      'assets.healthUnsafe': 'Unsafe path',
      'assets.updatedAt': 'Updated {time}',
      'assets.noSummary': 'No summary yet',
      'assets.open': 'View details',
      'assets.error': 'Asset search failed: {message}',
      'assets.retry': 'Retry',
      'assets.page': 'Page {page} of {pages}',
      'lifecycle.inbox': 'Inbox',
      'lifecycle.active': 'Active',
      'lifecycle.archived': 'Archived',
      'lifecycleHint.inbox': 'Capture now, organize later',
      'lifecycleHint.active': 'Make it available right away',
      'lib.experience': 'Experience',
      'lib.tools': 'Tools',
      'lib.materials': 'Materials',
      'lib.ideas': 'Ideas',
      'lib.market': 'Market',
      'lib.insights': 'Insights',
      'op.create': 'Create asset',
      'op.update': 'Edit description',
      'op.archive': 'Archive',
      'op.restore': 'Restore to inbox',
      'op.promote': 'Promote to active',
      'detail.title': 'Asset details',
      'detail.loading': 'Reading asset details…',
      'detail.error': 'Could not read details: {message}',
      'detail.retry': 'Retry',
      'detail.edit': 'Edit description',
      'detail.archive': 'Archive',
      'detail.restore': 'Restore to inbox',
      'detail.promote': 'Promote to active',
      'detail.promoteHint': 'Promoting checks the required fields of this library\'s effective rules.',
      'detail.experiencePromoteBlocked': 'Enter the absolute local path of a DSH log ZIP to propose promoting this draft with restricted evidence.',
      'detail.promoteEvidenceLabel': 'Attach log ZIP to promote',
      'detail.promoteEvidencePlaceholder': '/Users/you/path/to/session.zip',
      'detail.promoteEvidenceNeedZip': 'Enter the absolute path of a .zip DSH log archive.',
      'detail.promoteWithEvidence': 'Promote with ZIP',
      'detail.working': 'Preparing proposal…',
      'detail.archiveHint': 'Archived assets stay on disk and can be restored to the inbox at any time.',
      'detail.restoreHint': 'Restored assets return to the inbox and are not immediately visible to agents.',
      'detail.agentNote': 'Authorized agents may search and read descriptions. Raw evidence and external references are never exposed to agents.',
      'detail.summary': 'Summary',
      'detail.noSummary': 'No summary yet',
      'detail.tags': 'Tags',
      'detail.noTags': 'No tags yet',
      'detail.notes': 'Notes',
      'detail.noNotes': 'No notes yet',
      'detail.meta': 'Metadata',
      'detail.custom': 'Custom fields',
      'detail.relations': 'Relations',
      'detail.field.id': 'Asset ID',
      'detail.field.library': 'Library',
      'detail.field.lifecycle': 'Lifecycle',
      'detail.field.status': 'Status',
      'detail.field.source': 'Source',
      'detail.field.storage': 'Storage',
      'detail.field.entry': 'Entry file',
      'detail.field.evidence': 'Restricted evidence',
      'detail.field.created': 'Created',
      'detail.field.updated': 'Updated',
      'detail.field.rel': 'Asset directory',
      'detail.field.version': 'Version digest',
      'detail.storage.managed': 'Managed copy',
      'detail.storage.reference': 'Reference in place ({root}/{path})',
      'detail.evidence.yes': 'Yes · raw record stays local',
      'detail.evidence.no': 'No',
      'detail.unset': 'Not set',
      'detail.noEntry': 'None',
      'detail.content': 'Text preview',
      'detail.contentLoading': 'Reading preview…',
      'detail.contentEmpty': 'This asset has no text content to preview.',
      'detail.contentRestricted': 'Restricted content: raw records and external references are neither previewed here nor exposed to agents.',
      'detail.contentError': 'Could not read preview: {message}',
      'detail.contentRetry': 'Retry preview',
      'detail.copyId': 'Copy ID',
      'detail.copied': 'Asset ID copied.',
      'detail.copyFailed': 'Copy failed. Select the asset ID manually.',
      'detail.unavailable': 'This asset no longer exists or is unavailable.',
      'proposal.dialogTitle': 'Confirm proposed change',
      'proposal.summary': 'Review the differences below. Nothing is written until you confirm.',
      'proposal.op': 'Operation',
      'proposal.asset': 'Asset',
      'proposal.target': 'Target directory',
      'proposal.expires': 'Valid until {time}',
      'proposal.expiredBadge': 'Expired',
      'proposal.expiredHint': 'This proposal has expired and cannot be committed. Close it and create a new proposal.',
      'proposal.newAsset': 'This is a new asset. The following description will be written:',
      'proposal.changes': 'Changes',
      'proposal.noDiff': 'No field differences.',
      'proposal.before': 'Before',
      'proposal.after': 'After',
      'proposal.warnings': 'Things to note',
      'proposal.source': 'Source file',
      'proposal.sourceDigest': 'File digest (SHA-256)',
      'proposal.confirm': 'Confirm and commit',
      'proposal.confirmWorking': 'Committing…',
      'proposal.later': 'Decide later',
      'proposal.reject': 'Discard proposal',
      'proposal.rejectWorking': 'Discarding…',
      'proposal.error': 'Commit failed: {message}',
      'proposal.rejectError': 'Discard failed: {message}',
      'proposal.committedIndexed': 'Committed “{name}” and added it to the index.',
      'proposal.committedPending': 'Committed “{name}”. The index will update later; you can rebuild it under Index health.',
      'proposal.rejected': 'The proposal was discarded.',
      'proposal.dismiss': 'Close proposal',
      'proposal.tabDesc': 'Every change not yet written appears here, including agent proposals and your own edits. Review each diff before you commit.',
      'proposal.empty.title': 'No proposals to confirm',
      'proposal.empty.desc': 'When an agent proposes a change, or you edit, archive or restore an asset, the proposal waits here for confirmation.',
      'proposal.count': '{n} pending',
      'proposal.refresh': 'Refresh proposals',
      'proposal.sourceFileMissing': 'No source file is attached to this proposal.',
      'field.name': 'Name',
      'field.library': 'Library',
      'field.lifecycle': 'Lifecycle',
      'field.tags': 'Tags',
      'field.visuals': 'Visuals',
      'visual.mode': 'Agent step diagrams',
      'visual.inherit': 'Inherit global setting',
      'visual.off': 'Off',
      'visual.manual': 'On explicit request (review required)',
      'visual.smart': 'Smart (automatic only for new assets)',
      'visual.hint': 'Only 3–6 consecutive steps from the source. Turning this off keeps existing visuals and manual uploads.',
      'visual.steps': 'Agent step diagram',
      'visual.user': 'User upload',
      'visual.current': 'Current visuals (unchanged)',
      'visual.privacy': 'Images are staged on the DSH host, not automatically sent to a model. Hide sensitive details such as accounts and paths first.',
      'visual.reference': 'Remove the images before switching to a reference.',
      'visual.uploading': 'Uploading image {n} of {total}…',
      'visual.failure': 'Added {n} images. {rest} not added: {message}',
      'visual.defaultCover': 'Automatic cover',
      'visual.include': 'Save the step diagram too',
      'visual.before': 'Previous visuals',
      'visual.after': 'Visuals after approval',
      'visual.cover': 'Cover',
      'visual.choose': 'Set as cover',
      'visual.auto': 'Automatic cover',
      'visual.caption': 'Optional caption',
      'visual.remove': 'Remove',
      'visual.up': 'Move earlier',
      'visual.down': 'Move later',
      'visual.prev': 'Previous image',
      'visual.next': 'Next image',
      'visual.missing': 'Image unavailable',
      'visual.disabled': 'Image decoder unavailable. Uploads disabled.',
      'visual.drop': 'Select, paste or drop static PNG, JPEG or WebP images',
      'visual.limit': 'Up to 8 images, 32 MiB total. Each at most 8 MiB and 16 megapixels.',
      'visual.zoom': 'Enlarge image',
      'field.summary': 'Summary',
      'field.status': 'Status',
      'field.source': 'Source',
      'field.notes': 'Notes',
      'field.storage': 'Storage',
      'field.entry': 'Entry file',
      'field.evidence': 'Restricted evidence',
      'field.custom': 'Custom fields',
      'field.relations': 'Relations',
      'field.kind': 'Kind',
      'field.id': 'Asset ID',
      'field.created_at': 'Created',
      'field.updated_at': 'Updated',
      'field.schema_version': 'Schema version',
      'value.empty': '—',
      'value.yes': 'Yes',
      'value.no': 'No',
      'value.emptyTags': 'No tags',
      'create.title.create': 'Collect asset',
      'create.title.update': 'Edit asset',
      'create.subtitle.create': 'A proposal is prepared first; the asset is written only after you confirm the diff.',
      'create.subtitle.update': 'Editing the description never touches originals. Saving prepares a diff proposal for your confirmation.',
      'create.section.basic': 'Basics',
      'create.section.storage': 'How it is stored',
      'create.section.details': 'Description and classification',
      'create.section.advanced': 'Advanced fields',
      'create.mode.inspiration': 'Quick idea',
      'create.mode.inspiration.desc': 'Save only a text description, ideal for capturing a thought.',
      'create.mode.file': 'Import file',
      'create.mode.file.desc': 'Copy an ordinary file into the asset library, leaving the original untouched.',
      'create.mode.reference': 'Reference in place',
      'create.mode.reference.desc': 'Record the path of a file in an existing project. Nothing is copied or modified.',
      'create.mode.managed': 'Managed copy',
      'edit.originalName': 'Original name: {name}',
      'create.field.library': 'Library',
      'create.field.libraryPlaceholder': 'Choose a library',
      'create.field.name': 'Name',
      'create.field.namePlaceholder': 'Give this asset a clear name',
      'create.field.category': 'Category folder (optional)',
      'create.field.categoryPlaceholder': 'e.g. guides/design',
      'create.field.categoryHint': 'Each segment allows lowercase letters, digits and hyphens; it appears in the asset path.',
      'create.field.lifecycle': 'Lifecycle',
      'create.field.sourceFile': 'Absolute file path',
      'create.field.sourceFilePlaceholder': '/Users/you/Downloads/design-notes.md',
      'create.field.sourceFileHint': 'An existing ordinary file on this machine. It is copied and digested only when you confirm the proposal.',
      'create.field.evidence': 'Keep as restricted evidence',
      'create.field.evidenceHint': 'Experience library only: pick a DSH log ZIP up to 128 MiB. The original package and missing-file marker stay local and are never exposed to agents.',
      'create.field.refRoot': 'Binding root',
      'create.field.refRootPlaceholder': 'Choose a configured binding root',
      'create.field.refRootHint': 'A key from bindings in the Host configuration.',
      'create.field.refPath': 'Relative path',
      'create.field.refPathPlaceholder': 'e.g. docs/architecture.md',
      'create.field.refPathHint': 'Resolved against the binding root. Content is neither copied nor modified.',
      'create.field.entry': 'Entry file (optional)',
      'create.field.entryPlaceholder': 'e.g. README.md or content/notes.md',
      'create.field.entryHint': 'A relative path inside the asset that serves as its entry point.',
      'create.field.tags': 'Tags',
      'create.field.tagsPlaceholder': 'Type a tag and press Enter; add as many as you like',
      'create.field.summary': 'Summary',
      'create.field.summaryPlaceholder': 'One or two sentences on what this is and when it helps',
      'create.field.status': 'Status (optional)',
      'create.field.statusPlaceholder': 'e.g. draft / verified',
      'create.field.source': 'Source (optional)',
      'create.field.sourcePlaceholder': 'e.g. retro, interview, link',
      'create.field.notes': 'Notes (optional)',
      'create.field.notesPlaceholder': 'Caveats, context or follow-up thoughts',
      'create.field.custom': 'Custom fields (JSON, optional)',
      'create.field.customPlaceholder': 'e.g. {"difficulty": "beginner"}',
      'create.submit.create': 'Prepare create proposal',
      'create.submit.update': 'Prepare edit proposal',
      'create.working': 'Preparing proposal…',
      'create.noChanges': 'There is nothing to save.',
      'create.nameRequired': 'Enter an asset name.',
      'create.libraryRequired': 'Choose a library.',
      'create.sourceFileRequired': 'Enter an absolute file path to import.',
      'create.refRequired': 'Choose a binding root and enter a relative path.',
      'create.refRootInvalid': 'The binding root is not one of the configured roots.',
      'create.refPathInvalid': 'The relative path cannot be empty or contain .., backslashes or colons, and cannot start or end with a slash.',
      'create.entryInvalid': 'The entry path is invalid. Use a relative path without .., backslashes or colons.',
      'create.categoryInvalid': 'Invalid category folder: each segment allows only lowercase letters, digits and hyphens.',
      'create.customInvalid': 'Custom fields must be a valid JSON object.',
      'create.evidenceNeedsExperience': 'Restricted evidence is available only for the experience library.',
      'create.evidenceNeedsFile': 'Restricted evidence is selected. Enter the absolute path of the log ZIP.',
      'create.evidenceNeedsZip': 'Restricted evidence requires a DSH log ZIP (up to 128 MiB).',
      'create.activeExperienceNeedsEvidence': 'Active assets in the experience library require the raw record: import a ZIP and select Keep as restricted evidence, or save to the inbox first.',
      'create.missingRequired': 'Fill in these required fields before activating: {fields}.',
      'create.ruleHint.required': 'Currently required fields: {fields}',
      'create.ruleHint.none': 'This library has no required fields.',
      'create.planError': 'Could not prepare proposal: {message}',
      'rules.title': 'Rule settings',
      'rules.desc': 'Choose how agents save new assets in global rules. Customize required fields, tags and duplicate checks per library.',
      'rules.effectiveNote': 'Required fields, suggested dimensions and seeds merge and deduplicate across global and library rules; library candidate-tag and duplicate-check settings can inherit global, force on, or force off.',
      'rules.globalName': 'Global rules',
      'rules.globalDesc': 'Set the agent write policy, guidance, required fields and suggestions for all libraries.',
      'rules.builtinBadge': 'Built-in',
      'rules.customBadge': 'Custom',
      'rules.instructions': 'Rule guidance',
      'rules.instructionsPlaceholder': 'Describe how assets in this scope should be organized, categorized and tagged…',
      'rules.instructionsHint': 'Shared with agents as rule guidance for consistent organization and classification.',
      'rules.instructionsEmpty': 'No rule guidance yet.',
      'rules.required': 'Required fields',
      'rules.requiredHint': 'Must be filled before an asset becomes active; drafts and proposals are not blocked.',
      'rules.requiredNone': 'No required fields',
      'rules.effective': 'Effective',
      'rules.edit': 'Edit rules',
      'rules.editGlobalTitle': 'Edit global rules',
      'rules.editLibraryTitle': 'Edit library rules',
      'rules.editDesc': 'Adjust this library\'s rules and suggestions.',
      'rules.addLibrary': 'Add library',
      'rules.dimensions': 'Suggested dimensions (comma-separated)',
      'rules.seeds': 'Seed suggestions (existing canonical tags, comma-separated)',
      'rules.vocab': 'Canonical vocabulary visibility',
      'rules.shared': 'Share names and aliases, isolate statistics',
      'rules.strict': 'Strictly isolate per library',
      'rules.candidates': 'Allow agents to suggest new tags',
      'rules.dedup': 'Require cross-library duplicate checks before proposals',
      'rules.createMode': 'How agents save new assets',
      'rules.mode.review': 'Require approval',
      'rules.mode.inbox': 'Save directly to inbox',
      'rules.mode.active': 'Save directly as active',
      'rules.hint.review': 'Agents only propose new assets. Nothing is saved until you approve.',
      'rules.hint.inbox': 'All new agent assets are saved as inbox drafts. Promotion still requires approval.',
      'rules.hint.active': 'Skip the inbox and individual approvals. Cross-library checks and tags, summary, status, source and notes are always required. Possible duplicates need review. Create experience records manually with a log ZIP.',
      'rules.saveHint': 'Changes to existing assets still require approval. Saving rules invalidates pending proposals.',
      'rules.inherit': 'Inherit global',
      'rules.tree': 'Cross-library classification order and boundaries · first match wins',
      'rules.compare': 'Compare recommended guidance',
      'rules.adopt': 'Use recommended guidance',
      'rules.limits': 'Aim for 3–5 relevant tags. Add at most 2 new tags, or 4 when fewer than 30 referenced canonical tags are visible.',
      'rules.invalidatedNote': 'Saving rules invalidates every pending proposal, which must be prepared again.',
      'rules.save': 'Save rules',
      'rules.saveWorking': 'Saving…',
      'rules.saved': 'Rules saved. Pending proposals must be prepared again.',
      'rules.saveError': 'Save failed: {message}',
      'rules.on': 'On',
      'rules.off': 'Off',
      'v.destroy':'Permanently delete {n} tags','v.deleted':'Deleted {n} tags',
      'library.add': 'Add library',
      'library.rename': 'Rename',
      'library.addTitle': 'Add library',
      'library.addDesc': 'Enter a name to create a new asset library.',
      'library.renameTitle': 'Rename library',
      'library.renameDesc': 'Changes only the display name; the library ID and contents stay unchanged.',
      'library.name': 'Library name',
      'library.namePlaceholder': 'e.g. Research notes',
      'library.nameRequired': 'Enter a library name.',
      'library.addSubmit': 'Create library',
      'library.renameSubmit': 'Save name',
      'library.working': 'Saving…',
      'library.savedAdd': 'Added library “{name}”.',
      'library.savedRename': 'Renamed library to “{name}”.',
      'library.renameNamed': 'Rename “{name}”',
      'library.invalidatesPending': 'Saving clears {n} pending proposals; they will need to be recreated.',
      'health.title': 'Index health',
      'health.desc': 'The index is derived from asset manifests and is used only for retrieval; it is never the source of truth. Rebuild it when something looks wrong. Rebuilding never modifies asset content.',
      'health.rebuild': 'Rebuild index',
      'health.rebuilding': 'Rebuilding…',
      'health.rebuilt': 'Rebuild finished: {count} assets indexed, {issues} issues found.',
      'health.rebuildError': 'Rebuild failed: {message}',
      'health.issuesTitle': 'Issues found',
      'health.issuesCount': '{n} issues',
      'health.healthyTitle': 'The index looks healthy',
      'health.healthyDesc': 'Every readable asset is indexed correctly; no issues were found.',
      'health.issueRel': 'Location',
      'health.issueReason': 'Reason',
      'health.rebuildNote': 'If an issue involves a bad manifest or duplicate ID, repair that asset directory first and rebuild.',
      'health.lastRebuild': 'The last rebuild indexed {count} assets.',
      'toast.catalogError': 'Refreshing the catalog failed: {message}',
      'toast.planCreated': 'Proposal prepared. Review the diff and confirm.',
      'toast.refreshed': 'Catalog refreshed.',
      'common.unknown': 'Unknown error',
      'common.dismiss': 'Dismiss notification',
      'common.optional': 'optional',
      'common.notSet': '—',
      'dock.title': 'Pending local asset proposals ({n})',
      'dock.confirm': 'Confirm',
      'dock.detail': 'Details',
      'dock.reject': 'Discard',
      'dock.refresh': 'Refresh',
      'dock.more': '{n} more pending',
      'dock.committed': 'Committed “{name}”',
      'dock.rejected': 'Discarded “{name}”',
      'dock.error': 'Action failed: {message}',
      'intake.title': 'Collect asset files',
      'intake.subtitle': 'Each file is classified, deduplicated and distilled automatically: new content goes straight into the library; duplicates open a proposal where you choose update, keep or skip.',
      'intake.pathLabel': 'Absolute file paths on the host (one per line, batch supported)',
      'intake.pathPlaceholder': '/data/notes.md',
      'intake.pathHint': 'Files are read and written on the machine that runs DSH. UTF-8 text up to 256 KiB only; files are processed one by one and one failure does not stop the rest.',
      'intake.libraryLabel': 'Target library (optional)',
      'intake.libraryAuto': 'Classify automatically',
      'intake.notice': 'Only UTF-8 plain-text files up to 256 KiB are supported. Readable text is sent to the model configured in DSH for automatic classification and five-field extraction; clicking the button below means you agree to send it. Other formats (images, archives, PDF, Office documents and so on) or oversized files are neither archived automatically nor sent; collect them manually instead.',
      'intake.submit': 'Organize with the model and import',
      'intake.working': 'Processing {done}/{total}…',
      'intake.noPath': 'Enter at least one absolute file path on the host.',
      'intake.manualLink': 'Need to type fields yourself, use an in-place reference or an evidence ZIP? Collect manually',
      'intake.close': 'Close',
      'intake.summaryTitle': 'Results: {committed} committed, {duplicate} duplicates to decide, {failed} failed',
      'intake.col.committed': 'Committed directly',
      'intake.col.duplicate': 'Duplicates waiting for you',
      'intake.col.failed': 'Failed / exceptions',
      'intake.okCommitting': 'Processing…',
      'intake.okRow': 'Committed · {rel}{indexedText}',
      'intake.indexedYes': ' (indexed)',
      'intake.indexedNo': ' (file written, index needs repair)',
      'intake.dupRow': 'Duplicate: {name} · {library}',
      'intake.dupEdit': 'Choose update / keep / skip',
      'intake.skipped': 'Skipped; the existing asset is unchanged.',
      'intake.skip': 'Skip',
      'intake.again': 'Collect more',
      'intake.dupCleared': 'Handled.',
      'intake.dupPending': 'Waiting for your decision',
      'intake.dupNoToken': 'Duplicate without an actionable proposal; existing assets were not changed.',
      'intake.updateNote': 'Updating only changes this asset’s description. The original file is kept and the new file you selected is not imported.',
      'intake.skipWorking': 'Skipping…',
      'intake.skipFailed': 'Skip failed: {message}',
      'intake.keep': 'Keeping the existing asset writes no change.',
      'intake.summaryDecided': '; {skipped} skipped, {cleared} handled',
      'intake.failRow': '{path}: {message}',
      'intake.toastDone': '{committed} committed, {duplicate} duplicates, {failed} failed'
    }
  }

  var refreshListeners = new Set()
  function notifyCatalogChanged() {
    refreshListeners.forEach(function (fn) { try { fn() } catch (_) {} })
  }

  /* ------------------------------------------------------------------ */
  /* Bridge                                                              */
  /* ------------------------------------------------------------------ */
  async function dispatch(action, input, options) {
    var opts = options || {}
    var fetchImpl = opts.fetchImpl || (typeof fetch === 'function' ? fetch.bind(typeof globalThis !== 'undefined' ? globalThis : undefined) : null)
    if (!fetchImpl) {
      var missing = new Error('fetch is unavailable')
      missing.code = 'NO_FETCH'
      throw missing
    }
    var init = {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-local-assets-request': '1' },
      credentials: 'same-origin',
      body: action === 'uploadImage' ? input : JSON.stringify({ action: action, input: input == null ? {} : input })
    }
    if (action === 'uploadImage') {
      init.headers['content-type'] = 'application/octet-stream'
      init.headers['x-local-assets-upload'] = 'image'
    }
    if (window.location && window.location.protocol === 'dsh-app:' && window.location.host === 'app') {
      init.headers['x-local-assets-desktop'] = '1'
    }
    if (opts.signal) init.signal = opts.signal
    var res
    try {
      res = await fetchImpl(BRIDGE_URL, init)
    } catch (err) {
      if (err && (err.name === 'AbortError')) throw err
      var netErr = new Error((err && err.message) || 'network request failed')
      netErr.code = 'NETWORK'
      throw netErr
    }
    if (action === 'image' && res.ok) return res.blob()
    var payload = null
    try { payload = await res.json() } catch (_) { payload = null }
    if (!res.ok || !payload || payload.ok !== true) {
      var info = (payload && payload.error) || {}
      var e = new Error(info.message || ('HTTP ' + res.status))
      if (info.code) e.code = info.code
      e.status = res.status
      throw e
    }
    return payload.result
  }

  /* ------------------------------------------------------------------ */
  /* Pure helpers (exported through plugin.__testing)                    */
  /* ------------------------------------------------------------------ */
  function isObject(v) { return v !== null && typeof v === 'object' && !Array.isArray(v) }
  function trimStr(v) { return typeof v === 'string' ? v.trim() : '' }
  function deepEqual(a, b) {
    if (a === b) return true
    if (typeof a !== typeof b) return false
    if (a === null || b === null || typeof a !== 'object') return false
    if (Array.isArray(a) !== Array.isArray(b)) return false
    if (Array.isArray(a)) {
      if (a.length !== b.length) return false
      for (var i = 0; i < a.length; i++) if (!deepEqual(a[i], b[i])) return false
      return true
    }
    var ka = Object.keys(a), kb = Object.keys(b)
    if (ka.length !== kb.length) return false
    for (var j = 0; j < ka.length; j++) {
      if (!Object.prototype.hasOwnProperty.call(b, ka[j])) return false
      if (!deepEqual(a[ka[j]], b[ka[j]])) return false
    }
    return true
  }
  function normalizeTags(tags) {
    var out = []
    if (!Array.isArray(tags)) return out
    for (var i = 0; i < tags.length; i++) {
      var s = trimStr(tags[i])
      if (s && out.indexOf(s) < 0) out.push(s)
    }
    return out
  }
  function isSafeRelPath(p) {
    if (typeof p !== 'string' || !p || p.length > 1024) return false
    if (/[\\:]/.test(p)) return false
    var parts = p.split('/')
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i]
      if (!part || part === '.' || part === '..') return false
    }
    return true
  }
  function libraryName(lib) {
    if (lib && BUILTIN_LIBRARIES.indexOf(lib.id) >= 0) return 'lib.' + lib.id
    return (lib && lib.name) || ''
  }
  function buildSearchInput(filters, offset, limit) {
    var f = filters || {}
    var input = { limit: limit || PAGE_SIZE, offset: offset || 0 }
    var q = trimStr(f.q)
    if (q) input.q = q
    if (f.library) input.library = f.library
    if (f.lifecycle) input.lifecycle = f.lifecycle
    var tags = normalizeTags(f.tags)
    if (tags.length) input.tags = tags
    var category = trimStr(f.category)
    if (category) input.category = category
    var status = trimStr(f.status)
    if (status) input.status = status
    var source = trimStr(f.source)
    if (source) input.source = source
    return input
  }
  function formToPatch(form, meta) {
    var patch = {}
    var name = trimStr(form.name)
    if (!name) return { error: 'nameRequired' }
    if (!meta || name !== (meta.name || '')) patch.name = name
    var tags = normalizeTags(form.tags)
    if (!meta || !deepEqual(tags, normalizeTags(meta.tags))) patch.tags = tags
    var texts = ['summary', 'status', 'source', 'notes']
    for (var i = 0; i < texts.length; i++) {
      var k = texts[i]
      var v = trimStr(form[k])
      if (!meta || v !== (typeof meta[k] === 'string' ? meta[k].trim() : '')) patch[k] = v
    }
    var customText = trimStr(form.customText)
    var custom = {}
    if (customText) {
      var parsed
      try { parsed = JSON.parse(customText) } catch (_) { return { error: 'customInvalid' } }
      if (!isObject(parsed)) return { error: 'customInvalid' }
      custom = parsed
    }
    var currentCustom = (meta && meta.custom && isObject(meta.custom)) ? meta.custom : {}
    if (!meta || !deepEqual(custom, currentCustom)) patch.custom = custom
    return { patch: patch }
  }
  function normalizeRequired(req) {
    var out = []
    if (!Array.isArray(req)) return out
    for (var i = 0; i < REQUIRED_FIELDS.length; i++) if (req.indexOf(REQUIRED_FIELDS[i]) >= 0) out.push(REQUIRED_FIELDS[i])
    return out
  }
  function effectiveRequired(lib, global) {
    var out = normalizeRequired(global && global.required)
    var own = normalizeRequired(lib && lib.required)
    for (var i = 0; i < own.length; i++) if (out.indexOf(own[i]) < 0) out.push(own[i])
    return out
  }
  function missingRequiredFields(required, meta) {
    var out = []
    var m = meta || {}
    for (var i = 0; i < required.length; i++) {
      var k = required[i]
      var present
      if (k === 'tags') present = Array.isArray(m.tags) && m.tags.length > 0
      else present = typeof m[k] === 'string' && m[k].trim().length > 0
      if (!present) out.push(k)
    }
    return out
  }
  function validateCreateForm(form, lib, bindingKeys) {
    if (!form || !form.library) return 'libraryRequired'
    if (!trimStr(form.name)) return 'nameRequired'
    var mode = form.mode || 'inspiration'
    if (mode === 'reference') {
      var root = trimStr(form.refRoot)
      var rel = trimStr(form.refPath)
      if (!root || !rel) return 'refRequired'
      if (!Array.isArray(bindingKeys) || bindingKeys.indexOf(root) < 0) return 'refRootInvalid'
      if (!isSafeRelPath(rel)) return 'refPathInvalid'
    }
    if (mode === 'file' && !trimStr(form.sourceFile)) return 'sourceFileRequired'
    var category = trimStr(form.category)
    if (category && !isSafeRelPath(category)) return 'categoryInvalid'
    var entry = trimStr(form.entry)
    if (entry && !isSafeRelPath(entry)) return 'entryInvalid'
    if (form.evidence) {
      if (!lib || lib.id !== 'experience') return 'evidenceNeedsExperience'
      if (mode !== 'file' || !trimStr(form.sourceFile)) return 'evidenceNeedsFile'
      if (!/\.zip$/i.test(trimStr(form.sourceFile))) return 'evidenceNeedsZip'
    }
    if (lib && lib.id === 'experience' && form.lifecycle === 'active') {
      if (!(mode === 'file' && form.evidence && trimStr(form.sourceFile))) return 'activeExperienceNeedsEvidence'
    }
    if (trimStr(form.customText)) {
      var parsed
      try { parsed = JSON.parse(trimStr(form.customText)) } catch (_) { return 'customInvalid' }
      if (!isObject(parsed)) return 'customInvalid'
    }
    return null
  }
  function buildCreateInput(form, lib, bindingKeys) {
    var invalid = validateCreateForm(form, lib, bindingKeys)
    if (invalid) {
      var err = new Error(invalid)
      err.validation = invalid
      throw err
    }
    var mode = form.mode || 'inspiration'
    var patch = {
      library: trimStr(form.library),
      name: trimStr(form.name),
      lifecycle: form.lifecycle === 'active' ? 'active' : 'inbox',
      tags: normalizeTags(form.tags),
      summary: trimStr(form.summary),
      status: trimStr(form.status),
      source: trimStr(form.source),
      notes: trimStr(form.notes)
    }
    if (mode === 'reference') {
      patch.storage = { mode: 'reference', root: trimStr(form.refRoot), path: trimStr(form.refPath) }
    } else {
      patch.storage = { mode: 'managed' }
    }
    var entry = trimStr(form.entry)
    if (entry && !form.evidence) patch.entry = entry
    if (trimStr(form.customText)) patch.custom = JSON.parse(trimStr(form.customText))
    var input = { op: 'create', patch: patch }
    var category = trimStr(form.category)
    if (category) input.category = category
    if (mode === 'file') {
      input.sourceFile = trimStr(form.sourceFile)
      if (form.evidence) input.evidence = true
    }
    return input
  }
  function buildUpdateInput(form, row) {
    var meta = (row && row.meta) || {}
    var result = formToPatch(form, meta)
    if (result.error) {
      var err = new Error(result.error)
      err.validation = result.error
      throw err
    }
    if (!Object.keys(result.patch).length) return null
    return { op: 'update', id: meta.id, version: row.version, patch: result.patch }
  }
  function buildLibraryPayload(lib, configVersion) {
    var name = trimStr(lib && lib.name)
    var id = trimStr(lib && lib.id)
    var library = { name: name }
    if (id) library.id = id
    return { configVersion: configVersion, library: library }
  }
  function ruleTagPolicy(rule) {
    var tp = (rule && rule.tagPolicy) || {}
    return {
      allowCandidateTags: rule && rule.id
        ? (typeof tp.allowCandidateTags === 'boolean' ? tp.allowCandidateTags : null)
        : tp.allowCandidateTags !== false,
      visibility: tp.visibility === 'strict_per_library' ? 'strict_per_library' : 'shared_vocabulary_isolated_stats'
    }
  }
  function ruleDedupEnabled(rule) {
    var enabled = rule && rule.dedup && rule.dedup.enabled
    return rule && rule.id ? (typeof enabled === 'boolean' ? enabled : null) : enabled !== false
  }
  function effectiveBool(libVal, globalVal) {
    return typeof libVal === 'boolean' ? libVal : !!globalVal
  }
  function triValue(v) { return v === true ? 'on' : (v === false ? 'off' : 'inherit') }
  function parseTriValue(s) { return s === 'on' ? true : (s === 'off' ? false : null) }
  function ruleList(value) {
    return normalizeTags(typeof value === 'string' ? value.split(/[,，、]/) : value)
  }
  function agentCreateMode(rule) {
    return rule.agentCreateMode || (rule.allowAgentDirectInbox === true ? 'inbox' : 'review')
  }
  function buildGlobalRulePayload(rule, configVersion) {
    var r = rule || {}
    var tp = ruleTagPolicy(r)
    return {
      configVersion: configVersion,
      global: {
        ...(r.visualMode ? {visualMode:r.visualMode} : {}),
        instructions: typeof r.instructions === 'string' ? r.instructions : '',
        required: normalizeRequired(r.required),
        dimensions: ruleList(r.dimensions || []),
        seeds: ruleList(r.seeds || []),
        tagPolicy: { allowCandidateTags: tp.allowCandidateTags, visibility: tp.visibility },
        dedup: { enabled: ruleDedupEnabled(r) },
        agentCreateMode: agentCreateMode(r)
      }
    }
  }
  function buildLibraryRulePayload(rule, configVersion) {
    var r = rule || {}
    var tp = ruleTagPolicy(r)
    var dedup = ruleDedupEnabled(r)
    return {
      configVersion: configVersion,
      library: {
        id: trimStr(r.id),
        ...(r.visualMode ? {visualMode:r.visualMode==='inherit'?null:r.visualMode} : {}),
        instructions: typeof r.instructions === 'string' ? r.instructions : '',
        required: normalizeRequired(r.required),
        dimensions: ruleList(r.dimensions || []),
        seeds: ruleList(r.seeds || []),
        tagPolicy: { allowCandidateTags: typeof tp.allowCandidateTags === 'boolean' ? tp.allowCandidateTags : null },
        dedup: { enabled: typeof dedup === 'boolean' ? dedup : null }
      }
    }
  }
  function diffMeta(before, after) {
    var a = after || {}
    var b = before || {}
    var preferred = ['name', 'library', 'lifecycle', 'tags', 'summary', 'status', 'source', 'notes', 'storage', 'entry', 'evidence', 'custom', 'relations', 'kind', 'id', 'schema_version', 'created_at', 'updated_at']
    var keys = []
    var seen = {}
    function add(k) { if (!seen[k]) { seen[k] = true; keys.push(k) } }
    for (var i = 0; i < preferred.length; i++) {
      if (Object.prototype.hasOwnProperty.call(a, preferred[i]) || Object.prototype.hasOwnProperty.call(b, preferred[i])) {
        if (!before && DIFF_SKIP_ON_CREATE.indexOf(preferred[i]) >= 0) continue
        add(preferred[i])
      }
    }
    var rest = Object.keys(a).concat(Object.keys(b)).sort()
    for (var j = 0; j < rest.length; j++) {
      if (!before && DIFF_SKIP_ON_CREATE.indexOf(rest[j]) >= 0) continue
      add(rest[j])
    }
    var out = []
    for (var k = 0; k < keys.length; k++) {
      var key = keys[k]
      var bv = before ? b[key] : undefined
      var av = a[key]
      if (before && deepEqual(bv, av)) continue
      if (!before && av === undefined) continue
      out.push({ key: key, before: bv, after: av })
    }
    return out
  }
  function parseJsonObject(text) {
    if (!trimStr(text)) return { ok: true, value: null }
    try {
      var v = JSON.parse(text)
      if (!isObject(v)) return { ok: false }
      return { ok: true, value: v }
    } catch (_) { return { ok: false } }
  }
  // One absolute path per line. Paths on the host may contain spaces, so a line
  // is one file unless it is written as quoted "a b" / "c d".
  function parseIntakePaths(text) {
    if (typeof text !== 'string') return []
    var out = []
    var lines = text.split(/\r?\n/)
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim()
      if (!line) continue
      var many = line.match(/"([^"\n]+)"/g)
      var parts = many && many.length > 1 ? many.map(function (m) { return m.slice(1, -1) }) : [line.replace(/^"(.*)"$/, '$1')]
      for (var j = 0; j < parts.length; j++) {
        var p = parts[j].trim()
        if (p && out.indexOf(p) < 0) out.push(p)
      }
    }
    return out
  }
  function buildIntakeInput(path, library, evidence) {
    var sourceFile = trimStr(path)
    if (!sourceFile) return null
    var input = { sourceFile: sourceFile }
    var lib = trimStr(library)
    if (lib) input.library = lib
    if (evidence === true) input.evidence = true
    return input
  }
  // A committed result is {committed:true,receipt}; a duplicate is the standard
  // proposal preview (committed:false) carrying a token the proposal dialog uses.
  function classifyIntakeResult(res) {
    if (res && res.committed === true) return { kind: 'committed', receipt: res.receipt || null }
    if (res && res.committed === false) {
      if (typeof res.token === 'string' && res.token) return { kind: 'duplicate', proposal: res }
      return { kind: 'duplicate', proposal: res, noToken: true, items: Array.isArray(res.items) ? res.items.length : 0 }
    }
    return { kind: 'failed', message: 'Unexpected intake response', code: 'BAD_RESPONSE' }
  }
  // Serial, one file at a time, so a slow file never stalls the rest. Each step
  // is captured independently: a throw becomes a failed row and the queue goes on.
  async function runIntakeQueue(items, call, onProgress) {
    var results = []
    for (var i = 0; i < items.length; i++) {
      var item = items[i]
      try {
        var res = await call(item.input, item)
        results.push(Object.assign({ path: item.path }, classifyIntakeResult(res)))
      } catch (err) {
        results.push({ path: item.path, kind: 'failed', message: (err && err.message) || 'failed', code: (err && err.code) || null })
      }
      if (typeof onProgress === 'function') onProgress(i + 1, items.length, results[results.length - 1])
    }
    return results
  }
  function summarizeIntake(results) {
    var out = { committed: 0, duplicate: 0, failed: 0 }
    var list = Array.isArray(results) ? results : []
    for (var i = 0; i < list.length; i++) {
      var k = list[i] && list[i].kind
      if (k === 'committed') out.committed++
      else if (k === 'duplicate') out.duplicate++
      else out.failed++
    }
    return out
  }

  function filterProposalsForSession(pending, info) {
    var list = Array.isArray(pending) ? pending : []
    var opts = info || {}
    var sid = trimStr(opts.sessionId)
    var pid = trimStr(opts.parentSessionId)
    if (!sid || opts.isBlank === true) return []
    return list.filter(function (p) {
      if (!p) return false
      var psid = trimStr(p.sessionId)
      var ppid = trimStr(p.parentSessionId)
      if (!psid && !ppid) return false
      if (psid === sid || (ppid && ppid === sid)) return true
      if (pid && (psid === pid || (ppid && ppid === pid))) return true
      return false
    })
  }

  var helpers = {
    NS: NS,
    LOCALE_NS: LOCALE_NS,
    BRIDGE_URL: BRIDGE_URL,
    PAGE_SIZE: PAGE_SIZE,
    BUILTIN_LIBRARIES: BUILTIN_LIBRARIES,
    MESSAGES: MESSAGES,
    dispatch: dispatch,
    trimStr: trimStr,
    deepEqual: deepEqual,
    normalizeTags: normalizeTags,
    isSafeRelPath: isSafeRelPath,
    buildSearchInput: buildSearchInput,
    validateCreateForm: validateCreateForm,
    buildCreateInput: buildCreateInput,
    buildUpdateInput: buildUpdateInput,
    buildLibraryPayload: buildLibraryPayload,
    normalizeRequired: normalizeRequired,
    effectiveRequired: effectiveRequired,
    missingRequiredFields: missingRequiredFields,
    buildGlobalRulePayload: buildGlobalRulePayload,
    buildLibraryRulePayload: buildLibraryRulePayload,
    ruleTagPolicy: ruleTagPolicy,
    ruleDedupEnabled: ruleDedupEnabled,
    effectiveBool: effectiveBool,
    diffMeta: diffMeta,
    parseJsonObject: parseJsonObject,
    parseIntakePaths: parseIntakePaths,
    buildIntakeInput: buildIntakeInput,
    classifyIntakeResult: classifyIntakeResult,
    runIntakeQueue: runIntakeQueue,
    summarizeIntake: summarizeIntake,
    filterProposalsForSession: filterProposalsForSession
  }

  var ICON_PATHS = {
    search: ['M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Z', 'm16.5 16.5 4 4'],
    plus: ['M12 5v14', 'M5 12h14'],
    refresh: ['M20 11a8 8 0 0 0-14.3-4.9L4 8', 'M4 4v4h4', 'M4 13a8 8 0 0 0 14.3 4.9L20 16', 'M20 20v-4h-4'],
    close: ['m6 6 12 12', 'm18 6-12 12'],
    chevronDown: ['m6 9 6 6 6-6'],
    chevronRight: ['m9 6 6 6-6 6'],
    chevronLeft: ['m15 6-6 6 6 6'],
    edit: ['M4 20h4L19 9l-4-4L4 16v4Z', 'm13.5 6.5 4 4'],
    archive: ['M3 7h18v4H3z', 'M5 11v8h14v-8', 'M9 15h6'],
    inbox: ['M3 13 6 5h12l3 8v6H3v-6Z', 'M3 13h5l1 3h6l1-3h5'],
    arrowUp: ['M12 19V5', 'm6 11 6-6 6 6'],
    check: ['m5 12 5 5L20 7'],
    alertTriangle: ['M12 4 3 20h18L12 4Z', 'M12 10v4', 'M12 17h.01'],
    info: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', 'M12 11v6', 'M12 8h.01'],
    activity: ['M3 12h4l3-8 4 16 3-8h4'],
    shield: ['M12 3 5 6v6c0 4 3 6.5 7 9 4-2.5 7-5 7-9V6l-7-3Z', 'm9 12 2 2 4-4'],
    list: ['M8 6h12', 'M8 12h12', 'M8 18h12', 'M4 6h.01', 'M4 12h.01', 'M4 18h.01'],
    tag: ['M3 12V4h8l9 9-8 8-9-9Z', 'M7.5 7.5h.01'],
    copy: ['M9 9h11v11H9z', 'M5 15H4V4h11v1'],
    folder: ['M3 6h6l2 2h10v11H3V6Z'],
    lock: ['M6 11h12v9H6z', 'M8 11V8a4 4 0 0 1 8 0v3'],
    eye: ['M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z', 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z'],
    wrench: ['M20 7l-4 4-3-3 4-4a5 5 0 0 0-6 6l-7 7a2 2 0 1 0 3 3l7-7a5 5 0 0 0 6-6Z'],
    box: ['m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z', 'm4 7.5 8 4.5 8-4.5', 'M12 12v9'],
    book: ['M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14'],
    lightbulb: ['M9 18h6', 'M10 21h4', 'M12 3a6 6 0 0 0-3.5 10.9c.6.4.9 1 .9 1.7V16h5.2v-.4c0-.7.3-1.3.9-1.7A6 6 0 0 0 12 3Z'],
    store: ['M4 9v11h16V9', 'M3 9l2-5h14l2 5a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0Z'],
    fileText: ['M6 3h8l4 4v14H6z', 'M14 3v4h4', 'M9 12h6', 'M9 16h6'],
    link: ['M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1', 'M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1'],
    clock: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', 'M12 7v5l3 2'],
    checkCircle: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', 'm8 12 3 3 5-6'],
    sparkles: ['M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z', 'M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z']
  }
  var LIBRARY_ICONS = { experience: 'lightbulb', tools: 'wrench', materials: 'box', ideas: 'sparkles', market: 'store', insights: 'book' }
  var LIBRARY_TONES = { experience: 'violet', tools: 'blue', materials: 'amber', ideas: 'green', market: 'rose', insights: 'violet' }
  var FIELD_KEYS = ['name', 'library', 'lifecycle', 'tags', 'summary', 'status', 'source', 'notes', 'storage', 'entry', 'evidence', 'custom', 'relations', 'kind', 'id', 'created_at', 'updated_at', 'schema_version']
  var LIFECYCLE_TONES = { inbox: 'amber', active: 'green', archived: 'neutral' }
  var OP_ICONS = { create: 'plus', update: 'edit', archive: 'archive', restore: 'inbox', promote: 'arrowUp' }
  var OP_TONES = { create: 'green', update: 'blue', archive: 'neutral', restore: 'amber', promote: 'violet' }
  function applyPlugin(React, ctx, ReactDOM) {
    var h = React.createElement
    var useState = React.useState
    var useEffect = React.useEffect
    var useRef = React.useRef
    var useMemo = React.useMemo
    var useCallback = React.useCallback
    var useId = React.useId || function () { return 'la' + Math.random().toString(36).slice(2, 9) }
    var t = ctx.locale.bind(LOCALE_NS)
    var localeStore = {
      subscribe: function (cb) { return ctx.locale.subscribe(cb) },
      getSnapshot: function () { return ctx.locale.getSnapshot() }
    }

    function readLocale() {
      try {
        var s = ctx.locale.getSnapshot() || {}
        if (typeof s.locale === 'string') return s.locale
        if (typeof s.active === 'string') return s.active
        if (typeof s.current === 'string') return s.current
      } catch (_) {}
      return 'zh'
    }
    function localeTag() { return /^en/i.test(readLocale()) ? 'en-US' : 'zh-CN' }
    function formatTime(value) {
      if (!value) return t('common.notSet')
      var d = new Date(value)
      if (isNaN(d.getTime())) return String(value)
      try {
        return new Intl.DateTimeFormat(localeTag(), { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d)
      } catch (_) { return String(value) }
    }
    function formatError(err) { return (err && err.message) || t('common.unknown') }
    function libLabel(lib) {
      if (!lib) return '—'
      if (BUILTIN_LIBRARIES.indexOf(lib.id) >= 0) {
        return lib.name && lib.name !== DEFAULT_LIBRARY_NAMES[lib.id] ? lib.name : t('lib.' + lib.id)
      }
      return lib.name || '—'
    }
    function libraryName(catalog,id){
      return libLabel(catalogLibraries(catalog).find(function(l){return l.id===id})||{id:id,name:id})
    }
    function fieldLabel(key) { return FIELD_KEYS.indexOf(key) >= 0 ? t('field.' + key) : key }

    function Icon(props) {
      var paths = ICON_PATHS[props.name] || ICON_PATHS.info
      return h('svg', { className: 'la-icon', width: props.size || 18, height: props.size || 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false' },
        paths.map(function (d, i) { return h('path', { key: i, d: d }) }))
    }

    function Spinner(props) {
      return h('span', { className: 'la-spinner' + (props.small ? ' la-spinner-sm' : ''), 'aria-hidden': 'true' })
    }

    function Button(props) {
      var variant = props.variant || 'secondary'
      var size = props.size || 'md'
      var busy = !!props.busy
      var icon = props.icon
      var children = props.children
      var rest = {}
      for (var k in props) {
        if (k !== 'variant' && k !== 'size' && k !== 'busy' && k !== 'icon' && k !== 'children') rest[k] = props[k]
      }
      var cls = 'la-btn la-btn-' + variant + ' la-btn-' + size + (rest.className ? ' ' + rest.className : '')
      rest.className = cls
      rest.type = rest.type || 'button'
      rest.disabled = !!rest.disabled || busy
      if (busy) rest['aria-busy'] = 'true'
      return h('button', rest,
        busy ? h(Spinner, { small: true }) : (icon ? h(Icon, { name: icon, size: 16 }) : null),
        children !== undefined && children !== null && children !== false ? h('span', { className: 'la-btn-label' }, children) : null)
    }

    function Badge(props) {
      return h('span', { className: 'la-badge la-badge-' + (props.tone || 'neutral') + (props.small ? ' la-badge-sm' : '') }, props.children)
    }

    function TagPill(props) {
      if (props.onRemove) {
        return h('span', { className: 'la-tag la-tag-removable' },
          h('span', null, props.children),
          h('button', { type: 'button', className: 'la-tag-x', 'aria-label': props.removeLabel || ('×'), onClick: props.onRemove }, h(Icon, { name: 'close', size: 12 })))
      }
      return h('span', { className: 'la-tag' }, props.children)
    }

    function Notice(props) {
      var icons = { error: 'alertTriangle', warn: 'alertTriangle', info: 'info', success: 'checkCircle' }
      return h('div', { className: 'la-notice la-notice-' + (props.tone || 'info'), role: props.tone === 'error' ? 'alert' : 'status' },
        h('span', { className: 'la-notice-icon' }, h(Icon, { name: icons[props.tone || 'info'] || 'info', size: 18 })),
        h('div', { className: 'la-notice-content' }, props.children),
        props.action || null)
    }

    function EmptyState(props) {
      return h('div', { className: 'la-empty' },
        h('div', { className: 'la-empty-icon' }, h(Icon, { name: props.icon || 'inbox', size: 28 })),
        h('h3', { className: 'la-empty-title' }, props.title),
        props.desc ? h('p', { className: 'la-empty-desc' }, props.desc) : null,
        props.action ? h('div', { className: 'la-empty-action' }, props.action) : null)
    }

    function Field(props) {
      var hintId = props.hint ? props.id + '-hint' : undefined
      var errId = props.error ? props.id + '-error' : undefined
      var describedBy = [hintId, errId].filter(Boolean).join(' ') || undefined
      var control = props.children
      if (props.htmlFor && control && typeof control === 'object' && control.props && control.props.id === undefined) {
        control = React.cloneElement(control, { id: props.htmlFor, 'aria-describedby': describedBy, 'aria-invalid': props.error ? 'true' : undefined })
      }
      return h('div', { className: 'la-field' + (props.className ? ' ' + props.className : '') },
        props.label ? h('label', { className: 'la-field-label', htmlFor: props.htmlFor || props.id || undefined },
          props.label,
          props.optional ? h('span', { className: 'la-field-optional' }, t('common.optional')) : null,
          props.requiredMark ? h('span', { className: 'la-field-req', 'aria-hidden': 'true' }, ' *') : null) : null,
        control,
        props.hint ? h('p', { className: 'la-field-hint', id: hintId }, props.hint) : null,
        props.error ? h('p', { className: 'la-field-error', id: errId, role: 'alert' }, props.error) : null)
    }

    function Skeleton(props) {
      return h('div', { className: 'la-skeleton' + (props.className ? ' ' + props.className : ''), style: props.style, 'aria-hidden': 'true' })
    }

    function TagInput(props) {
      var value = props.value || []
      var [draft, setDraft] = useState('')
      function commit(raw) {
        var next = normalizeTags(value.concat(trimStr(raw).split(/[\s,，]+/)))
        if (next.length !== value.length) props.onChange(next)
        setDraft('')
      }
      function onKeyDown(e) {
        if (e.key === 'Enter' || e.key === ',' || e.key === '，') {
          e.preventDefault()
          if (trimStr(draft)) commit(draft)
        } else if (e.key === 'Backspace' && !draft && value.length) {
          e.preventDefault()
          props.onChange(value.slice(0, -1))
        }
      }
      return h('div', { className: 'la-tag-input' + (props.invalid ? ' la-input-invalid' : '') },
        value.length ? h('div', { className: 'la-tag-list' }, value.map(function (tag) {
          return h(TagPill, { key: tag, onRemove: function () { props.onChange(value.filter(function (x) { return x !== tag })) }, removeLabel: t('assets.removeTag', { tag: tag }) }, tag)
        })) : null,
        h('input', {
          id: props.id, className: 'la-tag-input-field', type: 'text', value: draft, placeholder: props.placeholder,
          autoComplete: 'off', disabled: props.disabled,
          onChange: function (e) { setDraft(e.target.value) },
          onKeyDown: onKeyDown,
          onBlur: function () { if (trimStr(draft)) commit(draft) },
          'aria-describedby': props.describedBy
        }))
    }

    function Switch(props) {
      return h('div', { className: 'la-switch-row' },
        h('label', { className: 'la-switch-label', htmlFor: props.id }, props.label),
        h('button', {
          id: props.id, type: 'button', role: 'switch', 'aria-checked': props.checked ? 'true' : 'false',
          'aria-describedby': props.desc ? props.id + '-desc' : undefined,
          className: 'la-switch',
          onClick: function () { props.onChange(!props.checked) }
        }, h('span', { className: 'la-switch-thumb', 'aria-hidden': 'true' })),
        props.desc ? h('p', { className: 'la-switch-desc', id: props.id + '-desc' }, props.desc) : null)
    }

    function Modal(props) {
      var titleId = useId()
      var panelId = useId()
      var panelRef = useRef(null)
      var bodyRef = useRef(null)
      var latest = useRef({})
      latest.current = { onClose: props.onClose, busy: !!props.busy }
      useEffect(function () {
        var previous = typeof document !== 'undefined' ? document.activeElement : null
        var node = panelRef.current
        if (node) {
          var initial = node.querySelector('[data-autofocus]') || node.querySelector('input:not([disabled]):not([type="checkbox"]),textarea:not([disabled]),select:not([disabled]),button:not([disabled])') || node
          try { initial.focus({ preventScroll: true }) } catch (_) {}
        }
        function onKey(e) {
          var cur = latest.current
          if (node && node.querySelector('.la-zoom[open]')) return
          if (e.key === 'Escape') {
            if (cur.onClose && !cur.busy) { e.stopPropagation(); cur.onClose() }
            return
          }
          if (e.key === 'Tab' && node) {
            var all = node.querySelectorAll('a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])')
            var list = []
            for (var i = 0; i < all.length; i++) {
              var rects = all[i].getClientRects ? all[i].getClientRects() : null
              if (!rects || rects.length > 0) list.push(all[i])
            }
            if (!list.length) { e.preventDefault(); return }
            var first = list[0], last = list[list.length - 1]
            if (e.shiftKey && (document.activeElement === first || document.activeElement === node)) { e.preventDefault(); last.focus() }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
          }
        }
        document.addEventListener('keydown', onKey, true)
        return function () {
          document.removeEventListener('keydown', onKey, true)
          if (previous && previous.focus) { try { previous.focus({ preventScroll: true }) } catch (_) {} }
        }
      }, [])
      useEffect(function () {
        // A failed action reports at the top of the dialog. Bring that notice into view
        // even when the person submitted while scrolled down inside the body.
        if (props.alert && bodyRef.current) {
          try { bodyRef.current.scrollTop = 0 } catch (_) {}
        }
      }, [props.alert])
      var overlay = h('div', { className: 'la-overlay', onMouseDown: function (e) { if (e.target === e.currentTarget && !latest.current.busy && props.onClose) props.onClose() } },
        h('div', { className: 'la-modal la-modal-' + (props.size || 'md'), ref: panelRef, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, tabIndex: -1 },
          h('div', { className: 'la-modal-head' },
            h('div', { className: 'la-modal-heading' },
              h('h2', { className: 'la-modal-title', id: titleId }, props.title),
              props.subtitle ? h('p', { className: 'la-modal-sub' }, props.subtitle) : null),
            props.onClose ? h('button', { type: 'button', className: 'la-icon-btn', onClick: props.onClose, disabled: !!props.busy, 'aria-label': props.closeLabel || t('common.dismiss'), title: props.closeLabel || t('common.dismiss') }, h(Icon, { name: 'close', size: 18 })) : null),
          h('div', { className: 'la-modal-body', id: panelId, ref: bodyRef }, props.children),
          props.footer ? h('div', { className: 'la-modal-foot' }, props.footer) : null))
      return (ReactDOM && typeof ReactDOM.createPortal === 'function' && typeof document !== 'undefined' && document.body && document.body.nodeType === 1)
        ? ReactDOM.createPortal(overlay, document.body)
        : overlay
    }

    function ToastRegion(props) {
      if (!props.toast) return h('div', { className: 'la-toast-region', 'aria-live': 'polite', 'aria-atomic': 'true' })
      return h('div', { className: 'la-toast-region', 'aria-live': 'polite', 'aria-atomic': 'true' },
        h('div', { className: 'la-toast la-toast-' + props.toast.tone, role: props.toast.tone === 'error' ? 'alert' : 'status' },
          h(Icon, { name: props.toast.tone === 'error' ? 'alertTriangle' : props.toast.tone === 'success' ? 'checkCircle' : 'info', size: 18 }),
          h('span', { className: 'la-toast-msg' }, props.toast.message),
          h('button', { type: 'button', className: 'la-toast-x', onClick: props.onDismiss, 'aria-label': t('common.dismiss') }, h(Icon, { name: 'close', size: 14 }))))
    }

    function formatValue(value, field) {
      if (value === undefined || value === null) return { empty: true, text: t('value.empty'), mono: false }
      if (Array.isArray(value)) {
        if (field === 'tags') {
          if (!value.length) return { empty: true, text: t('value.empty'), mono: false }
          return { empty: false, text: value.join(' · '), mono: false }
        }
        if (!value.length) return { empty: true, text: '[]', mono: true }
        return { empty: false, text: JSON.stringify(value), mono: true }
      }
      if (typeof value === 'object') {
        if (field === 'storage') {
          if (value.mode === 'reference') return { empty: false, text: t('detail.storage.reference', { root: value.root, path: value.path }), mono: false }
          if (value.mode === 'managed') return { empty: false, text: t('detail.storage.managed'), mono: false }
        }
        if (!Object.keys(value).length) return { empty: true, text: '{}', mono: true }
        return { empty: false, text: JSON.stringify(value), mono: true }
      }
      if (typeof value === 'boolean') return { empty: false, text: value ? t('value.yes') : t('value.no'), mono: false }
      if (typeof value === 'string') {
        if (!value.trim()) return { empty: true, text: t('value.empty'), mono: false }
        return { empty: false, text: value, mono: false }
      }
      return { empty: false, text: String(value), mono: false }
    }

    function ValueText(props) {
      var formatted = formatValue(props.value, props.field)
      return h('span', { className: formatted.mono ? 'la-mono la-value-mono' : (formatted.empty ? 'la-value-empty' : 'la-value-text') }, formatted.text)
    }

    function Photo({request,alt,fallback}) {
      const anchor=useRef(null), [src,setSrc]=useState(null), key=JSON.stringify(request)
      useEffect(()=>{
        let disposed=false, url, observer
        const abort=new AbortController()
        setSrc(null)
        function load(){
          observer?.disconnect()
          dispatch('image',request,{signal:abort.signal}).then(blob=>{
            if(!disposed){url=URL.createObjectURL(blob);setSrc(url)}
          }).catch(()=>{if(!disposed)setSrc(false)})
        }
        if(typeof IntersectionObserver==='function' && anchor.current){
          observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))load()},{rootMargin:'100px'})
          observer.observe(anchor.current)
        }else load()
        return ()=>{disposed=true;abort.abort();observer?.disconnect();if(url)URL.revokeObjectURL(url)}
      },[key])
      return h('span',{ref:anchor,className:'la-photo'},src===false?(fallback||t('visual.missing')):
        src?h('img',{src,alt:alt||'',onError:()=>setSrc(false)}):h(Spinner,{small:true}))
    }
    function Cover({row,tone}){
      const {cover,meta}=row
      const icon=h('span',{className:'la-lib-avatar la-tone-'+tone},h(Icon,{name:LIBRARY_ICONS[meta.library]||'folder',size:18}))
      if(!cover)return icon
      return h('span',{className:'la-cover',title:t('field.visuals')+' · '+cover.count},
        cover.kind==='steps'?h('span',{className:'la-step-icon','aria-label':t('visual.steps')},'1 → 2'):
          h(Photo,{request:{id:meta.id,imageId:cover.id,thumbnail:true},fallback:icon}),h('small',null,cover.count))
    }
    function Steps({item}){
      return h('div',{className:'la-steps'},h('strong',null,item.title),
        h('ol',null,item.steps.map((step,i)=>h('li',{key:i},step))))
    }
    function coverId(v){return v.coverId || (v.items.find(x=>x.kind==='image')||v.items[0])?.id}
    function photoInfo(item){
      const size=item.size<1048576?Math.ceil(item.size/1024)+' KiB':(item.size/1048576).toFixed(2)+' MiB'
      return t('visual.user')+' · '+item.width+' × '+item.height+' · '+size
    }
    function Gallery({meta,before,token,label}){
      const v=meta.visuals, images=v.items.filter(x=>x.kind==='image')
      const [index,show]=useState(null), zoom=useRef(null), current=images[index]
      function request(item,thumbnail){
        const staged=token&&!before?.visuals?.items.some(x=>x.id===item.id)
        return {imageId:item.id,thumbnail,...(staged?{token}:{id:meta.id})}
      }
      useEffect(()=>{if(current&&!zoom.current.open)zoom.current.showModal()},[current])
      function step(n){show((index+n+images.length)%images.length)}
      return h('section',{className:'la-gallery'},h('h3',{className:'la-section-title'},label||t('field.visuals')),
        h('div',{className:'la-frames'},v.items.map(item=>{
          const diagram=item.kind==='steps'
          return h('figure',{key:item.id,className:diagram?'la-diagram':''},
            diagram?h(Steps,{item}):h('button',{type:'button',className:'la-open-photo','aria-label':t('visual.zoom')+' '+(images.indexOf(item)+1),onClick:()=>show(images.indexOf(item))},
              h(Photo,{request:request(item,true),alt:item.caption})),
            h('figcaption',null,coverId(v)===item.id?h(Badge,{small:true,tone:'brand'},t(v.coverId?'visual.cover':'visual.defaultCover')):null,' ',
              diagram?t('visual.steps'):photoInfo(item),!diagram&&item.caption?h('div',null,item.caption):null))
        })),
        current?h('dialog',{ref:zoom,className:'la-zoom','aria-label':t('visual.zoom'),onClose:()=>show(null),onKeyDown:e=>{
          if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();step(e.key==='ArrowLeft'?-1:1)}
        }},h(Photo,{key:current.id,request:request(current,false),alt:current.caption}),
          h('div',{className:'la-review-row'},h(Button,{disabled:images.length===1,onClick:()=>step(-1),'aria-label':t('visual.prev')},'←'),
            h('span',null,(index+1)+' / '+images.length),h(Button,{disabled:images.length===1,onClick:()=>step(1),'aria-label':t('visual.next')},'→'),
            h('span',{className:'la-flex-spacer'}),h(Button,{onClick:()=>zoom.current.close()},t('app.close'))),current.caption):null)
    }
    function visualInput(v){
      return {coverId:v.coverId,items:v.items.map(x=>x.kind==='steps'?{id:x.id}:
        {caption:x.caption,...(x.uploadId?{uploadId:x.uploadId}:{id:x.id})})}
    }
    function discard(item){if(item.uploadId)dispatch('discardImage',{uploadId:item.uploadId}).catch(()=>{})}
    function VisualEditor({value:v,onChange:set,enabled,busy,upload,id,progress,problem}){
      const {items}=v
      function move(i,n){const next=items.slice();next.splice(i+n,0,next.splice(i,1)[0]);set({...v,items:next})}
      return h('fieldset',{className:'la-visual-editor',disabled:busy},
        h('legend',{className:'la-form-title'},t('field.visuals')),
        enabled?h('label',{className:'la-drop',onDragOver:e=>e.preventDefault(),onDrop:e=>{e.preventDefault();upload(Array.from(e.dataTransfer.files))}},
          t('visual.drop'),h('small',null,t('visual.limit')),h('small',null,t('visual.privacy')),
          h('input',{type:'file',multiple:true,accept:'image/png,image/jpeg,image/webp',onChange:e=>{upload(Array.from(e.target.files));e.target.value=''}})):
        enabled===false?h('p',{className:'la-form-help'},t('visual.disabled')):null,
        progress?h('div',{className:'la-review-row',role:'status'},h(Spinner,{small:true}),progress):null,
        problem?h(Notice,{tone:'error'},problem):null,
        items.map((item,i)=>{
          const selected=coverId(v)===item.id
          return h('div',{key:item.id,className:'la-visual-item'},
            h('div',{className:'la-form-help'},item.kind==='steps'?t('visual.steps'):photoInfo(item)),
            item.kind==='steps'?h(Steps,{item}):h('div',{className:'la-visual-caption'},
              h(Photo,{request:item.uploadId?{uploadId:item.uploadId,thumbnail:true}:{id,imageId:item.id,thumbnail:true}}),
              h('input',{className:'la-input','aria-label':t('visual.caption')+' '+(i+1),maxLength:200,placeholder:t('visual.caption'),value:item.caption,onChange:e=>{
                const next=items.slice();next[i]={...item,caption:e.target.value};set({...v,items:next})
              }})),
            h('div',{className:'la-review-row'},
              h(Button,{size:'sm',disabled:!i,onClick:()=>move(i,-1),'aria-label':t('visual.up')},'↑'),
              h(Button,{size:'sm',disabled:i===items.length-1,onClick:()=>move(i,1),'aria-label':t('visual.down')},'↓'),
              selected&&!v.coverId?h(Badge,{tone:'brand',small:true},t('visual.defaultCover')):null,
              h(Button,{size:'sm','aria-pressed':v.coverId===item.id,onClick:()=>set({items,coverId:item.id})},t(v.coverId===item.id?'visual.cover':'visual.choose')),
              h(Button,{size:'sm',variant:'ghost-danger',onClick:()=>{discard(item);set({items:items.filter(x=>x!==item),coverId:v.coverId===item.id?undefined:v.coverId})}},t('visual.remove'))))
        }),v.coverId?h(Button,{size:'sm',onClick:()=>set({items})},t('visual.auto')):null)
    }

    function DetailModal(props) {
      var assetId = props.assetId
      var catalog = props.catalog
      var [state, setState] = useState({ status: 'loading', data: null, error: null })
      var [content, setContent] = useState({ status: 'idle', text: null, error: null })
      var [retry, setRetry] = useState(0)
      var [busy, setBusy] = useState(null)
      var [opError, setOpError] = useState(null)
      var [evidencePath, setEvidencePath] = useState('')
      var moundedRef = useRef(true)
      useEffect(function () {
        moundedRef.current = true
        return function () { moundedRef.current = false }
      }, [])
      useEffect(function () {
        var alive = true
        setState({ status: 'loading', data: null, error: null })
        setOpError(null)
        setContent({ status: 'idle', text: null, error: null })
        dispatch('read', { id: assetId }).then(function (data) {
          if (!alive) return
          if (!data || !data.meta) { setState({ status: 'missing', data: null, error: null }); return }
          setState({ status: 'ready', data: data, error: null })
          var meta = data.meta
          if (!meta.entry && !meta.evidence) { setContent({ status: 'ready', text: '', error: null }); return }
          var restricted = meta.evidence || (meta.storage && meta.storage.mode !== 'managed') || meta.library === 'experience'
          if (restricted) { setContent({ status: 'restricted', text: null, error: null }); return }
          setContent({ status: 'loading', text: null, error: null })
          dispatch('read', { id: assetId, content: true }).then(function (full) {
            if (!alive) return
            var text = full && typeof full.text === 'string' ? full.text : ''
            setContent({ status: 'ready', text: text, error: null })
          }).catch(function (err) {
            if (!alive) return
            setContent({ status: 'error', text: null, error: formatError(err) })
          })
        }).catch(function (err) {
          if (!alive) return
          setState({ status: 'error', data: null, error: formatError(err) })
        })
        return function () { alive = false }
      }, [assetId, retry])

      var data = state.data
      var meta = data && data.meta
      var title = meta ? meta.name : t('detail.title')
      var lib = meta ? catalogLibraries(catalog).filter(function (l) { return l.id === meta.library })[0] : null

      var needsEvidence = !!(meta && meta.lifecycle === 'inbox' && meta.library === 'experience' && !meta.evidence)
      async function runOp(op) {
        if (!meta || busy) return
        var input = { op: op, id: meta.id, version: data.version }
        if (op === 'promote' && needsEvidence) {
          var zipPath = trimStr(evidencePath)
          if (!zipPath || !/\.zip$/i.test(zipPath)) {
            setOpError(t('detail.promoteEvidenceNeedZip'))
            return
          }
          input.sourceFile = zipPath
          input.evidence = true
        }
        setBusy(op)
        setOpError(null)
        try {
          var res = await dispatch('plan', input)
          setBusy(null)
          props.onProposal(res)
        } catch (err) {
          if (!moundedRef.current) return
          setBusy(null)
          setOpError(formatError(err))
        }
      }
      function copyId() {
        if (!meta) return
        try {
          if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(meta.id).then(function () { props.onToast('success', t('detail.copied')) }).catch(function () { props.onToast('error', t('detail.copyFailed')) })
            return
          }
        } catch (_) {}
        props.onToast('error', t('detail.copyFailed'))
      }

      var footer = null
      if (state.status === 'ready' && meta) {
        footer = h(React.Fragment, null,
          meta.lifecycle !== 'archived' ? h(Button, { icon: 'archive', busy: busy === 'archive', disabled: !!busy, onClick: function () { runOp('archive') }, title: t('detail.archiveHint') }, t('detail.archive')) : null,
          meta.lifecycle === 'archived' ? h(Button, { icon: 'inbox', busy: busy === 'restore', disabled: !!busy, onClick: function () { runOp('restore') }, title: t('detail.restoreHint') }, t('detail.restore')) : null,
          meta.lifecycle === 'inbox' ? h(Button, { icon: 'arrowUp', busy: busy === 'promote', disabled: !!busy, onClick: function () { runOp('promote') }, title: t('detail.promoteHint') }, needsEvidence ? t('detail.promoteWithEvidence') : t('detail.promote')) : null,
          h(Button, { icon: 'edit', variant: 'primary', disabled: !!busy, onClick: function () { props.onEdit({ meta: meta, rel: data.rel, version: data.version }) } }, t('detail.edit')))
      }

      var body
      if (state.status === 'loading') {
        body = h('div', { className: 'la-loading-inline' }, h(Spinner), h('span', null, t('detail.loading')))
      } else if (state.status === 'error') {
        body = h(Notice, { tone: 'error', action: h(Button, { size: 'sm', onClick: function () { setRetry(retry + 1) } }, t('detail.retry')) },
          h('div', null, t('detail.error', { message: state.error })))
      } else if (state.status === 'missing') {
        body = h(EmptyState, { icon: 'alertTriangle', title: t('detail.unavailable') })
      } else {
        var storage = meta.storage || { mode: 'managed' }
        var customKeys = meta.custom && typeof meta.custom === 'object' ? Object.keys(meta.custom) : []
        var relations = Array.isArray(meta.relations) ? meta.relations : []
        var tone = LIBRARY_TONES[meta.library] || 'neutral'
        var metaRows = [
          ['id', h('span', { className: 'la-meta-id' }, h('code', { className: 'la-mono la-code' }, meta.id), h('button', { type: 'button', className: 'la-icon-btn la-icon-btn-sm', onClick: copyId, title: t('detail.copyId'), 'aria-label': t('detail.copyId') }, h(Icon, { name: 'copy', size: 14 })))],
          ['library', h('span', { className: 'la-meta-with-icon' }, h('span', { className: 'la-lib-avatar la-lib-avatar-sm la-tone-' + tone }, h(Icon, { name: LIBRARY_ICONS[meta.library] || 'folder', size: 13 })), lib ? libLabel(lib) : meta.library)],
          ['lifecycle', h(Badge, { tone: LIFECYCLE_TONES[meta.lifecycle] || 'neutral' }, t('lifecycle.' + meta.lifecycle))],
          ['status', h(ValueText, { value: meta.status, field: 'status' })],
          ['source', h(ValueText, { value: meta.source, field: 'source' })],
          ['storage', h(ValueText, { value: storage, field: 'storage' })],
          ['entry', h('span', { className: 'la-mono' }, meta.entry || t('detail.noEntry'))],
          ['evidence', meta.evidence ? t('detail.evidence.yes') : t('detail.evidence.no')],
          ['created', formatTime(meta.created_at)],
          ['updated', formatTime(meta.updated_at)],
          ['rel', h('span', { className: 'la-mono la-break' }, data.rel || t('common.notSet'))],
          ['version', h('span', { className: 'la-mono la-break la-dim' }, data.version || t('common.notSet'))]
        ]
        body = h('div', { className: 'la-detail' },
          opError ? h(Notice, { tone: 'error' }, opError) : null,
          h('div', { className: 'la-detail-hero' },
            h('div', { className: 'la-detail-badges' },
              h('span', { className: 'la-detail-lib' }, h('span', { className: 'la-lib-avatar la-lib-avatar-sm la-tone-' + tone }, h(Icon, { name: LIBRARY_ICONS[meta.library] || 'folder', size: 13 })), lib ? libLabel(lib) : meta.library),
              h(Badge, { tone: LIFECYCLE_TONES[meta.lifecycle] || 'neutral' }, t('lifecycle.' + meta.lifecycle)),
              meta.evidence ? h(Badge, { tone: 'violet' }, t('detail.field.evidence')) : null),
            h('p', { className: 'la-detail-summary' + (meta.summary ? '' : ' la-value-empty') }, meta.summary || t('detail.noSummary'))),
          meta.visuals ? h(Gallery,{meta:meta}) : null,
          h('div', { className: 'la-detail-tags' },
          meta.tags && meta.tags.length ? meta.tags.map(function (tag) { return h(TagPill, { key: tag }, tag) }) : h('span', { className: 'la-value-empty' }, t('detail.noTags'))),
          meta.lifecycle === 'archived' ? h('p', { className: 'la-inline-hint' }, h(Icon, { name: 'info', size: 14 }), t('detail.archiveHint')) : null,
          needsEvidence ? h('div', { className: 'la-promote-evidence' },
            h('p', { className: 'la-inline-hint', 'data-promote-blocked': 'true' }, h(Icon, { name: 'info', size: 14 }), t('detail.experiencePromoteBlocked')),
            h('label', { className: 'la-promote-evidence-label', htmlFor: 'la-promote-evidence-path' }, t('detail.promoteEvidenceLabel')),
            h('input', { id: 'la-promote-evidence-path', className: 'la-input la-mono', type: 'text', value: evidencePath, placeholder: t('detail.promoteEvidencePlaceholder'), onChange: function (e) { setEvidencePath(e.target.value); if (opError) setOpError(null) }, autoComplete: 'off', spellCheck: 'false' })) : null,
          h('section', { className: 'la-detail-section' },
            h('h3', { className: 'la-section-title' }, t('detail.notes')),
            h('p', { className: 'la-detail-notes' + (meta.notes ? '' : ' la-value-empty') }, meta.notes || t('detail.noNotes'))),
          customKeys.length ? h('section', { className: 'la-detail-section' },
            h('h3', { className: 'la-section-title' }, t('detail.custom')),
            h('div', { className: 'la-kv-list' }, customKeys.map(function (k) {
              return h('div', { className: 'la-kv', key: k }, h('span', { className: 'la-kv-key la-mono' }, k), h('span', { className: 'la-kv-val' }, h(ValueText, { value: meta.custom[k], field: 'custom' })))
            }))) : null,
          relations.length ? h('section', { className: 'la-detail-section' },
            h('h3', { className: 'la-section-title' }, t('detail.relations')),
            h('ul', { className: 'la-relation-list' }, relations.map(function (r, i) {
              return h('li', { key: i }, h(ValueText, { value: r, field: 'relations' }))
            }))) : null,
          h('section', { className: 'la-detail-section' },
            h('h3', { className: 'la-section-title' }, t('detail.content')),
            content.status === 'idle' || content.status === 'loading' ? h('div', { className: 'la-loading-inline la-loading-sm' }, h(Spinner, { small: true }), h('span', null, t('detail.contentLoading'))) : null,
            content.status === 'restricted' ? h(Notice, { tone: 'info' }, t('detail.contentRestricted')) : null,
            content.status === 'error' ? h(Notice, { tone: 'warn', action: h(Button, { size: 'sm', onClick: function () { setRetry(retry + 1) } }, t('detail.contentRetry')) }, t('detail.contentError', { message: content.error })) : null,
            content.status === 'ready' ? (content.text && content.text.trim() ? h('pre', { className: 'la-content-preview', tabIndex: 0 }, content.text.length > 120000 ? content.text.slice(0, 120000) + '\n…' : content.text) : h('p', { className: 'la-value-empty' }, t('detail.contentEmpty'))) : null),
          h('section', { className: 'la-detail-section' },
            h('h3', { className: 'la-section-title' }, t('detail.meta')),
            h('dl', { className: 'la-meta-grid' }, metaRows.map(function (pair) {
              return h('div', { className: 'la-meta-row', key: pair[0] }, h('dt', null, t('detail.field.' + pair[0])), h('dd', null, pair[1]))
            }))),
          h('p', { className: 'la-detail-footnote' }, h(Icon, { name: 'shield', size: 14 }), h('span', null, t('detail.agentNote'))))
      }

      return h(Modal, { title: title, subtitle: meta ? meta.name : null, size: 'lg', onClose: props.onClose, busy: !!busy, footer: footer, closeLabel: t('detail.title'), alert: opError || (state.status === 'error' ? state.error : null) }, body)
    }

    function AssetCard(props) {
      var row = props.row
      var meta = row.meta || {}
      var tone = LIBRARY_TONES[meta.library] || 'neutral'
      var tags = Array.isArray(meta.tags) ? meta.tags : []
      var shownTags = tags.slice(0, 4)
      var warning = healthWarning(row.health)
      return h('button', { type: 'button', className: 'la-asset-card', onClick: function () { props.onOpen(meta.id) }, 'aria-label': warning ? meta.name + ' — ' + warning : meta.name },
        h('span', { className: 'la-asset-card-top' },
          h(Cover,{row:row,tone:tone}),
          h('span', { className: 'la-asset-card-lib' }, props.libraryLabel),
          h('span', { className: 'la-flex-spacer' }),
          warning ? h('span', { className: 'la-health-flag', title: typeof row.health === 'string' ? row.health : warning }, h(Icon, { name: 'alertTriangle', size: 13 }), warning) : null,
          h(Badge, { tone: LIFECYCLE_TONES[meta.lifecycle] || 'neutral' }, t('lifecycle.' + (meta.lifecycle || 'inbox')))),
        h('span', { className: 'la-asset-card-name' }, meta.name || '—'),
        h('span', { className: 'la-asset-card-summary' }, meta.summary || t('assets.noSummary')),
        shownTags.length ? h('span', { className: 'la-asset-card-tags' }, shownTags.map(function (tag) { return h('span', { className: 'la-tag la-tag-static', key: tag }, tag) }), tags.length > shownTags.length ? h('span', { className: 'la-tag-more' }, '+' + (tags.length - shownTags.length)) : null) : h('span', { className: 'la-asset-card-tags la-asset-card-tags-empty' }, h('span', { className: 'la-muted' }, t('detail.noTags'))),
        h('span', { className: 'la-asset-card-foot' },
          h('span', { className: 'la-asset-card-time' }, h(Icon, { name: 'clock', size: 13 }), t('assets.updatedAt', { time: formatTime(meta.updated_at) })),
          h('span', { className: 'la-asset-card-open' }, t('assets.open'), h(Icon, { name: 'chevronRight', size: 15 }))))
    }
    function healthWarning(health) {
      if (!health || health === 'ok') return null
      if (health === 'missing') return t('assets.healthMissing')
      if (health === 'unbound') return t('assets.healthUnbound')
      if (health === 'unsafe') return t('assets.healthUnsafe')
      return t('assets.healthWarn')
    }

    function AssetsTab(props) {
      var catalog = props.catalog
      var libs = catalogLibraries(catalog)
      var [q, setQ] = useState('')
      var [search, setSearch] = useState('')
      var [tags, setTags] = useState([])
      var [otherFilters, setFilters] = useState({ lifecycle: '', category: '', status: '', source: '' })
      var filters = Object.assign({ library: props.focusLibrary || '' }, otherFilters)
      var [more, setMore] = useState(false)
      var [offset, setOffset] = useState(0)
      var [retry, setRetry] = useState(0)
      var [state, setState] = useState({ status: 'loading', items: [], total: 0, error: null })
      var seqRef = useRef(0)

      useEffect(function () {
        if (q === search) return undefined
        var timer = setTimeout(function () { setSearch(q); setOffset(0) }, 280)
        return function () { clearTimeout(timer) }
      }, [q])
      var filterKey = JSON.stringify([filters.library, filters.lifecycle, filters.category, filters.status, filters.source, tags])
      useEffect(function () { setOffset(0) }, [filterKey])

      useEffect(function () {
        var seq = ++seqRef.current
        setState(function (prev) { return { status: 'loading', items: prev.items, total: prev.total, error: null } })
        var f = { q: search, library: filters.library, lifecycle: filters.lifecycle, category: filters.category, status: filters.status, source: filters.source, tags: tags }
        dispatch('search', buildSearchInput(f, offset, PAGE_SIZE)).then(function (res) {
          if (seq !== seqRef.current) return
          setState({ status: 'ready', items: (res && res.items) || [], total: (res && res.total) || 0, error: null })
        }).catch(function (err) {
          if (seq !== seqRef.current) return
          setState({ status: 'error', items: [], total: 0, error: formatError(err) })
        })
      }, [search, filterKey, offset, retry, props.refreshKey])

      var activeFilterCount = tags.length + ['library', 'lifecycle', 'category', 'status', 'source'].filter(function (k) { return !!filters[k] }).length
      function setFilter(key, val) {
        if (key === 'library') return props.onLibraryChange(val)
        setFilters(function (prev) { var next = {}; for (var k in prev) next[k] = prev[k]; next[key] = val; return next })
      }
      function clearAll() {
        setQ(''); setSearch(''); setTags([])
        setFilters({ lifecycle: '', category: '', status: '', source: '' })
        props.onLibraryChange('')
        setOffset(0)
      }
      function clearSearch() { setQ(''); setSearch(''); setOffset(0) }
      var loading = state.status === 'loading'
      var total = state.total
      var pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
      var page = Math.floor(offset / PAGE_SIZE) + 1
      var from = total ? offset + 1 : 0
      var to = Math.min(offset + state.items.length, total)
      var hasAnyQuery = !!search || activeFilterCount > 0

      var filterPanel = more ? h('div', { className: 'la-filter-panel' },
        h(Field, { id: 'la-f-tags', label: t('assets.tagsLabel'), hint: t('create.field.tagsPlaceholder') },
          h(TagInput, { id: 'la-f-tags', value: tags, onChange: setTags, placeholder: t('assets.tagsPlaceholder') })),
        h(Field, { id: 'la-f-category', label: t('assets.categoryLabel') },
          h('input', { id: 'la-f-category', className: 'la-input', type: 'text', value: filters.category, placeholder: t('assets.categoryPlaceholder'), onChange: function (e) { setFilter('category', e.target.value) }, autoComplete: 'off' })),
        h(Field, { id: 'la-f-status', label: t('assets.statusLabel') },
          h('input', { id: 'la-f-status', className: 'la-input', type: 'text', value: filters.status, placeholder: t('assets.statusPlaceholder'), onChange: function (e) { setFilter('status', e.target.value) }, autoComplete: 'off' })),
        h(Field, { id: 'la-f-source', label: t('assets.sourceLabel') },
          h('input', { id: 'la-f-source', className: 'la-input', type: 'text', value: filters.source, placeholder: t('assets.sourcePlaceholder'), onChange: function (e) { setFilter('source', e.target.value) }, autoComplete: 'off' })),
        h(Field, { id: 'la-f-lifecycle', label: t('assets.lifecycleFilter') },
          h('select', { id: 'la-f-lifecycle', className: 'la-select', value: filters.lifecycle, onChange: function (e) { setFilter('lifecycle', e.target.value) } },
            h('option', { value: '' }, t('assets.all')),
            ['inbox', 'active', 'archived'].map(function (lc) { return h('option', { key: lc, value: lc }, t('lifecycle.' + lc)) })))) : null

      var results
      if (loading) {
        results = h('div', { className: 'la-asset-grid', 'aria-busy': 'true' }, [0, 1, 2, 3].map(function (i) {
          return h('div', { className: 'la-asset-card la-asset-card-skeleton', key: i },
            h('div', { className: 'la-skel-row' }, h(Skeleton, { className: 'la-skel-avatar' }), h(Skeleton, { className: 'la-skel-line la-skel-w30' }), h('span', { className: 'la-flex-spacer' }), h(Skeleton, { className: 'la-skel-pill' })),
            h(Skeleton, { className: 'la-skel-line la-skel-w60 la-skel-tall' }),
            h(Skeleton, { className: 'la-skel-line la-skel-w90' }),
            h(Skeleton, { className: 'la-skel-line la-skel-w70' }),
            h('div', { className: 'la-skel-foot' }, h(Skeleton, { className: 'la-skel-line la-skel-w25' }), h(Skeleton, { className: 'la-skel-line la-skel-w25' })))
        }))
      } else if (state.status === 'error') {
        results = h('div', { className: 'la-state-card' }, h(EmptyState, { icon: 'alertTriangle', title: t('assets.error', { message: state.error }), action: h(Button, { icon: 'refresh', onClick: function () { setRetry(retry + 1) } }, t('assets.retry')) }))
      } else if (!state.items.length) {
        results = h('div', { className: 'la-state-card' }, search || activeFilterCount > (filters.library ? 1 : 0)
          ? h(EmptyState, { icon: 'search', title: t('assets.empty.titleSearch'), desc: t('assets.empty.descSearch'), action: h(Button, { icon: 'refresh', onClick: clearAll }, t('assets.clearFilters')) })
          : h(EmptyState, { icon: 'inbox', title: t('assets.empty.title'), desc: t('assets.empty.desc'), action: h(Button, { variant: 'primary', icon: 'plus', onClick: props.onCollect }, t('header.collect')) }))
      } else {
        results = h(React.Fragment, null,
          h('div', { className: 'la-asset-grid' }, state.items.map(function (row) {
            var lib = libs.filter(function (l) { return l.id === row.meta.library })[0]
            return h(AssetCard, { key: row.rel || row.meta.id, row: row, libraryLabel: lib ? libLabel(lib) : row.meta.library, onOpen: props.onOpen })
          })),
          h('div', { className: 'la-pager' },
            h('span', { className: 'la-pager-info' }, t('assets.resultRange', { from: from, to: to, total: total })),
            h('div', { className: 'la-pager-btns' },
              h(Button, { size: 'sm', icon: 'chevronLeft', disabled: loading || offset <= 0, onClick: function () { setOffset(Math.max(0, offset - PAGE_SIZE)) } }, t('assets.prev')),
              h('span', { className: 'la-pager-page' }, t('assets.page', { page: page, pages: pages })),
              h(Button, { size: 'sm', disabled: loading || offset + PAGE_SIZE >= total, onClick: function () { setOffset(offset + PAGE_SIZE) } }, h(React.Fragment, null, t('assets.next'), h(Icon, { name: 'chevronRight', size: 16 }))))))
      }

      var selectedLib = libs.filter(function (l) { return l.id === filters.library })[0] || null
      return h('section', { className: 'la-tab-panel', id: 'la-panel-assets', 'aria-labelledby': 'la-tab-assets', tabIndex: -1 },
        h('div', { className: 'la-toolbar' },
          h('div', { className: 'la-search' },
            h('span', { className: 'la-search-icon' }, h(Icon, { name: 'search', size: 18 })),
            h('input', { id: 'la-search-input', className: 'la-input la-search-input', type: 'search', value: q, placeholder: t('assets.searchPlaceholder'), 'aria-label': t('assets.searchLabel'), onChange: function (e) { setQ(e.target.value) }, autoComplete: 'off' }),
            q ? h('button', { type: 'button', className: 'la-search-clear', onClick: clearSearch, 'aria-label': t('assets.clearSearch'), title: t('assets.clearSearch') }, h(Icon, { name: 'close', size: 15 })) : null),
          h('button', { type: 'button', className: 'la-filter-toggle' + (more ? ' la-filter-toggle-open' : ''), 'aria-expanded': more ? 'true' : 'false', onClick: function () { setMore(!more) } },
            h(Icon, { name: 'list', size: 16 }), h('span', null, t(more ? 'assets.lessFilters' : 'assets.moreFilters')),
            activeFilterCount ? h('span', { className: 'la-count-dot' }, activeFilterCount) : null,
            h(Icon, { name: 'chevronDown', size: 14 }))),
        h('div', { className: 'la-lib-bar' },
          h('div', { className: 'la-lib-chips', role: 'group', 'aria-label': t('field.library') },
            h('button', { type: 'button', className: 'la-chip' + (!filters.library ? ' la-chip-active' : ''), 'aria-pressed': !filters.library ? 'true' : 'false', onClick: function () { setFilter('library', '') } }, t('assets.all')),
            libs.map(function (lib) {
              var active = filters.library === lib.id
              return h('button', { type: 'button', key: lib.id, className: 'la-chip' + (active ? ' la-chip-active' : ''), 'aria-pressed': active ? 'true' : 'false', onClick: function () { setFilter('library', active ? '' : lib.id) } },
                h(Icon, { name: LIBRARY_ICONS[lib.id] || 'folder', size: 15 }), h('span', null, libLabel(lib)))
            })),
          h('div', { className: 'la-lib-actions' },
            h(Button, { size: 'sm', icon: 'plus', onClick: function () { if (props.onAddLibrary) props.onAddLibrary() } }, t('library.add')),
            selectedLib ? h(Button, { size: 'sm', icon: 'edit', title: t('library.renameNamed', { name: libLabel(selectedLib) }), onClick: function () { props.onRenameLibrary(selectedLib) } }, t('library.rename')) : null)),
        filterPanel,
        h('div', { className: 'la-list-head' },
          h('span', { className: 'la-list-count', 'aria-live': 'polite' }, loading ? t('assets.loading') : t('assets.resultCount', { n: total })),
          hasAnyQuery ? h('button', { type: 'button', className: 'la-link-btn', onClick: clearAll }, h(Icon, { name: 'close', size: 13 }), t('assets.clearFilters')) : null),
        results)
    }
    function catalogLibraries(catalog) {
      return catalog && Array.isArray(catalog.libraries) ? catalog.libraries : []
    }
    function isProposalExpired(p) {
      var ts = p && p.expiresAt ? Date.parse(p.expiresAt) : NaN
      return !isNaN(ts) && ts <= Date.now()
    }
    function proposalDisplayName(p) {
      return (p && ((p.after && p.after.name) || (p.before && p.before.name))) || (p && p.rel) || t('proposal.asset')
    }

    function ProposalsTab(props) {
      var pending = Array.isArray(props.catalog.pending) ? props.catalog.pending : []
      return h('section', { className: 'la-tab-panel', id: 'la-panel-proposals', 'aria-labelledby': 'la-tab-proposals', tabIndex: -1 },
        h('div', { className: 'la-section-head' },
          h('div', null, h('p', { className: 'la-section-desc' }, t('proposal.tabDesc'))),
          h(Button, { icon: 'refresh', busy: !!props.refreshBusy, onClick: props.onRefresh }, t('proposal.refresh'))),
        !pending.length
          ? h('div', { className: 'la-state-card' }, h(EmptyState, { icon: 'checkCircle', title: t('proposal.empty.title'), desc: t('proposal.empty.desc') }))
          : h('div', { className: 'la-proposal-list' }, pending.map(function (p) {
            var expired = isProposalExpired(p)
            return h('button', { type: 'button', key: p.token, className: 'la-proposal-card' + (expired ? ' la-proposal-expired' : ''), onClick: function () { props.onOpen(p) } },
              h('span', { className: 'la-proposal-op la-tone-' + (OP_TONES[p.op] || 'neutral') }, h(Icon, { name: OP_ICONS[p.op] || 'edit', size: 18 })),
              h('span', { className: 'la-proposal-main' },
                h('span', { className: 'la-proposal-line' },
                  h('span', { className: 'la-proposal-name' }, proposalDisplayName(p)),
                  p.diagramIncluded ? h(Badge,{tone:'brand',small:true},t('visual.steps')) : null,
                  h(Badge, { tone: OP_TONES[p.op] || 'neutral', small: true }, t('op.' + p.op)),
                  expired ? h(Badge, { tone: 'error', small: true }, t('proposal.expiredBadge')) : null),
                h('span', { className: 'la-proposal-meta' }, h('span', { className: 'la-mono' }, p.rel || t('common.notSet'))),
                h('span', { className: 'la-proposal-times' },
                  h(Icon, { name: 'clock', size: 13 }),
                  h('span', null, t('proposal.expires', { time: formatTime(p.expiresAt) })),
                  p.warnings && p.warnings.length ? h('span', { className: 'la-warn-text' }, h(Icon, { name: 'alertTriangle', size: 13 }), t('health.issuesCount', { n: p.warnings.length })) : null)),
              h('span', { className: 'la-proposal-go' }, h(Icon, { name: 'chevronRight', size: 18 })))
          })))
    }

    function VocabularyTab(props) {
      var [data,setData]=useState(null)
      var [q,setQ]=useState('')
      var [form,setForm]=useState(null)
      var [busy,setBusy]=useState(false)
      var [error,setError]=useState(null)
      var libs=catalogLibraries(props.catalog)
      useEffect(function(){
        var active=true
        dispatch('tags',{includeStats:true}).then(function(r){if(active)setData(r)},function(e){if(active)setError(formatError(e))})
        return function(){active=false}
      },[props.refreshKey])
      function open(op,item){
        setError(null)
        setForm({op:op,name:item?item.name:'',library:item?item.library:libs[0].id,private:item?item.private:false,
          aliases:item?item.aliases.join(', '):'',target:'',tagVersion:data.tagVersion})
      }
      function change(k,v){setForm(Object.assign({},form,{[k]:v}))}
      async function submit(){
        setBusy(true);setError(null)
        try {
          await dispatch('manageTags',Object.assign({},form,{aliases:form.aliases.split(/[,，]/).map(trimStr).filter(Boolean)}))
          setForm(null);props.onToast('success',destroy?t('v.deleted',{n:destroy}):t('v.saved'));await props.onRefresh()
        } catch(e){setError(formatError(e))}finally{setBusy(false)}
      }
      function impact(item){return h('p',{className:'la-form-help'},t('v.count',{n:item.count}),' · ',libraryName(props.catalog,item.library),' · ',t(item.private?'v.private':'v.shared'),
        Object.entries(item.distribution).map(function(pair){return ' / '+libraryName(props.catalog,pair[0])+' × '+pair[1]}))}
      if(!data)return error?h(Notice,{tone:'error'},error):h(Spinner)
      var word=q.normalize('NFKC').replace(/\s+/g,'').toLowerCase()
      var list=data.tags.filter(function(item){return [item.name].concat(item.aliases).some(function(n){return n.toLowerCase().includes(word)})})
      var unused=data.tags.filter(function(item){return !item.count})
      var op=form&&form.op
      var destroy=op==='cleanup'?unused.length:op==='delete'?1:0
      var current=form&&data.tags.find(function(item){return item.name===form.name})
      var blocked=op==='delete'&&current&&current.count>0
      var inputKey=op==='rename'?'target':op==='aliases'?'aliases':'name'
      return h('section', { className: 'la-tab-panel', id: 'la-panel-tags', 'aria-labelledby': 'la-tab-tags', tabIndex: -1 },
        h('div',{className:'la-review-row'},h('input',{className:'la-input la-v-search',type:'search','aria-label':t('v.search'),placeholder:t('v.search'),value:q,onChange:function(e){setQ(e.target.value)}}),
          h(Badge,null,list.length+' / '+data.total),h(Button,{icon:'plus',onClick:function(){open('create')}},t('v.create')),
          h(Button,{disabled:!unused.length,onClick:function(){open('cleanup')}},t('v.cleanup')+' · '+unused.length)),
        !form&&error?h(Notice,{tone:'error'},error):null,
        list.length?h('div',{className:'la-rule-grid'},list.map(function(item){return h('article',{className:'la-rule-card',key:item.name},
          h('strong',null,item.name),impact(item),item.aliases.length?h('p',{className:'la-rule-instructions'},joinList(item.aliases)):null,
          h('div',{className:'la-review-row'},['rename','merge','aliases','visibility','delete'].map(function(k){return h(Button,{key:k,size:'sm',variant:k==='delete'?'ghost-danger':'secondary',onClick:function(){open(k,item)}},t('v.'+k))}))) })):h('p',null,t('v.empty')),
        form?h(Modal,{title:t('v.'+op),subtitle:op==='create'?'':form.name,busy:busy,onClose:busy?undefined:function(){setForm(null);setError(null)},alert:error,
          footer:h(Button,{variant:destroy?'ghost-danger':'primary',busy:busy,disabled:blocked||form.tagVersion!==data.tagVersion||op==='merge'&&!form.target||op==='create'&&!form.name.trim()||op==='rename'&&!form.target.trim(),onClick:submit},destroy?t('v.destroy',{n:destroy}):t('v.apply'))},
          h('div',{className:'la-form-grid'},error?h(Notice,{tone:'error'},error):null,
            current&&op!=='create'?impact(current):null,
            op==='cleanup'?h('p',{className:'la-rule-instructions'},t('v.cleanHint',{n:unused.length}),'：',joinList(unused.map(function(x){return x.name}))):null,
            blocked?h(Notice,{tone:'warn'},t('v.block')):null,
            ['create','rename','aliases'].includes(op)?h('label',null,t(op==='aliases'?'v.aliasHint':'v.name'),h('input',{className:'la-input',value:form[inputKey],onChange:function(e){change(inputKey,e.target.value)}})):null,
            op==='merge'?h('label',null,t('v.merge'),h('select',{className:'la-select',value:form.target,onChange:function(e){change('target',e.target.value)}},h('option',{value:''},t('review.target')),data.tags.filter(function(x){return x!==current}).map(function(x){return h('option',{key:x.name,value:x.name},x.name)}))):null,
            op==='merge'||op==='rename'?h('p',{className:'la-form-help'},t('v.mergeHint')):null,
            op==='create'||op==='visibility'?h('label',null,t('v.owner'),h('select',{className:'la-select',value:form.library,onChange:function(e){change('library',e.target.value)}},libs.map(function(l){return h('option',{key:l.id,value:l.id},libLabel(l))}))):null,
            op==='visibility'?h(Switch,{id:'la-private',label:t('v.private'),checked:form.private,onChange:function(v){change('private',v)}}):null,
            h(Notice,{tone:'warn'},t('v.warn')))):null)
    }

    function HealthTab(props) {
      var [busy, setBusy] = useState(false)
      var [error, setError] = useState(null)
      var [lastCount, setLastCount] = useState(null)
      var aliveRef = useRef(true)
      useEffect(function () { aliveRef.current = true; return function () { aliveRef.current = false } }, [])
      var issues = Array.isArray(props.catalog.issues) ? props.catalog.issues : []
      async function rebuild() {
        if (busy) return
        setBusy(true); setError(null)
        try {
          var res = await dispatch('rebuild', {})
          if (!aliveRef.current) return
          setBusy(false)
          setLastCount(res && typeof res.count === 'number' ? res.count : 0)
          var issueCount = res && typeof res.issues === 'number' ? res.issues : (Array.isArray(res && res.issues) ? res.issues.length : 0)
          props.onToast(res && res.issues && res.issues.length ? 'info' : 'success', t('health.rebuilt', { count: res ? res.count : 0, issues: issueCount }))
          await props.onRefresh()
        } catch (err) {
          if (!aliveRef.current) return
          setBusy(false)
          setError(formatError(err))
        }
      }
      return h('section', { className: 'la-tab-panel', id: 'la-panel-health', 'aria-labelledby': 'la-tab-health', tabIndex: -1 },
        h('div', { className: 'la-health-hero ' + (issues.length ? 'la-health-warn' : 'la-health-ok') },
          h('div', { className: 'la-health-hero-main' },
            h('span', { className: 'la-health-badge' }, h(Icon, { name: issues.length ? 'alertTriangle' : 'checkCircle', size: 24 })),
            h('div', null,
              h('h3', { className: 'la-health-title' }, issues.length ? t('health.issuesTitle') : t('health.healthyTitle')),
              h('p', { className: 'la-health-desc' }, issues.length ? t('health.issuesCount', { n: issues.length }) : t('health.healthyDesc')))),
          h(Button, { variant: 'primary', icon: 'refresh', busy: busy, onClick: rebuild }, busy ? t('health.rebuilding') : t('health.rebuild'))),
        error ? h(Notice, { tone: 'error' }, t('health.rebuildError', { message: error })) : null,
        lastCount !== null ? h(Notice, { tone: 'success' }, t('health.lastRebuild', { count: lastCount })) : null,
        h('p', { className: 'la-section-desc la-health-intro' }, t('health.desc')),
        issues.length ? h('div', { className: 'la-issues' },
          issues.map(function (item, i) {
            return h('div', { className: 'la-issue', key: (item.rel || 'issue') + ':' + i },
              h('span', { className: 'la-issue-icon' }, h(Icon, { name: 'alertTriangle', size: 16 })),
              h('div', { className: 'la-issue-main' },
                h('code', { className: 'la-mono la-issue-rel' }, item.rel || t('common.notSet')),
                h('p', { className: 'la-issue-reason' }, item.reason || '')),
              h('span', { className: 'la-issue-label' }, t('health.issueReason')))
          }),
          h('p', { className: 'la-inline-hint' }, h(Icon, { name: 'info', size: 14 }), t('health.rebuildNote'))) : null)
    }
    function ProposalDialog(props) {
      var original = props.proposal
      var [p,setPreview] = useState(original)
      var [review,setReview] = useState({})
      var [pick,setPick] = useState(null)
      var [busy, setBusy] = useState(null)
      var [error, setError] = useState(null)
      var aliveRef = useRef(true)
      useEffect(function () { aliveRef.current = true; return function () { aliveRef.current = false } }, [p.token])
      var changes = useMemo(function () { return diffMeta(p.before, p.after) }, [p])
      var diff = changes.filter(function(d){return d.key!=='visuals'})
      var visualsChanged = changes.length!==diff.length
      var isNew = !p.before
      var expired = isProposalExpired(p)
      var opName = t('op.' + p.op)
      async function preview(next) {
        if(busy||expired)return
        setBusy('preview');setError(null)
        try {
          var {token}=original
          var value=await dispatch('preview',{token,review:next})
          if(aliveRef.current){setReview(next);setPreview(value);setPick(null)}
        } catch(err){if(aliveRef.current)setError(formatError(err))}
        finally{if(aliveRef.current)setBusy(null)}
      }
      function decide(name,action,target){
        var decisions=(review.decisions||[]).filter(function(d){return d.name!==name})
        preview(Object.assign({},review,{decisions:decisions.concat([{name:name,action:action,target:target}])}))
      }
      async function commit() {
        if (busy || expired) return
        setBusy('commit'); setError(null)
        try {
          var res = await dispatch('commit', Object.keys(review).length ? {token:p.token,review:review} : {token:p.token})
          if (!aliveRef.current) return
          setBusy(null)
          props.onCommitted(res, p)
        } catch (err) {
          if (!aliveRef.current) return
          setBusy(null); setError(formatError(err))
        }
      }
      async function reject() {
        if (busy) return
        setBusy('reject'); setError(null)
        try {
          await dispatch('reject', { token: p.token })
          if (!aliveRef.current) return
          setBusy(null)
          props.onRejected(p)
        } catch (err) {
          if (!aliveRef.current) return
          setBusy(null); setError(formatError(err))
        }
      }
      var infoItems = [
        h('div', { className: 'la-info-item', key: 'op' }, h('span', { className: 'la-info-key' }, t('proposal.op')), h('span', { className: 'la-info-val' }, h(Badge, { tone: OP_TONES[p.op] || 'neutral', small: true }, opName))),
        h('div', { className: 'la-info-item', key: 'asset' }, h('span', { className: 'la-info-key' }, t('proposal.asset')), h('span', { className: 'la-info-val' }, proposalDisplayName(p))),
        h('div', { className: 'la-info-item', key: 'target' }, h('span', { className: 'la-info-key' }, t('proposal.target')), h('code', { className: 'la-info-val la-mono la-break' }, p.rel || t('common.notSet'))),
        h('div', { className: 'la-info-item', key: 'expires' }, h('span', { className: 'la-info-key' }, t('proposal.expires', { time: formatTime(p.expiresAt) })), h('span', { className: 'la-info-val' }, expired ? h(Badge, { tone: 'error', small: true }, t('proposal.expiredBadge')) : null))
      ]
      var diffView
      if (!diff.length) {
        diffView = visualsChanged ? null : h('p', { className: 'la-muted' }, t('proposal.noDiff'))
      } else if (isNew) {
        diffView = h('div', { className: 'la-diff la-diff-new' }, diff.map(function (d) {
          return h('div', { className: 'la-diff-row', key: d.key },
            h('div', { className: 'la-diff-field' }, fieldLabel(d.key)),
            h('div', { className: 'la-diff-after' }, h('span', { className: 'la-diff-tag la-diff-tag-after' }, '+'), h('span', { className: 'la-diff-val' }, h(ValueText, { value: d.after, field: d.key }))))
        }))
      } else {
        diffView = h('div', { className: 'la-diff' }, diff.map(function (d) {
          return h('div', { className: 'la-diff-row', key: d.key },
            h('div', { className: 'la-diff-field' }, fieldLabel(d.key)),
            h('div', { className: 'la-diff-cols' },
              h('div', { className: 'la-diff-cell la-diff-before' }, h('span', { className: 'la-diff-tag la-diff-tag-before' }, '−'), h('span', { className: 'la-diff-val' }, h(ValueText, { value: d.before, field: d.key }))),
              h('div', { className: 'la-diff-cell la-diff-after' }, h('span', { className: 'la-diff-tag la-diff-tag-after' }, '+'), h('span', { className: 'la-diff-val' }, h(ValueText, { value: d.after, field: d.key })))))
        }))
      }
      var footer = h(React.Fragment, null,
        h(Button, { variant: 'ghost', disabled: !!busy, onClick: props.onClose }, t('proposal.later')),
        h('span', { className: 'la-flex-spacer' }),
        h(Button, { variant: 'ghost-danger', icon: 'close', busy: busy === 'reject', disabled: !!busy, onClick: reject }, busy === 'reject' ? t('proposal.rejectWorking') : t('proposal.reject')),
        h(Button, { variant: 'primary', icon: 'check', busy: busy === 'commit', disabled: !!busy || expired || !!pick, onClick: commit }, busy === 'commit' ? t('proposal.confirmWorking') : t('proposal.confirm')))

      return h(Modal, { title: t('proposal.dialogTitle'), subtitle: t('proposal.summary'), size: 'lg', onClose: props.onClose, busy: !!busy, footer: footer, closeLabel: t('proposal.dismiss'), alert: error || null },
        h('div', { className: 'la-proposal-dialog' },
          error ? h(Notice, { tone: 'error' }, t('proposal.error', { message: error })) : null,
          expired ? h(Notice, { tone: 'warn' }, t('proposal.expiredHint')) : null,
          h('div', { className: 'la-info-grid' }, infoItems),
          p.classificationReason ? h('p',null,t('review.reason'),' · ',p.classificationReason) : null,
          original.alternativeLibrary && !review.targetLibrary && !review.updateId ? h(Button,{disabled:!!busy,onClick:function(){preview(Object.assign({},review,{targetLibrary:original.alternativeLibrary}))}},t('review.switch')+' · '+libraryName(props.catalog,original.alternativeLibrary)) : null,
          (original.relatedAssets||[]).map(function(a){return h('div',{key:a.id,className:'la-review-row'},h('span',null,t('review.similar'),' · ',libraryName(props.catalog,a.library),' / ',a.name),
            a.canUpdate&&!review.updateId?h(Button,{size:'sm',disabled:!!busy,onClick:function(){preview({updateId:a.id,decisions:review.decisions})}},t('review.update')):null)}),
          (original.normalizedFrom||[]).length?h('p',{className:'la-form-help'},original.normalizedFrom.map(function(n){return n.from+' → '+n.to}).join(' · ')):null,
          (original.candidateTags||[]).length?h('section',{className:'la-detail-section'},h('h3',{className:'la-section-title'},t('review.candidates')),
            original.candidateTags.map(function(c){
              var d=(review.decisions||[]).find(function(x){return x.name===c.name})||{action:'create'}
              return h('div',{className:'la-rule-card',key:c.name},h('strong',null,c.name),' · ',c.reason,
                c.similarExistingTags.length?h('p',{className:'la-form-help'},t('review.near'),' · ',joinList(c.similarExistingTags)):null,
                h('div',{className:'la-review-row'},['create','alias_of','remove'].map(function(k){
                  var selected=(pick===c.name?'alias_of':d.action)===k
                  return h(Button,{key:k,size:'sm',disabled:!!busy,'aria-label':c.name+' · '+t('review.'+k),'aria-pressed':selected,variant:selected?'primary':'secondary',onClick:function(){if(k==='alias_of')setPick(c.name);else decide(c.name,k)}},t('review.'+k))})),
                pick===c.name||d.action==='alias_of'?h('select',{'aria-label':t('review.target')+' '+c.name,className:'la-select',disabled:!!busy,value:pick===c.name?'':d.target,onChange:function(e){if(e.target.value)decide(c.name,'alias_of',e.target.value)}},h('option',{value:''},t('review.target')),(props.catalog.tagNames||[]).map(function(n){return h('option',{key:n,value:n},n)})):null)
            })):null,
          Object.keys(review).length||pick?h(Button,{size:'sm',disabled:!!busy,onClick:function(){preview({})}},t('review.reset')):null,
          busy==='preview'?h(Spinner):null,
          !isNew && props.updateNote ? h(Notice, { tone: 'warn' }, props.updateNote) : null,
          isNew ? h(Notice, { tone: 'info' }, t('proposal.newAsset')) : null,
          h('section', { className: 'la-detail-section' },
            h('h3', { className: 'la-section-title' }, t('proposal.changes')),
            original.hasDiagramRequest && original.op==='create' && !p.diagramBlocked ? h('label',{className:'la-review-row'},
              h('input',{type:'checkbox',checked:p.diagramIncluded,disabled:!!busy||expired,onChange:function(e){preview(Object.assign({},review,{includeDiagram:e.target.checked}))}}),t('visual.include')) : null,
            visualsChanged && p.before && p.before.visuals ? h(Gallery,{meta:p.before,label:t('visual.before')}) : null,
            !visualsChanged && p.after.visuals && changes.some(d=>d.key==='summary'||d.key==='notes') ? h(Gallery,{meta:p.after,label:t('visual.current')}) : null,
            visualsChanged ? (p.after.visuals ? h(Gallery,{meta:p.after,before:p.before,token:p.token,label:t('visual.after')}) : h('p',null,t('visual.after'),' —')) : null,
            diffView),
          p.warnings && p.warnings.length ? h('section', { className: 'la-detail-section' },
            h('h3', { className: 'la-section-title' }, t('proposal.warnings')),
            h('ul', { className: 'la-warn-list' }, p.warnings.map(function (w, i) { return h('li', { key: i }, h(Icon, { name: 'alertTriangle', size: 15 }), h('span', null, w)) }))) : null,
          (p.sourceFile || p.sourceDigest) ? h('section', { className: 'la-detail-section la-source-box' },
            h('h3', { className: 'la-section-title' }, t('proposal.source')),
            p.sourceFile ? h('div', { className: 'la-source-row' }, h('span', { className: 'la-source-label' }, t('proposal.source')), h('code', { className: 'la-mono la-break' }, p.sourceFile)) : h('p', { className: 'la-muted' }, t('proposal.sourceFileMissing')),
            p.sourceDigest ? h('div', { className: 'la-source-row' }, h('span', { className: 'la-source-label' }, t('proposal.sourceDigest')), h('code', { className: 'la-mono la-break' }, p.sourceDigest)) : null) : null))
    }

    function initialCreateForm(libId) {
      return { library: libId || '', name: '', category: '', lifecycle: 'inbox', mode: 'inspiration', sourceFile: '', evidence: false, refRoot: '', refPath: '', entry: '', tags: [], summary: '', status: '', source: '', notes: '', customText: '' }
    }
    function initialEditForm(meta) {
      return { name: meta.name || '', tags: Array.isArray(meta.tags) ? meta.tags.slice() : [], summary: meta.summary || '', status: meta.status || '', source: meta.source || '', notes: meta.notes || '', customText: meta.custom && typeof meta.custom === 'object' && Object.keys(meta.custom).length ? JSON.stringify(meta.custom, null, 2) : '' }
    }
    function joinList(items) { return items.join(/^en/i.test(readLocale()) ? ', ' : '、') }

    function CreateModal(props) {
      var isEdit = props.mode === 'edit'
      var catalog = props.catalog
      var libs = catalogLibraries(catalog)
      var bindingKeys = Array.isArray(catalog.bindingKeys) ? catalog.bindingKeys : []
      var refAvailable = bindingKeys.length > 0
      var editRow = isEdit ? props.row : null
      var editMeta = editRow ? editRow.meta : null
      const initial=editMeta?.visuals||{items:[]}
      const [visuals,setVisuals]=useState(initial), uploads=useRef(new Map())
      const [progress,setProgress]=useState(''), [problem,setProblem]=useState('')
      useEffect(()=>()=>uploads.current.forEach(discard),[])
      function pasteImages(e){
        if(!managed||!catalog.imagesEnabled||busy)return
        const data=e.clipboardData
        if(!data?.files.length || data.types?.includes('text/plain'))return
        const images=Array.from(data.files).filter(file=>file.type.startsWith('image/'))
        if(images.length){e.preventDefault();upload(images)}
      }
      async function upload(files){
        if(busy||!files.length)return
        setBusy(true);setProblem('');setError(null)
        const items=visuals.items.slice(), photos=items.filter(x=>x.kind==='image')
        let total=photos.reduce((n,x)=>n+x.size,0)
        try{
          if(files.length+photos.length>8||files.some(f=>f.size>8388608))throw Error(t('visual.limit'))
          for(const file of files){
            setProgress(t('visual.uploading',{n:items.length-visuals.items.length+1,total:files.length}))
            const item=await dispatch('uploadImage',file)
            item.uploadId=item.id
            if(!aliveRef.current){discard(item);return}
            total+=item.size
            if(total>33554432){discard(item);throw Error(t('visual.limit'))}
            uploads.current.set(item.id,item);items.push(item)
          }
        }catch(err){
          const n=items.length-visuals.items.length
          if(aliveRef.current)setProblem(t('visual.failure',{n,rest:files.length-n,message:formatError(err)}))
        }finally{if(aliveRef.current){setProgress('');setVisuals({...visuals,items});setBusy(false)}}
      }
      var [form, setForm] = useState(function () {
        if (isEdit) return initialEditForm(editMeta || {})
        // Collect into the selected library, falling back to Ideas.
        var defaultLib = (props.defaultLibrary && libs.filter(function (l) { return l.id === props.defaultLibrary })[0]) || libs.filter(function (l) { return l.id === 'ideas' })[0] || libs[0]
        return initialCreateForm(defaultLib ? defaultLib.id : '')
      })
      var [error, setError] = useState(null)
      var [busy, setBusy] = useState(false)
      var aliveRef = useRef(true)
      useEffect(function () { aliveRef.current = true; return function () { aliveRef.current = false } }, [])
      useEffect(function () {
        if (!isEdit && form.mode === 'reference' && !refAvailable) setForm(function (prev) { return Object.assign({}, prev, { mode: 'inspiration' }) })
      }, [refAvailable])

      var selectedLib = libs.filter(function (l) { return l.id === form.library })[0] || null
      var globalCfg = catalog.global || { required: [] }
      var effReq = selectedLib ? effectiveRequired(selectedLib, globalCfg) : normalizeRequired(globalCfg.required)
      var reqText = effReq.length ? t('create.ruleHint.required', { fields: joinList(effReq.map(function (f) { return t('field.' + f) })) }) : t('create.ruleHint.none')
      var formId = isEdit ? 'la-edit-form' : 'la-create-form'
      const managed=isEdit?editMeta.storage?.mode!=='reference':form.mode!=='reference'
      const changed=JSON.stringify(visualInput(initial))!==JSON.stringify(visualInput(visuals))
      const editor=(managed||visuals.items.length)?h(VisualEditor,{id:editMeta?.id,value:visuals,busy,onChange:setVisuals,upload,progress,problem,enabled:managed?catalog.imagesEnabled:null}):null
      function set(key, val) { setForm(function (prev) { var next = Object.assign({}, prev); next[key] = val; return next }) }

      function chooseMode(mode) {
        if(busy||mode==='reference'&&visuals.items.length)return
        if (mode === 'reference' && !refAvailable) return
        setForm(function (prev) { return Object.assign({}, prev, { mode: mode, entry: mode === 'reference' ? prev.entry : '', evidence: mode === 'file' ? prev.evidence : false, refRoot: mode === 'reference' && !prev.refRoot && bindingKeys.length ? bindingKeys[0] : prev.refRoot }) })
      }
      function chooseLibrary(id) {
        setForm(function (prev) { return Object.assign({}, prev, { library: id, evidence: id === 'experience' ? prev.evidence : false }) })
      }

      async function submit() {
        if (busy) return
        setError(null)
        var lib = libs.filter(function (l) { return l.id === form.library })[0] || null
        var input
        try {
          if (isEdit) {
            input = buildUpdateInput(form, editRow)
            if(!input&&changed)input={op:'update',id:editMeta.id,version:editRow.version}
            if (!input) { setError(t('create.noChanges')); return }
          } else {
            input = buildCreateInput(form, lib, bindingKeys)
          }
          if(changed)input.visuals=visualInput(visuals)
        } catch (err) {
          var code = err && err.validation
          setError(t(code ? 'create.' + code : 'create.planError', { message: formatError(err) }))
          return
        }
        setBusy(true)
        try {
          var res = await dispatch('plan', input)
          if (!aliveRef.current) return
          setBusy(false)
          uploads.current.clear()
          props.onProposal(res, props.mode)
        } catch (err) {
          if (!aliveRef.current) return
          setBusy(false)
          var vc = err && err.validation
          setError(t(vc ? 'create.' + vc : 'create.planError', { message: formatError(err) }))
        }
      }

      var body
      if (isEdit) {
        body = h('form', { id: formId, className: 'la-form', onPaste: pasteImages, onSubmit: function (e) { e.preventDefault(); submit() }, noValidate: true },
          error ? h(Notice, { tone: 'error' }, error) : null,
          h('div', { className: 'la-form-section' },
            h('div', { className: 'la-form-grid' },
              h(Field, { id: 'la-e-name', label: t('create.field.name'), htmlFor: 'la-e-name', hint: editMeta && editMeta.name ? t('edit.originalName', { name: editMeta.name }) : undefined },
                h('input', { id: 'la-e-name', className: 'la-input', type: 'text', value: form.name, placeholder: t('create.field.namePlaceholder'), onChange: function (e) { set('name', e.target.value) }, autoComplete: 'off', 'data-autofocus': 'true' })))),
          h('div', { className: 'la-form-section' },
            h('h3', { className: 'la-form-title' }, t('create.section.details')),
            h('div', { className: 'la-form-grid' },
              h(Field, { id: 'la-e-tags', label: t('create.field.tags') }, h(TagInput, { id: 'la-e-tags', value: form.tags, onChange: function (v) { set('tags', v) }, placeholder: t('create.field.tagsPlaceholder') })),
              h(Field, { id: 'la-e-summary', label: t('create.field.summary'), htmlFor: 'la-e-summary' }, h('textarea', { id: 'la-e-summary', className: 'la-textarea', rows: 3, value: form.summary, placeholder: t('create.field.summaryPlaceholder'), onChange: function (e) { set('summary', e.target.value) } })),
              h(Field, { id: 'la-e-status', label: t('create.field.status'), htmlFor: 'la-e-status' }, h('input', { id: 'la-e-status', className: 'la-input', type: 'text', value: form.status, placeholder: t('create.field.statusPlaceholder'), onChange: function (e) { set('status', e.target.value) }, autoComplete: 'off' })),
              h(Field, { id: 'la-e-source', label: t('create.field.source'), htmlFor: 'la-e-source' }, h('input', { id: 'la-e-source', className: 'la-input', type: 'text', value: form.source, placeholder: t('create.field.sourcePlaceholder'), onChange: function (e) { set('source', e.target.value) }, autoComplete: 'off' })),
              h(Field, { id: 'la-e-notes', label: t('create.field.notes'), htmlFor: 'la-e-notes' }, h('textarea', { id: 'la-e-notes', className: 'la-textarea', rows: 4, value: form.notes, placeholder: t('create.field.notesPlaceholder'), onChange: function (e) { set('notes', e.target.value) } })))),
          editor,
          h('div', { className: 'la-form-section' },
            h('h3', { className: 'la-form-title' }, t('create.section.advanced')),
            h(Field, { id: 'la-e-custom', label: t('create.field.custom'), htmlFor: 'la-e-custom', hint: undefined },
              h('textarea', { id: 'la-e-custom', className: 'la-textarea la-mono', rows: 4, value: form.customText, placeholder: t('create.field.customPlaceholder'), onChange: function (e) { set('customText', e.target.value) }, spellCheck: 'false' }))),
          h('p', { className: 'la-form-note' }, h(Icon, { name: 'info', size: 14 }), h('span', null, t('create.subtitle.update'))))
      } else {
        var modeCards = [
          { id: 'inspiration', icon: 'lightbulb' },
          { id: 'file', icon: 'fileText' },
          refAvailable ? { id: 'reference', icon: 'link' } : null
        ].filter(Boolean)
        var activeExperienceIssue = selectedLib && selectedLib.id === 'experience' && form.lifecycle === 'active' && !(form.mode === 'file' && form.evidence && trimStr(form.sourceFile))
        var showEntry = form.mode === 'reference'
        body = h('form', { id: formId, className: 'la-form', onPaste: pasteImages, onSubmit: function (e) { e.preventDefault(); submit() }, noValidate: true },
          error ? h(Notice, { tone: 'error' }, error) : null,
          h('div', { className: 'la-form-section' },
            h('h3', { className: 'la-form-title' }, t('create.section.basic')),
            h('div', { className: 'la-form-grid' },
              h(Field, { id: 'la-c-name', label: t('create.field.name'), htmlFor: 'la-c-name', requiredMark: true },
                h('input', { id: 'la-c-name', className: 'la-input', type: 'text', value: form.name, placeholder: t('create.field.namePlaceholder'), onChange: function (e) { set('name', e.target.value) }, autoComplete: 'off', 'data-autofocus': 'true' })),
              h('div', { className: 'la-form-cols' },
                h(Field, { id: 'la-c-library', label: t('create.field.library'), htmlFor: 'la-c-library', requiredMark: true },
                  h('select', { id: 'la-c-library', className: 'la-select', value: form.library, onChange: function (e) { chooseLibrary(e.target.value) } },
                    libs.length ? libs.map(function (l) { return h('option', { key: l.id, value: l.id }, libLabel(l)) }) : h('option', { value: '' }, t('create.field.libraryPlaceholder'))))),
                h(Field, { id: 'la-c-lifecycle', label: t('create.field.lifecycle') },
                  h('div', { className: 'la-seg', role: 'radiogroup', 'aria-label': t('create.field.lifecycle') }, ['inbox', 'active'].map(function (lc) {
                    var on = form.lifecycle === lc
                    return h('button', { key: lc, type: 'button', role: 'radio', 'aria-checked': on ? 'true' : 'false', className: 'la-seg-btn' + (on ? ' la-seg-on' : ''), onClick: function () { set('lifecycle', lc) } }, t('lifecycle.' + lc))
                  }))),
              h(Field, { id: 'la-c-category', label: t('create.field.category'), htmlFor: 'la-c-category', optional: true, hint: t('create.field.categoryHint') },
                h('input', { id: 'la-c-category', className: 'la-input la-mono', type: 'text', value: form.category, placeholder: t('create.field.categoryPlaceholder'), onChange: function (e) { set('category', e.target.value) }, autoComplete: 'off', spellCheck: 'false' })),
              h('div', { className: 'la-span-2' }, h('p', { className: 'la-form-rule-hint' }, h(Icon, { name: 'shield', size: 14 }), h('span', null, reqText))),
              showEntry ? h(Field, { id: 'la-c-entry', label: t('create.field.entry'), htmlFor: 'la-c-entry' }, h('input', { id: 'la-c-entry', className: 'la-input la-mono', type: 'text', value: form.entry, placeholder: t('create.field.entryPlaceholder'), onChange: function (e) { set('entry', e.target.value) }, autoComplete: 'off', spellCheck: 'false' })) : null)),
          h('div', { className: 'la-form-section' },
            h('h3', { className: 'la-form-title' }, t('create.section.storage')),
            h('div', { className: 'la-mode-grid', role: 'radiogroup', 'aria-label': t('create.section.storage') }, modeCards.map(function (m) {
              var on = form.mode === m.id
              const blocked=m.id==='reference'&&visuals.items.length>0
              return h('button', { key: m.id, type: 'button', role: 'radio', disabled:busy||blocked, 'aria-checked': on ? 'true' : 'false', className: 'la-mode-card' + (on ? ' la-mode-on' : ''), onClick: function () { chooseMode(m.id) } },
                h('span', { className: 'la-mode-icon' }, h(Icon, { name: m.icon, size: 19 })),
                h('span', { className: 'la-mode-text' }, h('span', { className: 'la-mode-title' }, t('create.mode.' + m.id)), h('span', { className: 'la-mode-desc' }, t(blocked?'visual.reference':'create.mode.' + m.id + '.desc'))))
            })),
            form.mode === 'file' ? h('div', { className: 'la-form-grid la-form-inset' },
              h(Field, { id: 'la-c-source-file', label: t('create.field.sourceFile'), htmlFor: 'la-c-source-file', requiredMark: true, hint: t('create.field.sourceFileHint') },
                h('input', { id: 'la-c-source-file', className: 'la-input la-mono', type: 'text', value: form.sourceFile, placeholder: t('create.field.sourceFilePlaceholder'), onChange: function (e) { set('sourceFile', e.target.value) }, autoComplete: 'off', spellCheck: 'false' })),
              selectedLib && selectedLib.id === 'experience' ? h('div', { className: 'la-check-row' },
                h('input', { id: 'la-c-evidence', type: 'checkbox', className: 'la-checkbox', checked: !!form.evidence, onChange: function (e) { set('evidence', e.target.checked) } }),
                h('div', null, h('label', { htmlFor: 'la-c-evidence', className: 'la-check-label' }, t('create.field.evidence')), h('p', { className: 'la-check-desc' }, t('create.field.evidenceHint')))) : null) : null,
            form.mode === 'reference' ? h('div', { className: 'la-form-grid la-form-inset' },
              h(Field, { id: 'la-c-ref-root', label: t('create.field.refRoot'), htmlFor: 'la-c-ref-root', requiredMark: true, hint: t('create.field.refRootHint') },
                h('select', { id: 'la-c-ref-root', className: 'la-select', value: form.refRoot, onChange: function (e) { set('refRoot', e.target.value) } },
                  h('option', { value: '' }, t('create.field.refRootPlaceholder')),
                  bindingKeys.map(function (k) { return h('option', { key: k, value: k }, k) }))),
              h(Field, { id: 'la-c-ref-path', label: t('create.field.refPath'), htmlFor: 'la-c-ref-path', requiredMark: true, hint: t('create.field.refPathHint') },
                h('input', { id: 'la-c-ref-path', className: 'la-input la-mono', type: 'text', value: form.refPath, placeholder: t('create.field.refPathPlaceholder'), onChange: function (e) { set('refPath', e.target.value) }, autoComplete: 'off', spellCheck: 'false' }))) : null),
          h('div', { className: 'la-form-section' },
            h('h3', { className: 'la-form-title' }, t('create.section.details')),
            h('div', { className: 'la-form-grid' },
              h(Field, { id: 'la-c-tags', label: t('create.field.tags') }, h(TagInput, { id: 'la-c-tags', value: form.tags, onChange: function (v) { set('tags', v) }, placeholder: t('create.field.tagsPlaceholder') })),
              h(Field, { id: 'la-c-summary', label: t('create.field.summary'), htmlFor: 'la-c-summary' }, h('textarea', { id: 'la-c-summary', className: 'la-textarea', rows: 3, value: form.summary, placeholder: t('create.field.summaryPlaceholder'), onChange: function (e) { set('summary', e.target.value) } })),
              h(Field, { id: 'la-c-status', label: t('create.field.status'), htmlFor: 'la-c-status', optional: true }, h('input', { id: 'la-c-status', className: 'la-input', type: 'text', value: form.status, placeholder: t('create.field.statusPlaceholder'), onChange: function (e) { set('status', e.target.value) }, autoComplete: 'off' })),
              h(Field, { id: 'la-c-source', label: t('create.field.source'), htmlFor: 'la-c-source', optional: true }, h('input', { id: 'la-c-source', className: 'la-input', type: 'text', value: form.source, placeholder: t('create.field.sourcePlaceholder'), onChange: function (e) { set('source', e.target.value) }, autoComplete: 'off' })),
              h(Field, { id: 'la-c-notes', label: t('create.field.notes'), htmlFor: 'la-c-notes', optional: true }, h('textarea', { id: 'la-c-notes', className: 'la-textarea', rows: 4, value: form.notes, placeholder: t('create.field.notesPlaceholder'), onChange: function (e) { set('notes', e.target.value) } })),
              activeExperienceIssue ? h('div', { className: 'la-span-2' }, h(Notice, { tone: 'info' }, t('create.activeExperienceNeedsEvidence'))) : null)),
          editor,
          h('div', { className: 'la-form-section' },
            h('h3', { className: 'la-form-title' }, t('create.section.advanced')),
            h(Field, { id: 'la-c-custom', label: t('create.field.custom'), htmlFor: 'la-c-custom', optional: true },
              h('textarea', { id: 'la-c-custom', className: 'la-textarea la-mono', rows: 3, value: form.customText, placeholder: t('create.field.customPlaceholder'), onChange: function (e) { set('customText', e.target.value) }, spellCheck: 'false' }))),
          h('p', { className: 'la-form-note' }, h(Icon, { name: 'info', size: 14 }), h('span', null, t('create.subtitle.create'))))
      }

      var footer = h(React.Fragment, null,
        h(Button, { variant: 'ghost', disabled: busy, onClick: props.onClose }, t('proposal.later')),
        h('span', { className: 'la-flex-spacer' }),
        h(Button, { variant: 'primary', icon: 'check', type: 'submit', form: formId, busy: busy, disabled: busy }, progress || (busy ? t('create.working') : t(isEdit ? 'create.submit.update' : 'create.submit.create'))))
      return h(Modal, { title: t(isEdit ? 'create.title.update' : 'create.title.create'), subtitle: t(isEdit ? 'create.subtitle.update' : 'create.subtitle.create'), size: 'lg', onClose: busy ? undefined : props.onClose, busy: busy, footer: footer, closeLabel: t('app.close'), alert: error || null }, body)
    }

    /* Normal entry: host-path intake. New content is committed directly by the
       host; duplicates come back as standard proposal previews and reuse the
       proposal dialog (update / keep / skip). The manual form stays available. */
    function IntakeModal(props) {
      var catalog = props.catalog
      var libs = catalogLibraries(catalog)
      var [pathsText, setPathsText] = useState('')
      var [library, setLibrary] = useState(function () {
        return props.defaultLibrary && libs.some(function (l) { return l.id === props.defaultLibrary }) ? props.defaultLibrary : ''
      })
      var [view, setView] = useState('form') // form | running | done
      var [progress, setProgress] = useState({ done: 0, total: 0 })
      var [results, setResults] = useState([])
      var [items, setItems] = useState([])
      var [error, setError] = useState(null)
      var [dupChoice, setDupChoice] = useState(null)
      var [skipBusy, setSkipBusy] = useState(null)
      var skipBusyRef = useRef(null)
      var [dupError, setDupError] = useState(null)
      var aliveRef = useRef(true)
      useEffect(function () { aliveRef.current = true; return function () { aliveRef.current = false } }, [])

      function patchResult(index, changes) {
        setResults(function (prev) {
          return prev.map(function (r, i) { return i === index ? Object.assign({}, r, changes) : r })
        })
      }

      async function start() {
        if (view === 'running') return
        var paths = parseIntakePaths(pathsText)
        if (!paths.length) { setError(t('intake.noPath')); return }
        setError(null)
        var queue = paths.map(function (p) { return { path: p, input: buildIntakeInput(p, library, false) } })
        setItems(queue)
        setResults([])
        setProgress({ done: 0, total: queue.length })
        setView('running')
        await runIntakeQueue(queue, function (input) {
          return dispatch('intake', input)
        }, function (done, total, result) {
          if (!aliveRef.current) return
          setProgress({ done: done, total: total })
          setResults(function (prev) { return prev.concat([result]) })
        })
        if (!aliveRef.current) return
        setView('done')
        notifyCatalogChanged()
        if (props.onDone) props.onDone()
      }

      async function skipDuplicate(index) {
        if (skipBusyRef.current) return
        var token = results[index] && results[index].proposal && results[index].proposal.token
        if (!token) return
        skipBusyRef.current = index
        setSkipBusy(index)
        setDupError(null)
        try {
          await dispatch('reject', { token: token })
          if (!aliveRef.current) return
          patchResult(index, { duplicateState: 'skipped' })
          if (props.onToast) props.onToast('info', t('intake.skipped'))
          if (props.onChanged) props.onChanged()
        } catch (err) {
          if (!aliveRef.current) return
          setDupError({ index: index, message: t('intake.skipFailed', { message: formatError(err) }) })
        } finally {
          skipBusyRef.current = null
          if (aliveRef.current) setSkipBusy(null)
        }
      }
      function openDuplicate(index, proposal) {
        var original = results[index]
        setDupChoice({ index: index, proposal: proposal, from: { rel: original && original.receipt && original.receipt.rel } })
      }

      if (view === 'form') {
        var body = h('form', { id: 'la-intake-form', className: 'la-form', onSubmit: function (e) { e.preventDefault(); start() }, noValidate: true },
          error ? h(Notice, { tone: 'error' }, error) : null,
          h('div', { className: 'la-form-section' },
            h('div', { className: 'la-form-grid' },
              h(Field, { id: 'la-i-paths', label: t('intake.pathLabel'), htmlFor: 'la-i-paths', requiredMark: true, hint: t('intake.pathHint') },
                h('textarea', { id: 'la-i-paths', className: 'la-textarea la-mono', rows: 5, value: pathsText, placeholder: t('intake.pathPlaceholder'), onChange: function (e) { setPathsText(e.target.value); if (error) setError(null) }, autoComplete: 'off', spellCheck: 'false', 'data-autofocus': 'true' })),
              libs.length ? h(Field, { id: 'la-i-library', label: t('intake.libraryLabel'), htmlFor: 'la-i-library', optional: true },
                h('select', { id: 'la-i-library', className: 'la-select', value: library, onChange: function (e) { setLibrary(e.target.value) } },
                  h('option', { value: '' }, t('intake.libraryAuto')),
                  libs.map(function (l) { return h('option', { key: l.id, value: l.id }, libLabel(l)) }))) : null),
            h('div', { className: 'la-form-section' },
              h(Notice, { tone: 'warn' }, t('intake.notice'))),
            props.onManual ? h('p', { className: 'la-form-note' },
              h('button', { type: 'button', className: 'la-dock-link', onClick: props.onManual }, t('intake.manualLink'))) : null))
        var footer = h(React.Fragment, null,
          h(Button, { variant: 'ghost', onClick: props.onClose }, t('intake.close')),
          h('span', { className: 'la-flex-spacer' }),
          h(Button, { variant: 'primary', icon: 'check', type: 'submit', form: 'la-intake-form' }, t('intake.submit')))
        return h(Modal, { title: t('intake.title'), subtitle: t('intake.subtitle'), size: 'lg', onClose: props.onClose, footer: footer, closeLabel: t('intake.close'), alert: null }, body)
      }

      var summary = summarizeIntake(results)
      // Rows whose duplicate was decided (skipped / committed) are no longer waiting.
      summary.duplicate = results.filter(function (r) { return r.kind === 'duplicate' && r.duplicateState !== 'skipped' && r.duplicateState !== 'cleared' }).length
      summary.skipped = results.filter(function (r) { return r.duplicateState === 'skipped' }).length
      summary.cleared = results.filter(function (r) { return r.duplicateState === 'cleared' }).length
      var committedRows = [], duplicateRows = [], failedRows = []
      results.forEach(function (r, i) {
        var displayPath = r.path
        if (r.kind === 'committed') {
          var receipt = r.receipt || {}
          var indexedText = receipt.indexed === false ? t('intake.indexedNo') : t('intake.indexedYes')
          committedRows.push(h('li', { key: 'c' + i, className: 'la-mono la-break', 'data-intake-row': 'committed' },
            h('span', null, t('intake.okRow', { rel: receipt.rel || receipt.id || displayPath, indexedText: indexedText }))))
        } else if (r.kind === 'duplicate') {
          var p = r.proposal
          var after = (p && p.after) || {}
          var proposed = (p && p.after) || (Array.isArray(p && p.items) && p.items[0] && p.items[0].after) || {}
          var state = r.duplicateState || (p && p.token ? 'pending' : r.noToken ? 'noToken' : 'unusable')
          duplicateRows.push(h('li', { key: 'd' + i, 'data-intake-row': 'duplicate' },
            h('div', { className: 'la-mono la-break la-muted' }, displayPath),
            h('div', null, t('intake.dupRow', { name: proposed.name || p.rel || '—', library: proposed.library ? libraryName(catalog, proposed.library) : '—' })),
            h('div', { className: 'la-review-row' },
              state === 'pending' ? h(Button, { size: 'sm', variant: 'primary', icon: 'check', disabled: !!dupChoice, onClick: function () { openDuplicate(i, p) } }, t('intake.dupEdit')) : null,
              state === 'pending' ? h(Button, { size: 'sm', variant: 'ghost', busy: skipBusy === i, disabled: !!dupChoice || skipBusy !== null, onClick: function () { skipDuplicate(i) } }, t('intake.skip')) : null,
              state === 'pending' ? h('span', { className: 'la-muted' }, t('intake.dupPending')) : null,
              state === 'skipped' ? h('span', { className: 'la-muted' }, t('intake.skipped')) : null,
              state === 'cleared' ? h('span', { className: 'la-muted' }, t('intake.dupCleared')) : null,
              state === 'noToken' ? h('div', null, h('span', { className: 'la-muted' }, t('intake.dupNoToken')), r.items ? h('span', { className: 'la-muted' }, ' (' + r.items + ')') : null) : null,
              state === 'unusable' ? h('span', { className: 'la-muted' }, t('intake.dupPending')) : null),
            dupError && dupError.index === i ? h('div', { role: 'alert', 'data-intake-error': 'skip' }, h(Notice, { tone: 'error' }, dupError.message)) : null))
        } else {
          failedRows.push(h('li', { key: 'f' + i, className: 'la-break', 'data-intake-row': 'failed' },
            t('intake.failRow', { path: displayPath, message: r.message || t('common.unknown') })))
        }
      })
      var running = view === 'running'
      var list = h('div', { className: 'la-form-section' },
        h(Notice, { tone: failedRows.length ? 'warn' : 'success' }, running ? t('intake.working', { done: progress.done, total: progress.total }) : t('intake.summaryTitle', summary) + (summary.skipped || summary.cleared ? t('intake.summaryDecided', { skipped: summary.skipped, cleared: summary.cleared }) : '')),
        committedRows.length ? h('section', { className: 'la-detail-section' }, h('h3', { className: 'la-section-title' }, t('intake.col.committed') + ' (' + committedRows.length + ')'), h('ul', { className: 'la-warn-list' }, committedRows)) : null,
        duplicateRows.length ? h('section', { className: 'la-detail-section' }, h('h3', { className: 'la-section-title' }, t('intake.col.duplicate') + ' (' + duplicateRows.length + ')'), h('ul', { className: 'la-warn-list' }, duplicateRows)) : null,
        failedRows.length ? h('section', { className: 'la-detail-section' }, h('h3', { className: 'la-section-title' }, t('intake.col.failed') + ' (' + failedRows.length + ')'), h('ul', { className: 'la-warn-list' }, failedRows)) : null,
        running && !results.length ? h('div', { className: 'la-loading-inline' }, h(Spinner), h('span', null, t('intake.working', { done: progress.done, total: progress.total }))) : null)
      var doneFooter = h(React.Fragment, null,
        h(Button, { variant: 'ghost', onClick: function () { setView('form'); setResults([]); setProgress({ done: 0, total: 0 }); setDupChoice(null) }, disabled: running }, t('intake.again')),
        h('span', { className: 'la-flex-spacer' }),
        h(Button, { variant: 'primary', icon: 'check', onClick: props.onClose, disabled: running }, t('intake.close')))
      var dupDialog = dupChoice ? h(ProposalDialog, {
        key: dupChoice.proposal.token,
        catalog: catalog,
        proposal: dupChoice.proposal,
        updateNote: t('intake.updateNote'),
        onClose: function () { setDupChoice(null) },
        onCommitted: function (res) {
          var idx = dupChoice.index
          var name = proposalDisplayName(dupChoice.proposal)
          setDupChoice(null)
          patchResult(idx, { duplicateState: 'cleared' })
          if (props.onToast) {
            var indexed = !(res && res.indexed === false)
            props.onToast(indexed ? 'success' : 'info', t(indexed ? 'proposal.committedIndexed' : 'proposal.committedPending', { name: name }))
          }
          if (props.onChanged) props.onChanged()
        },
        onRejected: function () {
          var idx = dupChoice.index
          setDupChoice(null)
          patchResult(idx, { duplicateState: 'skipped' })
          if (props.onToast) props.onToast('info', t('proposal.rejected'))
          if (props.onChanged) props.onChanged()
        }
      }) : null
      return h(React.Fragment, null,
        h(Modal, { title: t('intake.title'), subtitle: t('intake.subtitle'), size: 'lg', onClose: running ? undefined : props.onClose, busy: running, footer: running ? null : doneFooter, closeLabel: t('intake.close'), alert: null }, list),
        dupDialog)
    }

    function LibraryEditor(props) {
      var isRename = props.kind === 'rename'
      var lib = props.lib || {}
      var [name, setName] = useState(isRename ? libLabel(lib) : '')
      var [error, setError] = useState(null)
      var [busy, setBusy] = useState(false)
      var aliveRef = useRef(true)
      useEffect(function () { aliveRef.current = true; return function () { aliveRef.current = false } }, [])
      var pending = props.catalog && Array.isArray(props.catalog.pending) ? props.catalog.pending.length : 0
      var formId = 'la-library-form'

      async function submit() {
        if (busy) return
        setError(null)
        var trimmed = trimStr(name)
        if (!trimmed) { setError(t('library.nameRequired')); return }
        setBusy(true)
        try {
          var input = buildLibraryPayload(isRename ? { id: lib.id, name: trimmed } : { name: trimmed }, props.catalog && props.catalog.configVersion)
          var res = await dispatch('configure', input)
          if (!aliveRef.current) return
          setBusy(false)
          props.onSaved(props.kind, isRename ? lib.id : (res && res.id) || '', trimmed)
        } catch (err) {
          if (!aliveRef.current) return
          setBusy(false)
          setError(formatError(err))
        }
      }

      var body = h('form', { id: formId, className: 'la-form', onSubmit: function (e) { e.preventDefault(); submit() }, noValidate: true },
        error ? h(Notice, { tone: 'error' }, error) : null,
        h('div', { className: 'la-form-section' },
          pending ? h(Notice, { tone: 'warn' }, t('library.invalidatesPending', { n: pending })) : null,
          h('div', { className: 'la-form-grid' },
            h(Field, { id: 'la-library-name', label: t('library.name'), htmlFor: 'la-library-name', requiredMark: true },
              h('input', { id: 'la-library-name', className: 'la-input', type: 'text', value: name, placeholder: t('library.namePlaceholder'), onChange: function (e) { setName(e.target.value); if (error) setError(null) }, autoComplete: 'off' })))))
      var footer = h(React.Fragment, null,
        h(Button, { variant: 'ghost', disabled: busy, onClick: props.onClose }, t('proposal.later')),
        h('span', { className: 'la-flex-spacer' }),
        h(Button, { variant: 'primary', icon: 'check', type: 'submit', form: formId, busy: busy, disabled: busy }, busy ? t('library.working') : t(isRename ? 'library.renameSubmit' : 'library.addSubmit')))
      return h(Modal, { title: t(isRename ? 'library.renameTitle' : 'library.addTitle'), subtitle: t(isRename ? 'library.renameDesc' : 'library.addDesc'), onClose: busy ? undefined : props.onClose, busy: busy, footer: footer, closeLabel: t('app.close'), alert: error || null }, body)
    }

    function RequiredList(props) {
      var req = normalizeRequired(props.required || [])
      if (!req.length) return h('span', { className: 'la-muted la-small' }, t('rules.requiredNone'))
      return h('span', { className: 'la-req-tags' }, req.map(function (f) { return h(Badge, { key: f, tone: 'neutral', small: true }, t('field.' + f)) }))
    }

    function RulesTab(props) {
      var catalog = props.catalog
      var libs = catalogLibraries(catalog)
      var global = catalog.global || {}
      var gTp = ruleTagPolicy(global)
      var gDedup = ruleDedupEnabled(global)
      var tree = Array.isArray(global.decisionTree) ? global.decisionTree : []
      var boundaries = Array.isArray(global.boundaries) ? global.boundaries : []
      var naming = global.tagPolicy && global.tagPolicy.naming ? String(global.tagPolicy.naming) : ''
      return h('section', { className: 'la-tab-panel', id: 'la-panel-rules', 'aria-labelledby': 'la-tab-rules', tabIndex: -1 },
        h('div', { className: 'la-section-head' },
          h('p', { className: 'la-section-desc' }, t('rules.desc')),
          h(Button, { icon: 'plus', variant: 'secondary', onClick: props.onAdd }, t('rules.addLibrary'))),
        h('div', { className: 'la-rules-notes' },
          h('p', null, h(Icon, { name: 'info', size: 15 }), h('span', null, t('rules.effectiveNote'))),
          h('p', null, h(Icon, { name: 'alertTriangle', size: 15 }), h('span', null, t('rules.invalidatedNote')))),
        h('div', { className: 'la-rule-card la-rule-global' },
          h('div', { className: 'la-rule-head' },
            h('div', { className: 'la-rule-title-wrap' },
              h('span', { className: 'la-rule-icon la-tone-neutral' }, h(Icon, { name: 'shield', size: 19 })),
              h('div', null,
                h('h3', { className: 'la-rule-title' }, t('rules.globalName'), ' ', h(Badge, { tone: 'brand', small: true }, t('rules.effective'))),
                h('p', { className: 'la-rule-sub' }, t('rules.globalDesc')))),
            h(Button, { size: 'sm', icon: 'edit', onClick: function () { props.onEdit(null) } }, t('rules.edit'))),
          h('div', { className: 'la-rule-body' },
            tree.length ? h('details', null,
              h('summary', null, t('rules.tree')),
              h('ol', null, tree.map(function (step) {
                return h('li', { key: step.layer }, step.layer, ' · ', Object.keys(step).filter(function (k) { return k !== 'layer' }).map(function (k) { return String(step[k]) }).join(' / '))
              })),
              boundaries.length ? boundaries.map(function (pair) { return h('p', { key: pair.join() }, pair[0], ' / ', pair[1], ' · ', pair[2]) }) : null) : null,
            h('p', { className: 'la-rule-instructions' }, t(gTp.visibility === 'strict_per_library' ? 'rules.strict' : 'rules.shared'), naming ? ' · ' + naming + ' ' : ' ', t('rules.limits')),
            h('div', { className: 'la-rule-row' }, h('span', { className: 'la-rule-label' }, t('rules.instructions')), h('p', { className: 'la-rule-instructions' + (global.instructions ? '' : ' la-muted') }, global.instructions || t('rules.instructionsEmpty'))),
            h('div', { className: 'la-rule-row la-rule-row-split' },
              h('div', null, h('span', { className: 'la-rule-label' }, t('rules.required')), h('div', { className: 'la-rule-value' }, h(RequiredList, { required: global.required }))),
              h('div', null, h('span', { className: 'la-rule-label' }, t('rules.candidates')), h('div', { className: 'la-rule-value' }, t(gTp.allowCandidateTags ? 'rules.on' : 'rules.off'))),
              h('div', null, h('span', { className: 'la-rule-label' }, t('rules.dedup')), h('div', { className: 'la-rule-value' }, t(gDedup ? 'rules.on' : 'rules.off'))),
              h('div', null, h('span', { className: 'la-rule-label' }, t('visual.mode')), h('div',{className:'la-rule-value'},t('visual.'+(global.visualMode||'off')))),
              h('div', null, h('span', { className: 'la-rule-label' }, t('rules.createMode')), h('div', { className: 'la-rule-value' }, t('rules.mode.' + agentCreateMode(global))))))),
        h('div', { className: 'la-rule-grid' }, libs.map(function (lib) {
          var tone = LIBRARY_TONES[lib.id] || 'neutral'
          var builtin = BUILTIN_LIBRARIES.indexOf(lib.id) >= 0
          var libTp = ruleTagPolicy(lib)
          var req = effectiveRequired(lib, global)
          var dimensions = normalizeTags((global.dimensions || []).concat(lib.dimensions || []))
          var seeds = normalizeTags((global.seeds || []).concat(lib.seeds || []))
          var candidates = effectiveBool(libTp.allowCandidateTags, gTp.allowCandidateTags)
          var dedup = effectiveBool(ruleDedupEnabled(lib), gDedup)
          return h('article', { className: 'la-rule-card', key: lib.id },
            h('div', { className: 'la-rule-head' },
              h('div', { className: 'la-rule-title-wrap' },
                h('span', { className: 'la-lib-avatar la-tone-' + tone }, h(Icon, { name: LIBRARY_ICONS[lib.id] || 'folder', size: 18 })),
                h('div', { className: 'la-rule-heading' },
                  h('h3', { className: 'la-rule-title' }, libLabel(lib)),
                  h('p', { className: 'la-rule-id' }, h('code', { className: 'la-mono' }, lib.id), h(Badge, { tone: builtin ? 'neutral' : 'brand', small: true }, builtin ? t('rules.builtinBadge') : t('rules.customBadge'))))),
              h(Button, { size: 'sm', icon: 'edit', onClick: function () { props.onEdit(lib) } }, t('rules.edit'))),
            h('div', { className: 'la-rule-body' },
              h('p', { className: 'la-rule-instructions' + (lib.instructions ? '' : ' la-muted') }, lib.instructions || t('rules.instructionsEmpty')),
              h('div',{className:'la-rule-row'},h('span',{className:'la-rule-label'},t('visual.mode')),h('div',{className:'la-rule-value'},lib.visualMode?'':t('visual.inherit')+' · ',t('visual.'+(lib.visualMode||global.visualMode||'off')))),
              dimensions.length ? h('div', { className: 'la-rule-row' }, h('span', { className: 'la-rule-label' }, t('rules.dimensions')), h('p', { className: 'la-rule-instructions' }, joinList(dimensions))) : null,
              seeds.length ? h('div', { className: 'la-rule-row' }, h('span', { className: 'la-rule-label' }, t('rules.seeds')), h('p', { className: 'la-rule-instructions' }, joinList(seeds))) : null,
              h('div', { className: 'la-rule-row la-rule-row-split' },
                h('div', null, h('span', { className: 'la-rule-label' }, t('rules.effective'), ' · ', t('rules.required')), h('div', { className: 'la-rule-value' }, h(RequiredList, { required: req }))),
                h('div', null, h('span', { className: 'la-rule-label' }, t('rules.effective'), ' · ', t('rules.candidates')), h('div', { className: 'la-rule-value' }, t(candidates ? 'rules.on' : 'rules.off'))),
                h('div', null, h('span', { className: 'la-rule-label' }, t('rules.effective'), ' · ', t('rules.dedup')), h('div', { className: 'la-rule-value' }, t(dedup ? 'rules.on' : 'rules.off'))))))
        })))
    }

    function RuleEditor(props) {
      var isGlobal = props.kind === 'global'
      var base = isGlobal ? (props.catalog.global || {}) : (props.lib || {})
      var pendingCount = Array.isArray(props.catalog.pending) ? props.catalog.pending.length : 0
      var [form, setForm] = useState(function () {
        var tp = ruleTagPolicy(base)
        return {
          instructions: base.instructions || '',
          required: normalizeRequired(base.required),
          tagPolicy: { allowCandidateTags: tp.allowCandidateTags, visibility: tp.visibility },
          dedup: { enabled: ruleDedupEnabled(base) },
          agentCreateMode: agentCreateMode(base),
          visualMode: base.visualMode || (isGlobal?'off':'inherit'),
          dimensions: (base.dimensions || []).join(', '),
          seeds: (base.seeds || []).join(', ')
        }
      })
      var [error, setError] = useState(null)
      var [busy, setBusy] = useState(false)
      var aliveRef = useRef(true)
      useEffect(function () { aliveRef.current = true; return function () { aliveRef.current = false } }, [])
      var formId = 'la-rule-form'
      function set(key, val) { setForm(function (prev) { var next = Object.assign({}, prev); next[key] = val; return next }) }
      function setPolicy(key, val) {
        setForm(function (prev) {
          var tp = Object.assign({}, prev.tagPolicy)
          tp[key] = val
          var next = Object.assign({}, prev)
          next.tagPolicy = tp
          return next
        })
      }
      function setDedup(enabled) {
        setForm(function (prev) { var next = Object.assign({}, prev); next.dedup = { enabled: enabled }; return next })
      }
      function toggleRequired(field, checked) {
        setForm(function (prev) {
          var next = normalizeRequired(prev.required).filter(function (f) { return f !== field })
          if (checked) next.push(field)
          var updated = Object.assign({}, prev)
          updated.required = normalizeRequired(next)
          return updated
        })
      }
      async function submit() {
        if (busy) return
        setError(null)
        var rule = {
          instructions: form.instructions,
          required: form.required,
          dimensions: form.dimensions,
          seeds: form.seeds,
          tagPolicy: form.tagPolicy,
          dedup: form.dedup,
          agentCreateMode: form.agentCreateMode,
          visualMode: form.visualMode
        }
        var payload
        if (isGlobal) payload = buildGlobalRulePayload(rule, props.catalog.configVersion)
        else payload = buildLibraryRulePayload(Object.assign({ id: trimStr(base.id) }, rule), props.catalog.configVersion)
        setBusy(true)
        try {
          await dispatch('configure', payload)
          if (!aliveRef.current) return
          setBusy(false)
          props.onSaved()
        } catch (err) {
          if (!aliveRef.current) return
          setBusy(false)
          setError(formatError(err))
        }
      }
      var recommendation = !isGlobal && base.id === 'insights' && props.catalog.recommendedInsights && form.instructions !== props.catalog.recommendedInsights ? props.catalog.recommendedInsights : ''
      var body = h('form', { id: formId, className: 'la-form', onSubmit: function (e) { e.preventDefault(); submit() }, noValidate: true },
        error ? h(Notice, { tone: 'error' }, error) : null,
        pendingCount ? h(Notice, { tone: 'warn' }, t('library.invalidatesPending', { n: pendingCount })) : null,
        h(Field,{id:'la-visual-mode',label:t('visual.mode'),htmlFor:'la-visual-mode',hint:t('visual.hint')},
          h('select',{id:'la-visual-mode',className:'la-select',value:form.visualMode,onChange:function(e){set('visualMode',e.target.value)}},
            (isGlobal?[]:['inherit']).concat(['off','manual','smart']).map(function(k){return h('option',{key:k,value:k},t('visual.'+k))}))),
        isGlobal ? h('div', { className: 'la-form-section' },
          h(Field, { id: 'la-create-mode', label: t('rules.createMode'), htmlFor: 'la-create-mode', hint: t('rules.hint.' + form.agentCreateMode) },
            h('select', { id: 'la-create-mode', className: 'la-select', 'aria-describedby': 'la-create-mode-hint', value: form.agentCreateMode, onChange: function (e) { set('agentCreateMode', e.target.value) } },
              ['review', 'inbox', 'active'].map(function (mode) { return h('option', { key: mode, value: mode }, t('rules.mode.' + mode)) })))) : null,
        h('div', { className: 'la-form-section' },
          recommendation ? h('details', null,
            h('summary', null, t('rules.compare')),
            h('p', { className: 'la-rule-instructions' }, recommendation),
            h(Button, { size: 'sm', onClick: function () { set('instructions', recommendation) } }, t('rules.adopt'))) : null,
          h(Field, { id: 'la-r-instructions', label: t('rules.instructions'), htmlFor: 'la-r-instructions', hint: t('rules.instructionsHint') },
            h('textarea', { id: 'la-r-instructions', className: 'la-textarea', rows: isGlobal ? 3 : 5, value: form.instructions, placeholder: t('rules.instructionsPlaceholder'), onChange: function (e) { set('instructions', e.target.value) } }))),
        h('div', { className: 'la-form-section' },
          h('h3', { className: 'la-form-title' }, t('rules.required')),
          h('p', { className: 'la-form-help' }, t('rules.requiredHint')),
          h('div', { className: 'la-check-grid' }, REQUIRED_FIELDS.map(function (f) {
            var on = form.required.indexOf(f) >= 0
            return h('label', { key: f, className: 'la-check la-check-card' + (on ? ' la-check-on' : '') },
              h('input', { type: 'checkbox', className: 'la-checkbox', checked: on, onChange: function (e) { toggleRequired(f, e.target.checked) } }),
              h('span', null, t('field.' + f)))
          }))),
        h('div', { className: 'la-form-section' },
          h('h3', { className: 'la-form-title' }, t('rules.title')),
          h('div', { className: 'la-form-grid' },
            h(Field, { id: 'la-r-dimensions', label: t('rules.dimensions'), htmlFor: 'la-r-dimensions' },
              h('input', { id: 'la-r-dimensions', className: 'la-input', type: 'text', value: form.dimensions, onChange: function (e) { set('dimensions', e.target.value) }, autoComplete: 'off' })),
            h(Field, { id: 'la-r-seeds', label: t('rules.seeds'), htmlFor: 'la-r-seeds' },
              h('input', { id: 'la-r-seeds', className: 'la-input', type: 'text', value: form.seeds, onChange: function (e) { set('seeds', e.target.value) }, autoComplete: 'off' })),
            isGlobal ? h(Field, { id: 'la-r-visibility', label: t('rules.vocab'), htmlFor: 'la-r-visibility' },
              h('select', { id: 'la-r-visibility', className: 'la-select', value: form.tagPolicy.visibility, onChange: function (e) { setPolicy('visibility', e.target.value) } },
                h('option', { value: 'shared_vocabulary_isolated_stats' }, t('rules.shared')),
                h('option', { value: 'strict_per_library' }, t('rules.strict')))) : null,
            isGlobal ? h(Switch, { id: 'la-candidates', label: t('rules.candidates'), checked: !!form.tagPolicy.allowCandidateTags, onChange: function (v) { setPolicy('allowCandidateTags', v) } }) : h(Field, { id: 'la-candidates', label: t('rules.candidates'), htmlFor: 'la-candidates' },
              h('select', { id: 'la-candidates', className: 'la-select', value: triValue(form.tagPolicy.allowCandidateTags), onChange: function (e) { setPolicy('allowCandidateTags', parseTriValue(e.target.value)) } },
                h('option', { value: 'inherit' }, t('rules.inherit')),
                h('option', { value: 'on' }, t('rules.on')),
                h('option', { value: 'off' }, t('rules.off')))),
            isGlobal ? h(Switch, { id: 'la-dedup', label: t('rules.dedup'), checked: !!form.dedup.enabled, onChange: setDedup }) : h(Field, { id: 'la-dedup', label: t('rules.dedup'), htmlFor: 'la-dedup' },
              h('select', { id: 'la-dedup', className: 'la-select', value: triValue(form.dedup.enabled), onChange: function (e) { setDedup(parseTriValue(e.target.value)) } },
                h('option', { value: 'inherit' }, t('rules.inherit')),
                h('option', { value: 'on' }, t('rules.on')),
                h('option', { value: 'off' }, t('rules.off')))))),
        h('p', { className: 'la-form-note' }, h(Icon, { name: 'info', size: 14 }), h('span', null, isGlobal ? t('rules.saveHint') : t('rules.editDesc'))))
      var title = t(isGlobal ? 'rules.editGlobalTitle' : 'rules.editLibraryTitle')
      var subtitle = isGlobal ? t('rules.globalDesc') : (libLabel(base) + ' · ' + t('rules.editDesc'))
      return h(Modal, { title: title, subtitle: subtitle, size: 'md', onClose: busy ? undefined : props.onClose, busy: busy, alert: error || null, footer: h(React.Fragment, null,
        h(Button, { variant: 'ghost', disabled: busy, onClick: props.onClose }, t('proposal.later')),
        h('span', { className: 'la-flex-spacer' }),
        h(Button, { variant: 'primary', icon: 'check', type: 'submit', form: formId, busy: busy, disabled: busy }, busy ? t('rules.saveWorking') : t('rules.save'))) }, body)
    }

    function App(props) {
      React.useSyncExternalStore(localeStore.subscribe, localeStore.getSnapshot)
      var [boot, setBoot] = useState({ status: 'loading', error: null })
      var [catalog, setCatalog] = useState(null)
      var [tab, setTab] = useState('assets')
      var [refreshKey, setRefreshKey] = useState(0)
      var [proposal, setProposal] = useState(null)
      var [createState, setCreateState] = useState(null)
      var [intakeOpen, setIntakeOpen] = useState(false)
      var [libraryState, setLibraryState] = useState(null)
      var [ruleState, setRuleState] = useState(null)
      var [focusLibrary, setFocusLibrary] = useState('')
      var [detailId, setDetailId] = useState(null)
      var [toast, setToast] = useState(null)
      var [refreshing, setRefreshing] = useState(false)
      var [setupPath, setSetupPath] = useState('')
      var [setupBusy, setSetupBusy] = useState(false)
      var [setupError, setSetupError] = useState(null)
      var [setupDone, setSetupDone] = useState(false)
      var seqRef = useRef(0)
      var aliveRef = useRef(true)
      var toastTimer = useRef(null)
      var catalogRef = useRef(null)
      catalogRef.current = catalog

      function pushToast(tone, message) {
        setToast({ tone: tone, message: message })
        if (toastTimer.current) clearTimeout(toastTimer.current)
        toastTimer.current = setTimeout(function () {
          if (aliveRef.current) setToast(null)
        }, tone === 'error' ? 8000 : 5000)
      }

      async function load(initial, silent) {
        var seq = ++seqRef.current
        if (initial) setBoot({ status: 'loading', error: null })
        else if (!silent) setRefreshing(true)
        try {
          var res = await dispatch('catalog', {})
          if (!aliveRef.current || seq !== seqRef.current) return
          setCatalog(res)
          setBoot(res && res.configured ? { status: 'ready', error: null } : { status: 'setup', error: null })
        } catch (err) {
          if (!aliveRef.current || seq !== seqRef.current) return
          if (silent) return
          if (initial || !catalogRef.current) setBoot({ status: 'error', error: formatError(err) })
          else pushToast('error', t('toast.catalogError', { message: formatError(err) }))
        } finally {
          if (aliveRef.current && seq === seqRef.current && !silent) setRefreshing(false)
        }
      }
      async function reload() {
        await load(false, false)
        if (aliveRef.current) setRefreshKey(function (k) { return k + 1 })
      }
      useEffect(function () {
        aliveRef.current = true
        load(true, false)
        var onBus = function () { if (aliveRef.current) load(false, true) }
        refreshListeners.add(onBus)
        var onFocus = function () {
          if (aliveRef.current && (typeof document === 'undefined' || !document.hidden)) load(false, true)
        }
        var hasWin = typeof window !== 'undefined' && typeof window.addEventListener === 'function'
        var hasDoc = typeof document !== 'undefined' && typeof document.addEventListener === 'function'
        if (hasWin) window.addEventListener('focus', onFocus)
        if (hasDoc) document.addEventListener('visibilitychange', onFocus)
        var timer = typeof setInterval === 'function' ? setInterval(function () {
          if (aliveRef.current && (typeof document === 'undefined' || !document.hidden)) load(false, true)
        }, 15000) : null
        if (timer && typeof timer.unref === 'function') timer.unref()
        return function () {
          aliveRef.current = false
          seqRef.current++
          refreshListeners.delete(onBus)
          if (hasWin && typeof window.removeEventListener === 'function') window.removeEventListener('focus', onFocus)
          if (hasDoc && typeof document.removeEventListener === 'function') document.removeEventListener('visibilitychange', onFocus)
          if (timer && typeof clearInterval === 'function') clearInterval(timer)
          if (toastTimer.current) clearTimeout(toastTimer.current)
        }
      }, [])

      function openProposalFromDetail(res) { setDetailId(null); setProposal(res); notifyCatalogChanged() }
      function handleCommitted(res, p) {
        setProposal(null)
        var indexed = !!(res && res.indexed)
        pushToast(indexed ? 'success' : 'info', t(indexed ? 'proposal.committedIndexed' : 'proposal.committedPending', { name: proposalDisplayName(p) }))
        notifyCatalogChanged()
        reload()
      }
      function handleRejected() {
        setProposal(null)
        pushToast('info', t('proposal.rejected'))
        notifyCatalogChanged()
        reload()
      }
      async function handleLibrarySaved(kind, id, name) {
        setLibraryState(null)
        pushToast('success', t(kind === 'rename' ? 'library.savedRename' : 'library.savedAdd', { name: name }))
        notifyCatalogChanged()
        await reload()
        if (aliveRef.current && kind === 'add' && id) setFocusLibrary(id)
      }
      async function handleRuleSaved() {
        setRuleState(null)
        pushToast('success', t('rules.saved'))
        notifyCatalogChanged()
        await reload()
      }
      async function submitSetup(e) {
        if (e && e.preventDefault) e.preventDefault()
        if (setupBusy || setupDone) return
        var rootPath = setupPath.trim()
        if (!rootPath) { setSetupError(t('setup.rootRequired')); return }
        setSetupBusy(true)
        setSetupError(null)
        try {
          // The host validates the directory and persists it as the plugin's root.
          // On success the plugin reloads, so the person reconnects with Retry.
          await dispatch('setup', { root: rootPath })
          if (!aliveRef.current) return
          setSetupDone(true)
        } catch (err) {
          if (!aliveRef.current) return
          setSetupError(formatError(err))
        } finally {
          if (aliveRef.current) setSetupBusy(false)
        }
      }

      if (boot.status === 'loading') {
        return h('div', { className: 'la-root' },
          h('div', { className: 'la-state-card la-loading-card', role: 'status', 'aria-live': 'polite' },
            h('div', { className: 'la-loading-mark' }, h(Spinner)),
            h('h2', { className: 'la-state-title' }, t('load.title')),
            h('p', { className: 'la-state-desc' }, t('load.desc'))))
      }
      if (boot.status === 'error') {
        return h('div', { className: 'la-root' },
          h('div', { className: 'la-state-card' },
            h('div', { className: 'la-state-icon la-state-icon-error' }, h(Icon, { name: 'alertTriangle', size: 26 })),
            h('h2', { className: 'la-state-title' }, t('error.title')),
            h('p', { className: 'la-state-desc' }, t('error.desc', { message: boot.error })),
            h('div', { className: 'la-state-actions' }, h(Button, { variant: 'primary', icon: 'refresh', onClick: function () { load(true) } }, t('error.retry')))))
      }
      if (boot.status === 'setup' || !catalog || !catalog.configured) {
        return h('div', { className: 'la-root' },
          h('div', { className: 'la-state-card la-setup-card' },
            h('div', { className: 'la-state-icon la-state-icon-brand' }, h(Icon, { name: 'box', size: 28 })),
            h('h2', { className: 'la-state-title' }, t('setup.title')),
            h('p', { className: 'la-state-desc' }, t('setup.desc')),
            h('ol', { className: 'la-setup-steps' },
              [1, 2, 3].map(function (n) { return h('li', { key: n }, h('span', { className: 'la-step-num' }, n), h('span', null, t('setup.step' + n))) })),
            h('form', { className: 'la-setup-form', onSubmit: submitSetup, noValidate: true },
              h('label', { className: 'la-setup-label', htmlFor: 'la-setup-root' }, t('setup.rootLabel')),
              h('input', { id: 'la-setup-root', className: 'la-input la-mono la-setup-input', type: 'text', value: setupPath, placeholder: t('setup.rootPlaceholder'), onChange: function (e) { setSetupPath(e.target.value); if (setupError) setSetupError(null) }, autoComplete: 'off', spellCheck: 'false', disabled: setupBusy || setupDone, 'aria-invalid': setupError ? 'true' : undefined, 'aria-describedby': 'la-setup-root-hint' }),
              h('p', { id: 'la-setup-root-hint', className: 'la-setup-hint' }, t('setup.rootHint')),
              setupError ? h('div', { className: 'la-setup-feedback' }, h(Notice, { tone: 'error' }, setupError)) : null,
              setupDone ? h('div', { className: 'la-setup-feedback', role: 'status' }, h(Notice, { tone: 'success' }, t('setup.success'))) : null,
              h('div', { className: 'la-state-actions' },
                h(Button, { variant: 'primary', icon: 'checkCircle', type: 'submit', busy: setupBusy, disabled: setupBusy || setupDone }, setupBusy ? t('setup.submitting') : (setupDone ? t('setup.submitted') : t('setup.submit'))),
                h(Button, { variant: 'secondary', icon: 'refresh', busy: refreshing, onClick: function () { load(true) } }, refreshing ? t('setup.waiting') : t('setup.retry')))),
            h('p', { className: 'la-setup-note' }, h(Icon, { name: 'shield', size: 15 }), h('span', null, t('setup.note'))),
            h('p', { className: 'la-setup-note la-setup-agent-note' }, h(Icon, { name: 'info', size: 15 }), h('span', null, t('setup.agentNote')))))
      }

      var libs = catalogLibraries(catalog)
      var pending = Array.isArray(catalog.pending) ? catalog.pending : []
      var issues = Array.isArray(catalog.issues) ? catalog.issues : []
      var tabDefs = [
        { id: 'assets', icon: 'folder', label: t('tab.assets') },
        { id: 'proposals', icon: 'inbox', label: t('tab.proposals'), count: pending.length, tone: pending.length ? 'amber' : null },
        { id: 'rules', icon: 'shield', label: t('tab.rules') },
        { id: 'tags', icon: 'tag', label:t('tab.tags') },
        { id: 'health', icon: 'activity', label: t('tab.health'), count: issues.length, tone: issues.length ? 'error' : null }
      ]
      var panel = null
      if (tab === 'assets') {
        panel = h(AssetsTab, {
          catalog: catalog, refreshKey: refreshKey, focusLibrary: focusLibrary, onLibraryChange: setFocusLibrary,
          onOpen: function (id) { setDetailId(id) },
          onCollect: function () { setIntakeOpen(true) },
          onAddLibrary: function () { setLibraryState({ kind: 'add' }) },
          onRenameLibrary: function (lib) { setLibraryState({ kind: 'rename', lib: lib }) },
        })
      } else if (tab === 'proposals') {
        panel = h(ProposalsTab, { catalog: catalog, refreshBusy: refreshing, onRefresh: reload, onOpen: function (p) { setProposal(p) } })
      } else if (tab === 'rules') {
        panel = h(RulesTab, {
          catalog: catalog,
          onAdd: function () { setLibraryState({ kind: 'add' }) },
          onEdit: function (lib) { setRuleState(lib ? { kind: 'library', lib: lib } : { kind: 'global' }) }
        })
      } else if (tab === 'tags') {
        panel = h(VocabularyTab,{catalog:catalog,refreshKey:refreshKey,onRefresh:reload,onToast:pushToast})
      } else {
        panel = h(HealthTab, { catalog: catalog, onRefresh: reload, onToast: pushToast })
      }

      return h('div', { className: 'la-root' + (props && props.className ? ' ' + props.className : '') },
        h('header', { className: 'la-hero' },
          h('div', { className: 'la-hero-text' },
            h('div', { className: 'la-brand' },
              h('span', { className: 'la-brand-mark' }, h(Icon, { name: 'sparkles', size: 20 })),
              h('h1', { className: 'la-title' }, t('app.title'))),
            h('p', { className: 'la-subtitle' }, t('app.subtitle'))),
          h('div', { className: 'la-hero-actions' },
            h(Button, { variant: 'secondary', icon: 'refresh', busy: refreshing, onClick: function () { reload() }, title: t('header.refreshTitle') }, t('app.refresh')),
            h(Button, { variant: 'primary', icon: 'plus', onClick: function () { setIntakeOpen(true) } }, t('header.collect')))),
        h('div', { className: 'la-stats' },
          h('div', { className: 'la-stat' },
            h('span', { className: 'la-stat-icon la-tone-violet' }, h(Icon, { name: 'folder', size: 19 })),
            h('span', { className: 'la-stat-text' }, h('span', { className: 'la-stat-value' }, String(libs.length)), h('span', { className: 'la-stat-label' }, t('stat.librariesLabel')))),
          h('button', { type: 'button', className: 'la-stat la-stat-click', onClick: function () { setTab('proposals') } },
            h('span', { className: 'la-stat-icon ' + (pending.length ? 'la-tone-amber' : 'la-tone-green') }, h(Icon, { name: pending.length ? 'clock' : 'checkCircle', size: 19 })),
            h('span', { className: 'la-stat-text' }, h('span', { className: 'la-stat-value' }, String(pending.length)), h('span', { className: 'la-stat-label' }, t('stat.pendingLabel'))),
            h(Icon, { name: 'chevronRight', size: 16 })),
          h('button', { type: 'button', className: 'la-stat la-stat-click', onClick: function () { setTab('health') } },
            h('span', { className: 'la-stat-icon ' + (issues.length ? 'la-tone-rose' : 'la-tone-green') }, h(Icon, { name: issues.length ? 'alertTriangle' : 'checkCircle', size: 19 })),
            h('span', { className: 'la-stat-text' }, h('span', { className: 'la-stat-value' }, issues.length ? String(issues.length) : t('stat.healthy')), h('span', { className: 'la-stat-label' }, issues.length ? t('stat.issuesLabel') : t('stat.healthyLabel'))),
            h(Icon, { name: 'chevronRight', size: 16 }))),
        // On macOS Electron exposes role=tab as AXTabButton; writing its AXValue can crash the host.
        // Native buttons use press, and aria-current identifies the one mounted view.
        h('nav', { className: 'la-tabs', 'aria-label': t('tabs.label') }, tabDefs.map(function (d) {
          var active = tab === d.id
          return h('button', {
            key: d.id, type: 'button', id: 'la-tab-' + d.id,
            'aria-current': active ? 'true' : undefined,
            'aria-controls': active ? 'la-panel-' + d.id : undefined,
            className: 'la-tab' + (active ? ' la-tab-active' : ''), onClick: function () { setTab(d.id) }
          },
            h(Icon, { name: d.icon, size: 16 }), h('span', null, d.label),
            d.count ? h('span', { className: 'la-tab-count la-tab-count-' + (d.tone || 'neutral') }, String(d.count)) : null)
        })),
        h('div', { className: 'la-panel-shell' }, panel),
        detailId ? h(DetailModal, { assetId: detailId, catalog: catalog, onClose: function () { setDetailId(null) }, onEdit: function (row) { setDetailId(null); setCreateState({ mode: 'edit', row: row }) }, onProposal: openProposalFromDetail, onToast: pushToast }) : null,
        proposal ? h(ProposalDialog, { key: proposal.token, catalog:catalog, proposal: proposal, onClose: function () { setProposal(null); reload() }, onCommitted: handleCommitted, onRejected: handleRejected }) : null,
        createState ? h(CreateModal, { key: createState.mode + (createState.row ? ':' + createState.row.meta.id : ''), mode: createState.mode, row: createState.row, defaultLibrary: createState.library, catalog: catalog, onClose: function () { setCreateState(null) }, onProposal: function (res) { setCreateState(null); setProposal(res) } }) : null,
        intakeOpen ? h(IntakeModal, {
          key: 'intake',
          catalog: catalog,
          defaultLibrary: focusLibrary,
          onClose: function () { setIntakeOpen(false); reload() },
          onManual: function () { setIntakeOpen(false); setCreateState({ mode: 'create', library: focusLibrary }) },
          onToast: pushToast,
          onDone: function () { reload() },
          onChanged: function () { notifyCatalogChanged(); reload() }
        }) : null,
        libraryState ? h(LibraryEditor, { key: libraryState.kind + ':' + (libraryState.lib ? libraryState.lib.id : ''), kind: libraryState.kind, lib: libraryState.lib, catalog: catalog, onClose: function () { setLibraryState(null) }, onSaved: handleLibrarySaved }) : null,
        ruleState ? h(RuleEditor, { key: ruleState.kind + ':' + (ruleState.lib ? ruleState.lib.id : 'global'), kind: ruleState.kind, lib: ruleState.lib, catalog: catalog, onClose: function () { setRuleState(null) }, onSaved: handleRuleSaved }) : null,
        h(ToastRegion, { toast: toast, onDismiss: function () { setToast(null) } }))
    }

    var dockState = { catalog: null, dialogToken: null, hostId: null }
    var dockSubs = new Set()
    var dockSeq = 0
    var dockTimer = null
    var dockBusFn = null
    var dockFocusFn = null
    var dockMountedIds = []
    var dockInstanceSeq = 0
    var dockDisposed = false
    var reqCacheKey = null
    var reqCacheItems = []

    function emitDock() {
      dockSubs.forEach(function (fn) { try { fn() } catch (_) {} })
    }
    function setDockState(patch) {
      dockState = Object.assign({}, dockState, patch)
      emitDock()
    }
    async function dockRefresh() {
      if (dockDisposed) return
      var seq = ++dockSeq
      try {
        var res = await dispatch('catalog', {})
        if (dockDisposed || seq !== dockSeq) return
        if (dockState.catalog !== null) {
          try {
            if (JSON.stringify(dockState.catalog) === JSON.stringify(res)) return
          } catch (_) {}
        }
        setDockState({ catalog: res })
      } catch (_) { /* silent background poll */ }
    }
    async function dockCommit(token, review) {
      var input = review && Object.keys(review).length ? { token: token, review: review } : { token: token }
      var res = await dispatch('commit', input)
      notifyCatalogChanged()
      await dockRefresh()
      return res
    }
    async function dockReject(token) {
      var res = await dispatch('reject', { token: token })
      notifyCatalogChanged()
      await dockRefresh()
      return res
    }
    function dockOpenDetails(token) {
      var clean = trimStr(token)
      if (!clean || dockState.hostId === null) return false
      setDockState({ dialogToken: clean })
      if (!dockState.catalog) dockRefresh()
      return true
    }
    function dockCloseDetails() {
      if (!dockState.dialogToken) return
      setDockState({ dialogToken: null })
    }
    function stopDockWatch() {
      var hasWin = typeof window !== 'undefined' && typeof window.removeEventListener === 'function'
      var hasDoc = typeof document !== 'undefined' && typeof document.removeEventListener === 'function'
      if (dockBusFn) { refreshListeners.delete(dockBusFn); dockBusFn = null }
      if (dockFocusFn) {
        if (hasWin) window.removeEventListener('focus', dockFocusFn)
        if (hasDoc) document.removeEventListener('visibilitychange', dockFocusFn)
        dockFocusFn = null
      }
      if (dockTimer && typeof clearInterval === 'function') { clearInterval(dockTimer); dockTimer = null }
    }
    function startDockWatch() {
      if (dockBusFn || dockDisposed) return
      dockBusFn = function () { if (!dockDisposed) dockRefresh() }
      refreshListeners.add(dockBusFn)
      dockFocusFn = function () {
        if (!dockDisposed && (typeof document === 'undefined' || !document.hidden)) dockRefresh()
      }
      var hasWin = typeof window !== 'undefined' && typeof window.addEventListener === 'function'
      var hasDoc = typeof document !== 'undefined' && typeof document.addEventListener === 'function'
      if (hasWin) window.addEventListener('focus', dockFocusFn)
      if (hasDoc) document.addEventListener('visibilitychange', dockFocusFn)
      dockTimer = typeof setInterval === 'function' ? setInterval(function () {
        if (!dockDisposed && (typeof document === 'undefined' || !document.hidden)) dockRefresh()
      }, 10000) : null
      if (dockTimer && typeof dockTimer.unref === 'function') dockTimer.unref()
      dockRefresh()
    }
    function subscribeDock(fn) {
      dockSubs.add(fn)
      if (dockSubs.size === 1) startDockWatch()
      return function () {
        dockSubs.delete(fn)
        if (dockSubs.size === 0) stopDockWatch()
      }
    }
    function getDockSnapshot() { return dockState }
    function claimDialogHost(id) {
      if (dockMountedIds.indexOf(id) < 0) dockMountedIds.push(id)
      if (dockState.hostId === null) setDockState({ hostId: id })
    }
    function releaseDialogHost(id) {
      var idx = dockMountedIds.indexOf(id)
      if (idx >= 0) dockMountedIds.splice(idx, 1)
      if (dockState.hostId === id) {
        setDockState({ hostId: dockMountedIds.length ? dockMountedIds[0] : null })
      }
    }
    function buildGenericRequestItems() {
      var cat = dockState.catalog
      var loc = localeStore.getSnapshot()
      var locTag = loc && loc.locale ? String(loc.locale) : ''
      if (reqCacheKey && reqCacheKey.catalog === cat && reqCacheKey.locale === locTag) {
        return reqCacheItems
      }
      reqCacheKey = { catalog: cat, locale: locTag }
      var pending = cat && cat.configured && Array.isArray(cat.pending) ? cat.pending : []
      if (!pending.length) {
        reqCacheItems = []
        return reqCacheItems
      }
      reqCacheItems = pending.map(function (p) {
        if (!p || !p.token) return null
        var libId = (p.after && p.after.library) || (p.before && p.before.library) || ''
        var lib = libId ? libraryName(cat, libId) : ''
        var tags = p.after && Array.isArray(p.after.tags) ? p.after.tags : []
        var lifecycle = p.after && trimStr(p.after.lifecycle)
        var summary = p.after && trimStr(p.after.summary)
        var warnings = Array.isArray(p.warnings) ? p.warnings.filter(Boolean) : []
        var expired = isProposalExpired(p)
        var rows = [{ label: t('proposal.op'), value: t('op.' + p.op) }]
        if(p.diagramIncluded)rows.push({label:t('field.visuals'),value:t('visual.steps')})
        if (tags.length) rows.push({ label: t('field.tags'), value: tags.slice(0, 6).join(' · ') })
        if (lifecycle) rows.push({ label: t('field.lifecycle'), value: lifecycle })
        var extraRows = summary ? [{ label: t('field.summary'), value: summary }] : []
        var noteParts = []
        if (expired) noteParts.push(t('proposal.expiredHint'))
        if (warnings.length) noteParts.push(warnings[0])
        return {
          id: p.token,
          sessionId: trimStr(p.sessionId),
          parentSessionId: trimStr(p.parentSessionId),
          expired: expired,
          title: t('app.title') + ' · ' + t('op.' + p.op),
          detail: proposalDisplayName(p),
          badge: lib,
          rows: rows,
          extraRows: extraRows,
          note: noteParts.join(' '),
          formatWaitLabel: function (n) { return t('dock.title', { n: n }) },
          actions: [
            { key: 'reject', label: t('dock.reject'), variant: 'secondary', onAction: function () { return dockReject(p.token) } },
            { key: 'details', label: t('dock.detail'), variant: 'secondary', readOnlySafe: true, isDetails: true, onAction: function () { return dockOpenDetails(p.token) } },
            { key: 'confirm', label: t('dock.confirm'), variant: 'primary', disabled: expired, onAction: function () { return dockCommit(p.token) } }
          ]
        }
      }).filter(Boolean)
      return reqCacheItems
    }

    function ProposalDock(props) {
      React.useSyncExternalStore(localeStore.subscribe, localeStore.getSnapshot)
      var snap = React.useSyncExternalStore(subscribeDock, getDockSnapshot)
      var [busy, setBusy] = useState(null)
      var [note, setNote] = useState(null)
      var [, setSurfaceTick] = useState(0)
      var aliveRef = useRef(true)
      var idRef = useRef(0)
      if (!idRef.current) idRef.current = ++dockInstanceSeq
      var pProps = props || {}
      var activeSessionId = trimStr(pProps.sessionId)
      var isBlank = typeof pProps.useSession === 'function'
        ? Boolean(pProps.useSession(function (s) { return Boolean(s && s.blank) }))
        : false
      var parentSessionId = typeof pProps.useSession === 'function'
        ? trimStr(pProps.useSession(function (s) { return s && s.subagent && s.subagent.address && s.subagent.address.parentSessionId }))
        : ''

      useEffect(function () {
        setNote(null)
      }, [activeSessionId, isBlank])

      useEffect(function () {
        aliveRef.current = true
        var myId = idRef.current
        claimDialogHost(myId)
        // Pin ref-counted polling even in test renderers whose useSyncExternalStore omits subscribe.
        var offDock = subscribeDock(function () {})
        var onSurface = function () { if (aliveRef.current) setSurfaceTick(function (v) { return v + 1 }) }
        var hasWin = typeof window !== 'undefined' && typeof window.addEventListener === 'function'
        if (hasWin) window.addEventListener('dsh-bot:surface', onSurface)
        return function () {
          aliveRef.current = false
          offDock()
          releaseDialogHost(myId)
          if (hasWin && typeof window.removeEventListener === 'function') window.removeEventListener('dsh-bot:surface', onSurface)
        }
      }, [])

      var catalog = snap.catalog
      var allPending = catalog && catalog.configured && Array.isArray(catalog.pending) ? catalog.pending : []
      var matched = filterProposalsForSession(allPending, {
        sessionId: activeSessionId,
        parentSessionId: parentSessionId,
        isBlank: isBlank
      })
      var openProposal = snap.dialogToken && snap.hostId === idRef.current
        ? (allPending.find(function (item) { return item && item.token === snap.dialogToken }) || null)
        : null
      var suppressedByBot = typeof window !== 'undefined' && window.dshBot && typeof window.dshBot.ownsSessionRequests === 'function'
        ? window.dshBot.ownsSessionRequests(activeSessionId) === true
        : false
      var showDock = !suppressedByBot && Boolean(activeSessionId) && !isBlank && (matched.length > 0 || note !== null)
      if (!showDock && !openProposal) return null
      var p = !suppressedByBot ? (matched[0] || null) : null
      var lib = p && p.after && p.after.library ? libraryName(catalog, p.after.library) : (p && p.before && p.before.library ? libraryName(catalog, p.before.library) : '')
      var tags = p && p.after && Array.isArray(p.after.tags) ? p.after.tags : []

      async function act(kind) {
        if (!p || busy) return
        setBusy(kind); setNote(null)
        try {
          if (kind === 'commit') await dockCommit(p.token)
          else await dockReject(p.token)
          if (!aliveRef.current) return
          setNote({ tone: 'ok', text: t(kind === 'commit' ? 'dock.committed' : 'dock.rejected', { name: proposalDisplayName(p) }) })
        } catch (err) {
          if (!aliveRef.current) return
          setNote({ tone: 'err', text: t('dock.error', { message: formatError(err) }) })
        } finally {
          if (aliveRef.current) setBusy(null)
        }
      }

      return h(React.Fragment, null,
        p ? h('div', { className: 'la-dock', role: 'region', 'aria-label': t('dock.title', { n: matched.length }) },
          h('div', { className: 'la-dock-head' },
            h(Badge, { tone: 'amber', small: true }, t('dock.title', { n: matched.length })),
            matched.length > 1 ? h('span', { className: 'la-dock-more' }, t('dock.more', { n: matched.length - 1 })) : null,
            h('span', { className: 'la-flex-spacer' }),
            h('button', { type: 'button', className: 'la-dock-link', onClick: dockRefresh, disabled: !!busy }, t('dock.refresh'))),
          h('div', { className: 'la-dock-body' },
            h(Badge, { tone: OP_TONES[p.op] || 'neutral', small: true }, t('op.' + p.op)),
            p.diagramIncluded ? h(Badge,{tone:'brand',small:true},t('visual.steps')) : null,
            lib ? h('span', { className: 'la-dock-lib' }, lib) : null,
            h('span', { className: 'la-dock-name' }, proposalDisplayName(p)),
            tags.length ? h('span', { className: 'la-dock-tags' }, tags.slice(0, 4).join(' · ')) : null),
          h('div', { className: 'la-dock-actions' },
            h(Button, { size: 'sm', variant: 'primary', icon: 'check', busy: busy === 'commit', disabled: !!busy || isProposalExpired(p), onClick: function () { act('commit') } }, t('dock.confirm')),
            h(Button, { size: 'sm', variant: 'secondary', disabled: !!busy, onClick: function () { dockOpenDetails(p.token) } }, t('dock.detail')),
            h(Button, { size: 'sm', variant: 'ghost-danger', disabled: !!busy, onClick: function () { act('reject') } }, t('dock.reject'))),
          note ? h('p', { className: 'la-dock-note ' + (note.tone === 'err' ? 'la-dock-note-err' : 'la-dock-note-ok'), role: 'status' }, note.text) : null)
          : (!suppressedByBot && note ? h('div', { className: 'la-dock la-dock-compact', role: 'status' }, h('span', { className: note.tone === 'err' ? 'la-dock-note-err' : 'la-dock-note-ok' }, note.text)) : null),
        openProposal ? h(ProposalDialog, {
          key: openProposal.token,
          catalog: catalog,
          proposal: openProposal,
          onClose: function () { dockCloseDetails(); dockRefresh() },
          onCommitted: function (_res, prop) {
            dockCloseDetails()
            notifyCatalogChanged()
            dockRefresh()
            if (aliveRef.current && !suppressedByBot) setNote({ tone: 'ok', text: t('dock.committed', { name: proposalDisplayName(prop) }) })
          },
          onRejected: function (prop) {
            dockCloseDetails()
            notifyCatalogChanged()
            dockRefresh()
            if (aliveRef.current && !suppressedByBot) setNote({ tone: 'ok', text: t('dock.rejected', { name: proposalDisplayName(prop) }) })
          }
        }) : null)
    }

    /* ---------------- plugin registration ---------------- */
    function insertStyles() {
      if (typeof document === 'undefined' || !document.head) return function () {}
      var existing = document.getElementById(STYLE_ID)
      if (existing) return function () {}
      var el = document.createElement('style')
      el.id = STYLE_ID
      el.textContent = STYLES
      document.head.appendChild(el)
      return function () { if (el.parentNode) el.parentNode.removeChild(el) }
    }
    ctx.effect(function () {
      return ctx.locale.register(LOCALE_NS, { zh: MESSAGES.zh, en: MESSAGES.en })
    }, 'dsh-local-assets: locale')
    ctx.effect(insertStyles, 'dsh-local-assets: styles')
    ctx.slots.inject('main', function () {
      return ctx.slots.register({ name: 'main', key: NS }, function AssetPanel() {
        return h('div', { className: 'la-panel' }, h(App))
      })
    })
    ctx.slots.inject('sidebar.panellist', function () {
      return ctx.slots.register({
        name: 'sidebar.panellist',
        id: NS,
        order: 32,
        label: function () { return ctx.locale.bind(LOCALE_NS)('app.title') }
      }, function AssetIcon(props) {
        return h(Icon, { name: 'box', size: props.size })
      })
    })
    ctx.effect(function () {
      var activeHub = null
      var unregister = null
      var offLocale = null
      var source = {
        id: NS,
        getItems: buildGenericRequestItems,
        subscribe: function (listener) {
          var offDock = subscribeDock(listener)
          var offLoc = localeStore.subscribe(listener)
          return function () { offDock(); offLoc() }
        }
      }
      function attach(hub) {
        if (dockDisposed || !hub || typeof hub.registerRequestSource !== 'function') return
        if (activeHub === hub) return
        if (typeof unregister === 'function') { try { unregister() } catch (_) {} unregister = null }
        activeHub = hub
        try {
          var res = hub.registerRequestSource(source)
          if (typeof res === 'function') unregister = res
        } catch (_) { activeHub = null }
      }
      function onSurface() {
        if (dockDisposed) return
        var hub = typeof window !== 'undefined' ? window.dshBot : null
        if (hub && typeof hub.registerRequestSource === 'function') attach(hub)
        else if (activeHub && hub !== activeHub) {
          if (typeof unregister === 'function') { try { unregister() } catch (_) {} unregister = null }
          activeHub = null
        }
      }
      if (typeof window !== 'undefined') {
        if (window.dshBot && typeof window.dshBot.registerRequestSource === 'function') {
          attach(window.dshBot)
        } else {
          window.dshBotQueue = window.dshBotQueue || []
          window.dshBotQueue.push(attach)
        }
        if (typeof window.addEventListener === 'function') window.addEventListener('dsh-bot:surface', onSurface)
      }
      offLocale = localeStore.subscribe(function () { reqCacheKey = null })
      return function () {
        dockDisposed = true
        dockSeq++
        stopDockWatch()
        if (offLocale) offLocale()
        if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
          window.removeEventListener('dsh-bot:surface', onSurface)
        }
        if (typeof unregister === 'function') { try { unregister() } catch (_) {} unregister = null }
        activeHub = null
      }
    }, 'dsh-local-assets: request-source')
    ctx.slots.inject('conversation.input.dock', function () {
      return ctx.slots.register({
        name: 'conversation.input.dock',
        id: NS + '-proposals-dock',
        order: 48
      }, function ProposalsDock(props) {
        return h(ProposalDock, props)
      })
    })
    return {}
  }
  var STYLE_ID = 'dsh-local-assets-style'
  var STYLES = `
.la-panel{box-sizing:border-box;width:100%;height:100%;min-height:0;min-width:0;overflow:auto;padding:24px clamp(12px,3vw,36px)}
/* Modal portals mount outside the panel, so they need their own token scope. */
.la-root,.la-overlay{
  /* Pair solid surfaces with their inverse, independent of brand hue. */
  --la-solid:var(--dsw-alias-label-primary);
  --la-on-solid:var(--dsw-alias-bg-base);
  --la-disabled-fill:color-mix(in srgb,var(--la-solid) 8%,var(--la-on-solid));
  --la-muted:var(--dsw-alias-label-secondary);
  --la-success-text:color-mix(in srgb,var(--dsw-alias-state-success-primary) 35%,var(--dsw-alias-label-primary));
  --la-warning-text:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 35%,var(--dsw-alias-label-primary));
  --la-error-text:color-mix(in srgb,var(--dsw-alias-state-error-primary) 45%,var(--dsw-alias-label-primary));
}
.la-root{--la-radius:14px;box-sizing:border-box;font-family:inherit;color:var(--dsw-alias-label-primary);font-size:14px;line-height:1.5;max-width:1040px;margin:0 auto;padding:6px 4px 56px;-webkit-font-smoothing:antialiased;text-align:left}
.la-root *,.la-root *::before,.la-root *::after{box-sizing:border-box}
.la-root button,.la-root input,.la-root select,.la-root textarea{font-family:inherit}
.la-root h1,.la-root h2,.la-root h3,.la-root p{margin:0}
.la-icon{flex:none;display:inline-block;vertical-align:middle}
.la-mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace}
.la-break{overflow-wrap:anywhere;word-break:break-word}
.la-muted{color:var(--la-muted)}
.la-small{font-size:12px}
.la-dim{color:var(--la-muted)}
.la-flex-spacer{flex:1 1 auto}
.la-value-empty{color:var(--la-muted);font-style:italic}
.la-value-text{white-space:pre-wrap;overflow-wrap:anywhere}
.la-value-mono{font-size:11.5px}

/* tone helpers */
.la-tone-violet{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 13%, transparent);color:var(--dsw-alias-brand-primary)}
.la-tone-blue{background:color-mix(in srgb,var(--dsw-alias-state-done-primary,var(--dsw-alias-brand-primary)) 13%, transparent);color:var(--dsw-alias-state-done-primary,var(--dsw-alias-brand-primary))}
.la-tone-green{background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 15%, transparent);color:var(--la-success-text)}
.la-tone-amber{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 16%, transparent);color:var(--la-warning-text)}
.la-tone-rose{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 13%, transparent);color:var(--la-error-text)}
.la-tone-neutral{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary)}

/* hero */
.la-hero{display:flex;align-items:center;justify-content:space-between;gap:18px;flex-wrap:wrap;padding:24px 26px;border-radius:18px;border:1px solid var(--dsw-alias-border-l1,var(--dsw-alias-border-l2));background:linear-gradient(135deg,color-mix(in srgb,var(--dsw-alias-brand-primary) 9%,var(--dsw-alias-bg-layer-1)) 0%,var(--dsw-alias-bg-layer-1) 56%)}
.la-hero-text{min-width:0;flex:1 1 260px}
.la-brand{display:flex;align-items:center;gap:11px}
.la-brand-mark{width:38px;height:38px;border-radius:11px;display:inline-grid;place-items:center;flex:none;background:var(--la-solid);color:var(--la-on-solid);box-shadow:0 4px 12px color-mix(in srgb,var(--la-solid) 28%, transparent)}
.la-title{font-size:24px;font-weight:680;letter-spacing:-0.02em;line-height:1.3;margin:0;color:var(--dsw-alias-label-primary)}
.la-subtitle{margin:8px 0 0;font-size:13.5px;line-height:1.6;color:var(--dsw-alias-label-secondary);max-width:560px}
.la-hero-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}

/* buttons */
.la-btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;border-radius:10px;border:1px solid transparent;font:inherit;font-weight:560;font-size:13.5px;line-height:1.2;padding:0 14px;height:36px;cursor:pointer;white-space:nowrap;transition:background-color .16s ease,border-color .16s ease,color .16s ease,box-shadow .16s ease,transform .16s ease;-webkit-tap-highlight-color:transparent}
.la-btn:focus-visible,.la-icon-btn:focus-visible,.la-tab:focus-visible,.la-chip:focus-visible,.la-filter-toggle:focus-visible,.la-asset-card:focus-visible,.la-proposal-card:focus-visible,.la-mode-card:focus-visible,.la-seg-btn:focus-visible,.la-switch:focus-visible,.la-link-btn:focus-visible,.la-search-clear:focus-visible,.la-tag-x:focus-visible,.la-toast-x:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.la-btn:disabled,.la-icon-btn:disabled{background:var(--la-disabled-fill);color:var(--la-muted);cursor:not-allowed}
.la-btn-label{display:inline-block}
.la-btn-primary{background:var(--la-solid);color:var(--la-on-solid)}
.la-btn-primary:hover:not(:disabled){background:color-mix(in srgb,var(--la-solid) 88%,var(--la-on-solid))}
.la-btn-primary:disabled,.la-btn-secondary:disabled{border-color:var(--dsw-alias-border-l2)}
.la-btn-secondary{background:var(--dsw-alias-bg-layer-1);border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary)}
.la-btn-secondary:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-2));border-color:var(--dsw-alias-border-l3,var(--dsw-alias-border-l2))}
.la-btn-ghost{background:transparent;color:var(--dsw-alias-label-secondary)}
.la-btn-ghost:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-2));color:var(--dsw-alias-label-primary)}
.la-btn-ghost-danger{background:transparent;color:var(--la-error-text)}
.la-btn-ghost-danger:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover-danger,color-mix(in srgb,var(--dsw-alias-state-error-primary) 12%, transparent))}
.la-btn-sm{height:30px;padding:0 10px;font-size:12.5px;border-radius:8px;gap:5px}
.la-icon-btn{display:inline-grid;place-items:center;width:32px;height:32px;border-radius:8px;border:none;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;padding:0;transition:background-color .16s ease,color .16s ease;flex:none}
.la-icon-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-2));color:var(--dsw-alias-label-primary)}
.la-icon-btn-sm{width:24px;height:24px;border-radius:6px}
.la-link-btn{display:inline-flex;align-items:center;gap:4px;border:none;background:transparent;color:var(--dsw-alias-brand-primary);font-size:12.5px;font-weight:550;cursor:pointer;padding:4px 6px;border-radius:6px}
.la-link-btn:hover{background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-2))}
.la-spinner{display:inline-block;width:18px;height:18px;border-radius:50%;border:2px solid color-mix(in srgb,currentColor 24%, transparent);border-top-color:currentColor;animation:la-spin .7s linear infinite;flex:none}
.la-spinner-sm{width:14px;height:14px;border-width:2px}

/* stats */
.la-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-top:14px}
.la-stat{display:flex;align-items:center;gap:11px;padding:13px 15px;border-radius:14px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1,var(--dsw-alias-border-l2));min-width:0;text-align:left;font:inherit;color:inherit}
.la-stat-click{cursor:pointer;transition:border-color .16s ease,box-shadow .16s ease,transform .16s ease}
.la-stat-click:hover{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 40%,var(--dsw-alias-border-l2));box-shadow:0 4px 14px color-mix(in srgb,var(--dsw-alias-label-primary) 7%, transparent);transform:translateY(-1px)}
.la-stat-click:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.la-stat-click>.la-icon:last-child{color:var(--la-muted);margin-left:auto}
.la-stat-icon{width:36px;height:36px;border-radius:10px;display:inline-grid;place-items:center;flex:none}
.la-stat-text{display:flex;flex-direction:column;gap:1px;min-width:0}
.la-stat-value{font-size:15px;font-weight:670;line-height:1.35;color:var(--dsw-alias-label-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.la-stat-label{font-size:12px;color:var(--la-muted);line-height:1.4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}

/* tabs */
.la-tabs{display:flex;align-items:center;gap:4px;margin-top:18px;padding:4px;width:fit-content;max-width:100%;overflow-x:auto;border-radius:12px;background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-layer-1));border:1px solid var(--dsw-alias-border-l1,transparent);scrollbar-width:none}
.la-tabs::-webkit-scrollbar{display:none}
.la-tab{display:inline-flex;align-items:center;gap:7px;border:none;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13.5px;font-weight:550;padding:7px 14px;border-radius:9px;cursor:pointer;white-space:nowrap;transition:background-color .16s ease,color .16s ease,box-shadow .16s ease}
.la-tab:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,var(--dsw-alias-label-primary) 5%, transparent))}
.la-tab-active,.la-tab-active:hover{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-weight:650;box-shadow:0 1px 3px color-mix(in srgb,var(--dsw-alias-label-primary) 10%, transparent),0 0 0 1px var(--dsw-alias-border-l1,var(--dsw-alias-border-l2))}
.la-tab-count{display:inline-grid;place-items:center;min-width:18px;height:18px;padding:0 5px;border-radius:999px;font-size:11px;font-weight:650;line-height:1;background:var(--dsw-alias-bg-layer-3,var(--dsw-alias-bg-layer-2));color:var(--dsw-alias-label-secondary)}
.la-tab-count-amber{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 18%, transparent);color:var(--la-warning-text)}
.la-tab-count-error{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 15%, transparent);color:var(--la-error-text)}

/* panel shell + toolbar */
.la-panel-shell{margin-top:14px;padding:18px 20px 22px;border-radius:16px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1,var(--dsw-alias-border-l2))}
.la-tab-panel:focus{outline:none}
.la-toolbar{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.la-search{position:relative;flex:1 1 240px;min-width:0}
.la-search-icon{position:absolute;left:12px;top:50%;transform:translateY(-50%);color:var(--la-muted);pointer-events:none;display:inline-flex}
.la-input,.la-select,.la-textarea{width:100%;border-radius:10px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:13.5px;line-height:1.5;padding:8px 11px;transition:border-color .16s ease,box-shadow .16s ease,background-color .16s ease}
.la-input{height:38px}
.la-select{height:38px;padding-top:0;padding-bottom:0;cursor:pointer}
.la-select option{background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary)}
.la-textarea{resize:vertical;min-height:76px;display:block}
.la-input::placeholder,.la-textarea::placeholder{color:var(--la-muted);opacity:1}
.la-input:hover:not(:disabled):not([readonly]),.la-select:hover:not(:disabled),.la-textarea:hover:not(:disabled){border-color:var(--dsw-alias-border-l3,var(--la-muted))}
.la-input:focus,.la-select:focus,.la-textarea:focus{outline:none;border-color:var(--dsw-alias-brand-primary);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-brand-primary) 18%, transparent)}
.la-input:disabled,.la-select:disabled,.la-textarea:disabled,.la-input[readonly]{opacity:1;-webkit-text-fill-color:currentColor;cursor:not-allowed;background:var(--la-disabled-fill);color:var(--dsw-alias-label-secondary)}
.la-search-input{padding-left:38px;padding-right:34px}
.la-search-input::-webkit-search-cancel-button{-webkit-appearance:none}
.la-search-clear{position:absolute;right:6px;top:50%;transform:translateY(-50%);width:26px;height:26px;border-radius:7px;border:none;background:transparent;color:var(--la-muted);display:inline-grid;place-items:center;cursor:pointer;padding:0}
.la-search-clear:hover{background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-2));color:var(--dsw-alias-label-primary)}
.la-filter-toggle{display:inline-flex;align-items:center;gap:6px;height:38px;padding:0 12px;border-radius:10px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;font-weight:520;cursor:pointer;white-space:nowrap;transition:border-color .16s ease,background-color .16s ease}
.la-filter-toggle:hover{background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-2))}
.la-filter-toggle-open{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 55%,var(--dsw-alias-border-l2));color:var(--dsw-alias-label-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 7%, transparent)}
.la-filter-toggle .la-icon:last-child{transition:transform .16s ease;color:var(--la-muted)}
.la-filter-toggle-open .la-icon:last-child{transform:rotate(180deg)}
.la-count-dot{display:inline-grid;place-items:center;min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:var(--la-solid);color:var(--la-on-solid);font-size:11px;font-weight:680;line-height:1}
.la-lib-bar{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:14px}
.la-lib-chips{display:flex;flex-wrap:wrap;gap:8px}
.la-lib-actions{display:flex;gap:6px;flex-wrap:wrap}
.la-chip{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font:inherit;font-size:12.5px;font-weight:520;cursor:pointer;white-space:nowrap;transition:border-color .16s ease,background-color .16s ease,color .16s ease}
.la-chip:hover{background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-2));color:var(--dsw-alias-label-primary)}
.la-chip-active,.la-chip-active:hover{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 12%, transparent);border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 58%, transparent);color:var(--dsw-alias-brand-primary);font-weight:620}
.la-filter-panel{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:13px 14px;margin-top:14px;padding:14px;border-radius:12px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 55%, transparent);border:1px solid var(--dsw-alias-border-l1,var(--dsw-alias-border-l2));animation:la-fade .16s ease-out}

/* fields */
.la-field{display:flex;flex-direction:column;gap:5px;min-width:0}
.la-field-label{display:flex;align-items:center;gap:4px;font-size:12.5px;font-weight:600;color:var(--dsw-alias-label-secondary);line-height:1.45}
.la-field-optional{font-size:11.5px;font-weight:450;color:var(--la-muted)}
.la-field-req{color:var(--la-error-text);font-weight:700}
.la-field-hint{font-size:12px;line-height:1.55;color:var(--la-muted);margin:0;overflow-wrap:anywhere}
.la-field-error{font-size:12px;line-height:1.5;color:var(--la-error-text);margin:0}

/* tags input */
.la-tag-input{display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-height:38px;padding:4px 8px;border-radius:10px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-base);transition:border-color .16s ease,box-shadow .16s ease}
.la-tag-input:focus-within{border-color:var(--dsw-alias-brand-primary);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-brand-primary) 18%, transparent)}
.la-tag-input.la-input-invalid{border-color:var(--dsw-alias-state-error-primary)}
.la-tag-input-field{flex:1 1 110px;min-width:90px;height:26px;border:none;background:transparent;color:var(--dsw-alias-label-primary);font-size:13.5px;outline:none;padding:0 2px}
.la-tag-input-field::placeholder{color:var(--la-muted);opacity:1}
.la-tag-list{display:contents}
.la-tag{display:inline-flex;align-items:center;gap:3px;max-width:100%;padding:2px 8px;border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 8%, transparent);color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.55;font-weight:520;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.la-tag-removable{padding-right:1px}
.la-tag-x{display:inline-grid;place-items:center;width:17px;height:17px;border:none;border-radius:999px;background:transparent;color:inherit;cursor:pointer;padding:0;opacity:.72}
.la-tag-x:hover{opacity:1;background:color-mix(in srgb,var(--dsw-alias-label-primary) 12%, transparent)}

/* list */
.la-list-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:14px}
.la-list-count{font-size:12.5px;color:var(--la-muted);line-height:1.5}
.la-asset-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:12px;margin-top:10px}
.la-asset-card{display:flex;flex-direction:column;gap:9px;width:100%;min-width:0;padding:15px 15px 12px;border-radius:13px;border:1px solid var(--dsw-alias-border-l1,var(--dsw-alias-border-l2));background:var(--dsw-alias-bg-base);color:inherit;font:inherit;text-align:left;cursor:pointer;transition:border-color .16s ease,box-shadow .16s ease,transform .16s ease;-webkit-tap-highlight-color:transparent}
.la-asset-card:hover{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 48%,var(--dsw-alias-border-l2));box-shadow:0 8px 22px color-mix(in srgb,var(--dsw-alias-label-primary) 8%, transparent);transform:translateY(-1px)}
.la-asset-card:active{transform:translateY(0)}
.la-asset-card-top{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}
.la-lib-avatar{width:32px;height:32px;border-radius:9px;display:inline-grid;place-items:center;flex:none}
.la-lib-avatar-sm{width:22px;height:22px;border-radius:7px}
.la-asset-card-lib{font-size:12.5px;font-weight:600;color:var(--dsw-alias-label-secondary);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.la-health-flag{display:inline-flex;align-items:center;gap:3px;font-size:11px;font-weight:600;color:var(--la-warning-text)}
.la-asset-card-name{font-size:15px;font-weight:660;line-height:1.45;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere;letter-spacing:-0.005em}
.la-asset-card-summary{font-size:13px;line-height:1.62;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-height:1.62em}
.la-asset-card-tags{display:flex;flex-wrap:wrap;align-items:center;gap:5px;min-height:22px}
.la-asset-card-tags-empty{min-height:20px}
.la-asset-card-tags-empty .la-muted{font-size:12px}
.la-tag-more{font-size:11px;color:var(--la-muted);font-weight:550}
.la-asset-card-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:auto;padding-top:10px;border-top:1px solid var(--dsw-alias-border-l1,var(--dsw-alias-border-l2))}
.la-asset-card-time{display:inline-flex;align-items:center;gap:4px;font-size:11.5px;color:var(--la-muted);min-width:0}
.la-asset-card-open{display:inline-flex;align-items:center;gap:1px;font-size:12.5px;font-weight:600;color:var(--dsw-alias-brand-primary);white-space:nowrap;flex:none}
.la-asset-card-skeleton{cursor:default;pointer-events:none;gap:10px}
.la-skeleton{display:block;height:12px;border-radius:7px;background:linear-gradient(90deg,var(--dsw-alias-bg-skeleton,var(--dsw-alias-bg-layer-2)) 25%,var(--dsw-alias-bg-layer-3,var(--dsw-alias-bg-layer-2)) 37%,var(--dsw-alias-bg-skeleton,var(--dsw-alias-bg-layer-2)) 63%);background-size:400% 100%;animation:la-shimmer 1.4s ease infinite}
.la-skel-row{display:flex;align-items:center;gap:8px}
.la-skel-avatar{width:32px;height:32px;border-radius:9px;flex:none}
.la-skel-line{height:11px}
.la-skel-tall{height:15px}
.la-skel-pill{width:54px;height:22px;border-radius:999px}
.la-skel-w25{width:25%}.la-skel-w30{width:30%}.la-skel-w60{width:60%}.la-skel-w70{width:70%}.la-skel-w90{width:90%}
.la-skel-foot{display:flex;align-items:center;justify-content:space-between;padding-top:10px;border-top:1px solid var(--dsw-alias-border-l1,var(--dsw-alias-border-l2))}
.la-pager{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:16px}
.la-pager-info{font-size:12.5px;color:var(--la-muted)}
.la-pager-btns{display:flex;align-items:center;gap:8px}
.la-pager-page{font-size:12.5px;color:var(--dsw-alias-label-secondary);white-space:nowrap;padding:0 4px}

/* empty + state */
.la-empty{display:flex;flex-direction:column;align-items:center;text-align:center;padding:36px 18px;gap:5px}
.la-empty-icon{width:56px;height:56px;border-radius:50%;display:grid;place-items:center;background:var(--dsw-alias-bg-layer-2);color:var(--la-muted);margin-bottom:6px}
.la-empty-title{font-size:15.5px;font-weight:650;color:var(--dsw-alias-label-primary);line-height:1.45;margin:0;overflow-wrap:anywhere}
.la-empty-desc{font-size:13px;line-height:1.65;color:var(--la-muted);max-width:440px;margin:0}
.la-empty-action{margin-top:12px}
.la-tab-panel>.la-state-card{border:1px dashed var(--dsw-alias-border-l2);background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 40%, transparent);border-radius:12px;margin-top:14px}
.la-root>.la-state-card{margin-top:8px}
.la-state-card{background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1,var(--dsw-alias-border-l2));border-radius:16px;padding:30px 30px 28px;margin-top:14px}
.la-loading-card{display:flex;flex-direction:column;align-items:center;text-align:center;gap:8px;padding:54px 24px}
.la-loading-mark{width:56px;height:56px;border-radius:50%;display:grid;place-items:center;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 12%, transparent);color:var(--dsw-alias-brand-primary);margin-bottom:6px}
.la-state-icon{width:54px;height:54px;border-radius:15px;display:grid;place-items:center;margin-bottom:12px;flex:none}
.la-state-icon-brand{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 13%, transparent);color:var(--dsw-alias-brand-primary)}
.la-state-icon-error{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 13%, transparent);color:var(--la-error-text)}
.la-state-title{font-size:19px;font-weight:660;letter-spacing:-0.01em;line-height:1.4;color:var(--dsw-alias-label-primary);margin:0}
.la-state-desc{font-size:13.5px;line-height:1.7;color:var(--dsw-alias-label-secondary);max-width:620px;margin:8px 0 0;overflow-wrap:anywhere}
.la-state-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:20px}
.la-setup-card{padding:32px 32px 28px}
.la-setup-steps{list-style:none;padding:0;margin:20px 0 0;display:flex;flex-direction:column;gap:12px;max-width:700px}
.la-setup-steps li{display:flex;align-items:flex-start;gap:11px;font-size:13.5px;line-height:1.65;color:var(--dsw-alias-label-primary)}
.la-step-num{width:24px;height:24px;border-radius:999px;display:inline-grid;place-items:center;flex:none;margin-top:1px;font-size:12px;font-weight:680;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 13%, transparent);color:var(--dsw-alias-brand-primary)}
.la-setup-note{display:flex;align-items:flex-start;gap:7px;font-size:12.5px;line-height:1.6;color:var(--la-muted);margin:18px 0 0}
.la-setup-note .la-icon{flex:none;margin-top:2px}
.la-setup-agent-note{margin-top:10px}
.la-setup-form{margin-top:22px;max-width:760px}
.la-setup-label{display:block;font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary);margin-bottom:7px}
.la-setup-input{width:100%;height:40px;font-size:13px}
.la-setup-hint{margin-top:8px;font-size:12.5px;line-height:1.65;color:var(--la-muted)}
.la-setup-feedback{margin-top:12px}
.la-setup-form .la-state-actions{margin-top:16px}

/* badges / notices / tags */
.la-badge{display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:999px;font-size:11.5px;font-weight:600;line-height:1.5;white-space:nowrap;border:1px solid transparent;background:color-mix(in srgb,var(--dsw-alias-label-primary) 7%, transparent);color:var(--dsw-alias-label-secondary)}
.la-badge-sm{font-size:11px;padding:1px 7px}
.la-badge-brand{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 12%, transparent);color:var(--dsw-alias-brand-primary);border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 24%, transparent)}
.la-badge-violet{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 12%, transparent);color:var(--dsw-alias-brand-primary);border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 22%, transparent)}
.la-badge-blue{background:color-mix(in srgb,var(--dsw-alias-state-done-primary,var(--dsw-alias-brand-primary)) 12%, transparent);color:var(--dsw-alias-state-done-primary,var(--dsw-alias-brand-primary));border-color:color-mix(in srgb,var(--dsw-alias-state-done-primary,var(--dsw-alias-brand-primary)) 22%, transparent)}
.la-badge-green{background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 13%, transparent);color:var(--la-success-text);border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 24%, transparent)}
.la-badge-amber{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 16%, transparent);color:var(--la-warning-text);border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 28%, transparent)}
.la-badge-rose,.la-badge-error{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 12%, transparent);color:var(--la-error-text);border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 25%, transparent)}
.la-notice{display:flex;align-items:flex-start;gap:9px;padding:10px 12px;border-radius:10px;border:1px solid transparent;font-size:12.5px;line-height:1.62;margin-bottom:12px;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.la-notice-icon{flex:none;margin-top:1px;display:inline-flex}
.la-notice-content{flex:1 1 auto;min-width:0}
.la-notice-content .la-btn{margin-top:6px}
.la-notice-info{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 8%, transparent);border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 20%, transparent)}
.la-notice-info .la-notice-icon{color:var(--dsw-alias-brand-primary)}
.la-notice-success{background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 10%, transparent);border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 24%, transparent)}
.la-notice-success .la-notice-icon{color:var(--la-success-text)}
.la-notice-warn{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 12%, transparent);border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 26%, transparent)}
.la-notice-warn .la-notice-icon{color:var(--la-warning-text)}
.la-notice-error{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 9%, transparent);border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 26%, transparent)}
.la-notice-error .la-notice-icon{color:var(--la-error-text)}

/* section headers shared */
.la-section-head{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;flex-wrap:wrap}
.la-section-desc{font-size:13px;line-height:1.65;color:var(--dsw-alias-label-secondary);max-width:700px;margin:0}
.la-section-title{font-size:12px;font-weight:650;letter-spacing:.03em;color:var(--la-muted);margin:0 0 8px}
.la-detail-section{margin-top:16px}
.la-gallery,.la-visual-editor{margin:16px 0 0;padding:0;border:none;min-width:0}
.la-frames{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,145px),1fr));gap:12px}
.la-frames figure{margin:0;min-width:0}
.la-frames figcaption,.la-drop small{color:var(--la-muted);font-size:12px;overflow-wrap:anywhere;line-height:1.6;margin-top:5px}
.la-photo,.la-step-icon{display:grid;place-items:center;width:100%;height:100%;font-size:12px;overflow:hidden}
.la-photo img{grid-area:1/1;width:100%;height:100%;min-height:0;min-width:0;object-fit:contain}
.la-cover{width:48px;height:48px;position:relative;flex:none;overflow:hidden;border-radius:9px;background:var(--dsw-alias-bg-layer-1)}
.la-cover img{object-fit:cover}
.la-cover small{position:absolute;bottom:0;right:0;background:var(--la-solid);color:var(--la-on-solid);border-radius:6px 0 0;padding:1px 5px;font-size:10px}
.la-open-photo,.la-steps,.la-drop,.la-visual-item{padding:12px;background:var(--dsw-alias-bg-base);border-radius:12px;border:1px solid var(--dsw-alias-border-l2);color:inherit;font:inherit}
.la-open-photo{display:block;width:100%;height:144px;padding:0;cursor:zoom-in;overflow:hidden}
.la-step-icon,.la-steps li::marker{color:var(--dsw-alias-brand-primary);font-weight:650}
.la-steps{overflow-wrap:anywhere;font-size:14px;line-height:1.6}
.la-diagram{grid-column:1/-1}
.la-steps ol{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,128px),1fr));gap:8px;margin:10px 0 0;padding:0;list-style-position:inside}
.la-steps li{padding:8px 10px;border-radius:8px;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 8%,transparent)}
.la-zoom{max-width:92vw;max-height:90vh;border:none;border-radius:14px;color:inherit;background:var(--dsw-alias-bg-layer-1);overflow-wrap:anywhere}
.la-zoom::backdrop{background:color-mix(in srgb,var(--dsw-alias-bg-base) 80%,transparent)}
.la-mode-card:disabled{cursor:not-allowed;color:var(--la-muted);background:var(--la-disabled-fill)}
.la-zoom .la-photo{width:min(80vw,1024px);height:65vh}
.la-drop{border-style:dashed;display:grid;gap:5px;cursor:pointer;font-size:13px;text-align:center;justify-items:center}
.la-drop input{max-width:100%;font:inherit}
.la-drop:hover,.la-drop:focus-within,.la-open-photo:hover{border-color:var(--dsw-alias-brand-primary)}
.la-visual-item{margin-top:8px;padding-bottom:4px}
.la-visual-caption{display:grid;align-items:center;gap:10px;grid-template-columns:56px minmax(0,1fr)}
.la-visual-caption .la-photo{height:56px}
@media(max-width:560px){.la-steps ol{grid-template-columns:1fr}}
.la-inline-hint{display:flex;align-items:flex-start;gap:6px;font-size:12px;line-height:1.6;color:var(--la-muted);margin:10px 0 0}
.la-inline-hint .la-icon{flex:none;margin-top:2px}

/* proposals list */
.la-proposal-list{display:flex;flex-direction:column;gap:10px;margin-top:14px}
.la-proposal-card{display:flex;align-items:center;gap:12px;width:100%;text-align:left;padding:13px 14px;border-radius:13px;border:1px solid var(--dsw-alias-border-l1,var(--dsw-alias-border-l2));background:var(--dsw-alias-bg-base);color:inherit;font:inherit;cursor:pointer;transition:border-color .16s ease,box-shadow .16s ease,transform .16s ease}
.la-proposal-card:hover{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 48%,var(--dsw-alias-border-l2));box-shadow:0 6px 18px color-mix(in srgb,var(--dsw-alias-label-primary) 8%, transparent);transform:translateY(-1px)}
.la-proposal-op{width:38px;height:38px;border-radius:10px;display:inline-grid;place-items:center;flex:none}
.la-proposal-main{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:3px}
.la-proposal-line{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.la-proposal-name{font-size:14px;font-weight:650;overflow-wrap:anywhere}
.la-proposal-meta{font-size:11.5px;color:var(--la-muted);overflow-wrap:anywhere;line-height:1.5}
.la-proposal-times{display:flex;flex-wrap:wrap;align-items:center;gap:5px;font-size:11.5px;color:var(--la-muted);line-height:1.5}
.la-warn-text{display:inline-flex;align-items:center;gap:3px;color:var(--la-warning-text);font-weight:560;margin-left:6px}
.la-proposal-go{color:var(--la-muted);flex:none;display:inline-flex}
.la-proposal-expired{border-style:dashed}

/* tag cards */
.la-review-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:8px 0;overflow-wrap:anywhere}
.la-review-row .la-v-search{flex:1 1 200px;min-width:0}
.la-rule-card summary,.la-form-section summary{cursor:pointer;font-weight:500}
.la-promote-evidence{margin-top:10px;display:flex;flex-direction:column;gap:6px}
.la-promote-evidence-label{font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.la-dock{margin-block-end:8px;padding:10px 12px;border-radius:12px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);display:flex;flex-direction:column;gap:7px;font-size:13px}
.la-dock-compact{padding:7px 12px;font-size:12.5px}
.la-dock-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.la-dock-more{font-size:12px;color:var(--dsw-alias-label-secondary)}
.la-dock-link{border:none;background:transparent;color:var(--dsw-alias-label-secondary);font-size:12px;cursor:pointer;padding:2px 4px}
.la-dock-link:hover{color:var(--dsw-alias-label-primary)}
.la-dock-body{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}
.la-dock-lib{font-size:12px;color:var(--dsw-alias-label-secondary)}
.la-dock-name{font-weight:600;overflow-wrap:anywhere}
.la-dock-tags{font-size:12px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.la-dock-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.la-dock-note{margin:0;font-size:12px}
.la-dock-note-ok{color:var(--dsw-alias-state-success-primary)}
.la-dock-note-err{color:var(--dsw-alias-state-error-primary)}
.la-rule-card strong{overflow-wrap:anywhere}
.la-rule-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px;margin-top:12px}
.la-rule-card{display:flex;flex-direction:column;gap:12px;min-width:0;padding:16px;border-radius:14px;border:1px solid var(--dsw-alias-border-l1,var(--dsw-alias-border-l2));background:var(--dsw-alias-bg-base)}
.la-rule-instructions{font-size:13px;line-height:1.68;color:var(--dsw-alias-label-secondary);margin:0;white-space:pre-wrap;overflow-wrap:anywhere}
.la-rules-notes{display:flex;flex-direction:column;gap:6px;margin:12px 0 14px}
.la-rules-notes p{display:flex;align-items:flex-start;gap:7px;font-size:12.3px;line-height:1.6;color:var(--la-muted);margin:0}
.la-rules-notes .la-icon{flex:none;margin-top:2px}
.la-rule-global{background:linear-gradient(135deg,color-mix(in srgb,var(--dsw-alias-brand-primary) 6%,var(--dsw-alias-bg-base)),var(--dsw-alias-bg-base) 72%)}
.la-rule-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
.la-rule-title-wrap{display:flex;align-items:center;gap:10px;min-width:0}
.la-rule-heading{min-width:0}
.la-rule-title{font-size:14.5px;font-weight:660;line-height:1.42;color:var(--dsw-alias-label-primary);margin:0;overflow-wrap:anywhere}
.la-rule-sub{font-size:12px;line-height:1.55;color:var(--la-muted);margin:3px 0 0}
.la-rule-id{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin:3px 0 0;font-size:12px;color:var(--la-muted);line-height:1.5}
.la-rule-icon{width:36px;height:36px;border-radius:10px;display:inline-grid;place-items:center;flex:none}
.la-rule-body{display:flex;flex-direction:column;gap:10px;min-width:0}
.la-rule-row{display:flex;flex-direction:column;gap:5px;min-width:0}
.la-rule-row-split{flex-direction:row;flex-wrap:wrap;gap:12px 18px}
.la-rule-row-split>div{flex:1 1 140px;min-width:0}
.la-rule-label{display:block;font-size:11.5px;font-weight:600;letter-spacing:.02em;color:var(--la-muted);margin-bottom:5px;line-height:1.45}
.la-rule-value{display:flex;flex-wrap:wrap;align-items:center;gap:5px}
.la-req-tags{display:inline-flex;flex-wrap:wrap;gap:5px}

/* health */
.la-health-hero{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;padding:18px 20px;border-radius:14px;border:1px solid var(--dsw-alias-border-l1,var(--dsw-alias-border-l2));margin-top:4px;background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 6%,var(--dsw-alias-bg-base))}
.la-health-warn{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 8%,var(--dsw-alias-bg-base));border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 24%,var(--dsw-alias-border-l1,var(--dsw-alias-border-l2)))}
.la-health-hero-main{display:flex;align-items:center;gap:12px;min-width:0}
.la-health-badge{width:44px;height:44px;border-radius:12px;display:inline-grid;place-items:center;flex:none}
.la-health-ok .la-health-badge{background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 16%, transparent);color:var(--la-success-text)}
.la-health-warn .la-health-badge{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 18%, transparent);color:var(--la-warning-text)}
.la-health-title{font-size:15px;font-weight:660;line-height:1.42;color:var(--dsw-alias-label-primary);margin:0;overflow-wrap:anywhere}
.la-health-desc{font-size:12.5px;line-height:1.55;color:var(--dsw-alias-label-secondary);margin:4px 0 0}
.la-health-intro{margin-top:14px}
.la-issues{display:flex;flex-direction:column;gap:8px;margin-top:14px}
.la-issue{display:flex;align-items:flex-start;gap:10px;padding:11px 13px;border-radius:11px;border:1px solid var(--dsw-alias-border-l1,var(--dsw-alias-border-l2));background:var(--dsw-alias-bg-base)}
.la-issue-icon{color:var(--la-warning-text);flex:none;margin-top:1px;display:inline-flex}
.la-issue-main{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:3px}
.la-issue-rel{font-size:11.5px;line-height:1.5;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.la-issue-reason{font-size:13px;line-height:1.58;color:var(--dsw-alias-label-primary);margin:0;overflow-wrap:anywhere}
.la-issue-label{flex:none;font-size:11px;color:var(--la-muted);line-height:1.6}

/* overlay + modal */
.la-overlay{position:fixed;inset:0;z-index:2000;display:flex;align-items:center;justify-content:center;padding:20px;overflow-y:auto;background:color-mix(in srgb,var(--dsw-alias-bg-base) 74%,transparent);animation:la-fade .16s ease-out}
.la-overlay *{box-sizing:border-box}
.la-modal{display:flex;flex-direction:column;width:100%;max-width:560px;max-height:calc(100vh - 40px);border-radius:18px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-shadow:0 24px 64px color-mix(in srgb,var(--dsw-alias-label-primary) 22%, transparent);outline:none;animation:la-pop .18s ease-out;font-family:inherit}
.la-modal-md{max-width:640px}
.la-modal-lg{max-width:840px}
.la-modal-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:20px 22px 14px;flex:none}
.la-modal-heading{min-width:0}
.la-modal-title{font-size:17px;font-weight:670;letter-spacing:-0.01em;line-height:1.42;color:var(--dsw-alias-label-primary);margin:0;overflow-wrap:anywhere}
.la-modal-sub{font-size:12.5px;line-height:1.6;color:var(--la-muted);margin:5px 0 0;overflow-wrap:anywhere}
.la-modal-body{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:2px 22px 20px}
.la-modal-foot{display:flex;align-items:center;flex-wrap:wrap;gap:8px;flex:none;padding:14px 22px;border-top:1px solid var(--dsw-alias-border-l2);background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 45%, transparent);border-radius:0 0 18px 18px}
.la-loading-inline{display:flex;align-items:center;gap:9px;font-size:13px;color:var(--dsw-alias-label-secondary);padding:26px 4px}
.la-loading-sm{padding:6px 2px;font-size:12.5px}

/* forms */
.la-form{padding-top:2px}
.la-form-section{margin-top:16px;padding-top:16px;border-top:1px solid var(--dsw-alias-border-l1,var(--dsw-alias-border-l2))}
.la-form>.la-form-section:first-of-type{border-top:none;padding-top:8px;margin-top:8px}
.la-form-title{font-size:13px;font-weight:650;letter-spacing:.01em;color:var(--dsw-alias-label-primary);margin:0 0 10px}
.la-form-grid{display:flex;flex-direction:column;gap:12px}
.la-form-cols{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.la-form-inset{margin-top:12px;padding:12px;border-radius:12px;border:1px solid var(--dsw-alias-border-l1,var(--dsw-alias-border-l2));background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 55%, transparent)}
.la-span-2{grid-column:1/-1}
.la-form-rule-hint{display:flex;align-items:flex-start;gap:6px;font-size:12.3px;line-height:1.6;color:var(--dsw-alias-label-secondary);background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 60%, transparent);border-radius:10px;padding:8px 10px;margin:0}
.la-form-rule-hint .la-icon{flex:none;margin-top:2px;color:var(--dsw-alias-brand-primary)}
.la-form-note{display:flex;align-items:flex-start;gap:7px;font-size:12px;line-height:1.6;color:var(--la-muted);margin:16px 0 0}
.la-form-note .la-icon{flex:none;margin-top:2px}
.la-form-help{font-size:12.5px;line-height:1.6;color:var(--la-muted);margin:0 0 10px}
.la-static-hint{font-size:12.5px;line-height:1.55;color:var(--la-muted);margin:0;padding:8px 11px;border-radius:10px;border:1px dashed var(--dsw-alias-border-l2);background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 55%, transparent)}
.la-seg{display:inline-flex;align-items:center;gap:2px;width:100%;height:38px;padding:3px;border-radius:10px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base))}
.la-seg-btn{flex:1 1 0;height:100%;border:none;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;font-weight:520;cursor:pointer;padding:0 10px;white-space:nowrap;transition:background-color .16s ease,color .16s ease}
.la-seg-btn:hover{color:var(--dsw-alias-label-primary)}
.la-seg-on,.la-seg-on:hover{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-weight:640;box-shadow:0 1px 2px color-mix(in srgb,var(--dsw-alias-label-primary) 12%, transparent)}
.la-mode-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px}
.la-mode-card{display:flex;align-items:flex-start;gap:10px;text-align:left;padding:12px;border-radius:12px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:inherit;font:inherit;cursor:pointer;transition:border-color .16s ease,background-color .16s ease,box-shadow .16s ease}
.la-mode-card:hover{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 45%,var(--dsw-alias-border-l2));background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-2))}
.la-mode-on,.la-mode-on:hover{border-color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 7%,var(--dsw-alias-bg-layer-1));box-shadow:0 0 0 1px var(--dsw-alias-brand-primary)}
.la-mode-icon{width:32px;height:32px;border-radius:9px;display:inline-grid;place-items:center;flex:none;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary)}
.la-mode-on .la-mode-icon{background:var(--la-solid);color:var(--la-on-solid)}
.la-mode-text{display:flex;flex-direction:column;gap:3px;min-width:0}
.la-mode-title{font-size:13px;font-weight:640;line-height:1.45;color:var(--dsw-alias-label-primary)}
.la-mode-desc{font-size:12px;line-height:1.55;color:var(--la-muted);overflow-wrap:anywhere}
.la-check{display:inline-flex;align-items:center;gap:8px;font-size:13px;line-height:1.45;color:var(--dsw-alias-label-primary);cursor:pointer}
.la-checkbox{width:16px;height:16px;flex:none;accent-color:var(--dsw-alias-brand-primary);cursor:pointer;margin:0}
.la-check-row{display:flex;align-items:flex-start;gap:10px;padding:10px 12px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1,var(--dsw-alias-border-l2));background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 55%, transparent)}
.la-check-row .la-checkbox{margin-top:2px}
.la-check-label{display:block;font-size:13px;font-weight:600;line-height:1.5;color:var(--dsw-alias-label-primary);cursor:pointer}
.la-check-desc{font-size:12px;line-height:1.58;color:var(--la-muted);margin:3px 0 0}
.la-check-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:8px}
.la-check-card{padding:9px 11px;border-radius:10px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);transition:border-color .16s ease,background-color .16s ease}
.la-check-card:hover{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 40%,var(--dsw-alias-border-l2))}
.la-check-on{border-color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 7%,var(--dsw-alias-bg-layer-1))}
.la-switch-list{display:flex;flex-direction:column;gap:8px}
.la-switch-item{padding:11px 13px;border-radius:12px;border:1px solid var(--dsw-alias-border-l1,var(--dsw-alias-border-l2));background:var(--dsw-alias-bg-layer-1)}
.la-switch-row{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:4px 12px}
.la-switch-label{overflow-wrap:anywhere;font-size:13.5px;font-weight:620;line-height:1.45;color:var(--dsw-alias-label-primary);cursor:pointer}
.la-switch-desc{grid-column:1/-1;font-size:12.5px;line-height:1.55;color:var(--la-muted);margin:0}
.la-switch{display:flex;align-items:center;justify-content:flex-start;width:40px;height:24px;padding:2px;border-radius:999px;border:1px solid var(--la-muted);background:var(--dsw-alias-bg-layer-2);cursor:pointer;transition:background-color .16s ease,border-color .16s ease}
.la-switch:hover{box-shadow:0 0 0 3px color-mix(in srgb,var(--la-solid) 12%,transparent)}
.la-switch:active{transform:scale(.95)}
.la-switch-thumb{width:18px;height:18px;border-radius:50%;background:var(--la-muted);transition:transform .16s ease,background-color .16s ease}
.la-switch[aria-checked=true]{background:var(--la-solid);border-color:var(--la-solid)}
.la-switch[aria-checked=true] .la-switch-thumb{transform:translateX(16px);background:var(--la-on-solid)}

/* proposal dialog */
.la-proposal-dialog{padding-top:2px}
.la-info-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:9px 14px;margin:4px 0 12px;padding:12px 14px;border-radius:12px;border:1px solid var(--dsw-alias-border-l1,var(--dsw-alias-border-l2));background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 62%, transparent)}
.la-info-item{display:flex;flex-direction:column;gap:2px;min-width:0}
.la-info-key{font-size:11.5px;line-height:1.5;color:var(--la-muted)}
.la-info-val{font-size:12.5px;line-height:1.55;font-weight:550;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.la-diff{border:1px solid var(--dsw-alias-border-l1,var(--dsw-alias-border-l2));border-radius:12px;overflow:hidden;background:var(--dsw-alias-bg-base)}
.la-diff-row{display:grid;grid-template-columns:150px minmax(0,1fr);border-top:1px solid var(--dsw-alias-border-l1,var(--dsw-alias-border-l2));font-size:12.5px}
.la-diff-row:first-child{border-top:none}
.la-diff-field{padding:9px 12px;font-weight:600;color:var(--dsw-alias-label-secondary);background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 55%, transparent);overflow-wrap:anywhere;line-height:1.55}
.la-diff-cols{display:grid;grid-template-columns:1fr 1fr;min-width:0}
.la-diff-cell{display:flex;align-items:flex-start;gap:7px;min-width:0;padding:9px 11px;line-height:1.55}
.la-diff-before{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 6%, transparent);border-right:1px solid var(--dsw-alias-border-l1,var(--dsw-alias-border-l2))}
.la-diff-after{background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 7%, transparent)}
.la-diff-new .la-diff-after{display:flex;align-items:flex-start;gap:7px;min-width:0;padding:9px 11px;line-height:1.55}
.la-diff-tag{flex:none;display:inline-grid;place-items:center;width:16px;height:16px;border-radius:5px;font-size:12px;font-weight:700;line-height:1;margin-top:1px}
.la-diff-tag-before{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 15%, transparent);color:var(--la-error-text)}
.la-diff-tag-after{background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 16%, transparent);color:var(--la-success-text)}
.la-diff-val{flex:1 1 auto;min-width:0;color:var(--dsw-alias-label-primary);white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.58}
.la-warn-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.la-warn-list li{display:flex;align-items:flex-start;gap:7px;font-size:12.5px;line-height:1.62;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.la-warn-list .la-icon{flex:none;margin-top:2px;color:var(--la-warning-text)}
.la-source-box{padding:12px 14px;border-radius:12px;border:1px solid var(--dsw-alias-border-l1,var(--dsw-alias-border-l2));background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 55%, transparent)}
.la-source-row{display:flex;flex-direction:column;gap:3px;margin-top:8px}
.la-source-row:first-of-type{margin-top:0}
.la-source-label{font-size:11.5px;font-weight:600;color:var(--la-muted);line-height:1.5}
.la-source-row code{font-size:11.5px;line-height:1.55;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}

/* detail */
.la-detail{padding-top:2px}
.la-detail-hero{padding:14px 16px;border-radius:14px;border:1px solid var(--dsw-alias-border-l1,var(--dsw-alias-border-l2));background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 55%, transparent)}
.la-detail-badges{display:flex;flex-wrap:wrap;align-items:center;gap:7px;margin-bottom:8px}
.la-detail-lib{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.la-detail-summary{font-size:14px;line-height:1.7;color:var(--dsw-alias-label-primary);white-space:pre-wrap;overflow-wrap:anywhere;margin:0}
.la-detail-summary.la-value-empty{font-size:13px}
.la-detail-tags{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.la-detail-notes{font-size:13px;line-height:1.72;color:var(--dsw-alias-label-primary);white-space:pre-wrap;overflow-wrap:anywhere;margin:0}
.la-kv-list{display:flex;flex-direction:column;gap:5px;padding:10px 12px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1,var(--dsw-alias-border-l2));background:var(--dsw-alias-bg-base)}
.la-kv{display:flex;align-items:flex-start;gap:10px;font-size:12.5px;line-height:1.6}
.la-kv-key{flex:none;min-width:90px;color:var(--la-muted);overflow-wrap:anywhere}
.la-kv-val{flex:1 1 auto;min-width:0;overflow-wrap:anywhere;white-space:pre-wrap;color:var(--dsw-alias-label-primary)}
.la-relation-list{margin:0;padding:0 0 0 18px;font-size:12.5px;line-height:1.7;color:var(--dsw-alias-label-primary)}
.la-content-preview{margin:0;padding:14px 15px;border-radius:12px;border:1px solid var(--dsw-alias-border-l1,var(--dsw-alias-border-l2));background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;line-height:1.68;white-space:pre-wrap;overflow-wrap:anywhere;max-height:300px;overflow:auto;outline:none}
.la-content-preview:focus-visible{border-color:var(--dsw-alias-brand-primary);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-brand-primary) 18%, transparent)}
.la-meta-grid{display:flex;flex-direction:column;margin:0;border-radius:12px;border:1px solid var(--dsw-alias-border-l1,var(--dsw-alias-border-l2));background:var(--dsw-alias-bg-base);overflow:hidden}
.la-meta-row{display:grid;grid-template-columns:132px minmax(0,1fr);gap:10px;align-items:start;padding:8px 12px;border-top:1px solid var(--dsw-alias-border-l1,var(--dsw-alias-border-l2));font-size:12px;line-height:1.6}
.la-meta-row:first-child{border-top:none}
.la-meta-row dt{color:var(--la-muted);margin:0}
.la-meta-row dd{margin:0;min-width:0;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.la-meta-with-icon{display:inline-flex;align-items:center;gap:6px}
.la-meta-id{display:inline-flex;align-items:center;gap:4px;flex-wrap:wrap;max-width:100%}
.la-code{padding:1px 6px;border-radius:5px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 70%, transparent);font-size:11.5px;overflow-wrap:anywhere;word-break:break-all}
.la-detail-footnote{display:flex;align-items:flex-start;gap:7px;margin:16px 0 0;padding-top:12px;border-top:1px solid var(--dsw-alias-border-l1,var(--dsw-alias-border-l2));font-size:11.8px;line-height:1.62;color:var(--la-muted)}
.la-detail-footnote .la-icon{flex:none;margin-top:2px}

/* toast */
.la-toast-region{position:fixed;right:24px;bottom:24px;z-index:3000;display:flex;flex-direction:column;gap:8px;max-width:min(430px,calc(100vw - 32px));pointer-events:none}
.la-toast{pointer-events:auto;display:flex;align-items:flex-start;gap:9px;padding:11px 11px 11px 13px;border-radius:12px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-layer-3,var(--dsw-alias-bg-layer-2)));color:var(--dsw-alias-label-primary);box-shadow:0 12px 32px color-mix(in srgb,var(--dsw-alias-label-primary) 18%, transparent);font-size:12.5px;line-height:1.58;animation:la-toast-in .2s ease-out}
.la-toast>.la-icon{flex:none;margin-top:2px}
.la-toast-msg{flex:1 1 auto;min-width:0;overflow-wrap:anywhere}
.la-toast-x{flex:none;display:inline-grid;place-items:center;width:22px;height:22px;border:none;border-radius:6px;background:transparent;color:var(--la-muted);cursor:pointer;padding:0}
.la-toast-x:hover{background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-2));color:var(--dsw-alias-label-primary)}
.la-toast-error{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 36%,var(--dsw-alias-border-l2))}
.la-toast-error>.la-icon{color:var(--la-error-text)}
.la-toast-success{border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 36%,var(--dsw-alias-border-l2))}
.la-toast-success>.la-icon{color:var(--la-success-text)}
.la-toast-info>.la-icon{color:var(--dsw-alias-brand-primary)}

@keyframes la-spin{to{transform:rotate(360deg)}}
@keyframes la-shimmer{0%{background-position:100% 50%}100%{background-position:0 50%}}
@keyframes la-fade{from{opacity:0}to{opacity:1}}
@keyframes la-pop{from{opacity:0;transform:translateY(8px) scale(.985)}to{opacity:1;transform:translateY(0) scale(1)}}
@keyframes la-toast-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}

@media (max-width:760px){
  .la-root{padding:2px 0 40px}
  .la-hero{padding:18px;border-radius:15px;gap:14px}
  .la-title{font-size:21px}
  .la-stats{grid-template-columns:1fr;gap:8px}
  .la-stat{padding:11px 13px}
  .la-tabs{width:100%}
  .la-panel-shell{padding:14px 14px 16px;border-radius:14px}
  .la-filter-panel{grid-template-columns:1fr}
  .la-asset-grid{grid-template-columns:1fr}
  .la-rule-grid{grid-template-columns:1fr}
  .la-form-cols{grid-template-columns:1fr}
  .la-overlay{padding:10px;align-items:flex-end}
  .la-modal{max-height:calc(100vh - 20px);border-radius:16px}
  .la-modal-lg,.la-modal-md{max-width:100%}
  .la-modal-head{padding:16px 16px 10px}
  .la-modal-body{padding:2px 16px 16px}
  .la-modal-foot{padding:12px 16px;border-radius:0 0 16px 16px}
  .la-state-card{padding:22px 18px}
  .la-setup-card{padding:24px 18px 22px}
  .la-diff-row{grid-template-columns:1fr}
  .la-diff-field{background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 70%, transparent)}
  .la-diff-cols{grid-template-columns:1fr}
  .la-diff-before{border-right:none;border-bottom:1px solid var(--dsw-alias-border-l1,var(--dsw-alias-border-l2))}
  .la-meta-row{grid-template-columns:106px minmax(0,1fr);padding:8px 10px;gap:8px}
  .la-toast-region{right:12px;bottom:12px}
  .la-issue-label{display:none}
  .la-proposal-go{display:none}
}
@media (prefers-reduced-motion:reduce){
  .la-root *,.la-root *::before,.la-root *::after,.la-overlay,.la-overlay *{animation-duration:.01ms !important;animation-iteration-count:1 !important;transition-duration:.01ms !important;scroll-behavior:auto !important}
}
`
  function createPlugin(React, ReactDOM) {
    var plugin = { name: NS, apply: function (ctx) { return applyPlugin(React, ctx, ReactDOM) } }
    plugin.inject = ['slots', 'locale']
    plugin.__testing = helpers
    return plugin
  }

  if (typeof window !== 'undefined' && window.__ModuleLoader__ && typeof window.__ModuleLoader__.load === 'function') {
    window.__ModuleLoader__.load({
      id: NS,
      factory: function (require) {
        var ReactDOM = null
        try { ReactDOM = require('react-dom') } catch (_) {}
        return createPlugin(require('react'), ReactDOM)
      }
    })
  }
})();
