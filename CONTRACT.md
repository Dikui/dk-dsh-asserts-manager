# 本地资产中心 · 模块契约

操作与边界见 README。单机单写入进程，Node 24 ESM。文件自动整理依赖 DSH 配置的模型；手动收集不依赖模型。

## 自动入库
- `intake` 仅限同源 owner，接受 `{sourceFile,library?}`，逐文件调用模型整理。单个 UTF-8 文本 ≤4 MiB；全文检查后，超过 24,576 个 UTF-16 代码单元的正文取 6 段等距节选。绑定全文 SHA-256，提交时复核；读取或模型失败不写入。模型输出不能选择文件路径或授权身份。
- Agent `asset_plan` 仅 `create` 接受顶层 `source_file`（≤4096 字符，解析后绝对路径也限 4096），不能带 `alternativeLibrary`。主机从本地 `exec.agent.session` 解析 `sandboxPolicy`，核对当前 `workingDirectory` 或会话头 cwd 与策略根相同，仅接受 workspace-write / danger-full-access。使用工作区相对路径，允许隐藏路径，不按目录名或工作区位置过滤。仅接受单链接普通文件、非经验库、UTF-8 `.md/.markdown/.txt`、非空且 ≤4 MiB。`staging/ingest/` 下的直接子文件可同时传 `consume_source_file: true`：正式写入（直写或待审提案确认提交，非 `updateId`）完成后，核对原路径无链接、单硬链接且 `dev/ino/size/mtimeNs` 与 SHA-256 未变再自动 `unlink`，并返回 `sourceConsumed`（提案驳回或校验未通过则保留源文件）。摘要和实际发布都按块读取。Agent 只拿到 `sourceDigest`，不返回主机绝对路径；owner 提案可见原路径。非新建操作无此入口。
- `plan/create` 的 Agent 路径由用户设置的 `global.agentCreateMode` 决定，不读取会话事件，不接受 `requested` 身份。`review`（默认）只生成提案；`inbox` 强制写入草稿；`active` 强制正式入库。两种直写策略覆盖提交的合法 `patch.lifecycle`。仅用户可通过全局 `configure` 修改策略，旧 `allowAgentDirectInbox` 的 true/false 分别映射到 inbox/review，保存全局规则时改存新字段。
- Agent 正式直写和用户发起的文本整理（`upload`）均要求跨库查重令牌和五要素，正常返回 `{committed:true,receipt,...}`，疑似重复（包括已有相同正文摘要）返回带 token 的待确认提案。仅 owner 的 `upload` 附文件重复项可选择只更新旧描述，保留原附件。手动操作和 `upload` 不受 Agent 策略影响。
- 正式直写和 `upload` 按完整标题（忽略首尾空格和 ASCII 大小写）或正文 SHA-256 匹配，每项最多返回 5 个命中。相同来源、元数据关键词命中仅提示 `warnings`。顶层 `relatedAssets` 是候选 ID，不自动写入 `patch.relations`，也不单独触发审批。直写转审时仅真实命中可列入更新候选；手动审批仍可显式指定相似候选。
- 新待审提案返回 `committed:false`、`reviewRequired:true` 和 `reviewReasons:[{code,message,assetId?,assetName?}]`。`TITLE_IDENTICAL`、`BODY_IDENTICAL` 分别列出命中资产，同一资产可有多项原因；`MANUAL_REVIEW` 表示手动新建审批，`EXISTING_ASSET` 表示已有资产变更。旧提案可能没有这些字段。

