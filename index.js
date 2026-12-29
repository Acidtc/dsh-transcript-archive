// dsh-transcript-archive — 对话转储 + 指针复核 + 结论挂原文指针（三合一）
// 2026-12-21 定案：整合成一个插件
//
// 做什么：
//   A. 自动转储：挂 session/event，真人输入(source.kind==='user') + 助手文本回复凑成问答对，
//      写进记忆宫殿 wing=存档 room=转储（正文【对话记录】开头，recall 默认排除）。ledger 去重。
//   B. 工具 transcript_archive_backfill：补转昨天/历史（扫描 DSH session 文件，只补 since 之后的）
//   C. 工具 pointer_audit：指针复核（扫 MEMORY.md + 索引卡，读回比对标签词元）
//   D. 工具 link_conclusion_source：给结论抽屉挂「原文出处指针」（在结论正文末尾加一行指向存档抽屉）
//
// 安全：所有钩子 try/catch；写宫殿失败只记日志不回调；不改宿主其它组件。
import { callLoose, appendDone, loadDone, acceptUserText, describeDrawer, transcriptBody, WING, ROOM, LEDGER } from './lib/store.mjs';
import { isSmallTalk, filterEnabled } from './lib/filter.mjs';

import { pointerAudit, linkSource, backfill } from './lib/audit.mjs';

const name = 'transcript-archive';
const inject = ['systemPrompt'];

const TEXT_OUTPUT = { type: 'text' };

/** 从 content 块里取正文（图片、附件块忽略）。 */
function textOfBlocks(blocks) {
  if (typeof blocks === 'string') return blocks;
  if (!Array.isArray(blocks)) return '';
  return blocks.filter(b => b && b.type === 'text').map(b => String(b.text || '')).join('\n');
}

/** 宿主追加的合成段落先切掉，只看真人那一段。（与 dsh-palace-debt 同款判断） */
const SYNTHETIC_MARKERS = [
  '<skill_content', '<system-reminder', 'MNEMON RUNTIME MEMORY SNAPSHOT', 'Current runtime context',
  '[Compressed conversation section]', '执行任务时维护任务进度文件', '[SCHEDULE REMINDER]',
];
export function coreUserText(blocks) {
  let t = textOfBlocks(blocks);
  for (const m of SYNTHETIC_MARKERS) { const i = t.indexOf(m); if (i >= 0) t = t.slice(0, i); }
  return t.trim();
}

function nowLocalYmd() {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  const p = n => String(n).padStart(2, '0');
  return d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate());
}

export function apply(ctx) {
  const pending = new Map(); // sid -> { seq, text, time }
  const done = loadDone();
  let flushing = false;

  async function archiveOne(sid, turn, reply, replySeq) {
    const key = sid + '|' + turn.seq;
    if (done.has(key)) return false;
    if (filterEnabled() && isSmallTalk(turn.text, reply)) {
      done.add(key); // 寒暄也记账，避免 backfill 重复扫
      appendDone({ k: key, ts: turn.time || Date.now(), session: sid, seq: turn.seq, replySeq: replySeq || 0, drawer: '', src: 'plugin-skipped' });
      ctx.logger?.info?.('transcript-archive: 寒暄跳过 ' + String(turn.text || '').slice(0, 20));
      return false;
    }
    const body = transcriptBody(sid, turn.time, turn.seq, turn.text, reply);
    const r = await callLoose('mempalace_add_drawer', { wing: WING, room: ROOM, content: body });
    if (r && r.success !== false && !r.__rpcError) {
      done.add(key);
      appendDone({ k: key, ts: turn.time || Date.now(), session: sid, seq: turn.seq, replySeq: replySeq || 0, drawer: r.drawer_id || '', src: 'plugin' });
      ctx.logger?.info?.('transcript-archive: 已存 ' + (r.drawer_id || '').slice(0, 40));
      return true;
    }
    ctx.logger?.warn?.('transcript-archive: 写入失败 ' + describeDrawer(r));
    return false;
  }

  function onEvent(session, event) {
    try {
      if (!event || !event.type) return;
      const sid = String(session && session.id || '');
      if (!sid) return;
      if (event.type === 'user/message') {
        if (event.data?.source?.kind !== 'user') return;
        const text = coreUserText(event.data.content);
        if (!acceptUserText(text)) return;
        pending.set(sid, { seq: event.seq || 0, text, time: event.time || 0 });
        return;
      }
      if (event.type === 'assistant/message') {
        const turn = pending.get(sid);
        if (!turn) return;
        const c = event.data?.message?.content || [];
        const reply = textOfBlocks(c);
        if (!reply) return;
        pending.delete(sid);
        archiveOne(sid, turn, reply, event.seq || 0).catch(() => {});
        return;
      }
      if (event.type === 'turn/end') {
        const turn = pending.get(sid);
        if (!turn) return;
        pending.delete(sid);
        archiveOne(sid, turn, '', event.seq || 0).catch(() => {});
      }
    } catch (e) {
      ctx.logger?.warn?.('transcript-archive: onEvent error ' + String(e && e.message || e));
    }
  }

  ctx.on('session/event', onEvent);

  // 工具登记：补转储 / 指针复核 / 结论挂原文指针
  try {
    ctx.tools?.register?.({
      name: 'transcript_archive_backfill',
      description: '补转储：扫描 DSH session 文件，把 since（默认今天，YYYY-MM-DD）之后的真人问答补进记忆宫殿 wing=存档 room=转储。dry=true 只报数不写。',
      parameters: { type: 'object', properties: { since: { type: 'string' }, dry: { type: 'boolean' } }, additionalProperties: false },
      output: { type: 'text' },
      async execute(args) { return await backfill(ctx, { since: String(args?.since || nowLocalYmd()), dry: args?.dry === true }, done); },
    });
    ctx.tools?.register?.({
      name: 'pointer_audit',
      description: '指针复核：扫 MEMORY.md + 索引卡里的 drawer 指针，读回比对标签与内容是否沾边（判 SUSPICIOUS / MISSING）。',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      output: { type: 'text' },
      async execute() { return await pointerAudit(); },
    });
    ctx.tools?.register?.({
      name: 'link_conclusion_source',
      description: '给结论抽屉挂「原文出处指针」：在结论正文末尾追加一行原文出处指向 wing=存档 的原文抽屉。',
      parameters: { type: 'object', properties: { conclusion_id: { type: 'string' }, source_id: { type: 'string' } }, required: ['conclusion_id', 'source_id'], additionalProperties: false },
      output: { type: 'text' },
      async execute(args) { return await linkSource(String(args?.conclusion_id || ''), String(args?.source_id || '')); },
    });
    ctx.logger?.info?.('transcript-archive: 已装载（自动转储 session/event + 3 个工具）');
  } catch (e) {
    ctx.logger?.warn?.('transcript-archive: 工具注册失败 ' + String(e && e.message || e));
  }
}

export { name, inject };