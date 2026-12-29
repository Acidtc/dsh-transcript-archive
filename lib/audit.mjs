// lib/audit.mjs —— 指针复核 / 结论挂原文指针 / 补转储
import { isSmallTalk, filterEnabled } from './filter.mjs';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { zstdDecompressSync } from 'node:zlib';
import { callLoose, appendDone, WING, ROOM, acceptUserText, transcriptBody } from './store.mjs';

const MEM_DIR = process.env.TA_MEM_DIR || '';
// 索引卡 drawer id 列表从环境变量 TA_INDEX_CARDS 读（逗号分隔）；不配就只扫 MEMORY.md/USER.md。
export const INDEX_CARD_IDS = (process.env.TA_INDEX_CARDS || '').split(',').map(s => s.trim()).filter(Boolean);

const STOP = new Set(['drawer','idx','view','text','get','card','wiki','the','and','of','for','to','in','on','with','this','that','was','are','not','from','by','as','at','be','it','if','or','an','is']);
function tokens(s) {
  const out = new Set();
  for (const w of String(s).toLowerCase().match(/[a-z][a-z0-9_-]{2,}/g) || []) if (!STOP.has(w)) out.add(w);
  const zh = String(s).replace(/[^\u4e00-\u9fff]/g, '');
  for (let i = 0; i + 2 <= zh.length; i++) out.add(zh.slice(i, i + 2));
  return [...out];
}

function labelAfter(text, idx, id) {
  const tail = text.slice(idx + id.length, idx + id.length + 80);
  return tail.split('\n')[0].replace(/[|｜\-—:：,，。]/g, ' ').trim();
}

export async function pointerAudit() {
  const checks = [];
  for (const f of ['MEMORY.md', 'USER.md']) {
    const p = MEM_DIR + '/' + f;
    if (!existsSync(p)) continue;
    const text = readFileSync(p, 'utf8');
    const re = /\b((?:drawer|diary)_[A-Za-z0-9_\-]*?[0-9a-f]{12,})\b/g;
    for (const m of text.matchAll(re)) checks.push({ source: f, id: m[1], label: labelAfter(text, m.index, m[1]) });
  }
  for (const id of INDEX_CARD_IDS) {
    const g = await callLoose('mempalace_get_drawer', { drawer_id: id });
    if (!g || !g.content) { checks.push({ source: '索引卡', id, label: '(读不到)', broken: true }); continue; }
    const text = g.content;
    const re = /\b((?:drawer|diary)_[A-Za-z0-9_\-]*?[0-9a-f]{12,})\b/g;
    for (const m of text.matchAll(re)) { if (m[1] === id) continue; checks.push({ source: '索引卡:' + id.slice(0, 28), id: m[1], label: labelAfter(text, m.index, m[1]) }); }
  }
  const rows = [];
  let ok = 0, susp = 0, miss = 0;
  for (const c of checks) {
    const g = await callLoose('mempalace_get_drawer', { drawer_id: c.id });
    if (!g || !g.content) { rows.push({ ...c, st: 'MISSING' }); miss++; continue; }
    const toks = tokens(c.label);
    const body = String(g.content).toLowerCase();
    if (!toks.length) { rows.push({ ...c, st: 'OK', detail: '无标签' }); ok++; continue; }
    const hit = toks.filter(t => body.includes(t)).length;
    if (!hit) { rows.push({ ...c, st: 'SUSPICIOUS', detail: '0/' + toks.length }); susp++; }
    else { rows.push({ ...c, st: 'OK', detail: hit + '/' + toks.length }); ok++; }
  }
  const lines = ['指针复核 ' + checks.length + ' 个：OK ' + ok + ' / SUSPICIOUS ' + susp + ' / MISSING ' + miss];
  for (const r of rows.filter(r => r.st !== 'OK')) lines.push('  ' + r.st + ' ' + r.id.slice(0, 66) + ' ← ' + r.source + ' 「' + r.label.slice(0, 32) + '」 ' + (r.detail || ''));
  return lines.join('\n');
}

