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

// 4) 筛选层（2026-12-30 加）
import { isSmallTalk, filterEnabled } from '../lib/filter.mjs';
assert.equal(isSmallTalk('好的', '好的，没问题。'), true, '短问短答=寒暄');
assert.equal(isSmallTalk('晚安，我去睡了', '晚安。'), true, '寒暄跳过');
assert.equal(isSmallTalk('我更新了 你把该做的做了', '（长回复……'.repeat(20)), false, '短指令长回复=保留');
assert.equal(isSmallTalk('这个先存下 万一复杂任务你可以提醒我用这个插件', ''), false, '有「存」信号=保留');
assert.equal(isSmallTalk('这是一段超过三十个字的输入，说了很多具体的事情和细节，绝对不是寒暄', ''), false, '长输入=保留');
assert.equal(isSmallTalk('报错了 怎么回事', ''), false, '有「报错」信号=保留');
assert.equal(filterEnabled(), true, '默认开筛选');

console.log('ALL TESTS PASSED');