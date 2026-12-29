# dsh-transcript-archive — 发布说明（0.1.0）

## 0.2.0（2026-12-30）

- 新增价值筛选层（lib/filter.mjs）：纯寒暄（短问短答）不再写宫殿，省信噪比。信号词/长输入/长回复均保留，拿不准一律保留。跳过轮次记 ledger（src=plugin-skipped / plugin-backfill-skipped），backfill 不重复扫。设 TA_FILTER=off 关闭。README 同步。
## 描述（仓库 About / 一句话）

中文长描述：
`DeepSeek Harness 对话转储插件：把真人输入+助手回复原样存进记忆宫殿 wing=存档（原文留存），附补转储、指针复核、结论挂原文出处三个工具。`

English（可选）：
`DeepSeek Harness plugin: archive real-user Q&A transcripts into a Memory Palace (wing=存档), plus backfill, pointer audit and source-linking tools.`

## 标签（GitHub Topics，建议）

`dsh-plugin` `deepseek-harness` `mempalace` `memory-palace` `transcript-archive` `dsh`

（另 package.json keywords 已有：dsh, deepseek-harness, dsh-plugin, memory, palace, mempalace, transcript）

## 安装说明（给用户的 README 片段）

### 前置
- DeepSeek Harness 0.2+（作者在 0.3.0-rc.4 上实测；2026-12-29 已在 0.4.0-rc.1 上验证可用）
- 记忆宫殿 HTTP MCP 服务在跑（默认 `http://127.0.0.1:19530/mcp`）

### 方式一：本地安装（现在就能用）
1. 把插件目录放到 `~/.dsh/local-plugins/dsh-transcript-archive`（或任意路径）
2. 编辑 `$DSH_HOME/profiles/desktop/package.json`：
   - `dependencies` 加 `"dsh-transcript-archive": "file:~/.dsh/local-plugins/dsh-transcript-archive"`
   - `dsh.profile.bundles` 数组加 `"dsh-transcript-archive"`
3. 在 profile 目录跑一次 `pnpm install`（或 `dsh plugin --profile desktop add <路径>`）
4. 重启 DSH，看到日志 `transcript-archive: 已装载` 即成功

### 方式二：npm / GitHub 发布后
```
dsh plugin --profile desktop add dsh-transcript-archive
# 或从 GitHub：
dsh plugin --profile desktop add github:<你的用户名>/dsh-transcript-archive
```
重启 DSH 生效。

### 环境变量（可选）
见 README 的「配置」表。

### 验证是否生效
- 发一句 ≥8 个字的消息，助手回复后看 `~/.mempalace/ledger/transcript_archived.jsonl` 是否多一行，或调 `pointer_audit` 工具。

## 发布前检查清单
- [ ] 清理后的版本已同步到 node_modules（已做）
- [ ] 重启 DSH 后日志确认无调试输出（待做）
- [ ] 建 GitHub 仓库、push、打 tag v0.1.0
- [ ] （可选）npm publish