## 分工
- 模型初始只看到无参入口 `open_assets`。`asset-manager` 仅供手动调用；六个工具和操作说明按 Agent 激活，不随父会话继承。缺少作用域注册能力时不公开业务工具。
- Host 注册 `asset-manager` 和六个 `asset_*` 工具（`asset_catalog`、`asset_tags`、`asset_search`、`asset_read`、`asset_plan`、`asset_receipt`）。用户入口是 DSH owner 的同源 POST `/local-assets/api/dispatch`，除图片上传外接收 `{action,input}`（上限 2 MiB），不从客户端输入获取 actor。Web 复用 DSH 身份，允许远程浏览器，Origin 必须匹配服务协议、请求 Host 和监听端口；Desktop 代理仍限本机。资产路径始终位于 DSH 主机。除成功取图外返回 `{ok:true,result}` 或 `{ok:false,error:{code,message}}`。
- `createService({root,bindings={}})` 创建串行 `dispatch(action,input={},actor='agent')`。`dispatch.close()` 卸载时关闭索引并清理内存态。忽略旧主机授权，迁移时移除规则中的 level 和 permissions。正式资产按全局和各库 required 并集校验，经验库另需原件。
- `Catalog` 从库 ID 数组重建 SQLite（schema v5），首次查询原子替换旧缓存，不转换清单或正文。按 ID 定位或按条件分页；重复 ID 不参与发现。资产行是 `{meta,rel,version,health}`，rel 为相对根目录的 POSIX 路径。版本取原始 YAML 字节 SHA-256，不是正文摘要或资产身份。
- `load` 校验描述文件；`publish` 无版本时仅新建，有版本时更新元数据及配图（经验库无证据草稿转正时可一次性附加受限日志 ZIP）；新建可携带单个正文文件及其 SHA-256。原始 ZIP 由 `inspectEvidence` 检查目录。`readEntry` 只读显式入口。`atomicConfig` 以 null 表示仅首次创建，否则须匹配配置原始字节 SHA-256。`readPending`/`savePending` 将待确认提案持久化到 `.system/pending.json`。服务元数据 JSON ≤2 MiB、单清单 YAML ≤4 MiB、待确认队列合计 ≤8 MiB，正文不入队。

## 配图
- Agent 不提交配图，`read` 不返回 `visuals`。用户 `search` 返回 `cover:{id,kind,count}` 而非完整清单。重复项选择 `updateId` 时保留目标原图和封面。
- 兼容旧数据：读取配置时忽略 `visualMode`，下次保存规则时移除。已保存的 `kind:steps` 条目按历史配图展示，不能新建或改写内容。旧版带自动配图的新建提案仅保留文字待审，单独补图的提案失效。
- owner 通过 `application/octet-stream` 和 `x-local-assets-upload:image` 上传，沿用同源与请求标记。`imagesEnabled` 表示解码能力。仅接受静态 PNG/JPEG/WebP，单张 ≤8 MiB、≤1600 万像素，单项 ≤8 张、≤32 MiB。校正方向、去元数据后暂存于 `.system/image-uploads/`，返回图片描述；`id` 作为 `uploadId` 使用，未绑定时有效 30 分钟，可用 `discardImage` 释放。绑定后随提案保留，确认、放弃或失效时清理。
- owner `plan` 顶层 `visuals:{items,coverId?}` 为完整有序替换，条目只接受本资产 `{id}` 或 `{uploadId}`，图片另可传 `caption`。空列表移除配图，省略整个字段表示不修改。托管图片存 `images/<id>.<format>`，先落文件后替换清单，更新中断后按 `.system/image-transaction.json` 与现存清单核对，只有未引用且摘要匹配的文件可回收。
- `image` 使用 `{id,imageId}`、`{token,imageId}` 或 `{uploadId,thumbnail:true}`，不接受路径。前两者传 `thumbnail:true` 获取最长边 192 像素的 WebP，否则返回处理后的展示图。成功返回 `no-store` 二进制；即使命中内存缓存也复核源文件及摘要。`intake` 不读取配图。

