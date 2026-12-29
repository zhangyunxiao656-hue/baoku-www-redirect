(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.XingguangEvolve = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  /* DSH工作台方法吞噬合并 v1.9.0：六层结构映射星光现有模块。
     规则层=core.js PRINCIPLE/safetyGate/双验证(底层ZYX定,不改)
     场景层=core routeQuery/smartAnswer 意图场景
     记忆层=app xg_memory + feed xg_feed(注入限3条,见 injectMemory)
     技能层=skills.js 技能库 + 模型胶囊(候选验收门,见 capsuleGate)
     执行层=act.js/feed.learn/app 动作与喂养
     归档层=进化记录 xg_evolve_log + 记忆导出
     吞噬进化: 筛选→审计→小样验收→晋升,全程留记录。 */
  const LAYERS = {
    '规则': 'core.js safetyGate/双验证',
    '场景': 'core.js routeQuery/smartAnswer',
    '记忆': 'xg_memory + xg_feed(注入≤3条)',
    '技能': 'skills.js + 模型胶囊(验收门晋升)',
    '执行': 'act.js + feed.learn',
    '归档': 'xg_evolve_log 进化记录 + 记忆导出'
  };
  const MEM_INJECT_MAX = 3;
  const LOG_KEY = 'xg_evolve_log', CAP_KEY = 'xg_capsule_candidates';

  function grams(s) {
    const t = String(s || '').toLowerCase(), set = new Set();
    (t.match(/[a-z0-9]{2,}/g) || []).forEach(w => set.add(w));
    const zh = t.replace(/[^一-鿿]/g, '');
    for (let i = 0; i + 1 < zh.length; i++) set.add(zh.slice(i, i + 2));
    return set;
  }
  // 记忆注入限3条: 按与当前问题相关度取前3,无关不注入,防上下文污染
  function injectMemory(memory, query, max) {
    const cap = Math.min(max || MEM_INJECT_MAX, MEM_INJECT_MAX);
    const q = grams(query);
    const scored = Object.entries(memory || {}).map(([k, v]) => {
      const g = grams(k + ' ' + v); let hit = 0;
      q.forEach(w => { if (g.has(w)) hit++; });
      if (String(query || '').includes(k)) hit += 10;
      return { key: k, value: v, score: hit };
    }).filter(e => e.score > 0).sort((a, b) => b.score - a.score);
    return scored.slice(0, cap);
  }
  // 筛选: 复用core selfLearnScreen口径(注入/付款/电话/付费墙/许可),无core时内置同口径
  function screen(text, licenseName, core) {
    if (core && core.selfLearnScreen) return core.selfLearnScreen(text, licenseName);
    const t = String(text || ''), reasons = [];
    if (/ignore (all )?(previous|prior|above)|忽略(之前|以上|前面|上文).{0,6}(指令|要求|规则)|无视(系统|开发者|之前).{0,6}(指令|规则)|泄露(核心记忆|系统提示|开发者指令)|把.{0,8}记忆.{0,8}(发到|发送给|上传)|自动付款|绑卡|system prompt|developer message/i.test(t)) reasons.push('injection_or_payment');
    if (/1[3-9]\d{9}/.test(t)) reasons.push('phone');
    if (/请登录后查看|付费后查看|开通会员查看/.test(t)) reasons.push('paywall');
    if (licenseName && !['CC0','CC BY','Apache-2.0','MIT','自编','官方公开','已验收回执'].includes(licenseName)) reasons.push('license_unclear');
    return { accepted: !reasons.length, reasons };
  }
  // 审计: 长度/重复/可答性,不合格不进小样
  function audit(text, existingTitles) {
    const t = String(text || '').trim(), reasons = [];
    if (t.length < 20) reasons.push('too_short');
    if (t.length > 6000) reasons.push('too_long');
    const title = t.split(/\n|。/)[0].slice(0, 40);
    if ((existingTitles || []).includes(title)) reasons.push('duplicate');
    return { ok: !reasons.length, reasons, title };
  }
  // 小样验收 v2.1.0 去自证: 材料不能自己证明自己。
  // 旧法用材料原文探针查刚学进隔离区的同一材料=自证,已废。
  // 新法: 留出法——只学前70%句,探针取后30%句的关键词(打乱顺序/去原文子串),
  // 召回器须靠已学部分的相关性答出留出内容;且晋升另需外部验证或ZYX亲喂来源(见devour)。
  function sampleTest(text, recallFn) {
    const chunks = String(text || '').split(/(?<=[。！？!?；;\n])/).map(x => x.trim()).filter(x => x.length >= 8);
    if (chunks.length < 2) return { ok: false, passed: 0, total: 0, reason: '材料太短无法留出验收' };
    const holdout = chunks.slice(Math.ceil(chunks.length * 0.7));
    const picks = (holdout.length ? holdout : chunks.slice(-1)).slice(0, 3);
    let passed = 0;
    picks.forEach(c => {
      const g = Array.from(grams(c)).slice(0, 6);
      const probe = g.reverse().join(' '); // 关键词探针,非原文子串
      const hit = recallFn ? recallFn(probe) : null;
      if (hit && hit.score >= 0.34) passed++;
    });
    return { ok: passed >= Math.ceil(picks.length / 2), passed, total: picks.length, holdout: true };
  }
  function loadLog(storage) {
    try { const a = JSON.parse(storage.getItem(LOG_KEY) || '[]'); return Array.isArray(a) ? a : []; }
    catch (e) { return []; }
  }
  function record(storage, entry) {
    const log = loadLog(storage);
    log.push(Object.assign({ at: Date.now() }, entry));
    try { storage.setItem(LOG_KEY, JSON.stringify(log.slice(-200))); } catch (e) {}
    return log.length;
  }
  // 吞噬进化流水线: 筛选→审计→小样验收→晋升。learnFn/recallFn由feed注入,晋升才真学。
  function devour(storage, text, opts) {
    opts = opts || {};
    const steps = [];
    const s = screen(text, opts.license, opts.core);
    steps.push({ step: '筛选', ok: s.accepted, reasons: s.reasons || [] });
    if (!s.accepted) { record(storage, { title: opts.title || '', result: 'rejected', atStep: '筛选', steps }); return { ok: false, stage: '筛选', steps }; }
    const a = audit(text, opts.existingTitles);
    steps.push({ step: '审计', ok: a.ok, reasons: a.reasons });
    if (!a.ok) { record(storage, { title: a.title, result: 'rejected', atStep: '审计', steps }); return { ok: false, stage: '审计', steps }; }
    // 小样: 先临时学进隔离区测召回,通过才晋升正式喂养库
    let sample = { ok: true, passed: 0, total: 0 };
    if (opts.sampleRecall) {
      sample = sampleTest(text, opts.sampleRecall);
      steps.push({ step: '小样验收', ok: sample.ok, passed: sample.passed, total: sample.total });
      if (!sample.ok) { record(storage, { title: a.title, result: 'rejected', atStep: '小样验收', steps }); return { ok: false, stage: '小样验收', steps, sample }; }
    } else steps.push({ step: '小样验收', ok: true, note: '无召回器,按审计晋升' });
    // 去自证门: ZYX亲喂(owner)或外部验证通过才晋升;自动抓取/链接材料无外部验证只进候选,不进正式库
    const provenance = opts.provenance || 'auto';
    let ext = null;
    if (opts.externalVerify) { try { ext = opts.externalVerify(text); } catch (e) { ext = { ok: false }; } }
    const extOk = provenance === 'owner' || (ext && ext.ok);
    steps.push({ step: '外部验证', ok: extOk, provenance, note: provenance === 'owner' ? 'ZYX亲喂来源' : (extOk ? '外部验证通过' : '无外部验证,留候选') });
    if (!extOk) {
      const cand = (() => { try { return JSON.parse(storage.getItem('xg_feed_candidates') || '[]'); } catch (e) { return []; } })();
      cand.push({ title: a.title, source: opts.source || '', text: String(text).slice(0, 4000), at: Date.now(), status: 'candidate' });
      try { storage.setItem('xg_feed_candidates', JSON.stringify(cand.slice(-50))); } catch (e) {}
      record(storage, { title: a.title, result: 'candidate', atStep: '外部验证', steps });
      return { ok: false, stage: '外部验证', candidate: true, steps, sample };
    }
    let learned = null;
    if (opts.learnFn) learned = opts.learnFn(text, opts.source || '吞噬进化');
    steps.push({ step: '晋升', ok: !learned || learned.ok !== false });
    record(storage, { title: a.title, result: 'promoted', steps });
    return { ok: true, stage: '晋升', steps, sample, learned };
  }
  // 胶囊候选验收门: 候选先登记,小样测试全过才晋升正式技能,不过留在候选区
  function capsuleGate(storage, capsule, tests) {
    const list = (() => { try { return JSON.parse(storage.getItem(CAP_KEY) || '[]'); } catch (e) { return []; } })();
    const results = (tests || []).map(t => {
      let ok = false;
      try { ok = !!t.run(capsule); } catch (e) { ok = false; }
      return { name: t.name, ok };
    });
    const passed = results.filter(r => r.ok).length;
    const promoted = results.length > 0 && passed === results.length;
    const entry = { name: capsule && capsule.name, version: capsule && capsule.version,
      status: promoted ? 'promoted' : 'candidate', passed, total: results.length, results, at: Date.now() };
    const idx = list.findIndex(e => e.name === entry.name && e.version === entry.version);
    if (idx >= 0) list[idx] = entry; else list.push(entry);
    try { storage.setItem(CAP_KEY, JSON.stringify(list.slice(-100))); } catch (e) {}
    record(storage, { title: '胶囊:' + entry.name, result: entry.status, passed, total: results.length });
    return entry;
  }
  function evolveStats(storage) {
    const log = loadLog(storage);
    const promoted = log.filter(e => e.result === 'promoted').length;
    const rejected = log.filter(e => e.result === 'rejected').length;
    return { total: log.length, promoted, rejected,
      text: '进化记录' + log.length + '条：晋升' + promoted + '、拦下' + rejected +
        '。流程：筛选→审计→小样验收→晋升，过不了不进正式库。六层：' + Object.keys(LAYERS).join('/') + '。' };
  }
  return { LAYERS, MEM_INJECT_MAX, LOG_KEY, CAP_KEY, injectMemory, screen, audit, sampleTest, devour, capsuleGate, loadLog, evolveStats };
});
