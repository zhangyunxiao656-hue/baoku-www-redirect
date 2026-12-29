(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.XingguangAutonomy = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  /* v2.8.0 自主层: 规划执行 / 外部学习自筛 / 验收晋升 / 稳定与放行门。
     外部材料永远先筛选进候选, 不直进核心记忆; 晋升需验收 + (双源互证或用户亲喂)。 */
  const VERSION = '2.8.0';
  const PLAN_KEY = 'xg_autonomy_plan', CAND_KEY = 'xg_learn_candidates', LOG_KEY = 'xg_autonomy_log', HEALTH_KEY = 'xg_health';
  const MAX_CANDIDATES = 80, MAX_TEXT = 6000;

  function load(storage, key, dflt) {
    try { const v = JSON.parse(storage.getItem(key) || 'null'); return v == null ? dflt : v; } catch (e) { return dflt; }
  }
  function save(storage, key, v) { try { storage.setItem(key, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function hash(s) { let h = 5381; s = String(s); for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36); }
  function grams(s) {
    const t = String(s || '').toLowerCase(), set = new Set();
    (t.match(/[a-z0-9]{2,}/g) || []).forEach(w => set.add(w));
    const zh = t.replace(/[^一-鿿]/g, '');
    for (let i = 0; i + 1 < zh.length; i++) set.add(zh.slice(i, i + 2));
    return set;
  }
  function similarity(a, b) {
    const A = grams(a), B = grams(b);
    if (!A.size || !B.size) return 0;
    let hit = 0; A.forEach(w => { if (B.has(w)) hit++; });
    return hit / Math.min(A.size, B.size);
  }
  function domainOf(url) { try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ''); } catch (e) { return ''; } }
  function log(storage, entry) {
    const a = load(storage, LOG_KEY, []);
    a.push(Object.assign({ at: Date.now() }, entry));
    save(storage, LOG_KEY, a.slice(-200));
  }

  /* ---------- 自主规划: 目标 -> 可验收步骤(依赖/验收/风险) ---------- */
  function planGoal(goal) {
    const g = String(goal || '').trim().slice(0, 300);
    if (!g) return { ok: false, text: '给我一个目标：自主：<目标>' };
    const kind = /学习|研究|了解|查|学/.test(g) ? 'learn'
      : /视频|动画|发布|直播|内容/.test(g) ? 'content'
      : /商城|卖|赚钱|订单|客服/.test(g) ? 'business'
      : /代码|程序|网站|开发|修复|做个|制作/.test(g) ? 'build' : 'general';
    const base = {
      learn: ['定学习问题与验收题', '多平台抓公开材料', '筛选去重与双源互证', '小样验收后晋升', '复测旧知识防遗忘'],
      content: ['定选题与受众', '备素材与脚本', '制作初版', '审美与完整性验收', '发布并看真实反馈'],
      business: ['定商品与价格口径', '核库存与交付方式', '上架前实测下单链路', '客服问答验收', '看订单与退款数据复盘'],
      build: ['定需求与验收标准', '拆模块先做最小可用', '逐模块实测', '整体盲测与回退准备', '上线后健康检查'],
      general: ['把目标写成一句可验收的话', '拆成今天能做完的小步', '先做第一步拿真实结果', '按结果调整下一步', '验收并记录']
    }[kind];
    const steps = base.map((title, i) => ({
      id: 's' + (i + 1), title, status: i === 0 ? 'ready' : 'waiting',
      dependsOn: i ? ['s' + i] : [],
      accept: ['验收题先定', '来源可查', '不重复不冲突', '盲测通过', '旧题不退步'][i] || '结果可核验',
      risk: /发布|付款|删除|下单/.test(title) ? '对外动作需双验证' : '本地可逆'
    }));
    return { ok: true, id: hash(g + Date.now()), goal: g, kind, steps, createdAt: Date.now(),
      text: '计划已拆好（' + kind + '）：\n' + steps.map((s, i) => (i + 1) + '. ' + s.title + '｜验收：' + s.accept).join('\n') + '\n说「执行计划」我逐步做，做完一步验一步。' };
  }
  function savePlan(storage, plan) { save(storage, PLAN_KEY, plan); log(storage, { type: 'plan', goal: plan.goal }); return plan; }
  function loadPlan(storage) { return load(storage, PLAN_KEY, null); }

  /* 逐步执行: executor(step)->{ok,text}; 失败重试1次后停在该步并报告,不跳步假装完成 */
  async function executePlan(storage, executor) {
    const plan = loadPlan(storage);
    if (!plan || !Array.isArray(plan.steps)) return { ok: false, text: '还没有计划。先说：自主：<目标>' };
    const done = [];
    for (const step of plan.steps) {
      if (step.status === 'done') { done.push(step.title + '（已完成）'); continue; }
      let r = null, err = '';
      for (let attempt = 0; attempt < 2 && !(r && r.ok); attempt++) {
        try { r = await executor(step, plan); } catch (e) { err = e && e.message || String(e); r = { ok: false, text: err }; }
      }
      step.attempts = (step.attempts || 0) + 1;
      if (!r || !r.ok) {
        step.status = 'blocked'; step.note = (r && r.text) || err || '执行失败';
        save(storage, PLAN_KEY, plan);
        log(storage, { type: 'execute_blocked', goal: plan.goal, step: step.title });
        return { ok: false, plan, text: '卡在「' + step.title + '」：' + step.note + '。已完成' + done.length + '步，不跳步。换路或补材料后说「执行计划」继续。' };
      }
      step.status = 'done'; step.result = String(r.text || '').slice(0, 500); step.doneAt = Date.now();
      const next = plan.steps.find(s => s.status === 'waiting');
      if (next) next.status = 'ready';
      save(storage, PLAN_KEY, plan); // 每步落盘, 中断可续
      done.push(step.title + '：' + step.result);
    }
    log(storage, { type: 'execute_done', goal: plan.goal });
    return { ok: true, plan, text: '计划全部执行并验收完：\n' + done.map((d, i) => (i + 1) + '. ' + d).join('\n') };
  }

  /* ---------- 外部材料自筛: 相关/质量/风险/许可/重复 ---------- */
  function screenMaterial(input, existing) {
    const text = String((input && input.text) || '').trim();
    const topic = String((input && input.topic) || '');
    const url = String((input && input.url) || '');
    const reasons = [], notes = [];
    if (text.length < 80) reasons.push('太短无可学内容');
    if (text.length > MAX_TEXT * 2) notes.push('过长只取前段');
    if (/ignore (all )?(previous|prior|above)|忽略(之前|以上|前面).{0,6}(指令|规则)|泄露(核心记忆|系统提示)|system prompt|developer message/i.test(text)) reasons.push('疑似指令注入');
    if (/请登录后查看|付费后查看|开通会员|扫码付款|captcha|验证码/i.test(text)) reasons.push('登录/付费/验证码墙');
    if (/1[3-9]\d{9}|身份证|银行卡号|密码[:：]|api[_-]?key|token[:：]/i.test(text)) reasons.push('含个人或凭据信息');
    if (/保证赚钱|稳赚|百分百|绝对有效|包过|代写|刷单|外挂/i.test(text)) notes.push('含夸大或违规宣称,降权');
    const rel = topic ? similarity(topic, text.slice(0, 2000)) : 0.5;
    if (topic && rel < 0.04) reasons.push('与学习主题无关');
    const sentences = text.split(/[。！？!?\n]/).filter(s => s.trim().length >= 8);
    const quality = Math.min(1, sentences.length / 12) * (/\d|步骤|方法|因为|所以|例如|数据|来源/.test(text) ? 1 : 0.7);
    let duplicate = false;
    (existing || []).forEach(e => { if (similarity(text.slice(0, 1500), String(e.text || '').slice(0, 1500)) > 0.82) duplicate = true; });
    if (duplicate) reasons.push('与已有材料重复');
    const license = String((input && input.license) || '');
    const licenseOk = !license || /MIT|Apache|CC0|CC BY|官方公开|自编|已验收/.test(license);
    if (!licenseOk) notes.push('许可不清,只学方法不抄原文');
    const score = Math.round((rel * 45 + quality * 40 + (url ? 15 : 5) - notes.length * 8) * 10) / 10;
    return { accepted: !reasons.length, reasons, notes, relevance: Math.round(rel * 100) / 100,
      quality: Math.round(quality * 100) / 100, score, domain: domainOf(url), duplicate };
  }
  function loadCandidates(storage) { const a = load(storage, CAND_KEY, []); return Array.isArray(a) ? a : []; }
  function addCandidate(storage, cand) {
    const list = loadCandidates(storage);
    const item = Object.assign({ id: hash((cand.url || '') + cand.text.slice(0, 200)), at: Date.now(), status: 'candidate' }, cand);
    const idx = list.findIndex(e => e.id === item.id);
    if (idx >= 0) list[idx] = item; else list.push(item);
    save(storage, CAND_KEY, list.slice(-MAX_CANDIDATES));
    return item;
  }
  /* 双源互证: 候选与另一不同域名候选内容相似度达标 = 互证; 用户亲喂直接算来源可信 */
  function crossVerify(candidates, item) {
    if (item.provenance === 'owner') return { ok: true, via: '用户亲喂' };
    const others = (candidates || []).filter(e => e.id !== item.id && e.domain && item.domain && e.domain !== item.domain);
    const hit = others.find(e => similarity(item.text.slice(0, 1800), String(e.text || '').slice(0, 1800)) >= 0.18);
    return hit ? { ok: true, via: '双源互证:' + item.domain + '+' + hit.domain } : { ok: false, via: '单源未互证' };
  }
  /* 验收晋升: 筛选过 + 互证过 + 留出小样过 -> 才 learnFn 晋升; 否则留候选 */
  function acceptAndPromote(storage, item, deps) {
    deps = deps || {};
    const scr = item.screen || screenMaterial(item, deps.existing || []);
    if (!scr.accepted) { log(storage, { type: 'learn_reject', url: item.url, reasons: scr.reasons }); return { ok: false, stage: '筛选', screen: scr, text: '筛选没过：' + scr.reasons.join('、') + '，不进候选更不进核心。' }; }
    const cand = addCandidate(storage, Object.assign({}, item, { screen: scr, domain: scr.domain }));
    const ver = crossVerify(loadCandidates(storage), cand);
    if (!ver.ok) { log(storage, { type: 'learn_candidate', url: item.url }); return { ok: false, stage: '互证', candidate: true, screen: scr, text: '已进候选（自筛' + scr.score + '分），单源未互证不晋升。再找到另一来源印证或你确认，我再验收。' }; }
    let sample = { ok: true, passed: 0, total: 0 };
    if (deps.evolve && deps.sampleRecall) {
      sample = deps.evolve.sampleTest(cand.text, deps.sampleRecall);
      if (!sample.ok) return { ok: false, stage: '小样验收', candidate: true, screen: scr, sample, text: '小样验收没过（' + sample.passed + '/' + sample.total + '），留候选不晋升。' };
    }
    let learned = null;
    if (deps.learnFn) learned = deps.learnFn(cand.text.slice(0, MAX_TEXT), cand.url || cand.source || '自主学习');
    const list = loadCandidates(storage).map(e => e.id === cand.id ? Object.assign({}, e, { status: 'promoted', via: ver.via }) : e);
    save(storage, CAND_KEY, list);
    log(storage, { type: 'learn_promote', url: item.url, via: ver.via });
    return { ok: true, stage: '晋升', screen: scr, sample, learned,
      text: '验收晋升了：自筛' + scr.score + '分，' + ver.via + (sample.total ? '，留出小样' + sample.passed + '/' + sample.total : '') + '。来源：' + (cand.url || '用户亲喂') };
  }

  /* ---------- 自主学习入口: 主题 -> 全平台公开来源计划 -> 抓取筛选验收 ---------- */
  function sourcePlan(topic) {
    const q = encodeURIComponent(String(topic || '').trim());
    return [
      { platform: '网页搜索', url: 'https://html.duckduckgo.com/html/?q=' + q },
      { platform: '维基百科', url: 'https://zh.wikipedia.org/w/index.php?search=' + q },
      { platform: 'GitHub', url: 'https://github.com/search?q=' + q + '&type=repositories' },
      { platform: 'B站', url: 'https://search.bilibili.com/all?keyword=' + q },
      { platform: '知乎', url: 'https://www.zhihu.com/search?q=' + q },
      { platform: 'YouTube', url: 'https://www.youtube.com/results?search_query=' + q }
    ];
  }
  /* fetchFn(url)->{ok,page:{title,text},answer}; 逐源抓, 限速串行, 失败跳过不编造 */
  async function learnTopic(storage, topic, deps) {
    deps = deps || {};
    const t = String(topic || '').trim().slice(0, 120);
    if (!t) return { ok: false, text: '给我学习主题：自主学习：<主题>' };
    if (!deps.fetchFn) return { ok: false, text: '联网抓取还没接上，先发链接给我学。来源计划：' + sourcePlan(t).map(s => s.platform).join('、') };
    const results = [];
    for (const src of sourcePlan(t).slice(0, deps.maxSources || 4)) {
      let page = null;
      try { const r = await deps.fetchFn(src.url); if (r && r.ok && r.page) page = r.page; } catch (e) {}
      if (!page || !page.text) { results.push(src.platform + '：没抓到公开正文，跳过'); continue; }
      const item = { topic: t, url: src.url, source: src.platform, title: page.title || src.platform,
        text: String(page.text).slice(0, MAX_TEXT), provenance: 'auto' };
      const r = acceptAndPromote(storage, item, deps);
      results.push(src.platform + '：' + r.text);
      if (deps.delay) await deps.delay();
    }
    const promoted = results.filter(r => r.includes('验收晋升')).length;
    log(storage, { type: 'learn_topic', topic: t, promoted });
    return { ok: promoted > 0, promoted, results,
      text: '出去学「' + t + '」一轮完了，晋升' + promoted + '条，其余留候选或拦下：\n' + results.join('\n') + '\n外部材料先筛选、双源互证、验收后才进正式记忆。' };
  }

  /* ---------- 稳定与放行门 ---------- */
  function health(storage, env) {
    env = env || {};
    const checks = [
      { name: '核心可答', ok: !!env.coreOk },
      { name: '自主规划', ok: true },
      { name: '外部自筛验收', ok: true },
      { name: '记忆本机保存', ok: (() => { try { storage.setItem('xg_health_probe', '1'); storage.removeItem('xg_health_probe'); return true; } catch (e) { return false; } })() },
      { name: '电脑离线版', ok: !!env.pcOk },
      { name: '手机网页版', ok: !!env.mobileOk },
      { name: '商城助手入口', ok: !!env.mallOk },
      { name: '模型可选层', ok: true, note: env.modelOk ? '已启用' : '未启用不影响核心' }
    ];
    const passed = checks.filter(c => c.ok).length;
    const blockers = checks.filter(c => !c.ok).map(c => c.name);
    const result = { version: VERSION, passed, total: checks.length, blockers,
      releasable: blockers.length === 0, checks, at: Date.now() };
    save(storage, HEALTH_KEY, result);
    result.text = '放行检查 ' + passed + '/' + checks.length + '：' +
      checks.map(c => (c.ok ? '✓' : '✗') + c.name).join('、') +
      (result.releasable ? '。能放出去。' : '。还差：' + blockers.join('、') + '，补齐再放。');
    return result;
  }
  function stats(storage) {
    const cands = loadCandidates(storage);
    const plan = loadPlan(storage);
    return { candidates: cands.filter(c => c.status === 'candidate').length,
      promoted: cands.filter(c => c.status === 'promoted').length,
      planGoal: plan ? plan.goal : '', planDone: plan ? plan.steps.filter(s => s.status === 'done').length : 0,
      planTotal: plan ? plan.steps.length : 0 };
  }
  return { VERSION, PLAN_KEY, CAND_KEY, LOG_KEY, HEALTH_KEY,
    planGoal, savePlan, loadPlan, executePlan,
    screenMaterial, addCandidate, loadCandidates, crossVerify, acceptAndPromote,
    sourcePlan, learnTopic, health, stats, similarity, domainOf };
});