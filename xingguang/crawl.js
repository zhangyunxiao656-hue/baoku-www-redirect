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
  function parseHtml(html, url) {
    const titleM = String(html).match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const dateM = String(html).match(/(?:datePublished|article:published_time)["':\s]+([0-9]{4}-[0-9]{2}-[0-9]{2})/i);
    const body = clean(html, 20000);
    return { title: clean(titleM ? titleM[1] : '', 120), date: dateM ? dateM[1] : '', text: body, url };
  }
  function screenText(text) {
    const low = String(text || '').toLowerCase();
    if (INJECT.some(w => low.includes(w))) return '疑似指令注入，拒绝合并';
    if (WALL.some(w => low.includes(w.toLowerCase()))) return '疑似付费/登录/验证码墙，拒绝绕过';
    return '';
  }
  async function fetchText(url) {
    if (typeof NativeSearch !== 'undefined' && NativeSearch.fetch) return await NativeSearch.fetch(url);
    const r = await fetch(url);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.text();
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
      try {
        const robots = await fetchText(u.origin + '/robots.txt');
        if (!parseRobots(robots, u.pathname)) {
          return { ok: false, answer: '这个站点的 robots 规则不允许抓取该路径，我尊重规则不抓。来源：' + url, coreMemoryWritten: false };
        }
      } catch (e) { /* robots 不可达时继续公开抓取，仍做墙与注入筛选 */ }
      const html = await fetchText(url);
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
  return { extractUrl, isCrawlIntent, parseRobots, parseHtml, screenText, fetchPage };
});