export async function linkSource(conclusionId, sourceId) {
  if (!conclusionId || !sourceId) return '需要 conclusion_id 和 source_id';
  const a = await callLoose('mempalace_get_drawer', { drawer_id: conclusionId });
  if (!a || !a.content) return '结论抽屉读不到：' + conclusionId;
  const b = await callLoose('mempalace_get_drawer', { drawer_id: sourceId });
  if (!b || !b.content) return '原文抽屉读不到：' + sourceId;
  const mark = '原文出处：' + sourceId;
  if (String(a.content).includes(sourceId)) return '该结论已挂过这个原文指针，不重复写。';
  const newContent = String(a.content).trimEnd() + '\n\n' + mark + '（对话转储，wing=存档 room=转储）';
  const u = await callLoose('mempalace_update_drawer', { drawer_id: conclusionId, content: newContent });
  if (!u || u.success === false) return '写入失败：' + JSON.stringify(u).slice(0, 160);
  const v = await callLoose('mempalace_get_drawer', { drawer_id: conclusionId });
  return v && v.content && String(v.content).includes(sourceId) ? ('已挂原文指针：' + conclusionId + ' → ' + sourceId) : '写入后读回未见指针，请检查。';
}

const SESSIONS_DIR = process.env.TA_SESSIONS_DIR || join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'sessions');
export async function backfill(ctx, { since, dry }, done) {
  const sinceMs = new Date(String(since) + 'T00:00:00+08:00').getTime();
  if (!Number.isFinite(sinceMs)) return 'since 日期无效：' + since;
  const files = [];
  for (const top of readdirSync(SESSIONS_DIR)) {
    if (!String(top).includes('deepseek-harness')) continue;
    const topPath = join(SESSIONS_DIR, top);
    let st; try { st = statSync(topPath); } catch { continue; }
    if (!st.isDirectory()) continue;
    for (const name of readdirSync(topPath)) {
      const sp = join(topPath, name);
      let ss; try { ss = statSync(sp); } catch { continue; }
      if (!ss.isDirectory()) continue;
      const zf = join(sp, 'session.v4.jsonl.zstd');
      if (existsSync(zf)) files.push({ id: name, file: zf });
    }
  }
  let wrote = 0, skipped = 0, scanned = 0;
  for (const f of files) {
    scanned++;
    let txt; try { txt = zstdDecompressSync(readFileSync(f.file)).toString('utf8'); } catch { continue; }
    const lines = txt.split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    const pairs = [];
    let lastUser = null;
    for (const l of lines) {
      if (l.type === 'user/message' && l.data && l.data.source && l.data.source.kind === 'user') {
        const c = l.data.content;
        const text = Array.isArray(c) ? c.filter(x => x.type === 'text').map(x => x.text || '').join('\n').trim() : '';
        if (text && (l.time || 0) >= sinceMs && acceptUserText(text)) lastUser = { seq: l.seq || 0, text, time: l.time || 0 };
      } else if (l.type === 'assistant/message' && lastUser) {
        const c = (l.data && l.data.message && l.data.message.content) || [];
        const text = Array.isArray(c) ? c.filter(x => x.type === 'text').map(x => x.text || '').join('\n').trim() : '';
        if (text) { pairs.push({ ...lastUser, reply: text, replySeq: l.seq || 0 }); lastUser = null; }
      } else if (l.type === 'turn/end' && lastUser) { pairs.push({ ...lastUser, reply: '' }); lastUser = null; }
    }
    if (lastUser) pairs.push({ ...lastUser, reply: '' });
    for (const d of pairs) {
      const key = f.id + '|' + d.seq;
      if (done.has(key)) { skipped++; continue; }
      if (dry) { wrote++; continue; }
      if (filterEnabled() && isSmallTalk(d.text, d.reply)) {
        done.add(key);
        appendDone({ k: key, ts: d.time || Date.now(), session: f.id, seq: d.seq, drawer: '', src: 'plugin-backfill-skipped' });
        continue;
      }
      const body = transcriptBody(f.id, d.time, d.seq, d.text, d.reply);
      const r = await callLoose('mempalace_add_drawer', { wing: WING, room: ROOM, content: body });
      if (r && r.success !== false && !r.__rpcError) {
        wrote++; done.add(key);
        appendDone({ k: key, ts: d.time || Date.now(), session: f.id, seq: d.seq, drawer: r.drawer_id || '', src: 'plugin-backfill' });
      } else skipped++;
    }
  }
  return '补转储（since ' + since + '）：扫描会话 ' + scanned + '，' + (dry ? '待写 ' : '已写 ') + wrote + '，已存跳过 ' + skipped;
}