# 本地资产中心 · 模块契约

操作与边界见 README。单机单写入进程，Node 24 ESM。文件自动整理依赖 DSH 配置的模型；手动收集不依赖模型。

## 自动入库
- `intake` 仅限同源 owner，接受 `{sourceFile,library?}`，逐文件调用模型整理。主机绑定内容摘要，提交时复核；读取或模型失败不写入。模型输出不能选择文件路径或授权身份。
- `plan/create` 的 Agent 路径由用户设置的 `global.agentCreateMode` 决定，不读取会话事件，不接受 `requested` 身份。`review`（默认）只生成提案；`inbox` 强制写入草稿；`active` 强制正式入库。两种直写策略覆盖提交的合法 `patch.lifecycle`。仅用户可通过全局 `configure` 修改策略，旧 `allowAgentDirectInbox` 的 true/false 分别映射到 inbox/review，保存全局规则时改存新字段。
- Agent 正式直写和用户发起的文本整理（`upload`）均要求跨库查重令牌和五要素，正常返回 `{committed:true,receipt,...}`，疑似重复返回带 token 的待确认提案。附文件的自动入库重复项可选择只更新旧描述，保留原附件。手动操作和 `upload` 不受 Agent 策略影响。

## 分工
- Host 注册 `asset-manager` 和六个 `asset_*` 工具（`asset_catalog`、`asset_tags`、`asset_search`、`asset_read`、`asset_plan`、`asset_receipt`）。用户入口是 DSH owner 的同源 POST `/local-assets/api/dispatch`，仅接收 `{action,input}`，不从客户端输入获取 actor。Web 复用 DSH 身份，允许远程浏览器，Origin 必须匹配服务协议、请求 Host 和监听端口；Desktop 代理仍限本机。资产路径始终位于 DSH 主机。返回 `{ok:true,result}` 或 `{ok:false,error:{code,message}}`。
- `createService({root,bindings={}})` 创建串行 `dispatch(action,input={},actor='agent')`。`dispatch.close()` 卸载时关闭索引并清理内存态。忽略旧主机授权，迁移时移除规则中的 level 和 permissions。正式资产按全局和各库 required 并集校验，经验库另需原件。
- `Catalog` 从库 ID 数组重建 SQLite（schema v4），按 ID 定位或按条件分页；重复 ID 不参与发现。资产行是 `{meta,rel,version,health}`，rel 为相对根目录的 POSIX 路径。版本取原始 YAML 字节 SHA-256，不是内容或资产身份。
- `load` 校验描述文件；`publish` 无版本时仅新建，有版本时仅更新元数据（经验库无证据草稿转正时例外，可一次性附加受限日志 ZIP）；新建可携带经用户预览的单个文件及其 SHA-256。原始 ZIP 由 `inspectEvidence` 检查目录。`readEntry` 只读显式入口。`atomicConfig` 以 null 表示仅首次创建，否则须匹配配置原始字节 SHA-256。`readPending`/`savePending` 将待确认提案持久化到 `.system/pending.json`。

## 操作
- `catalog`：用户获取全局规则、各库及其规则和 `configVersion`、`bindingKeys`、`issues`、`pending`；Agent 获取新建策略 `global.agentCreateMode`、分类建议和合并后的库规则（单库 `tagPolicy.allowCandidateTags` 与 `dedup.enabled` 设为布尔值时覆盖全局，未设置时继承全局）。正式直写时 Agent 看到的各库新建要求始终为五要素和开启查重，不改写原规则。
- `search`：关键词、库、多标签交集、状态、来源、分类、生命周期、分页；返回 `{items,total}`。Agent 的全文检索覆盖标题、摘要、备注（`notes`）、状态、来源、分类与标签（不含 `custom`/证据）；默认按标题命中优先、`updated_at DESC, rel ASC` 排序。
- 查重模式传 `groups`（2～3 组不同概念词）与可选 `tags`（词表为空时可省略或传 `[]`），不带范围过滤。组内交集，组间和标签并集，概念优先。Agent 获取十分钟内一次性 `dedupToken`，直接正式入库或目标库开启查重时新建（`op:create`）必传，`op:update` 无需传。
- `tags`：可见词数 ≤150 返回 `{total,tags}`，否则传 `library`、`keywords` 取 `{total,top,matches}`，两组各至多 30。默认仅名称和别名，`includeStats` 返回引用统计。冷启动候选词配额按“已引用的可见标准标签数 < 30”判定（不足 30 为 4，否则为 2）。用户 `manageTags` 要求当前 `tagVersion`。
- `read`：传 `id`，默认返回详情，`content:true` 请求受限文本入口。永不返回证据正文。
- `plan`：新建传 `op:create`、`library`、`patch`（不含 `library`/`tags`），可选分类；仅用户可附 `sourceFile` 与 `evidence`。更新传 `op:update`、`id`、`version`、局部 `patch`。归档、恢复、转正传 `archive/restore/promote` 与 ID、版本（用户对经验库无证据草稿 `promote` 时可附 `sourceFile` 与 `evidence:true`）。直写成功返回 `committed: true` 与 `receipt`；需审批时返回 24 小时有效的提案令牌并持久化到 `.system/pending.json`。用户预览含前后差异、警告、来源文件及摘要。
- `commit`（Agent 工具名为 `asset_receipt`）：用户传 token 进行确认并执行；Agent 只能查已提交回执。`indexed:false` 表示文件已落盘，修复索引即可。用户可通过 `reject` 取消提案。
- `plan` 新增顶层 `library`、`alternativeLibrary`、`classificationReason`、`relatedAssets`（ID 列表）、`existingTags` 和 `candidateTags:[{name,reason}]`。旧 `patch.tags` 同样归一与限额。仅用户可传 `review:{targetLibrary|updateId,decisions:[{name,action,target?}]}` 给 `preview` 或 `commit`。动作 `create/alias_of/remove`。按根串行，在词表写入准备记录后以清单重命名为提交点，恢复时按新旧版本选择词表；非预期版本拒绝恢复。仅承诺本插件单进程下的逻辑原子性，不提供跨进程或外部写入保护。
- `configure`：仅用户，提交 `configVersion` 和 `library:{name}` 新建，或 `library:{id,name}` 改名。ID 自动分配。规则编辑提交 `configVersion` 和 `global` 或带 `id` 的 `library` 规则。保存后重查目录。`rebuild`：仅用户，从文件恢复索引并返回数量和问题。
