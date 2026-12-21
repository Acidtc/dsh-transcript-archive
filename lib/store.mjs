// lib/store.mjs —— 与记忆宫殿通讯 + 去重 ledger（路径经环境变量可配）
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const PALACE_MCP = process.env.TA_PALACE_MCP || 'http://127.0.0.1:19530/mcp';
// ledger 默认跟着记忆宫殿的 .mempalace 根走：优先 DSH_HOME，找不到就落到 E:/memory_station（本机实盘）。
// 旧版用 homedir() 会让真实运行时写到 C:\Users\<user>\.mempalace，跟手工维护的 E:\memory_station 分家（2026-12-21 踩过）。
const DSH_HOME = process.env.DSH_HOME || '';
const MEMPALACE_ROOT = process.env.TA_MEMPALACE_ROOT
  || (DSH_HOME ? join(DSH_HOME, '..', 'memory_station', '.mempalace') : '')
  || 'E:/memory_station/.mempalace';
export const LEDGER = process.env.TA_LEDGER || join(MEMPALACE_ROOT, 'ledger', 'transcript_archived.jsonl');
export const WING = process.env.TA_WING || '存档';
export const ROOM = process.env.TA_ROOM || '转储';

let rpcId = 0;
export async function callLoose(name, args = {}, timeoutMs = 20000) {
  try {
    const res = await fetch(PALACE_MCP, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: ++rpcId, method: 'tools/call', params: { name, arguments: args } }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const raw = await res.text();
    const txt = raw.trim();
    let env = null;
    if (txt[0] === '{') { try { env = JSON.parse(txt); } catch {} }
    if (!env) {
      const sse = txt.split('\n').filter(l => l.startsWith('data: ')).map(l => l.slice(6)).join('');
      if (sse) { try { env = JSON.parse(sse); } catch {} }
    }
    if (!env) return { __parseError: true };
    if (env.error) return { __rpcError: env.error };
    const text = env.result && env.result.content && env.result.content[0] && env.result.content[0].text;
    if (typeof text !== 'string') return { __parseError: true };
    try { return JSON.parse(text); } catch { return { text }; }
  } catch (e) { return { __rpcError: String(e && e.message || e) }; }
}

export function loadDone() {
  const set = new Set();
  if (!existsSync(LEDGER)) return set;
  for (const line of readFileSync(LEDGER, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try { const e = JSON.parse(line); if (e && e.k) set.add(e.k); } catch {}
  }
  return set;
}

export function appendDone(rec) { appendFileSync(LEDGER, JSON.stringify(rec) + '\n'); }

export function acceptUserText(text) {
  const t = String(text || '').trim();
  if (!t || t.length < 8) return false;
  if (t.includes('我帮你开了')) return false;
  return true;
}

/** 转储正文头：时间 + 会话 + 轮次（新写入的条目从 v0.1.1 起带这个头，旧条目不动）。 */
export function formatHeader(session, time, seq) {
  const t = Number(time) || 0;
  let stamp = '';
  if (t > 0) {
    try { stamp = new Date(t).toISOString(); } catch { stamp = String(t); }
  }
  const parts = [];
  if (stamp) parts.push('时间=' + stamp);
  if (session) parts.push('会话=' + String(session));
  if (seq) parts.push('轮次=' + seq);
  return parts.length ? '〔' + parts.join(' ') + '〕\n' : '';
}

export function transcriptBody(session, time, seq, userText, reply) {
  return formatHeader(session, time, seq) + '【对话记录】' + userText + (reply ? '\n\n' + reply : '');
}

export function describeDrawer(r) {
  if (!r || r.__rpcError) return 'rpc error: ' + JSON.stringify(r && r.__rpcError || '').slice(0, 160);
  return r.success === true ? ('drawer=' + (r.drawer_id || '?')) : ('fail: ' + JSON.stringify(r).slice(0, 160));
}