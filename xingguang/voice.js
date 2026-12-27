(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.XingguangVoice = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const DIGITS = { '零':0,'〇':0,'一':1,'二':2,'两':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9 };
  function cnNum(s) {
    s = String(s || '').trim();
    if (/^\d+(\.\d+)?$/.test(s)) return s;
    if (!/^[零〇一二两三四五六七八九十百千点]+$/.test(s)) return null;
    if (s.includes('点')) {
      const p = s.split('点');
      const a = cnNum(p[0]); if (a === null) return null;
      let frac = '';
      for (const ch of (p[1] || '')) { if (!(ch in DIGITS)) return null; frac += DIGITS[ch]; }
      return a + '.' + frac;
    }
    let total = 0, section = 0, num = null;
    const units = { '十':10,'百':100,'千':1000 };
    for (const ch of s) {
      if (ch in DIGITS) num = DIGITS[ch];
      else if (ch in units) {
        const u = units[ch];
        section += (num === null ? 1 : num) * u;
        num = null;
      } else return null;
    }
    total = section + (num || 0);
    return String(total);
  }
  function normalizeMath(text) {
    let t = String(text || '')
      .replace(/乘以|乘/g, '*').replace(/除以|除/g, '/')
      .replace(/加上|加/g, '+').replace(/减去|减/g, '-')
      .replace(/等于多少|等于几|是多少|得多少/g, '');
    t = t.replace(/[零〇一二两三四五六七八九十百千点]+/g, m => {
      const n = cnNum(m); return n === null ? m : n;
    });
    return t;
  }
  // Returns {action, text?, mode?, confirm?}
  function parseCommand(raw) {
    const text = String(raw || '').trim().replace(/[。！？!?，,]+$/g, '');
    if (!text) return { action: 'empty' };
    let m;
    if (/^(停止朗读|别读了|不要读了|安静)$/.test(text)) return { action: 'stopSpeak', text };
    if (/^(打开朗读|开启朗读|朗读打开)$/.test(text)) return { action: 'voiceOn', text };
    if (/^(关闭朗读|关掉朗读|朗读关闭)$/.test(text)) return { action: 'voiceOff', text };
    if (/^(清空聊天|清除聊天|清空记录)$/.test(text)) return { action: 'clearChat', text, confirm: true };
    m = text.match(/^(?:切换到|切到|换到|开启|打开)?(普通|开放|无限)(?:档|模式|权限)?$/);
    if (m && /(切换|切到|换到|开启|打开|档|模式|权限)/.test(text)) {
      return { action: 'setMode', mode: m[1], text, confirm: m[1] === '无限' };
    }
    m = text.match(/^记住[:：]?\s*(.+)$/);
    if (m) {
      let body = m[1].trim();
      if (!/[:：]/.test(body) && !body.includes('是')) body = body;
      return { action: 'chat', text: '记住：' + body.replace(/^我的/, '我的') };
    }
    if (/^(算|计算|帮我算)/.test(text) || /[0-9零一二三四五六七八九十].*(加|减|乘|除|\+|-|\*|\/)/.test(text)) {
      const expr = normalizeMath(text.replace(/^(帮我)?(算一下|计算|算)/, ''));
      return { action: 'chat', text: '算 ' + expr.trim() };
    }
    if (/军考/.test(text)) return { action: 'chat', text: /科目|考什么|考哪些/.test(text) ? '军考科目' : text };
    if (/规划|计划/.test(text)) return { action: 'chat', text };
    return { action: 'chat', text };
  }
  function emotionOf(text) {
    const t = String(text || '');
    if (/累|困|疲惫|难过|伤心|压力|焦虑|不想学/.test(t)) return 'care';
    if (/开心|高兴|成功|完成|跑了|坚持|进步|棒/.test(t)) return 'happy';
    if (/为什么|怎么|如何|规划|计划|思考|分析/.test(t)) return 'think';
    return 'idle';
  }
  return { parseCommand, normalizeMath, cnNum, emotionOf };
});
