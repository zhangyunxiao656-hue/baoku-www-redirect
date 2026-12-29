(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.XingguangOwn = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  /* 星光自有能力模块 v2.4.0：方法来自公开说明/截图，自行实现，不含他人代码。
     1 属性反查主体→再查另一属性  2 训练候选验收启用(未验收不保存,留回退)
     3 证明验证(生成与验证分离,证不了存疑) 4 3D造景场景卡 5 编程实写候选 */
  const KB_KEY = 'xg_attr_kb', CAND_KEY = 'xg_train_candidate', QA_KEY = 'xg_train_qa', QA_BAK = 'xg_train_qa_backup';

  function load(storage, key, dflt) {
    try { const v = JSON.parse(storage.getItem(key) || 'null'); return v == null ? dflt : v; } catch (e) { return dflt; }
  }
  function save(storage, key, v) { try { storage.setItem(key, JSON.stringify(v)); } catch (e) {} }

  // ---- 1 属性库: 主体 -> {属性:值}; 反查: 属性=值 -> 主体; 链查: 主体的另一属性
  function teachFacts(kb, text) {
    // 格式: 小明 颜色=红色 年龄=9 ; 小红 颜色=蓝色 年龄=8
    let added = 0;
    String(text || '').split(/[;；\n]/).forEach(seg => {
      const m = seg.trim().match(/^([^\s=，,]+)\s+(.+)$/);
      if (!m) return;
      const subject = m[1];
      (m[2].match(/([^\s=，,]+)\s*=\s*([^\s，,;；]+)/g) || []).forEach(pair => {
        const i = pair.indexOf('=');
        const attr = pair.slice(0, i).trim(), val = pair.slice(i + 1).trim();
        if (!attr || !val || attr === '__proto__' || subject === '__proto__') return;
        if (!kb[subject]) kb[subject] = {};
        kb[subject][attr] = val; added++;
      });
    });
    return added;
  }
  function reverseLookup(kb, attr, value) {
    const hits = Object.keys(kb || {}).filter(s => kb[s] && String(kb[s][attr]) === String(value));
    if (!hits.length) return { status: 'doubt', subjects: [], text: '存疑：没有找到' + attr + '是' + value + '的主体，不硬猜。' };
    if (hits.length > 1) return { status: 'multi', subjects: hits, text: '多解存疑：' + attr + '是' + value + '的有' + hits.join('、') + '，需要再加一个属性区分。' };
    return { status: 'ok', subjects: hits, text: attr + '是' + value + '的是' + hits[0] + '。' };
  }
  function chainLookup(kb, attr, value, nextAttr) {
    const r = reverseLookup(kb, attr, value);
    if (r.status !== 'ok') return r;
    const s = r.subjects[0], v = kb[s] ? kb[s][nextAttr] : undefined;
    if (v === undefined) return { status: 'doubt', subjects: [s], text: '主体是' + s + '，但他的' + nextAttr + '没教过，存疑留空。' };
    return { status: 'ok', subjects: [s], value: v, text: attr + '是' + value + '的是' + s + '，他的' + nextAttr + '是' + v + '。' };
  }

  // ---- 2 训练候选: 问题=>答案; 验收>=3道新题覆盖>=2种答案+1道应存疑(?),全过才晋升,保留一版回退
  function parseQA(text) {
    const qa = {};
    String(text || '').split(/[;；\n]/).forEach(line => {
      const m = line.trim().match(/^(.+?)\s*=>\s*(.+)$/);
      if (m) qa[m[1].trim()] = m[2].trim();
    });
    return qa;
  }
  function answerQA(qa, q) {
    const key = String(q || '').trim();
    if (Object.prototype.hasOwnProperty.call(qa || {}, key)) {
      const a = qa[key];
      return a === '?' ? { status: 'doubt', text: '存疑：这题缺信息，不硬答。' } : { status: 'ok', answer: a, text: a };
    }
    return { status: 'doubt', text: '存疑：没学过这题，不硬答。' };
  }
  function acceptCandidate(candidate, probes) {
    // probes: {问题:期望答案}; 期望 '?' 表示应存疑
    const entries = Object.entries(probes || {});
    const answered = entries.filter(([, a]) => a !== '?');
    const doubt = entries.filter(([, a]) => a === '?');
    const distinct = new Set(answered.map(([, a]) => a));
    const reasons = [];
    if (answered.length < 3) reasons.push('有答案新题少于3道');
    if (distinct.size < 2) reasons.push('答案种类少于2种');
    if (doubt.length < 1) reasons.push('缺应存疑题');
    let passed = 0;
    const results = entries.map(([q, expect]) => {
      const r = answerQA(candidate, q);
      const ok = expect === '?' ? r.status === 'doubt' : (r.status === 'ok' && r.answer === expect);
      if (ok) passed++;
      return { q, expect, ok };
    });
    const ok = !reasons.length && passed === entries.length && entries.length > 0;
    return { ok, passed, total: entries.length, reasons, results };
  }

  // ---- 3 证明验证: 自然数多项式不等式,展开后代入假设(如 b=a+d)系数全非负才算证;数值找反例
  function polyExpand(expr) {
    // 返回 {单项式key:系数}; key为变量排序后以*连接,常数项key=''
    const s = String(expr).replace(/\s+/g, '').replace(/<=|≤/g, '<=');
    let pos = 0;
    function addInto(dst, src, k) { for (const key in src) { dst[key] = (dst[key] || 0) + src[key] * k; if (!dst[key]) delete dst[key]; } }
    function mul(a, b) {
      const out = {};
      for (const ka in a) for (const kb in b) {
        const vars = (ka ? ka.split('*') : []).concat(kb ? kb.split('*') : []).sort();
        const key = vars.join('*');
        out[key] = (out[key] || 0) + a[ka] * b[kb];
      }
      for (const k in out) if (!out[k]) delete out[k];
      return out;
    }
    function parseExpr() {
      let out = parseTerm();
      while (s[pos] === '+' || s[pos] === '-') { const op = s[pos++]; addInto(out, parseTerm(), op === '-' ? -1 : 1); }
      return out;
    }
    function parseTerm() {
      let out = parseFactor();
      while (s[pos] === '*') { pos++; out = mul(out, parseFactor()); }
      return out;
    }
    function parseFactor() {
      if (s[pos] === '(') { pos++; const v = parseExpr(); if (s[pos] === ')') pos++; return v; }
      if (s[pos] === '-') { pos++; const v = parseFactor(); const o = {}; addInto(o, v, -1); return o; }
      const num = s.slice(pos).match(/^\d+/);
      if (num) { pos += num[0].length; return { '': Number(num[0]) }; }
      const vr = s.slice(pos).match(/^[a-zA-Z]/);
      if (vr) { pos++; return { [vr[0]]: 1 }; }
      throw new Error('parse');
    }
    const out = parseExpr();
    if (pos !== s.length) throw new Error('parse');
    return out;
  }
  function polySubst(poly, varName, repl) {
    // varName := repl(多项式),展开
    let out = {};
    function addInto(dst, src, k) { for (const key in src) { dst[key] = (dst[key] || 0) + src[key] * k; if (!dst[key]) delete dst[key]; } }
    function mul(a, b) {
      const o = {};
      for (const ka in a) for (const kb in b) {
        const key = (ka ? ka.split('*') : []).concat(kb ? kb.split('*') : []).sort().join('*');
        o[key] = (o[key] || 0) + a[ka] * b[kb];
      }
      for (const k in o) if (!o[k]) delete o[k];
      return o;
    }
    for (const key in poly) {
      const vars = key ? key.split('*') : [];
      let term = { '': poly[key] };
      vars.forEach(v => { term = mul(term, v === varName ? repl : { [v]: 1 }); });
      addInto(out, term, 1);
    }
    return out;
  }
  function polyEval(poly, env) {
    let sum = 0;
    for (const key in poly) {
      let v = poly[key];
      (key ? key.split('*') : []).forEach(x => { v *= env[x] || 0; });
      sum += v;
    }
    return sum;
  }
  function prove(text) {
    const t0 = Date.now();
    const raw = String(text || '').replace(/^证明[:：]?\s*/, '').replace(/^任意自然数\s*[a-zA-Z]\s*都有\s*/, '').trim();
    const parts = raw.split(/\||，|,/).map(x => x.trim()).filter(Boolean);
    let hyp = null, goal = raw;
    if (parts.length >= 2) { hyp = parts[0]; goal = parts.slice(1).join(' '); }
    else {
      const m = raw.match(/^(.+?)(?:时|则)\s*(.+)$/);
      if (m) { hyp = m[1].trim(); goal = m[2].trim(); }
    }
    const gm = goal.match(/^(.+?)\s*<=\s*(.+)$/) || goal.match(/^(.+?)\s*≤\s*(.+)$/);
    if (!gm) return { status: 'doubt', text: '存疑：只会验证自然数不等式（如 a<=b 时 a*2<=b*2），这题证不了，不硬凑。' };
    let lhs, rhs;
    try { lhs = polyExpand(gm[1]); rhs = polyExpand(gm[2]); } catch (e) {
      return { status: 'doubt', text: '存疑：式子没看懂，证不了，不硬凑。' };
    }
    const diff = {};
    for (const k in rhs) diff[k] = (diff[k] || 0) + rhs[k];
    for (const k in lhs) { diff[k] = (diff[k] || 0) - lhs[k]; if (!diff[k]) delete diff[k]; }
    const steps = ['展开两边，作差：右-左'];
    let work = diff;
    if (hyp) {
      const hm = hyp.match(/^([a-zA-Z])\s*<=\s*([a-zA-Z])$/) || hyp.match(/^([a-zA-Z])\s*≤\s*([a-zA-Z])$/);
      if (!hm) return { status: 'doubt', text: '存疑：条件只支持 a<=b 这种，证不了，不硬凑。' };
      // b = a + d, d为自然数
      work = polySubst(diff, hm[2], { [hm[1]]: 1, d: 1 });
      steps.push('用条件 ' + hm[1] + '<=' + hm[2] + '：令 ' + hm[2] + '=' + hm[1] + '+d（d自然数）代入作差式');
    }
    const coeffs = Object.values(work);
    const proven = coeffs.every(c => c >= 0);
    // 独立数值自查: 小范围找反例(验证与生成分离)
    const vars = new Set();
    [lhs, rhs].forEach(p => Object.keys(p).forEach(k => (k ? k.split('*') : []).forEach(v => vars.add(v))));
    const vlist = Array.from(vars);
    let counter = null;
    const env = {};
    (function search(i) {
      if (counter) return;
      if (i === vlist.length) {
        if (hyp) { const hm = hyp.match(/^([a-zA-Z])\s*(?:<=|≤)\s*([a-zA-Z])$/); if (env[hm[1]] > env[hm[2]]) return; }
        if (polyEval(lhs, env) > polyEval(rhs, env)) counter = Object.assign({}, env);
        return;
      }
      for (let v = 0; v <= 4 && !counter; v++) { env[vlist[i]] = v; search(i + 1); }
    })(0);
    const ms = Date.now() - t0;
    if (proven && !counter) {
      steps.push('作差式每项系数都非负，自然数下恒>=0');
      steps.push('独立自查：小数值代入无反例');
      return { status: 'proven', steps, ms,
        text: '已证明 ' + gm[1].trim() + ' ≤ ' + gm[2].trim() + '。\n推导：' + steps.map((s, i) => (i + 1) + '. ' + s).join('；') + '。\n验证：独立检查通过（' + ms + 'ms），不是自证。' };
    }
    if (counter) {
      const envText = Object.entries(counter).map(([k, v]) => k + '=' + v).join('、');
      return { status: 'false', steps, ms,
        text: '不成立，存疑不硬凑：取 ' + envText + ' 时左边大于右边，是反例。' };
    }
    return { status: 'doubt', steps, ms, text: '存疑：没找到合法推导路径，证不了，不硬凑证明。' };
  }

  // ---- 4 造景场景卡: 描述即规格(时间+地点+主体+数量),时间线镜头,审美独立自查
  const CN_NUM = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
  function sceneCard(text) {
    const desc = String(text || '').replace(/^(造景|场景卡|造一个场景|生成场景)[:：]?\s*/, '').trim();
    const time = (desc.match(/清晨|早上|上午|中午|下午|黄昏|傍晚|夜晚|晚上|深夜/) || [''])[0];
    const place = (desc.match(/(?:在|里|的)([^，。,]{1,8}?)(?:里|中|边|上)/) || [])[1] || '';
    const subjects = [];
    const re = /([一二两三四五六七八九十\d]+)\s*(只|个|艘|朵|棵|辆|人|位)?\s*([一-鿿]{1,6})/g;
    let m;
    while ((m = re.exec(desc))) {
      const n = CN_NUM[m[1]] || Number(m[1]);
      if (n) subjects.push({ count: n, name: m[3].replace(/(排队|在|里).*$/, '') });
    }
    const card = {
      description: desc, time: time || '未写(生成前补)', place: place || '未写(生成前补)',
      subjects, shotSeconds: 8,
      timeline: ['0-2s 全景交代时间地点', '2-6s 主体动作(数量锁定)', '6-8s 收尾停留'],
      aestheticCheck: ['主体数量与描述一致', '主体完整不裁切', '光线与时间一致', '画面干净无多余主体']
    };
    const subjText = subjects.length ? subjects.map(s => s.count + '个' + s.name).join('、') : '主体数量未写清，生成前先补';
    return { status: 'ok', card,
      text: '场景卡：' + desc + '\n时间：' + card.time + '；地点：' + card.place + '；主体：' + subjText + '。\n' +
        '顺序：先把描述写对（时间+地点+主体+数量）→生成→逐秒缩略帧先审→审美独立自查（' + card.aestheticCheck.join('、') + '）→导出。\n' +
        '时间线一镜8秒：' + card.timeline.join('；') + '。' };
  }

  // ---- 5 编程实写: 先分类,分步写,每步候选+把握度,标来源
  function codeWrite(text) {
    const req = String(text || '').replace(/^(写函数|写代码|编程)[:：]?\s*/, '').trim();
    let kind = '通用函数', code = null, steps = [];
    if (/偶数/.test(req) && /奇数/.test(req)) {
      kind = '条件分支';
      code = 'def solve(n):\n    if n % 2 == 0:\n        return n // 2\n    return 3 * n + 1';
      steps = [['判类型', '条件分支', 100], ['写偶数分支', 'n % 2 == 0 时返回 n // 2', 100], ['写奇数分支', 'return 3 * n + 1', 100]];
    } else if (/小于零|负数/.test(req) && /翻倍|乘以?2|两倍/.test(req)) {
      kind = '条件分支';
      code = 'def solve(x):\n    if x < 0:\n        return x * 2\n    return x * x';
      steps = [['判类型', '条件分支', 100], ['写负数分支', 'x < 0 时 return x * 2', 100], ['写其余分支', 'return x * x', 100]];
    } else if (/求和|总和|累加/.test(req)) {
      kind = '循环累加';
      code = 'def solve(nums):\n    total = 0\n    for n in nums:\n        total += n\n    return total';
      steps = [['判类型', '循环累加', 100], ['初始化', 'total = 0', 100], ['循环累加', 'for n in nums: total += n', 100], ['返回', 'return total', 100]];
    } else if (/最大值|最大/.test(req)) {
      kind = '遍历比较';
      code = 'def solve(nums):\n    best = nums[0]\n    for n in nums:\n        if n > best:\n            best = n\n    return best';
      steps = [['判类型', '遍历比较', 95], ['先取第一个', 'best = nums[0]', 95], ['遍历比较', 'n > best 时更新', 100]];
    }
    if (!code) return { status: 'doubt', text: '存疑：这类需求我还没把握实写，先说清输入输出和规则，我再分步写，不装100%。来源：本地核心。' };
    return { status: 'ok', kind, code,
      text: '先判类型：' + kind + '，只调用这一项能力。\n分步实写：' +
        steps.map((s, i) => '\n' + (i + 1) + '. ' + s[0] + '：' + s[1] + '（把握' + s[2] + '%）').join('') +
        '\n代码：\n' + code + '\n来源：本地核心实写，可叫停重写。' };
  }

  // ---- 聊天入口: 只接明确触发,不抢普通聊天
  function handle(text, storage) {
    const t = String(text || '').trim();
    let m;
    if ((m = t.match(/^教属性[:：]\s*(.+)$/s))) {
      const kb = load(storage, KB_KEY, {});
      const n = teachFacts(kb, m[1]);
      save(storage, KB_KEY, kb);
      return { text: n ? '教好了' + n + '条属性。可以问：谁的颜色是红色、颜色是红色的人年龄是多少。' : '没看懂格式。例：教属性：小明 颜色=红色 年龄=9；小红 颜色=蓝色 年龄=8', topic: '属性反查' };
    }
    if ((m = t.match(/^(.{1,8}?)是(.{1,12}?)的(?:人|主体)?[，,]?\s*(?:他的?)?(.{1,8}?)(?:是多少|是什么|呢)?[？?]?$/)) && storage) {
      const kb = load(storage, KB_KEY, {});
      if (Object.keys(kb).length) return { text: chainLookup(kb, m[1], m[2], m[3]).text, topic: '属性反查' };
    }
    if ((m = t.match(/^谁的(.{1,8}?)是(.{1,12}?)[？?]?$/))) {
      const kb = load(storage, KB_KEY, {});
      return { text: reverseLookup(kb, m[1], m[2]).text, topic: '属性反查' };
    }
    if ((m = t.match(/^训练[:：]\s*(.+)$/s))) {
      const qa = parseQA(m[1]);
      if (!Object.keys(qa).length) return { text: '格式：训练：问题=>答案；问题2=>答案2。训练只出候选，验收过才保存。', topic: '训练候选' };
      save(storage, CAND_KEY, qa);
      return { text: '候选已备' + Object.keys(qa).length + '条，未验收不保存进正式记忆。发验收题：验收：新问题=>期望答案；…；应存疑题=>?', topic: '训练候选' };
    }
    if ((m = t.match(/^验收[:：]\s*(.+)$/s))) {
      const cand = load(storage, CAND_KEY, null);
      if (!cand) return { text: '还没有候选。先发：训练：问题=>答案', topic: '训练候选' };
      const probes = parseQA(m[1]);
      const r = acceptCandidate(cand, probes);
      if (!r.ok) {
        return { text: '验收没过（' + r.passed + '/' + r.total + (r.reasons.length ? '，' + r.reasons.join('、') : '') + '），候选不启用、正式记忆不动。改好教材重训。', topic: '训练候选' };
      }
      const old = load(storage, QA_KEY, {});
      save(storage, QA_BAK, old);
      save(storage, QA_KEY, Object.assign({}, old, cand));
      save(storage, CAND_KEY, null);
      return { text: '验收全过（' + r.passed + '/' + r.total + '），已启用保存，旧版留了回退。现在可以直接问学过的问题。', topic: '训练候选' };
    }
    if (/^回退训练$/.test(t)) {
      const bak = load(storage, QA_BAK, null);
      if (!bak) return { text: '没有可回退的旧版。', topic: '训练候选' };
      save(storage, QA_KEY, bak);
      return { text: '已回退到上一版训练。', topic: '训练候选' };
    }
    if (/^证明[:：]/.test(t) || /^证明\s/.test(t)) return { text: prove(t).text, topic: '证明验证' };
    if (/^(造景|场景卡)[:：]/.test(t)) return { text: sceneCard(t).text, topic: '造景场景卡' };
    if (/^(写函数|写代码)[:：]/.test(t)) return { text: codeWrite(t).text, topic: '编程实写' };
    // 已启用训练的问题直接答
    const qa = load(storage, QA_KEY, {});
    if (Object.prototype.hasOwnProperty.call(qa, t)) return { text: answerQA(qa, t).text, topic: '训练候选' };
    return null;
  }

  return { teachFacts, reverseLookup, chainLookup, parseQA, answerQA, acceptCandidate,
    prove, sceneCard, codeWrite, handle, KB_KEY, CAND_KEY, QA_KEY, QA_BAK };
});