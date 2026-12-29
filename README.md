# dsh-transcript-archive

中文 | [English](README.en.md)

DeepSeek Harness 插件：对话转储 + 指针复核 + 结论挂原文指针（三合一）。

> **配套 [MemPalace](https://github.com/MemPalace/mempalace) 记忆宫殿使用**（MIT 开源，另装）。
> 本插件把对话原文写进 MemPalace 建的宫殿（wing=存档），并给宫殿里的结论挂原文出处指针。

有问题直接提 [Issue](https://github.com/Acidtc/dsh-transcript-archive/issues)。

## 做什么

1. **自动转储**：挂 `session/event`，真人输入（`source.kind === 'user'`）加助手文本回复凑成问答对，写进记忆宫殿 `wing=存档 room=转储`。正文头部带 `〔时间=… 会话=… 轮次=…〕`，随后是 `【对话记录】`（`recall.mjs` 默认排除这类转储，不污染默认召回）。ledger 去重。（v0.1.1 起新写入的条目带头部；旧条目保持原样。）
2. **工具 `transcript_archive_backfill`**：扫描 DSH session 文件，补转 `since`（默认今天）之后的真人问答。`dry: true` 只报数。
3. **工具 `pointer_audit`**：扫 MEMORY.md + 索引卡里的所有 drawer 指针，读回比对标签词元，报 SUSPICIOUS / MISSING。
4. **工具 `link_conclusion_source`**：给一条结论抽屉挂原文出处指针（正文末尾追加一行 `原文出处：drawer_xxx`），改完回读验证。

## 配置（环境变量，全部可选）

| 变量 | 默认 | 说明 |
|---|---|---|
| `TA_PALACE_MCP` | `http://127.0.0.1:19530/mcp` | 记忆宫殿 HTTP MCP 地址 |
| `TA_LEDGER` | `~/.mempalace/ledger/transcript_archived.jsonl` | 去重 ledger 路径 |
| `TA_WING` / `TA_ROOM` | `存档` / `转储` | 写入的 wing/room |
| `TA_MEM_DIR` | `$DSH_HOME/../.mnemon/runtime` | 指针复核读的 MEMORY.md/USER.md 目录 |
| `TA_SESSIONS_DIR` | `$DSH_HOME/sessions` | 补转储扫描的 session 目录 |
| `TA_INDEX_CARDS` | （空） | 指针复核要扫的索引卡 drawer id，逗号分隔；不配只扫 MEMORY.md/USER.md |

不配也能跑（用上面默认值）。

## 价值筛选（2026-12-30 加，v0.2.0）

纯寒暄（短问短答）不再进宫殿，省信噪比。本地规则零成本，不用 LLM：

- 有信号词（记住/存/决定/报错/升级/安装/删除/配置/为什么/插件/仓库…）→ 保留
- 用户输入 ≥30 字 → 保留
- 用户 <30 字 且 助手回复 <100 字 → 跳过（寒暄）
- 拿不准 → 保留（漏存有 palace-debt 兜底，错存没法撤）

跳过的轮次也记 ledger（src=plugin-skipped），backfill 不会重复扫。设 `TA_FILTER=off` 回到全存模式。

## 过滤（防脏数据）

- 只收默认工作区（目录名含 `deepseek-harness`）的会话；不收值班/自动化工作区
- 真人文本 ≥8 字才收（「嗯」「好的」不收）；排除子代理自述
- 宿主注入的合成段落（技能正文、runtime-context、压缩摘要）先切掉再判

## 安装

### 前置
- DeepSeek Harness 0.2+（作者在 0.3.0-rc.4 上实测；2026-12-29 已在 0.4.0-rc.1 上验证可用）
- [MemPalace](https://github.com/MemPalace/mempalace) 记忆宫殿的 HTTP MCP 服务在跑（默认 `http://127.0.0.1:19530/mcp`）

### 配置关键点：ledger 路径必须跟记忆宫殿同盘

去重 ledger 默认**不是** `homedir()`（那会落到 `C:\Users\<用户>\.mempalace\`），而是跟着记忆宫殿的 `.mempalace` 根走：

```
$DSH_HOME/../memory_station/.mempalace/ledger/transcript_archived.jsonl
```

兜底是 `E:/memory_station/.mempalace/ledger/`。这样不管 DSH 从哪启动，写入的 ledger 都和手工维护的 ledger 在同一份，不会分家。

想自定义就用 `TA_LEDGER` 环境变量（优先级最高）。

> **踩过的坑（2026-12-21）**：v0.1.1 用 `homedir()` 当默认路径，真实运行时写进了 `C:\Users\<user>\.mempalace\`，跟 `E:\memory_station\.mempalace\` 分家——表面上「没写入」，实际写去了另一份 ledger，两边数据对不上。v0.1.2 修掉。

### 方式一：本地安装
1. 把插件目录放到任意路径（如 `~/.dsh/local-plugins/dsh-transcript-archive`）
2. 编辑 profile 的 `package.json`（`$DSH_HOME/profiles/desktop/package.json`）：
   - `dependencies` 加 `"dsh-transcript-archive": "file:<插件目录绝对路径>"`
   - `dsh.profile.bundles` 数组加 `"dsh-transcript-archive"`
3. 在 profile 目录跑一次 `pnpm install`（或 `dsh plugin --profile desktop add <路径>`）
4. 重启 DSH 生效

### 方式二：npm / GitHub 发布后
```
dsh plugin --profile desktop add dsh-transcript-archive
# 或从 GitHub：
dsh plugin --profile desktop add github:<用户名>/dsh-transcript-archive
```
重启 DSH 生效。

### 验证是否生效
发一句 ≥8 个字的消息，助手回复后看 ledger 是否多一行（默认 `~/.mempalace/ledger/transcript_archived.jsonl`），或调 `pointer_audit` 工具。

### 卸载
反向两步（删依赖行、删 bundles 项）+ 重启；插件目录可留可删。

## 注意：file: 协议是拷贝不是链接

`file:` 依赖被 pnpm 拷贝进 `node_modules`（不是软链）。改完源码要重新 `pnpm install` 或手动把源码拷贝过去，否则运行的是旧副本。