## 操作
- `catalog`：用户获取全局规则、各库及其规则和 `configVersion`、`bindingKeys`、`issues`、`pending`；Agent 获取新建策略 `global.agentCreateMode`、分类建议和合并后的库规则（单库 `tagPolicy.allowCandidateTags` 与 `dedup.enabled` 设为布尔值时覆盖全局，未设置时继承全局）。正式直写时 Agent 看到的各库新建要求始终为五要素和开启查重，不改写原规则。
- `search`：关键词、资产 ID（`id`）、库、多标签交集、状态、来源、分类、生命周期、分页；返回 `{items,total}`。Agent 搜 `discovery_text`（标题、摘要、备注、状态、来源、分类）与可见标签，不搜 `custom`；owner 的 `search_text` 另含 `custom` 深度 ≤8 的标量值，不含键名。两者同时匹配健康的托管 UTF-8 入口正文（≤4 MiB，排除疑似凭据、非文本、证据、经验库和外部引用）。非查重模式传 `q` 时，Agent 默认返回（可用 `matches:false` 关闭）、owner 需传 `matches:true` 启用 `matches:{metadataFields,bodyTotal,tokenCounts,windowTotal,truncated,items:[{line,endLine,offset,endOffset,count,tokens,snippet}]}`，复用 `indexableBody` 安全门禁并支持 `matchOffset`/`matchLimit`（默认 10，最多 50）。小写后分块 16,384 个 UTF-16 代码单元，尾部重叠 512，超长词按块序拼接检索。默认按标题命中优先、`updated_at DESC, rel ASC` 排序。
- 查重模式传 `groups`（2～3 组不同概念词）与可选 `tags`（词表为空时可省略或传 `[]`），不带范围过滤。组内交集，组间和标签并集，概念优先。Agent 获取十分钟内一次性 `dedupToken`，直接正式入库或目标库开启查重时新建（`op:create`）必传，`op:update` 无需传。
- `tags`：可见词数 ≤150 返回 `{total,tags}`，否则传 `library`、`keywords` 取 `{total,top,matches}`，两组各至多 30。默认仅名称和别名，`includeStats` 返回引用统计。冷启动候选词配额按“已引用的可见标准标签数 < 30”判定（不足 30 为 4，否则为 2）。用户 `manageTags` 要求当前 `tagVersion`。
- `read`：传 `id`，默认返回详情，`content:true` 请求受限文本入口，附加 `{text,sha256,totalBytes,nextOffset}`，摘要和长度对应完整 UTF-8 字节（包括 BOM）。`offset` 从 0 起，须为字符边界，`limit` 可选 4～262144 字节。Agent 默认每页 16 KiB（可显式传 limit 最高 256 KiB）；owner 默认整读。续读用 `nextOffset` 直到 null。Agent 不读取外部正文、新增的大文件须通过文本安全检查；永不返回证据或经验库正文。
- `plan`：新建传 `op:create`、`library`、`patch`（不含 `library`/`tags`），可选分类；仅用户可附 `sourceFile` 与 `evidence`。更新传 `op:update`、`id`、`version`、局部 `patch`。归档、恢复、转正传 `archive/restore/promote` 与 ID、版本（用户对经验库无证据草稿 `promote` 时可附 `sourceFile` 与 `evidence:true`）。直写成功返回 `committed: true` 与 `receipt`；需审批时返回 24 小时有效的提案令牌并持久化到 `.system/pending.json`。用户预览含前后差异、警告、来源文件及摘要。
- `commit`（Agent 工具名为 `asset_receipt`）：用户传 token 进行确认并执行；Agent 只能查已提交回执。`indexed:false` 表示文件已落盘，修复索引即可。用户可通过 `reject` 取消提案。
- `plan` 新增顶层 `library`、`alternativeLibrary`、`classificationReason`、`relatedAssets`（ID 列表）、`existingTags` 和 `candidateTags:[{name,reason}]`。旧 `patch.tags` 同样归一与限额。仅用户可传 `review:{targetLibrary|updateId,decisions:[{name,action,target?}]}` 给 `preview` 或 `commit`。动作 `create/alias_of/remove`。按根串行，在词表写入准备记录后以清单重命名为提交点，恢复时按新旧版本选择词表；非预期版本拒绝恢复。仅承诺本插件单进程下的逻辑原子性，不提供跨进程或外部写入保护。
- `configure`：仅用户，提交 `configVersion` 和 `library:{name}` 新建，或 `library:{id,name}` 改名。ID 自动分配。规则编辑提交 `configVersion` 和 `global` 或带 `id` 的 `library` 规则。保存后重查目录。`rebuild`：仅用户，从文件恢复索引并返回数量和问题。
