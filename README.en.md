# dsh-transcript-archive

[中文](README.md) | English

A DeepSeek Harness plugin: transcript archiving + pointer auditing + linking conclusions to their source (three in one).

> **Works alongside the [MemPalace](https://github.com/MemPalace/mempalace) memory palace** (MIT-licensed, installed separately).
> This plugin writes raw conversation transcripts into the palace created by MemPalace (wing=存档), and attaches source pointers to conclusions stored in the palace.

Found a problem? Open an [Issue](https://github.com/Acidtc/dsh-transcript-archive/issues).

## What it does

1. **Auto archiving**: hooks `session/event`, pairs a real user message (`source.kind === 'user'`) with the assistant's text reply, and stores the pair in the memory palace under `wing=存档 room=转储`. The body carries a leading header `〔时间=… 会话=… 轮次=…〕` (time / session / turn) followed by `【对话记录】` (`recall.mjs` excludes such dumps by default, so they don't pollute normal recall). De-duplicated via a ledger. (Since v0.1.1 new entries carry the header; older entries are unchanged.)
2. **Tool `transcript_archive_backfill`**: scans DSH session files and backfills real Q&A pairs after `since` (default: today). `dry: true` reports counts only.
3. **Tool `pointer_audit`**: scans every drawer pointer in MEMORY.md and index cards, reads them back, and compares label tokens — reports SUSPICIOUS / MISSING.
4. **Tool `link_conclusion_source`**: attaches a source pointer to a conclusion drawer (appends a line `原文出处：drawer_xxx` to the body), then reads it back to verify.

## Configuration (all optional)

| Variable | Default | Meaning |
|---|---|---|
| `TA_PALACE_MCP` | `http://127.0.0.1:19530/mcp` | Memory palace HTTP MCP endpoint |
| `TA_LEDGER` | `~/.mempalace/ledger/transcript_archived.jsonl` | Dedup ledger path |
| `TA_WING` / `TA_ROOM` | `存档` / `转储` | Target wing/room |
| `TA_MEM_DIR` | `$DSH_HOME/../.mnemon/runtime` | Directory holding MEMORY.md / USER.md for pointer auditing |
| `TA_SESSIONS_DIR` | `$DSH_HOME/sessions` | Session directory for backfill scanning |
| `TA_INDEX_CARDS` | (empty) | Comma-separated drawer ids of index cards to audit; when unset only MEMORY.md / USER.md are scanned |

Works out of the box with the defaults above.

## Value filter (added 2026-12-30, v0.2.0)

Pure small talk (short question, short answer) no longer enters the palace, improving signal-to-noise. Local rules, no LLM:

- Signal words (remember/save/decide/error/upgrade/install/delete/configure/why/plugin/repo...) → keep
- User input ≥30 chars → keep
- User <30 chars AND assistant reply <100 chars → skip (small talk)
- Unsure → keep (missing a save is covered by palace-debt; a wrong save can't be undone)

Skipped turns are also recorded in the ledger (src=plugin-skipped), so backfill won't rescan them. Set `TA_FILTER=off` to disable.

## Filtering (keeps the archive clean)

- Only sessions from the default workspace (directory name contains `deepseek-harness`) are archived; on-duty / automation workspaces are skipped
- A real user message must be ≥8 characters (`嗯`, `好的` etc. are dropped); sub-agent self-narration is excluded
- Host-injected synthetic blocks (skill bodies, runtime-context, compaction summaries) are stripped before the length check

## Installation

### Prerequisites
- DeepSeek Harness 0.2+ (tested by the author on 0.3.0-rc.4)
- A running HTTP MCP endpoint of a [MemPalace](https://github.com/MemPalace/mempalace) memory palace (default `http://127.0.0.1:19530/mcp`)

### Key config point: the dedup ledger lives next to the palace, not in `homedir()`

The dedup ledger defaults to the palace's `.mempalace` root, **not** `homedir()`:

```
$DSH_HOME/../memory_station/.mempalace/ledger/transcript_archived.jsonl
```

with `E:/memory_station/.mempalace/ledger/` as fallback. This keeps the plugin's ledger and the manually maintained ledger in one place no matter where DSH boots from.

Override with the `TA_LEDGER` env var (highest priority).

> **Pitfall hit on 2026-12-21**: v0.1.1 used `homedir()`, so the real runtime wrote to `C:\Users\<user>\.mempalace\` while the maintained ledger lived in `E:\memory_station\.mempalace\` — it looked like nothing was being archived, but the data had simply split into two ledgers. Fixed in v0.1.2.

### Option 1: local install
1. Put the plugin directory anywhere (e.g. `~/.dsh/local-plugins/dsh-transcript-archive`)
2. Edit the profile's `package.json` (`$DSH_HOME/profiles/desktop/package.json`):
   - add `"dsh-transcript-archive": "file:<absolute path to the plugin directory>"` to `dependencies`
   - add `"dsh-transcript-archive"` to the `dsh.profile.bundles` array
3. Run `pnpm install` in the profile directory (or `dsh plugin --profile desktop add <path>`)
4. Restart DSH

### Option 2: after npm / GitHub release
```
dsh plugin --profile desktop add dsh-transcript-archive
# or from GitHub:
dsh plugin --profile desktop add github:<username>/dsh-transcript-archive
```
Restart DSH.

### Verifying it works
Send a message of ≥8 characters and wait for the reply: the ledger (default `~/.mempalace/ledger/transcript_archived.jsonl`) should gain a line — or call the `pointer_audit` tool.

### Uninstall
Reverse the two steps (remove the dependency line, remove the bundles entry) + restart; the plugin directory can stay or go.

## Note: the `file:` protocol copies rather than links

`file:` dependencies are copied into `node_modules` by pnpm (not symlinked). After editing the source, re-run `pnpm install` or copy the source over manually — otherwise the old copy keeps running.
