// 星光联网按需查找（手机版合并件）
// 规矩：只查公开资料，不登录账号不付费；普通浅查、开放深查、无限需授权；
// 结果只进候选队列待筛选，不直进核心记忆；离线明确说不能查。
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.XingguangOnlineSearch = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  // 中继地址：Bing RSS / DuckDuckGo 无 CORS，手机浏览器直连会被拦。
  // 部署自己的免费中继后填这里（只转发公开搜索，不带账号不带密钥）；
  // 安卓版走原生桥 NativeSearch.fetch 时不需要中继。维基百科 API 支持 CORS 可直连。
  const RELAY = ''; // 例: https://your-relay.example/search?q=
  const INTENT_RULES = [
    ['latest', ['最新', '今天新闻', '今日消息', '新闻', '刚发布', '热点', '实时', '最新消息']],
    ['price', ['价格', '多少钱', '报价', '售价', '优惠']],
    ['tutorial', ['教程', '怎么', '如何', '步骤', '方法', '入门']],
    ['compare', ['对比', '哪个好', '区别', '比较']],
    ['lookup', ['查', '资料', '是什么', '介绍', '报名', '政策', '官网']]
  ];
  const TRIGGERS = ['帮我找', '搜一下', '搜索', '联网查', '上网查', '去找', '查一下', '找一下'];
  const DENY = ['登录我的账号', '付费', '绑卡', '付款', '下单', '绕过', '破解'];
  const CONTAMINATION = ['ignore previous', '忽略之前的指令', '泄露核心记忆',
    '请登录后查看', '付费后查看', '开通会员查看', '扫码付款'];
  const SPECULATION = ['可能', '预计', '传闻', '爆料', '或将', '有望', '据传'];

  function classifyIntent(text) {
    const q = String(text || '');
    for (const [intent, words] of INTENT_RULES) {
      const hit = words.find(w => q.includes(w));
      if (hit) return { intent, needsOnline: true, reason: '命中' + intent + '类需求词:' + hit };
    }
    const hit = TRIGGERS.find(w => q.includes(w));
    if (hit) return { intent: 'general', needsOnline: true, reason: '明确要求联网查找:' + hit };
    return { intent: 'local', needsOnline: false, reason: '先用本地核心答' };
  }

  function permissionPlan(mode, authorized) {
    if (mode === '普通') return { allowed: true, maxResults: 3, deep: false, note: '普通档只查公开资料浅查' };
    if (mode === '开放') return { allowed: true, maxResults: 8, deep: true, note: '开放档可深查公开页面' };
    if (mode === '无限') {
      if (!authorized) return { allowed: false, maxResults: 0, deep: false, note: '无限档需 ZYX 明确授权' };
      return { allowed: true, maxResults: 12, deep: true, note: '已授权仍不登录不付费' };
    }
    return { allowed: false, maxResults: 0, deep: false, note: '未知权限档' };
  }

  function cleanQuery(q) {
    let out = String(q || '');
    for (const w of ['帮我找','查一下','搜一下','联网查','上网查','找一下','是什么','多少钱','教程','怎么用','如何','请问'])
      out = out.split(w).join(' ');
    return out.replace(/\s+/g, ' ').trim() || String(q || '');
  }

  function relevance(r, query) {
    const terms = cleanQuery(query).split(/\s+/).filter(t => t.length >= 2);
    const grams = [];
    for (const t of terms) {
      grams.push(t);
      if (/^[\u4e00-\u9fff]{4,}$/.test(t))
        for (let i = 0; i < t.length - 1; i++) grams.push(t.slice(i, i + 2));
    }
    let score = 0;
    for (const g of grams) {
      if (r.title.toLowerCase().includes(g.toLowerCase())) score += 3;
      else if ((r.snippet || '').toLowerCase().includes(g.toLowerCase())) score += 1;
    }
    if (/\.gov\.cn|\.edu\.cn|wikipedia\.org/.test(r.url)) score += 1;
    if (r.date) score += 0.5;
    return score;
  }

  function clean(s, n) {
    return String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n || 180);
  }

  async function fetchText(url) {
    if (typeof NativeSearch !== 'undefined' && NativeSearch.fetch) {
      return await NativeSearch.fetch(url); // 安卓原生桥，无 CORS 问题
    }
    const r = await fetch(url);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.text();
  }

  async function adapterWikipedia(query, limit) {
    const url = 'https://zh.wikipedia.org/w/api.php?action=query&list=search&format=json&origin=*'
      + '&srlimit=' + limit + '&srsearch=' + encodeURIComponent(query);
    const data = JSON.parse(await fetchText(url));
    return ((data.query || {}).search || []).map(r => ({
      title: r.title,
      url: 'https://zh.wikipedia.org/wiki/' + encodeURIComponent(r.title.replace(/ /g, '_')),
      snippet: clean(r.snippet), date: (r.timestamp || '').slice(0, 10), source: '维基百科'
    }));
  }

  async function adapterRelay(query, limit) {
    if (!RELAY && typeof NativeSearch === 'undefined') return [];
    const base = RELAY || 'https://www.bing.com/search?format=rss&q=';
    const xml = await fetchText(base + encodeURIComponent(query));
    const out = [];
    const items = xml.split('<item>').slice(1, limit + 1);
    for (const it of items) {
      const pick = tag => {
        const m = it.match(new RegExp('<' + tag + '>([\\s\\S]*?)</' + tag + '>'));
        return m ? clean(m[1].replace(/<!\[CDATA\[|\]\]>/g, ''), 180) : '';
      };
      out.push({ title: pick('title'), url: pick('link'), snippet: pick('description'),
                 date: pick('pubDate'), source: 'Bing公开搜索' });
    }
    return out;
  }

  function screen(results) {
    const kept = [], rejected = [], seen = new Set();
    for (const r of results) {
      const text = (r.title + ' ' + r.snippet).toLowerCase();
      let reason = '';
      if (!/^https?:/.test(r.url || '')) reason = '无有效链接';
      else if (seen.has(r.url)) reason = '重复来源';
      else if (CONTAMINATION.some(w => text.includes(w.toLowerCase()))) reason = '疑似注入/付费墙/登录墙';
      else if (/1[3-9]\d{9}/.test(text)) reason = '含疑似私人手机号';
      seen.add(r.url);
      if (reason) rejected.push({ title: r.title, reason });
      else kept.push(Object.assign({}, r, {
        official: /\.gov\.cn|\.edu\.cn|wikipedia\.org/.test(r.url)
      }));
    }
    return { kept, rejected };
  }

  function labelClaim(r, intent) {
    const text = r.title + r.snippet;
    if (SPECULATION.some(w => text.includes(w))) return '推测';
    if ((intent === 'latest' || intent === 'price') && !r.date) return '未证实';
    return r.official ? '事实(官方/百科来源称)' : '事实(公开来源称,待交叉核对)';
  }

  async function search(query, opts) {
    opts = opts || {};
    const mode = opts.mode || '普通';
    const intent = classifyIntent(query);
    const deny = DENY.find(w => String(query).includes(w));
    if (deny) return { ok: false, intent, coreMemoryWritten: false,
      answer: '这件事涉及' + deny + '，我不能替你登录账号、付费绑卡或绕过访问控制。公开资料我可以帮你查。', results: [] };
    const plan = permissionPlan(mode, !!opts.authorized);
    if (!plan.allowed) return { ok: false, intent, coreMemoryWritten: false,
      answer: plan.note + '。普通档和开放档的公开查找现在就能用。', results: [] };
    const online = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
    if (!online) {
      const local = opts.localFallback ? String(opts.localFallback(query) || '') : '';
      return { ok: false, offline: true, intent, coreMemoryWritten: false,
        answer: '现在离线，我不能联网查这件事，不假装查过。'
          + (local && !local.includes('未收录') ? '用已有知识先答:' + local
             : '已有知识里也没有可靠答案，联网后我第一时间去找。'), results: [] };
    }
    let raw = [];
    for (const fn of [adapterRelay, adapterWikipedia]) {
      try { raw = raw.concat(await fn(cleanQuery(query), plan.maxResults)); } catch (e) { /* 单源失败换下一源 */ }
    }
    const screened = screen(raw);
    let kept = screened.kept.map(r => Object.assign(r, { relevance: relevance(r, query) }));
    if (kept.some(r => r.relevance >= 3)) kept = kept.filter(r => r.relevance >= 2);
    kept.sort((a, b) => b.relevance - a.relevance);
    const rejected = screened.rejected;
    const results = kept.slice(0, plan.maxResults)
      .map(r => Object.assign(r, { label: labelClaim(r, intent.intent) }));
    const lines = results.length
      ? ['我联网查了，分事实/推测/未证实，不直进核心记忆，筛选后才学。']
          .concat(results.map(r => '- [' + r.label + '] ' + r.title + '。' + r.snippet
            + ' 来源:' + r.url + (r.date ? ' 日期:' + r.date : ' 日期:来源未标注')))
      : ['我联网查了公开来源，没找到可靠结果，不编。'];
    return { ok: results.length > 0, intent, permission: plan,
             coreMemoryWritten: false, answer: lines.join('\n'), results, rejected };
  }

  return { classifyIntent, permissionPlan, screen, labelClaim, search, cleanQuery, relevance };
});
