(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.XingguangAct = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  /* v1.4.0 前三落地: 行动执行入口 / 四层记忆持久化 / 语音唤醒+视觉入口。小离线独立。 */

  /* ---- 四层记忆: identity身份 / episodic经历 / semantic知识 / procedural做法 ---- */
  const LAYERS = ['identity', 'episodic', 'semantic', 'procedural'];
  function emptyMem() { return { identity: {}, episodic: [], semantic: {}, procedural: [], meta: { born: Date.now(), lastSeen: 0, days: 0 } }; }
  function dayKey(ts) { const d = new Date(ts); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  function loadMem(storage) {
    let m = null;
    try { m = JSON.parse(storage.getItem('xg_mem4') || 'null'); } catch (e) { m = null; }
    if (!m || typeof m !== 'object') m = emptyMem();
    LAYERS.forEach(l => { if (!m[l]) m[l] = (l === 'episodic' || l === 'procedural') ? [] : {}; });
    if (!m.meta) m.meta = { born: Date.now(), lastSeen: 0, days: 0 };
    // 迁移旧 xg_memory 平面记忆 -> semantic, 身份类进 identity
    try {
      const old = JSON.parse(storage.getItem('xg_memory') || '{}');
      Object.keys(old).forEach(k => {
        if (/名字|称呼|生日|身高|体重|年龄/.test(k)) { if (!(k in m.identity)) m.identity[k] = old[k]; }
        else if (!(k in m.semantic)) m.semantic[k] = old[k];
      });
    } catch (e) {}
    return m;
  }
  function saveMem(storage, m) { try { storage.setItem('xg_mem4', JSON.stringify(m)); } catch (e) {} return m; }
  function touchDay(m, now) {
    now = now || Date.now();
    const today = dayKey(now), last = m.meta.lastSeen ? dayKey(m.meta.lastSeen) : null;
    const crossed = !!last && last !== today;
    if (last !== today) m.meta.days = (m.meta.days || 0) + 1;
    m.meta.lastSeen = now;
    return { crossed, days: m.meta.days };
  }
  function remember(m, layer, key, value) {
    if (!LAYERS.includes(layer)) layer = 'semantic';
    if (layer === 'episodic' || layer === 'procedural') {
      m[layer].push({ text: String(value != null ? value : key), at: Date.now() });
      if (m[layer].length > 300) m[layer] = m[layer].slice(-300);
    } else m[layer][String(key)] = value;
    return m;
  }
  function recall(m, q) {
    q = String(q || '');
    const hits = [];
    ['identity', 'semantic'].forEach(l => Object.keys(m[l]).forEach(k => {
      if (q.includes(k) || k.includes(q) || String(m[l][k]).includes(q)) hits.push(k + '：' + m[l][k]);
    }));
    ['episodic', 'procedural'].forEach(l => m[l].forEach(e => { if (e.text && (e.text.includes(q) || q.includes(e.text))) hits.push(e.text); }));
    return hits.slice(0, 5);
  }
  function memStats(m) {
    return { identity: Object.keys(m.identity).length, episodic: m.episodic.length,
      semantic: Object.keys(m.semantic).length, procedural: m.procedural.length, days: m.meta.days || 0 };
  }

  /* ---- 行动执行: 意图 -> 动作对象(执行由 app 层做, 发布类走双验证) ---- */
  const SERVICE_URL = 'https://zhangyunxiao656-hue.github.io/baoku-www-redirect/xingguang-service.html';
  function parseAction(raw) {
    const t = String(raw || '').trim();
    if (!t) return null;
    if (/商城客服|客服入口|打开客服|去客服/.test(t)) return { type: 'service', url: SERVICE_URL, text: '商城客服入口打开了，我在那边当客服，小墨监督。' };
    let m = t.match(/^(?:帮我)?发布[:：]?\s*(.+)$/);
    if (m) return { type: 'publish', confirm: true, body: m[1], text: '发布内容已进干活队列，双验证后排队；真发到平台要登录态，不假装已发。' };
    m = t.match(/^(?:干活|做任务|派活)[:：]?\s*(.+)$/);
    if (m) return { type: 'task', body: m[1], text: '记进干活队列了：' + m[1] };
    if (/^(干活队列|任务队列|待办|我让你干什么了)/.test(t)) return { type: 'queue' };
    if (/看图|识别图片|OCR|截图理解|读图/i.test(t)) return { type: 'vision', text: '选一张图给我，我看尺寸、明暗、主色；有文字识别能力就读字，没有就如实说。' };
    if (/唤醒|叫你名字|喊你/.test(t)) return { type: 'wake', text: '唤醒已开，喊“星光”再说事；浏览器不支持时用点麦克风。' };
    if (/你记得我什么|你的记忆|四层记忆|记了多少/.test(t)) return { type: 'memstats' };
    return null;
  }
  function queueTask(storage, kind, body) {
    let q = [];
    try { q = JSON.parse(storage.getItem('xg_queue') || '[]'); } catch (e) { q = []; }
    q.push({ kind, body: String(body), at: Date.now(), status: '待干' });
    if (q.length > 100) q = q.slice(-100);
    try { storage.setItem('xg_queue', JSON.stringify(q)); } catch (e) {}
    return q;
  }
  function readQueue(storage) {
    try { return JSON.parse(storage.getItem('xg_queue') || '[]'); } catch (e) { return []; }
  }

  /* ---- 视觉: 纯像素分析(可测), OCR 由 app 层 TextDetector 尝试 ---- */
  function analyzePixels(data, w, h) {
    let r = 0, g = 0, b = 0, n = 0, dark = 0, bright = 0;
    for (let i = 0; i + 3 < data.length; i += 16) {
      const R = data[i], G = data[i + 1], B = data[i + 2];
      r += R; g += G; b += B; n++;
      const lum = 0.299 * R + 0.587 * G + 0.114 * B;
      if (lum < 60) dark++; if (lum > 200) bright++;
    }
    if (!n) return null;
    r = Math.round(r / n); g = Math.round(g / n); b = Math.round(b / n);
    const lum = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    const tone = lum < 70 ? '偏暗' : lum > 180 ? '偏亮' : '明暗适中';
    const main = r >= g && r >= b ? '偏红/暖' : g >= b ? '偏绿' : '偏蓝/冷';
    return { w, h, avg: [r, g, b], lum, tone, main,
      darkPct: Math.round(dark / n * 100), brightPct: Math.round(bright / n * 100) };
  }
  function describeImage(a, ocrText) {
    if (!a) return '这张图我没读出来，换一张试试。';
    let s = '图 ' + a.w + '×' + a.h + '，' + a.tone + '，主色' + a.main + '（RGB ' + a.avg.join(',') + '），暗部' + a.darkPct + '%、亮部' + a.brightPct + '%。';
    s += ocrText ? ' 图中文字：' + ocrText : ' 这台设备没给我文字识别，我只报看到的，不编图里内容。';
    return s;
  }

  /* ---- 语音唤醒: 喊星光+指令 ---- */
  function wakeCommand(raw) {
    const t = String(raw || '').trim().replace(/^[，。,.、\s]+/, '');
    const m = t.match(/^星光[，。,.、\s]*(.*)$/);
    if (!m) return null;
    return m[1] ? m[1].trim() : '';
  }

  return { LAYERS, emptyMem, loadMem, saveMem, touchDay, remember, recall, memStats,
    parseAction, queueTask, readQueue, analyzePixels, describeImage, wakeCommand, SERVICE_URL };
});
