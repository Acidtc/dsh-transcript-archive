// lib/filter.mjs —— 转储价值筛选（2026-12-30 加）
// 目标：纯寒暄不进宫殿，省信噪比；拿不准就保留（漏存有 palace-debt 兜底，错存没法撤）。
//
// 规则（本地零成本，不用 LLM）：
//   1. 有信号词 → 保留（决定/配置/报错/安装/删除/记忆指令等）
//   2. 用户输入 >= 30 字 → 保留（说得长一般有事）
//   3. 用户 <30 字 且 助手回复 <100 字 → 跳过（短问短答 = 寒暄/确认）
//   4. 其余 → 保留
// 配置：TA_FILTER=off 关闭筛选（回到全存模式）。

// 信号词：出现即视为有价值（按类分组，便于以后调）
const SIGNALS = [
  // 记忆指令
  '记住', '记一下', '存一下', '记住了', '别忘',
  // 决定/结论
  '决定', '定案', '就这么', '以后就', '结论', '方案定', '拍板',
  // 配置/操作类
  '升级', '更新', '安装', '装一下', '卸载', '删除', '删掉', '配置', '重启',
  // 问题/故障
  '报错', '失败', '问题', '为什么', '怎么', '如何', '怎么回事', 'bug',
  // 偏好/雷点
  '不喜欢', '别再', '以后不要', '注意', '小心', '雷',
  // 项目/任务
  '插件', '仓库', '项目', '任务', '代码', '文件', '改一下', '看看', '查一下',
];

export function isSmallTalk(userText, replyText) {
  const u = String(userText || '').trim();
  const r = String(replyText || '').trim();
  if (u.length >= 30) return false;
  for (const s of SIGNALS) { if (u.includes(s)) return false; }
  // 用户短 + 回复也短 → 寒暄
  if (r.length < 100) return true;
  return false;
}

export function filterEnabled() {
  return (process.env.TA_FILTER || '').toLowerCase() !== 'off';
}
