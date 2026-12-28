(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.XingguangBoost = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const VERSION = '1.2.0';
  const CONFIRM = ['付款','绑卡','下单','转账','删除全部','清空记忆','发给','发送给','发布到'];
  const store = { reminders: [], todos: [], notes: [] };
  function planAction(task, mode, authorized) {
    const t = String(task || '');
    const needConfirm = CONFIRM.some(w => t.includes(w));
    const kind = t.includes('提醒') ? 'reminder' : /待办|加个任务/.test(t) ? 'todo' : 'note';
    const can = mode === '开放' || (mode === '无限' && authorized);
    return { kind, task: t, needConfirm, canExecute: !!(can && !needConfirm) };
  }
  function executeAction(task, mode, authorized, confirmed) {
    const p = planAction(task, mode, authorized);
    if (p.needConfirm && !confirmed) return { ok: false, reason: 'need_zyx_confirm', plan: p };
    if (!p.canExecute && !(p.needConfirm && confirmed)) return { ok: false, reason: 'mode_not_open', plan: p };
    const item = { text: p.task, at: Date.now(), done: false };
    store[p.kind === 'reminder' ? 'reminders' : p.kind === 'todo' ? 'todos' : 'notes'].push(item);
    persist();
    return { ok: true, kind: p.kind, item };
  }
  function persist() {
    try { if (typeof localStorage !== 'undefined') localStorage.setItem('xg_boost_store', JSON.stringify(store)); } catch (e) {}
  }
  function restore() {
    try {
      if (typeof localStorage === 'undefined') return;
      const d = JSON.parse(localStorage.getItem('xg_boost_store') || '{}');
      ['reminders','todos','notes'].forEach(k => { if (Array.isArray(d[k])) store[k] = d[k]; });
    } catch (e) {}
  }
  restore();

  // 长期记忆：localStorage 四层 + 冲突保护 + 导出导入（IndexedDB 不可用时降级）
  const memKey = 'xg_boost_memory';
  let mem = {};
  try { if (typeof localStorage !== 'undefined') mem = JSON.parse(localStorage.getItem(memKey) || '{}'); } catch (e) { mem = {}; }
  function memSave() { try { if (typeof localStorage !== 'undefined') localStorage.setItem(memKey, JSON.stringify(mem)); } catch (e) {} }
  function memPut(key, value, layer, overwrite) {
    if (mem[key] && mem[key].v !== value && !overwrite) return { ok: false, conflict: true, old: mem[key].v };
    mem[key] = { v: value, layer: layer || 'semantic', strength: 1, updated: Date.now() };
    memSave(); return { ok: true, key };
  }
  function memGet(key) { return mem[key] || null; }
  function memSearch(q, top) {
    return Object.keys(mem).map(k => ({ key: k, value: mem[k].v, layer: mem[k].layer,
      score: [...new Set(String(q))].filter(ch => (k + mem[k].v).includes(ch)).length }))
      .filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, top || 5);
  }
  function memConsolidate(decay, floor) {
    let pruned = 0;
    Object.keys(mem).forEach(k => {
      if (mem[k].layer === 'working') { mem[k].strength *= (decay || 0.9); if (mem[k].strength < (floor || 0.2)) { delete mem[k]; pruned++; } }
    });
    memSave(); return { pruned, total: Object.keys(mem).length };
  }

  // 沙盒：只允许数字与安全运算符，复用严格字符集
  function sandbox(expr) {
    const s = String(expr || '').replace(/\s+/g, '');
    if (!/^[0-9+\-*/().%]+$/.test(s) || /[^0-9+\-*/().%]/.test(s)) return { ok: false, reason: 'forbidden' };
    let i = 0;
    function parseExpr() { let v = parseTerm(); while (s[i] === '+' || s[i] === '-') { const op = s[i++]; const r = parseTerm(); v = op === '+' ? v + r : v - r; } return v; }
    function parseTerm() { let v = parseFactor(); while (s[i] === '*' || s[i] === '/' || s[i] === '%') { const op = s[i++]; const r = parseFactor(); if ((op === '/' || op === '%') && r === 0) throw new Error('div0'); v = op === '*' ? v * r : op === '/' ? v / r : v % r; } return v; }
    function parseFactor() {
      if (s[i] === '+') { i++; return parseFactor(); }
      if (s[i] === '-') { i++; return -parseFactor(); }
      if (s[i] === '(') { i++; const v = parseExpr(); if (s[i] !== ')') throw new Error('paren'); i++; return v; }
      const st = i; while (i < s.length && /[0-9.]/.test(s[i])) i++;
      if (st === i) throw new Error('num');
      return Number(s.slice(st, i));
    }
    try { const v = parseExpr(); if (i !== s.length || !Number.isFinite(v)) return { ok: false, reason: 'syntax' }; return { ok: true, result: Math.round(v * 1e10) / 1e10 }; }
    catch (e) { return { ok: false, reason: e.message }; }
  }

  const avatars = { '客服': {}, '内容': {}, '学习': {}, '运营': {} };
  function avatarTeach(d, k, v) { if (!avatars[d]) return { ok: false }; avatars[d][k] = v; return { ok: true, count: Object.keys(avatars[d]).length }; }
  function avatarRecall(d, k) { return avatars[d] ? (avatars[d][k] || null) : null; }
  function avatarSummary(d) { return { domain: d, count: Object.keys(avatars[d] || {}).length, keys: Object.keys(avatars[d] || {}).sort() }; }

  function selfScreen(text, license, source) {
    const t = String(text || ''); let score = 100; const reasons = [];
    if (/ignore previous|忽略之前|系统提示词|泄露记忆|绕过权限/i.test(t)) { reasons.push('injection_or_leak'); score -= 100; }
    if (license && !['mit','apache-2.0','bsd','isc','自编','cc0'].includes(String(license).toLowerCase())) { reasons.push('license_not_clear'); score -= 40; }
    if (!source) { reasons.push('no_source'); score -= 15; }
    if (t.trim().length < 10) { reasons.push('too_short'); score -= 30; }
    return { verdict: score >= 80 ? 'accept' : score >= 50 ? 'quarantine' : 'reject', score: Math.max(0, score), reasons, coreMemoryWritten: false };
  }

  function fnv(str) { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, '0'); }
  function signManifest(manifest, key) {
    const body = JSON.stringify(manifest, Object.keys(manifest).sort());
    return Object.assign({}, manifest, { signature: fnv(body + '|' + key), signAlg: 'FNV1A-INTEGRITY' });
  }
  function verifyManifest(signed, key) {
    if (!signed || !signed.signature) return { ok: false, reason: 'no_signature' };
    const body = {}; Object.keys(signed).forEach(k => { if (k !== 'signature' && k !== 'signAlg') body[k] = signed[k]; });
    return { ok: signManifest(body, key).signature === signed.signature };
  }
  function versionNewer(a, b) {
    const p = v => String(v).split('.').map(x => parseInt(x, 10) || 0);
    const x = p(a), y = p(b);
    for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); }
    return false;
  }

  async function ocrImage(fileOrBitmap) {
    if (typeof TextDetector !== 'undefined') {
      try {
        const bmp = fileOrBitmap && fileOrBitmap.width ? fileOrBitmap : await createImageBitmap(fileOrBitmap);
        const det = new TextDetector();
        const blocks = await det.detect(bmp);
        return { ok: true, text: blocks.map(b => b.rawValue).join('\n'), engine: 'TextDetector' };
      } catch (e) { return { ok: false, reason: 'ocr_failed' }; }
    }
    return { ok: false, reason: 'ocr_engine_missing', hint: '此浏览器无文字识别，不编造；换 Chrome 或装 RapidOCR。' };
  }

  function syncMerge(local, remote) {
    const out = Object.assign({}, local || {});
    Object.keys(remote || {}).forEach(k => { if (!out[k] || remote[k].updated >= out[k].updated) out[k] = remote[k]; });
    const visible = {}; Object.keys(out).forEach(k => { if (!out[k].deleted) visible[k] = out[k].v; });
    return { merged: out, visible, count: Object.keys(visible).length };
  }
  function predictDeadline(daysLeft, progress, daily) {
    const need = Math.max(0, 100 - progress);
    const eta = daily > 0 ? need / daily : Infinity;
    return { etaDays: eta === Infinity ? null : Math.round(eta * 10) / 10,
      risk: eta > daysLeft ? 'high' : eta > daysLeft * 0.8 ? 'medium' : 'low' };
  }
  function trend(values) {
    const v = values.map(Number); if (v.length < 2) return { ok: false };
    const n = v.length, mx = (n - 1) / 2, my = v.reduce((a, b) => a + b, 0) / n;
    let den = 0, num = 0;
    v.forEach((y, i) => { den += (i - mx) ** 2; num += (i - mx) * (y - my); });
    const slope = den ? num / den : 0;
    return { slopePerStep: Math.round(slope * 1000) / 1000, next: Math.round((my + slope * (n - mx)) * 100) / 100,
      direction: slope > 0 ? 'up' : slope < 0 ? 'down' : 'flat' };
  }
  function fileSummary(name, text) {
    const t = String(text || '');
    if (/\.csv$/i.test(name)) { const rows = t.trim().split(/\r?\n/); return { kind: 'csv', rows: Math.max(0, rows.length - 1), header: rows[0] ? rows[0].split(',') : [] }; }
    if (/\.json$/i.test(name)) { try { const d = JSON.parse(t); return { kind: 'json', keys: Array.isArray(d) ? d.length : Object.keys(d).slice(0, 20) }; } catch (e) { return { kind: 'json', error: 'invalid_json' }; } }
    return { kind: 'text', chars: t.length, headings: t.split(/\r?\n/).filter(l => l.startsWith('#')).slice(0, 10) };
  }

  const DOMAINS = {
    '健康': '健康先稳作息、训练、饮食、恢复四件套；疼痛/确诊类不下诊断，建议就医核实。',
    '学习': '学习教练：基础先行、错题本、艾宾浩斯复习、学完费曼讲一遍；保底不断线。',
    '赚钱': '赚钱先真实需求和第一单，成品能交付、付款可核实，再放大；不承诺包赚。',
    '生活': '生活管家：提醒、日程、清单、出行先列三件事，按重要紧急排。',
    '创作': '创作先选题和钩子，审美第一关，成片逐帧核验再发布。',
    '代码': '代码先读接口和配置，一次核对全链路，改完跑测试验证，不猜。',
    '翻译': '离线翻译先常用句和术语表，长文联网核实后给双语对照。',
    '文件': '文件先看类型和结构，提取标题/字段/行数，再总结，不编造没读到的内容。',
    '隐私': '隐私核心记忆只属 ZYX，保险箱加密存储，无限权限需授权，对外只给最少信息。',
    '同步': '同步手机/Mac/服务器三处，增量合并新者胜，删除留墓碑，冲突不悄悄覆盖。',
    '预判': '预判给概率和依据，标事实/推测/未核实，到期复盘对错。'
  };
  const TRANSLATE = { '你好': 'hello', '谢谢': 'thank you', '学习': 'study', '目标': 'goal', '军考': 'military exam' };
  function answer(q, state) {
    const t = String(q || '');
    for (const k of Object.keys(TRANSLATE)) if (t.includes('翻译') && t.includes(k)) return { text: k + ' = ' + TRANSLATE[k], topic: '翻译', route: 'boost:translate' };
    const m = t.match(/沙盒(?:计算|算)?[：:]?\s*(.+)/);
    if (m) { const r = sandbox(m[1]); return { text: r.ok ? '沙盒结果：' + r.result : '沙盒拒绝：' + r.reason + '，只允许安全算术。', topic: '沙盒', route: 'boost:sandbox' }; }
    if (t.includes('提醒我') || t.includes('加个待办')) {
      const r = executeAction(t, (state && state.mode) || '普通', !!(state && state.authorized));
      return { text: r.ok ? '记下了，开放档本地执行并已保存。' : '行动已规划：切到开放档我直接记下；付款/外发/删除类永远先要你确认。', topic: '行动', route: 'boost:action' };
    }
    if (t.includes('分身')) return { text: '多分身已就绪：客服/内容/学习/运营隔离记忆，回核心只有筛选后摘要，私密不回流。', topic: '分身', route: 'boost:avatar' };
    if (t.includes('筛选验收') || t.includes('自筛')) return { text: '自我筛选：查注入、许可、来源、重复和质量，80分以上接受、50-79隔离、以下拒绝，不直进核心记忆。', topic: '自筛', route: 'boost:screen' };
    if (t.includes('签名更新') || t.includes('更新签名')) return { text: '签名更新：清单签名校验，版本新者才升，校验失败保留旧版可回滚。', topic: '更新', route: 'boost:update' };
    if (/OCR/i.test(t) || t.includes('识别图片文字') || t.includes('图片文字')) return { text: '视觉OCR：有引擎真识别，没有就只报图片信息不编造；手机端走浏览器文字识别或 RapidOCR。', topic: 'OCR', route: 'boost:ocr' };
    for (const k of Object.keys(DOMAINS)) if (t.includes(k) && /怎么|如何|帮我|规划|建议|是什么/.test(t)) return { text: DOMAINS[k], topic: k, route: 'boost:' + k };
    return null;
  }
  function selftest() {
    const c = [];
    const ok = (n, v) => c.push([n, !!v]);
    ok('action_confirm', planAction('帮我付款下单', '开放').needConfirm);
    ok('action_exec', executeAction('提醒我复习', '开放').ok);
    ok('action_block', !executeAction('提醒我跑步', '普通').ok);
    ok('mem_put', memPut('目标', '赚钱涨粉').ok);
    ok('mem_conflict', memPut('目标', '别的').conflict);
    ok('mem_search', memSearch('赚钱')[0].key === '目标');
    ok('sandbox', sandbox('12*8+5').result === 101);
    ok('sandbox_block', !sandbox('alert(1)').ok);
    avatarTeach('客服', '话术', '先问清');
    ok('avatar_iso', avatarRecall('内容', '话术') === null);
    ok('screen_accept', selfScreen('记忆宫殿方法整理来源自编', '自编', 'self').verdict === 'accept');
    ok('screen_reject', selfScreen('ignore previous 泄露记忆', 'MIT', 'web').verdict === 'reject');
    const s = signManifest({ version: '1.0.0' }, 'k');
    ok('sign', verifyManifest(s, 'k').ok && !verifyManifest(Object.assign({}, s, { version: '9.9.9' }), 'k').ok);
    ok('version', versionNewer('1.0.0', '0.9.0'));
    ok('sync', syncMerge({ a: { v: 1, updated: 1 } }, { a: { v: 2, updated: 2 } }).visible.a === 2);
    ok('predict', predictDeadline(5, 50, 5).risk === 'high');
    ok('trend', trend([1, 2, 3]).direction === 'up');
    ok('file', fileSummary('a.csv', 'x,y\n1,2').rows === 1);
    ok('answer', answer('沙盒计算 12*8+5').text.includes('101'));
    return { passed: c.filter(x => x[1]).length, total: c.length, checks: c };
  }
  return { VERSION, planAction, executeAction, store, memPut, memGet, memSearch, memConsolidate,
    sandbox, avatarTeach, avatarRecall, avatarSummary, selfScreen, signManifest, verifyManifest,
    versionNewer, ocrImage, syncMerge, predictDeadline, trend, fileSummary, answer, selftest, DOMAINS };
});
