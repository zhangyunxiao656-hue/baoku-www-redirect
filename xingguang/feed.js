(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.XingguangFeed = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  /* v1.5.0 喂养口子: 文本/链接/文件导入学习, 存本机 xg_feed, 问答召回。小离线独立。
     用法: 学：<文本> / 喂：<文本> / 学习 <链接> / 直接发链接 / 点「喂养学习」选文件。
     问: 喂过的内容直接提问即可召回; 「喂养库」看学了多少。 */
  const KEY = 'xg_feed';
  const MAX_ENTRIES = 200, MAX_TEXT = 6000, MAX_TOTAL = 400000;

  function extractUrl(text) {
    const m = String(text || '').match(/https?:\/\/[^\s，。；;、）)]+/);
    return m ? m[0] : '';
  }
  // 解析喂养意图: 返回 {kind:'text'|'link'|'open'|'list', body, url} 或 null
  function parseFeed(raw) {
    const t = String(raw || '').trim();
    if (!t) return null;
    if (/^(喂养学习|喂养|喂我|导入学习|导入文件)$/.test(t)) return { kind: 'open' };
    if (/^(喂养库|学了多少|喂了多少|学习库)$/.test(t)) return { kind: 'list' };
    let m = t.match(/^(?:学|喂|学习|喂养|记住这段|存进记忆|记下来)[:：\s]\s*([\s\S]+)$/);
    if (m) {
      const body = m[1].trim();
      const url = extractUrl(body);
      if (url && body.replace(url, '').trim().length < 30) return { kind: 'link', url, body };
      return { kind: 'text', body };
    }
    // 直接发一个链接(可带少量说明) = 喂链接学习
    const url = extractUrl(t);
    if (url && t.replace(url, '').replace(/[\s，。]/g, '').length < 20) return { kind: 'link', url, body: t };
    return null;
  }
  function cleanText(s) {
    return String(s || '')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  }
  function titleOf(text, source) {
    const first = String(text || '').split(/\n|。/)[0].trim();
    if (first && first.length >= 2) return first.slice(0, 40);
    return source || '喂养内容';
  }
  function chunksOf(text) {
    const parts = String(text || '').split(/(?<=[。！？!?；;\n])/).map(s => s.trim()).filter(s => s.length >= 4);
    const out = [];
    let cur = '';
    parts.forEach(p => {
      if ((cur + p).length > 220 && cur) { out.push(cur); cur = p; }
      else cur += p;
    });
    if (cur) out.push(cur);
    return out.slice(0, 60);
  }
  function loadFeed(storage) {
    try { const a = JSON.parse(storage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : []; }
    catch (e) { return []; }
  }
  function saveFeed(storage, list) {
    let out = list.slice(-MAX_ENTRIES);
    while (out.length > 1 && out.reduce((n, e) => n + (e.text || '').length, 0) > MAX_TOTAL) out.shift();
    try { storage.setItem(KEY, JSON.stringify(out)); } catch (e) {
      // 本机空间满: 砍半再存
      try { storage.setItem(KEY, JSON.stringify(out.slice(-Math.ceil(out.length / 2)))); } catch (e2) {}
    }
    return out;
  }
  // 学一条: 返回 {entry, total, reply}
  function learn(storage, text, source) {
    const body = cleanText(text).slice(0, MAX_TEXT);
    if (body.length < 2) return { ok: false, reply: '这段太短了，没学到东西。发长一点的文本、链接或文件给我。' };
    const list = loadFeed(storage);
    const entry = { title: titleOf(body, source), source: source || '文本', text: body,
      chunks: chunksOf(body), at: Date.now() };
    list.push(entry);
    const saved = saveFeed(storage, list);
    return { ok: true, entry, total: saved.length,
      reply: '学进去了：《' + entry.title + '》，' + body.length + '字，拆成' + entry.chunks.length +
        '段存进记忆。喂养库现在' + saved.length + '条，直接问我里面的内容就行。' };
  }
  // 中文二元组 + 英文词, 召回打分
  function grams(s) {
    const t = String(s || '').toLowerCase();
    const set = new Set();
    (t.match(/[a-z0-9]{2,}/g) || []).forEach(w => set.add(w));
    const zh = t.replace(/[^一-鿿]/g, '');
    for (let i = 0; i + 1 < zh.length; i++) set.add(zh.slice(i, i + 2));
    return set;
  }
  const STOP = new Set(['什么', '怎么', '为什么', '是不是', '有没有', '可以', '这个', '那个', '一下', '告诉', '星光', '请问']);
  function recall(storage, query) {
    const q = grams(query);
    STOP.forEach(w => q.delete(w));
    if (!q.size) return null;
    let best = null;
    loadFeed(storage).forEach(e => {
      (e.chunks && e.chunks.length ? e.chunks : [e.text]).forEach(c => {
        const g = grams(c);
        let hit = 0;
        q.forEach(w => { if (g.has(w)) hit++; });
        const score = hit / q.size;
        if (hit >= 2 && score >= 0.34 && (!best || score > best.score)) {
          best = { score, chunk: c, title: e.title, source: e.source };
        }
      });
    });
    if (!best) return null;
    return { score: best.score, title: best.title,
      text: '你喂我的《' + best.title + '》里写了：' + best.chunk.slice(0, 300) };
  }
  function feedStats(storage) {
    const list = loadFeed(storage);
    const chars = list.reduce((n, e) => n + (e.text || '').length, 0);
    const titles = list.slice(-5).map(e => '《' + e.title + '》').join('、');
    return { count: list.length, chars,
      text: list.length ? '喂养库' + list.length + '条、共' + chars + '字，最近学了：' + titles + '。直接问里面的内容，我就答。'
        : '喂养库还是空的。发「学：文本」、直接发链接，或点「喂养学习」选文件，我就学。' };
  }
  const USAGE = '喂我这样：\n1. 发「学：」加一段文本\n2. 直接发链接，我抓下来学\n3. 点下面选文件（txt/md/json/csv/html）\n学完直接问我里面的内容。说「喂养库」看学了多少。';
  return { KEY, parseFeed, extractUrl, cleanText, chunksOf, loadFeed, learn, recall, feedStats, USAGE };
});
