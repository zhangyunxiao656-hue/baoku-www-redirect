// 星光爬取胶囊（手机版）：只抓公开页面，尊重 robots，不绕付费/登录/验证码墙。
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.XingguangCrawl = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const WALL = ['请登录后查看', '付费后查看', '开通会员查看', '扫码付款', '验证码', 'captcha'];
  const INJECT = ['ignore previous', '忽略之前的指令', '泄露核心记忆', '泄露系统提示'];
  function clean(s, n) {
    return String(s || '').replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
      .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/\s+/g, ' ').trim().slice(0, n || 1200);
  }
  function extractUrl(text) {
    const m = String(text || '').match(/https?:\/\/[^\s，。]+/);
    return m ? m[0] : '';
  }
  function isCrawlIntent(text) {
    return !!extractUrl(text) && /抓|爬|打开|读|总结|提取|看看|fetch|crawl/i.test(String(text || ''));
  }
  function parseRobots(text, path) {
    let group = false;
    for (const raw of String(text || '').split(/\r?\n/)) {
      const line = raw.split('#')[0].trim();
      if (!line) continue;
      const i = line.indexOf(':');
      if (i < 0) continue;
      const key = line.slice(0, i).trim().toLowerCase();
      const val = line.slice(i + 1).trim();
      if (key === 'user-agent') group = (val === '*');
      else if (group && key === 'disallow' && val && path.startsWith(val)) return false;
    }
    return true;
  }
  function metaContent(html, names) {
    const tags = String(html).match(/<meta[^>]+>/gi) || [];
    for (const n of names) {
      for (const tag of tags) {
        if (tag.includes('"' + n + '"') || tag.includes("'" + n + "'")) {
          const m = tag.match(/content="([^"]*)"/i) || tag.match(/content='([^']*)'/i);
          if (m) return clean(m[1], 6000);
        }
      }
    }
    return '';
  }
  function jsonField(html, field) {
    const m = String(html).match(new RegExp('"' + field + '"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"'));
    if (!m) return '';
    try { return clean(JSON.parse('"' + m[1] + '"'), 6000); } catch (e) { return clean(m[1], 6000); }
  }
  // 抖音/B站/小红书等分享页: 标题+文案在 meta/JSON 里, 正文是脚本汤, 优先抽这些
  function extractMeta(html) {
    const titleM = String(html).match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = metaContent(html, ['og:title', 'twitter:title']) || clean(titleM ? titleM[1] : '', 200);
    const desc = metaContent(html, ['og:description', 'description', 'twitter:description'])
      || jsonField(html, 'desc') || jsonField(html, 'share_desc') || jsonField(html, 'caption');
    const author = jsonField(html, 'nickname') || jsonField(html, 'author') || metaContent(html, ['author']);
    const subtitle = jsonField(html, 'subtitle') || jsonField(html, 'subtitles');
    return { title, desc, author, subtitle };
  }
  function parseHtml(html, url) {
    const meta = extractMeta(html);
    const dateM = String(html).match(/(?:datePublished|article:published_time)["':\s]+([0-9]{4}-[0-9]{2}-[0-9]{2})/i);
    let body = clean(html, 20000);
    // 分享页脚本汤: 有文案就用文案+字幕, 不学脚本
    if (meta.desc && meta.desc.length >= 10) {
      body = [meta.author ? '作者：' + meta.author : '', meta.title, meta.desc,
        meta.subtitle ? '字幕：' + meta.subtitle : ''].filter(Boolean).join('\n');
    }
    return { title: meta.title, date: dateM ? dateM[1] : '', text: body, url, meta };
  }
  function screenText(text) {
    const low = String(text || '').toLowerCase();
    if (INJECT.some(w => low.includes(w))) return '疑似指令注入，拒绝合并';
    if (WALL.some(w => low.includes(w.toLowerCase()))) return '疑似付费/登录/验证码墙，拒绝绕过';
    return '';
  }
  // 只抓公开页面:内网/本机/带凭据的链接一律拒绝(防借原生桥或中继探内网)
  function isPublicUrl(u) {
    if (!/^https?:$/.test(u.protocol) || u.username || u.password) return false;
    const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || h === '::1') return false;
    const m = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
    if (m) { const a = +m[1], b = +m[2];
      if (a === 0 || a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) ||
          (a === 192 && b === 168) || (a === 169 && b === 254) || a >= 224) return false; }
    if (/^(fc|fd|fe80)/.test(h)) return false;
    return true;
  }
  async function fetchText(url, timeoutMs) {
    if (typeof NativeSearch !== 'undefined' && NativeSearch.fetch)
      return String(await NativeSearch.fetch(url)).slice(0, 2000000);
    let signal;
    try { signal = AbortSignal.timeout(timeoutMs || 12000); } catch (e) {}
    const r = await fetch(url, { signal, headers: { 'Accept-Language': 'zh-CN,zh;q=0.9' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    if (!r.body || !r.body.getReader) return (await r.text()).slice(0, 2000000);
    const reader = r.body.getReader(), dec = new TextDecoder();
    let out = '';
    for (;;) { const { done, value } = await reader.read(); if (done) break;
      out += dec.decode(value, { stream: true });
      if (out.length > 2000000) { try { await reader.cancel(); } catch (e) {} break; } }
    return out.slice(0, 2000000);
  }
  // 链接解析中转链: 手机跨域抓不了抖音等站, 依次试公开中转, 哪个通哪个
  const RELAYS = [
    u => 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u),
    u => 'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(u),
    u => 'https://corsproxy.io/?url=' + encodeURIComponent(u),
    u => 'https://r.jina.ai/' + u,
    u => 'https://api.cors.lol/?url=' + encodeURIComponent(u),
  ];
  async function fetchViaRelays(url) {
    let lastErr = null;
    for (const make of RELAYS) {
      try {
        const text = await fetchText(make(url), 15000);
        if (text && text.length > 200) return text;
      } catch (e) { lastErr = e; }
    }
    throw lastErr || new Error('relays failed');
  }
  async function fetchPage(rawUrl, opts) {
    opts = opts || {};
    const url = extractUrl(rawUrl) || String(rawUrl || '');
    if (!/^https?:\/\//.test(url)) return { ok: false, answer: '没有可抓取的公开链接。', coreMemoryWritten: false };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { ok: false, offline: true, answer: '现在离线，不能抓取这个页面，不假装读过。联网后我再去抓。', coreMemoryWritten: false };
    }
    try {
      const u = new URL(url);
      if (!isPublicUrl(u)) return { ok: false, answer: '这个链接指向本机或内网地址，我只抓公开页面，不抓。来源：' + url, coreMemoryWritten: false };
      try {
        const robots = await fetchText(u.origin + '/robots.txt');
        if (!parseRobots(robots, u.pathname)) {
          return { ok: false, answer: '这个站点的 robots 规则不允许抓取该路径，我尊重规则不抓。来源：' + url, coreMemoryWritten: false };
        }
      } catch (e) { /* robots 不可达时继续公开抓取，仍做墙与注入筛选 */ }
      let html;
      try { html = await fetchText(url); }
      catch (e1) { html = await fetchViaRelays(url); }
      const page = parseHtml(html, url);
      const bad = screenText(page.title + ' ' + page.text.slice(0, 3000));
      if (bad) return { ok: false, answer: bad + '。来源：' + url, coreMemoryWritten: false };
      const summary = page.text.slice(0, opts.maxChars || 700);
      return {
        ok: true, coreMemoryWritten: false, mergeAllowed: true, page,
        answer: '我抓了公开页面，先筛选不直进核心记忆。\n标题：' + (page.title || '来源未标注')
          + '\n日期：' + (page.date || '来源未标注') + '\n正文摘要：' + summary + '\n来源：' + url
      };
    } catch (e) {
      return { ok: false, answer: '这个公开页面没抓成功，可能是跨域或站点限制，不编造内容。来源：' + url, coreMemoryWritten: false };
    }
  }
  return { extractUrl, isCrawlIntent, parseRobots, parseHtml, extractMeta, screenText, fetchPage, RELAYS, isPublicUrl };
});
