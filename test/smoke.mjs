// 冒烟测试：不联网，只测纯函数与插件装载
import assert from 'node:assert';
import { apply, coreUserText } from '../index.js';
import { acceptUserText } from '../lib/store.mjs';

// 1) 纯函数：过滤规则
assert.equal(acceptUserText('嗯'), false, '短应答不收');
assert.equal(acceptUserText('我帮你开了子agent'), false, '子代理自述不收');
assert.equal(acceptUserText('这是一条足够长的真人消息文本'), true, '足够长收');
assert.equal(coreUserText([{ type: 'text', text: '你好<system-reminder>噪声' }]), '你好'.slice(0,0) + '你好', '切掉合成段');
// 2) 插件装载：工具注册齐全，钩子可挂
const tools = {}; const handlers = {};
const ctx = { logger: { info(){}, warn(){} }, on: (n, f) => { handlers[n] = f; }, tools: { register: (t) => { tools[t.name] = t; } } };
apply(ctx);
assert.deepEqual(Object.keys(tools).sort(), ['link_conclusion_source', 'pointer_audit', 'transcript_archive_backfill']);
assert.equal(typeof handlers['session/event'], 'function');
// 3) 事件处理不炸（不触发真实网络：非 user 消息直接忽略）
handlers['session/event']({ id: 'test' }, { type: 'user/message', seq: 1, data: { source: { kind: 'runtime-context' }, content: [] } });
handlers['session/event']({ id: 'test' }, { type: 'user/message', seq: 2, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '短' }] } });
handlers['session/event']({ id: 'test' }, { type: 'assistant/message', seq: 3, data: { message: { content: [{ type: 'text', text: '回复' }] } } });
console.log('ALL TESTS PASSED');