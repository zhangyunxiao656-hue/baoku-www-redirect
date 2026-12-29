(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.XingguangOwn = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  /* 星光自研底座 v2.5.0：星光归ZYX、底层ZYX决定，小黑只训练。方法来自公开说明/截图，自行实现，不含他人代码，不用大模型。
     炼丹炉闭环:喂资料→候选(未验收不进正式)→小样试炉→验收(>=3有答案覆盖>=2种+1应存疑,全过)→晋升(旧版快照)→复查/回退
     能力:文字分类(字ngram朴素贝叶斯自研)/属性反查链查多条件比较/证明验证/编程实写/造景场景卡。证不了/没把握一律存疑。 */
  const KB_KEY = 'xg_attr_kb', CAND_KEY = 'xg_train_candidate', QA_KEY = 'xg_train_qa', QA_BAK = 'xg_train_qa_backup';
  const CLS_KEY = 'xg_classifier', FURNACE_KEY = 'xg_furnace_candidate', SNAP_KEY = 'xg_base_snapshot', HIST_KEY = 'xg_base_history';
  const BAD = k => !k || k === '__proto__' || k === 'constructor' || k === 'prototype';
  function load(storage, key, dflt) {
    try { const v = JSON.parse(storage.getItem(key) || 'null'); return v == null ? dflt : v; } catch (e) { return dflt; }
  }
  function save(storage, key, v) { try { storage.setItem(key, JSON.stringify(v)); } catch (e) {} }
  function hash(s) { let h = 5381; s = String(s); for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36); }

  // ================= 属性库:反查/链查/多条件/比较/范围/列举 =================
  function teachFacts(kb, text) {
    let added = 0;
    String(text || '').split(/[;；\n]/).forEach(seg => {
      seg = seg.trim(); if (!seg) return;
      // 自然式: 小明的颜色是红色，年龄是9 / 小明，颜色是红色
      let m = seg.match(/^([^\s=，,的]{1,12})的(.+)$/) || seg.match(/^([^\s=，,]{1,12})[，,](.+)$/);
      if (m && /是/.test(m[2]) && !/=/.test(m[2])) {
        const subject = m[1]; if (BAD(subject)) return;
        m[2].split(/[，,、]/).forEach(p => {
          const pm = p.trim().match(/^(.{1,8}?)是(.{1,20})$/);
          if (pm && !BAD(pm[1])) { if (!kb[subject]) kb[subject] = {}; kb[subject][pm[1].trim()] = pm[2].trim(); added++; }
        });
        return;
      }
      m = seg.match(/^([^\s=，,]+)\s+(.+)$/);
      if (!m) return;
      const subject = m[1]; if (BAD(subject)) return;
      (m[2].match(/([^\s=，,]+)\s*=\s*([^\s，,;；]+)/g) || []).forEach(pair => {
        const i = pair.indexOf('=');
        const attr = pair.slice(0, i).trim(), val = pair.slice(i + 1).trim();
        if (!attr || !val || BAD(attr)) return;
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
  function reverseMulti(kb, conds) { // conds:[[attr,value],...] 全部满足
    const hits = Object.keys(kb || {}).filter(s => kb[s] && conds.every(c => String(kb[s][c[0]]) === String(c[1])));
    const desc = conds.map(c => c[0] + '是' + c[1]).join('、');
    if (!hits.length) return { status: 'doubt', subjects: [], text: '存疑：没有同时满足' + desc + '的主体，不硬猜。' };
    if (hits.length > 1) return { status: 'multi', subjects: hits, text: '多解存疑：同时满足' + desc + '的有' + hits.join('、') + '，再加属性区分。' };
    return { status: 'ok', subjects: hits, text: desc + '的是' + hits[0] + '。' };
  }
  function chainLookup(kb, attr, value, nextAttr) {
    const r = reverseLookup(kb, attr, value);
    if (r.status !== 'ok') return r;
    return subjectAttr(kb, r.subjects[0], nextAttr, attr + '是' + value + '的是' + r.subjects[0] + '，');
  }
  function subjectAttr(kb, subject, attrPath, prefix) {
    // attrPath 可为 朋友的颜色 (多跳:值是另一主体再查)
    const path = String(attrPath).split('的').filter(Boolean);
    let cur = subject, trail = [subject];
    for (const attr of path) {
      const v = kb[cur] ? kb[cur][attr] : undefined;
      if (v === undefined) return { status: 'doubt', subjects: [subject], text: (prefix || '') + cur + '的' + attr + '没教过，存疑留空。' };
      trail.push(attr + '=' + v); cur = v;
    }
    return { status: 'ok', subjects: [subject], value: cur, text: (prefix || '') + subject + '的' + attrPath + '是' + cur + '（' + trail.join(' → ') + '）。' };
  }
  function compareAttr(kb, attr, dir) { // dir max|min,数值属性
    const rows = Object.keys(kb || {}).map(s => [s, Number(kb[s] && kb[s][attr])]).filter(r => isFinite(r[1]));
    if (!rows.length) return { status: 'doubt', text: '存疑：' + attr + '没有数值记录，比不了。' };
    rows.sort((a, b) => dir === 'min' ? a[1] - b[1] : b[1] - a[1]);
    const top = rows.filter(r => r[1] === rows[0][1]);
    return { status: top.length > 1 ? 'multi' : 'ok', subjects: top.map(r => r[0]),
      text: attr + (dir === 'min' ? '最小' : '最大') + '的是' + top.map(r => r[0] + '（' + r[1] + '）').join('、') + '。' };
  }
  function rangeLookup(kb, attr, op, num) {
    const hits = Object.keys(kb || {}).filter(s => { const v = Number(kb[s] && kb[s][attr]); return isFinite(v) && (op === '>' ? v > num : op === '<' ? v < num : op === '>=' ? v >= num : v <= num); });
    const desc = attr + op + num;
    if (!hits.length) return { status: 'doubt', subjects: [], text: '存疑：没有' + desc + '的主体。' };
    return { status: 'ok', subjects: hits, text: desc + '的有' + hits.map(s => s + '（' + kb[s][attr] + '）').join('、') + '。' };
  }

  // ================= 文字分类:字1/2-gram朴素贝叶斯,自研无模型 =================
  function grams(text) {
    const s = String(text || '').replace(/[\s，。！？、；：,.!?;:'"“”‘’（）()]/g, '');
    const out = [];
    for (let i = 0; i < s.length; i++) { out.push(s[i]); if (i + 1 < s.length) out.push(s.slice(i, i + 2)); }
    return out;
  }
  function emptyClassifier() { return { labels: {}, total: 0 }; }
  function trainClassifier(model, samples) {
    model = model || emptyClassifier(); let n = 0;
    (samples || []).forEach(sm => {
      const label = String(sm.label || '').trim(), text = String(sm.text || '').trim();
      if (!label || !text || BAD(label)) return;
      if (!model.labels[label]) model.labels[label] = { docs: 0, grams: {}, gramTotal: 0 };
      const L = model.labels[label]; L.docs++; model.total++;
      grams(text).forEach(g => { L.grams[g] = (L.grams[g] || 0) + 1; L.gramTotal++; });
      n++;
    });
    return n;
  }
  function classify(model, text) {
    const labels = Object.keys((model && model.labels) || {});
    if (!labels.length || !model.total) return { status: 'doubt', text: '存疑：还没教过分类，先教分类再分。' };
    const gs = grams(text);
    if (!gs.length) return { status: 'doubt', text: '存疑：文本太空，分不了。' };
    const vocab = new Set(); labels.forEach(l => Object.keys(model.labels[l].grams).forEach(g => vocab.add(g)));
    const V = Math.max(vocab.size, 1);
    const scores = labels.map(label => {
      const L = model.labels[label];
      let sc = Math.log((L.docs + 1) / (model.total + labels.length));
      let seen = 0;
      gs.forEach(g => { if (L.grams[g]) seen++; sc += Math.log(((L.grams[g] || 0) + 1) / (L.gramTotal + V)); });
      return { label, score: sc, seen };
    }).sort((a, b) => b.score - a.score);
    const top = scores[0], second = scores[1];
    const margin = second ? top.score - second.score : 9;
    const conf = Math.round(100 / (1 + Math.exp(-margin)));
    if (!top.seen || top.seen / gs.length < 0.2 || margin < 0.35) return { status: 'doubt', label: top.label, confidence: conf, scores,
      text: '存疑：像' + top.label + '但把握只有约' + conf + '%，证据不够不硬分。多喂几条这类样本再分。' };
    return { status: 'ok', label: top.label, confidence: conf, scores,
      text: '分到「' + top.label + '」，把握约' + conf + '%（本地分类器，字特征比对，不是大模型）。' };
  }
  function parseClassSamples(text) {
    // 水果：苹果很好吃；水果：香蕉是黄的；动物：小猫很可爱
    const out = [];
    String(text || '').split(/[;；\n]/).forEach(seg => {
      const m = seg.trim().match(/^([^：:=]{1,12})[：:=]\s*(.+)$/);
      if (m) out.push({ label: m[1].trim(), text: m[2].trim() });
    });
    return out;
  }

  // ================= 问答训练与验收 =================
  function parseQA(text) {
    const qa = {};
    String(text || '').split(/[;；\n]/).forEach(line => {
      const m = line.trim().match(/^(.+?)\s*=>\s*(.+)$/);
      if (m && !BAD(m[1].trim())) qa[m[1].trim()] = m[2].trim();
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
  // 统一作答:候选/正式视图 {qa,kb,classifier};顺序 问答精确→属性反查式→分类→存疑
  function answerView(view, q) {
    const t = String(q || '').trim();
    const qa = answerQA(view.qa || {}, t);
    if (qa.status === 'ok' || (view.qa && Object.prototype.hasOwnProperty.call(view.qa, t))) return qa;
    let m = t.match(/^谁的(.{1,8}?)是(.{1,12}?)[？?]?$/);
    if (m && view.kb && Object.keys(view.kb).length) { const r = reverseLookup(view.kb, m[1], m[2]); return { status: r.status === 'ok' ? 'ok' : 'doubt', answer: r.subjects && r.subjects[0], text: r.text }; }
    if (view.classifier && view.classifier.total) {
      const c = classify(view.classifier, t);
      if (c.status === 'ok') return { status: 'ok', answer: c.label, text: c.text };
    }
    return { status: 'doubt', text: '存疑：没学过/证据不够，不硬答。' };
  }
  function acceptCandidate(candidate, probes) {
    // candidate 可为 qa 对象(旧接口) 或视图 {qa,kb,classifier};probes {问题:期望},'?'应存疑
    const view = candidate && (candidate.qa || candidate.kb || candidate.classifier) ? candidate : { qa: candidate || {} };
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
      const r = answerView(view, q);
      const ok = expect === '?' ? r.status === 'doubt' : (r.status === 'ok' && String(r.answer) === String(expect));
      if (ok) passed++;
      return { q, expect, got: r.answer || null, ok };
    });
    const ok = !reasons.length && passed === entries.length && entries.length > 0;
    return { ok, passed, total: entries.length, reasons, results };
  }

  // ================= 炼丹炉:喂→候选→试→验收→晋升→复查/回退 =================
  function parseFeed(text) {
    // 一行一条,自动分流: 问题=>答案(QA) | 类别：样本(分类,需带"类:"前缀或在教分类里) | 主体 属性=值(属性)
    const cand = { qa: {}, factsText: [], samples: [], raw: 0, rejected: [] };
    String(text || '').split(/\n|；|;/).map(s => s.trim()).filter(Boolean).forEach(line => {
      cand.raw++;
      if (line.length > 500) { cand.rejected.push('太长:' + line.slice(0, 20)); return; }
      let m;
      if ((m = line.match(/^类[:：]\s*([^：:=]{1,12})[：:=]\s*(.+)$/))) { cand.samples.push({ label: m[1].trim(), text: m[2].trim() }); return; }
      if (/=>/.test(line)) { Object.assign(cand.qa, parseQA(line)); return; }
      if (/=/.test(line) && /^\S+\s+\S+=/.test(line)) { cand.factsText.push(line); return; }
      if ((m = line.match(/^([^\s=，,的]{1,12})的(.+是.+)$/))) { cand.factsText.push(line); return; }
      cand.rejected.push('没看懂:' + line.slice(0, 30));
    });
    return cand;
  }
  function candidateView(cand) {
    const kb = {}; (cand.factsText || []).forEach(t => teachFacts(kb, t));
    const classifier = emptyClassifier(); trainClassifier(classifier, cand.samples || []);
    return { qa: cand.qa || {}, kb, classifier };
  }
  function conflictsWith(storage, cand) {
    const qa = load(storage, QA_KEY, {}), kb = load(storage, KB_KEY, {});
    const out = [];
    Object.entries(cand.qa || {}).forEach(([q, a]) => { if (qa[q] !== undefined && qa[q] !== a) out.push('问答冲突「' + q + '」正式=' + qa[q] + ' 候选=' + a); });
    const view = candidateView(cand);
    Object.entries(view.kb).forEach(([s, attrs]) => Object.entries(attrs).forEach(([at, v]) => {
      if (kb[s] && kb[s][at] !== undefined && String(kb[s][at]) !== String(v)) out.push('属性冲突 ' + s + '.' + at + ' 正式=' + kb[s][at] + ' 候选=' + v);
    }));
    return out;
  }
  function promote(storage, cand) {
    // 晋升前快照正式三件套,留一版回退;写历史账
    const snap = { qa: load(storage, QA_KEY, {}), kb: load(storage, KB_KEY, {}), classifier: load(storage, CLS_KEY, emptyClassifier()), at: Date.now() };
    save(storage, SNAP_KEY, snap); save(storage, QA_BAK, snap.qa);
    const qa = Object.assign({}, snap.qa, cand.qa || {});
    const kb = JSON.parse(JSON.stringify(snap.kb));
    let facts = 0; (cand.factsText || []).forEach(t => { facts += teachFacts(kb, t); });
    const classifier = JSON.parse(JSON.stringify(snap.classifier));
    const samples = trainClassifier(classifier, cand.samples || []);
    save(storage, QA_KEY, qa); save(storage, KB_KEY, kb); save(storage, CLS_KEY, classifier);
    const hist = load(storage, HIST_KEY, []);
    hist.push({ at: Date.now(), qa: Object.keys(cand.qa || {}).length, facts, samples, id: cand.id || hash(JSON.stringify(cand)) });
    save(storage, HIST_KEY, hist.slice(-50));
    save(storage, FURNACE_KEY, null); save(storage, CAND_KEY, null);
    return { qa: Object.keys(cand.qa || {}).length, facts, samples };
  }
  function rollback(storage) {
    const snap = load(storage, SNAP_KEY, null);
    if (snap) {
      save(storage, QA_KEY, snap.qa || {}); save(storage, KB_KEY, snap.kb || {}); save(storage, CLS_KEY, snap.classifier || emptyClassifier());
      return true;
    }
    const bak = load(storage, QA_BAK, null);
    if (bak) { save(storage, QA_KEY, bak); return true; }
    return false;
  }
  function formalView(storage) {
    return { qa: load(storage, QA_KEY, {}), kb: load(storage, KB_KEY, {}), classifier: load(storage, CLS_KEY, emptyClassifier()) };
  }
  function furnaceStatus(storage) {
    const cand = load(storage, FURNACE_KEY, null);
    const v = formalView(storage);
    const hist = load(storage, HIST_KEY, []);
    return {
      candidate: cand ? { qa: Object.keys(cand.qa || {}).length, facts: (cand.factsText || []).length, samples: (cand.samples || []).length } : null,
      formal: { qa: Object.keys(v.qa).length, subjects: Object.keys(v.kb).length, classes: Object.keys(v.classifier.labels || {}).length, samples: v.classifier.total || 0 },
      promotions: hist.length
    };
  }

  // ================= 证明:多项式不等式/等式,多条件,平方/隐式乘法,独立找反例 =================
  function polyExpand(expr) {
    let s = String(expr).replace(/\s+/g, '').replace(/≤/g, '<=').replace(/²/g, '^2');
    s = s.replace(/([a-zA-Z])\^(\d+)/g, (m, v, n) => '(' + Array(Number(n)).fill(v).join('*') + ')');
    s = s.replace(/(\d)([a-zA-Z(])/g, '$1*$2').replace(/([a-zA-Z)])(\()/g, '$1*$2').replace(/(\))([a-zA-Z\d])/g, '$1*$2');
    let pos = 0;
    function addInto(dst, src, k) { for (const key in src) { dst[key] = (dst[key] || 0) + src[key] * k; if (!dst[key]) delete dst[key]; } }
    function mul(a, b) {
      const out = {};
      for (const ka in a) for (const kb in b) {
        const key = (ka ? ka.split('*') : []).concat(kb ? kb.split('*') : []).sort().join('*');
        out[key] = (out[key] || 0) + a[ka] * b[kb];
      }
      for (const k in out) if (!out[k]) delete out[k];
      return out;
    }
    function parseExpr() { let out = parseTerm(); while (s[pos] === '+' || s[pos] === '-') { const op = s[pos++]; addInto(out, parseTerm(), op === '-' ? -1 : 1); } return out; }
    function parseTerm() { let out = parseFactor(); while (s[pos] === '*') { pos++; out = mul(out, parseFactor()); } return out; }
    function parseFactor() {
      if (s[pos] === '(') { pos++; const v = parseExpr(); if (s[pos] === ')') pos++; return v; }
      if (s[pos] === '-') { pos++; const v = parseFactor(); const o = {}; addInto(o, v, -1); return o; }
      if (s[pos] === '+') { pos++; return parseFactor(); }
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
      let term = { '': poly[key] };
      (key ? key.split('*') : []).forEach(v => { term = mul(term, v === varName ? repl : { [v]: 1 }); });
      addInto(out, term, 1);
    }
    return out;
  }
  function polyEval(poly, env) {
    let sum = 0;
    for (const key in poly) { let v = poly[key]; (key ? key.split('*') : []).forEach(x => { v *= env[x] || 0; }); sum += v; }
    return sum;
  }
  function prove(text) {
    const t0 = Date.now();
    const raw = String(text || '').replace(/^证明[:：]?\s*/, '').replace(/^任意自然数\s*[a-zA-Z\s,，]*都有\s*/, '').trim();
    let hyps = [], goal = raw;
    if (raw.includes('|-') || raw.includes('⊢')) {
      const parts = raw.split(/\||⊢/); // a<=b, c<=d |- goal  (|- 里的 | 先切)
      hyps = parts[0].replace(/-$/, '').split(/[,，]/).map(x => x.trim()).filter(Boolean);
      goal = parts.slice(1).join(' ').replace(/^-/, '').trim();
    } else {
      const m = raw.match(/^(.+?)(?:时|则)\s*(.+)$/);
      if (m && /<=|≤|<|=/.test(m[1])) { hyps = m[1].split(/[,，]/).map(x => x.trim()).filter(Boolean); goal = m[2].trim(); }
    }
    const gm = goal.match(/^(.+?)\s*(<=|≤|>=|≥|<|>|=)\s*(.+)$/);
    if (!gm) return { status: 'doubt', text: '存疑：只会验证自然数不等式/等式（如 a<=b 时 a*2<=b*2），这题证不了，不硬凑。' };
    let lhs, rhs;
    try { lhs = polyExpand(gm[1]); rhs = polyExpand(gm[3]); } catch (e) {
      return { status: 'doubt', text: '存疑：式子没看懂，证不了，不硬凑。' };
    }
    const op = gm[2];
    // 统一成 diff = 右-左 需 >=0 (等式需=0,严格<需>=1)
    let diff = {}, need = 0;
    const flip = (op === '>=' || op === '≥' || op === '>');
    const A = flip ? lhs : rhs, B = flip ? rhs : lhs;
    for (const k in A) diff[k] = (diff[k] || 0) + A[k];
    for (const k in B) { diff[k] = (diff[k] || 0) - B[k]; if (!diff[k]) delete diff[k]; }
    if (op === '<' || op === '>') need = 1;
    const steps = ['展开两边，作差'];
    let work = diff, hypOk = true;
    const hypList = [];
    hyps.forEach((hyp, idx) => {
      const hm = hyp.match(/^([a-zA-Z])\s*(<=|≤|<)\s*([a-zA-Z])$/);
      if (!hm) { hypOk = false; return; }
      hypList.push(hm);
      const fresh = 'd' + (idx + 1);
      // b = a + d (严格 a<b 时 b=a+1+d)
      const repl = { [hm[1]]: 1, [fresh]: 1 }; if (hm[2] === '<') repl[''] = 1;
      work = polySubst(work, hm[3], repl);
      steps.push('用条件 ' + hyp + '：令 ' + hm[3] + '=' + hm[1] + (hm[2] === '<' ? '+1' : '') + '+' + fresh + ' 代入');
    });
    if (!hypOk) return { status: 'doubt', text: '存疑：条件只支持 a<=b / a<b 这种（可多个逗号分开），证不了，不硬凑。' };
    const coeffs = Object.entries(work);
    const proven = op === '='
      ? coeffs.length === 0
      : coeffs.every(([, c]) => c >= 0) && (work[''] || 0) >= need;
    // 独立数值找反例(生成与验证分离)
    const vars = new Set();
    [lhs, rhs].forEach(p => Object.keys(p).forEach(k => (k ? k.split('*') : []).forEach(v => vars.add(v))));
    const vlist = Array.from(vars);
    let counter = null; const env = {};
    (function search(i) {
      if (counter) return;
      if (i === vlist.length) {
        for (const hm of hypList) { if (hm[2] === '<' ? !(env[hm[1]] < env[hm[3]]) : env[hm[1]] > env[hm[3]]) return; }
        const L = polyEval(lhs, env), R = polyEval(rhs, env);
        const bad = op === '=' ? L !== R : op === '<=' || op === '≤' ? L > R : op === '<' ? !(L < R) : op === '>=' || op === '≥' ? L < R : !(L > R);
        if (bad) counter = Object.assign({}, env);
        return;
      }
      for (let v = 0; v <= 4 && !counter; v++) { env[vlist[i]] = v; search(i + 1); }
    })(0);
    const ms = Date.now() - t0;
    if (proven && !counter) {
      steps.push(op === '=' ? '作差为0，两边恒等' : '作差式每项系数都非负，自然数下恒成立');
      steps.push('独立自查：小数值代入无反例');
      return { status: 'proven', steps, ms,
        text: '已证明 ' + gm[1].trim() + ' ' + op + ' ' + gm[3].trim() + '。\n推导：' + steps.map((s, i) => (i + 1) + '. ' + s).join('；') + '。\n验证：独立检查通过（' + ms + 'ms），不是自证。' };
    }
    if (counter) {
      const envText = Object.entries(counter).map(([k, v]) => k + '=' + v).join('、');
      return { status: 'false', steps, ms, text: '不成立，存疑不硬凑：取 ' + envText + ' 时不满足，是反例。' };
    }
    return { status: 'doubt', steps, ms, text: '存疑：没找到合法推导路径，证不了，不硬凑证明。' };
  }

  // ================= 造景场景卡:多镜头/运镜/一致性/负面清单/审美独立 =================
  const CN_NUM = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
  function sceneCard(text) {
    const desc = String(text || '').replace(/^(造景|场景卡|造一个场景|生成场景)[:：]?\s*/, '').trim();
    const time = (desc.match(/清晨|早上|上午|中午|下午|黄昏|傍晚|夜晚|晚上|深夜|雪天|雨天|晴天/) || [''])[0];
    const mood = (desc.match(/温馨|热闹|安静|欢快|梦幻|清新|治愈/) || [''])[0];
    const place = (desc.match(/(?:在|的)([^，。,]{1,8}?)(?:里|中|边|上)/) || [])[1] || '';
    const subjects = [];
    const re = /([一二两三四五六七八九十\d]+)\s*(只|个|艘|朵|棵|辆|人|位|条|座|片)?\s*([一-鿿]{1,6})/g;
    let m;
    while ((m = re.exec(desc))) {
      const n = CN_NUM[m[1]] || Number(m[1]);
      const name = m[3].replace(/(排队|在|里|中|上|边).*$/, '');
      if (n && name && !/秒|镜头/.test(name)) subjects.push({ count: n, name });
    }
    const durM = desc.match(/(\d+)\s*秒/);
    const shotM = desc.match(/([一二两三四五\d]+)\s*个?镜头/);
    const shots = shotM ? (CN_NUM[shotM[1]] || Number(shotM[1])) : 1;
    const totalSec = durM ? Number(durM[1]) : shots * 8;
    const per = Math.max(1, Math.round(totalSec / shots));
    const cam = (desc.match(/特写|全景|跟拍|推镜头|拉镜头|摇镜头|俯拍|仰拍/g) || ['全景交代→主体动作→收尾停留']);
    const timeline = [];
    for (let i = 0; i < shots; i++) timeline.push('镜头' + (i + 1) + ' ' + (i * per) + '-' + ((i + 1) * per) + 's ' + (cam[i] || cam[cam.length - 1]));
    const card = {
      description: desc, time: time || '未写(生成前补)', place: place || '未写(生成前补)', mood: mood || '未写',
      subjects, shots, totalSeconds: totalSec, timeline,
      consistency: subjects.map(s => s.count + '个' + s.name + '外观/数量全程锁定，不增不减不换装'),
      negative: ['无水印', '无多余主体', '主体不裁切', '数量不粘连数得清', '不混年龄阶段形象'],
      aestheticCheck: ['主体数量与描述一致', '主体完整不裁切', '光线与时间一致', '构图干净有层次', '色彩统一不脏', '逐秒缩略帧先审再导出']
    };
    const subjText = subjects.length ? subjects.map(s => s.count + '个' + s.name).join('、') : '主体数量未写清，生成前先补';
    return { status: 'ok', card,
      text: '场景卡：' + desc + '\n时间：' + card.time + '；地点：' + card.place + '；氛围：' + card.mood + '；主体：' + subjText + '。\n' +
        '时间线：共' + totalSec + '秒/' + shots + '镜头：' + timeline.join('；') + '。\n' +
        '一致性锁定：' + (card.consistency.join('；') || '先补主体') + '。负面清单：' + card.negative.join('、') + '。\n' +
        '顺序：描述写对（时间+地点+主体+数量）→定妆首帧锁数量→生成→逐秒缩略帧先审→审美独立自查（' + card.aestheticCheck.join('、') + '）→导出。生成者不自证。' };
  }

  // ================= 编程实写:分类→分步→把握度→自测例,标来源 =================
  const CODE_LIB = [
    { re: /偶数.*奇数|奇数.*偶数/, kind: '条件分支', py: 'def solve(n):\n    if n % 2 == 0:\n        return n // 2\n    return 3 * n + 1', steps: [['判类型', '条件分支', 100], ['偶数分支', 'n % 2 == 0 返回 n // 2', 100], ['奇数分支', 'return 3 * n + 1', 100]], test: 'solve(4)=2，solve(5)=16' },
    { re: /(小于零|负数).*(翻倍|两倍|乘以?2)/, kind: '条件分支', py: 'def solve(x):\n    if x < 0:\n        return x * 2\n    return x * x', steps: [['判类型', '条件分支', 100], ['负数分支', 'x < 0 时 return x * 2', 100], ['其余分支', 'return x * x', 100]], test: 'solve(-3)=-6，solve(3)=9' },
    { re: /闰年/, kind: '条件分支', py: 'def solve(y):\n    return y % 400 == 0 or (y % 4 == 0 and y % 100 != 0)', steps: [['判类型', '条件分支', 100], ['400整除', 'y % 400 == 0', 100], ['4整除且非100', 'y % 4 == 0 and y % 100 != 0', 100]], test: 'solve(2000)=True，solve(1900)=False，solve(2024)=True' },
    { re: /质数|素数/, kind: '循环试除', py: 'def solve(n):\n    if n < 2:\n        return False\n    i = 2\n    while i * i <= n:\n        if n % i == 0:\n            return False\n        i += 1\n    return True', steps: [['判类型', '循环试除', 100], ['小于2排除', 'n < 2 返回 False', 100], ['试除到平方根', 'i*i<=n 逐个试', 100]], test: 'solve(7)=True，solve(9)=False，solve(1)=False' },
    { re: /阶乘/, kind: '循环累乘', py: 'def solve(n):\n    r = 1\n    for i in range(2, n + 1):\n        r *= i\n    return r', steps: [['判类型', '循环累乘', 100], ['初始化', 'r = 1', 100], ['累乘', 'for i in 2..n: r *= i', 100]], test: 'solve(5)=120，solve(0)=1' },
    { re: /斐波那契|fib/i, kind: '迭代递推', py: 'def solve(n):\n    a, b = 0, 1\n    for _ in range(n):\n        a, b = b, a + b\n    return a', steps: [['判类型', '迭代递推', 100], ['初值', 'a,b = 0,1', 100], ['递推n次', 'a,b = b,a+b', 100]], test: 'solve(0)=0，solve(6)=8，solve(10)=55' },
    { re: /最大公约数|gcd/i, kind: '辗转相除', py: 'def solve(a, b):\n    while b:\n        a, b = b, a % b\n    return a', steps: [['判类型', '辗转相除', 100], ['循环取余', 'a,b = b,a%b', 100], ['余0停', 'return a', 100]], test: 'solve(12,18)=6，solve(7,5)=1' },
    { re: /fizzbuzz/i, kind: '循环分支', py: 'def solve(n):\n    out = []\n    for i in range(1, n + 1):\n        if i % 15 == 0:\n            out.append("FizzBuzz")\n        elif i % 3 == 0:\n            out.append("Fizz")\n        elif i % 5 == 0:\n            out.append("Buzz")\n        else:\n            out.append(str(i))\n    return out', steps: [['判类型', '循环分支', 100], ['先判15', 'i%15==0', 100], ['再判3/5', 'Fizz/Buzz', 100]], test: 'solve(5)=[1,2,Fizz,4,Buzz]' },
    { re: /(求和|总和|累加)/, kind: '循环累加', py: 'def solve(nums):\n    total = 0\n    for n in nums:\n        total += n\n    return total', steps: [['判类型', '循环累加', 100], ['初始化', 'total = 0', 100], ['循环累加', 'for n in nums: total += n', 100], ['返回', 'return total', 100]], test: 'solve([1,2,3])=6，solve([])=0' },
    { re: /(乘积|连乘)/, kind: '循环累乘', py: 'def solve(nums):\n    r = 1\n    for n in nums:\n        r *= n\n    return r', steps: [['判类型', '循环累乘', 100], ['初始化', 'r = 1', 100], ['累乘', 'r *= n', 100]], test: 'solve([2,3,4])=24' },
    { re: /(平均|均值)/, kind: '累加除法', py: 'def solve(nums):\n    if not nums:\n        return 0\n    return sum(nums) / len(nums)', steps: [['判类型', '累加除法', 100], ['空表防除零', 'not nums 返回0', 100], ['和除个数', 'sum/len', 100]], test: 'solve([2,4,6])=4.0，solve([])=0' },
    { re: /最小值|最小/, kind: '遍历比较', py: 'def solve(nums):\n    best = nums[0]\n    for n in nums:\n        if n < best:\n            best = n\n    return best', steps: [['判类型', '遍历比较', 95], ['先取第一个', 'best = nums[0]', 95], ['遍历比较', 'n < best 时更新', 100]], test: 'solve([3,1,2])=1' },
    { re: /最大值|最大/, kind: '遍历比较', py: 'def solve(nums):\n    best = nums[0]\n    for n in nums:\n        if n > best:\n            best = n\n    return best', steps: [['判类型', '遍历比较', 95], ['先取第一个', 'best = nums[0]', 95], ['遍历比较', 'n > best 时更新', 100]], test: 'solve([3,1,2])=3' },
    { re: /(数.*偶数|偶数.*个数|统计偶数)/, kind: '循环计数', py: 'def solve(nums):\n    c = 0\n    for n in nums:\n        if n % 2 == 0:\n            c += 1\n    return c', steps: [['判类型', '循环计数', 100], ['逐个判偶', 'n % 2 == 0', 100], ['计数', 'c += 1', 100]], test: 'solve([1,2,3,4])=2' },
    { re: /(反转|倒序).*(字符串|文字)|字符串.*反转/, kind: '切片反转', py: 'def solve(s):\n    return s[::-1]', steps: [['判类型', '切片反转', 100], ['步长-1', 's[::-1]', 100]], test: "solve('abc')='cba'" },
    { re: /(反转|倒序)/, kind: '切片反转', py: 'def solve(nums):\n    return nums[::-1]', steps: [['判类型', '切片反转', 100], ['步长-1', 'nums[::-1]', 100]], test: 'solve([1,2,3])=[3,2,1]' },
    { re: /去重/, kind: '集合保序', py: 'def solve(nums):\n    seen = set()\n    out = []\n    for n in nums:\n        if n not in seen:\n            seen.add(n)\n            out.append(n)\n    return out', steps: [['判类型', '集合保序', 100], ['见过跳过', 'n not in seen', 100], ['保序输出', 'append', 100]], test: 'solve([1,2,2,3,1])=[1,2,3]' },
    { re: /排序|从小到大/, kind: '内置排序', py: 'def solve(nums):\n    return sorted(nums)', steps: [['判类型', '排序', 100], ['升序', 'sorted(nums)', 100]], test: 'solve([3,1,2])=[1,2,3]' },
    { re: /绝对值/, kind: '条件分支', py: 'def solve(x):\n    return x if x >= 0 else -x', steps: [['判类型', '条件分支', 100], ['负数取反', 'x>=0 ? x : -x', 100]], test: 'solve(-5)=5，solve(5)=5' },
    { re: /(成绩|分数).*(等级|及格)|等级/, kind: '多段分支', py: 'def solve(s):\n    if s >= 90:\n        return "优秀"\n    if s >= 60:\n        return "及格"\n    return "不及格"', steps: [['判类型', '多段分支', 95], ['90以上优秀', 's>=90', 95], ['60以上及格', 's>=60', 100]], test: 'solve(95)=优秀，solve(70)=及格，solve(40)=不及格' }
  ];
  function codeWrite(text) {
    const req = String(text || '').replace(/^(写函数|写代码|编程)[:：]?\s*/, '').trim();
    const hit = CODE_LIB.find(c => c.re.test(req));
    if (!hit) return { status: 'doubt', text: '存疑：这类需求我还没把握实写，先说清输入输出和规则，我再分步写，不装100%。来源：本地核心。' };
    return { status: 'ok', kind: hit.kind, code: hit.py, test: hit.test,
      text: '先判类型：' + hit.kind + '，只调用这一项能力。\n分步实写：' +
        hit.steps.map((s, i) => '\n' + (i + 1) + '. ' + s[0] + '：' + s[1] + '（把握' + s[2] + '%）').join('') +
        '\n代码：\n' + hit.py + '\n自测：' + hit.test + '。\n来源：本地核心实写，可叫停重写。' };
  }

  // ================= 聊天入口:只接明确触发,不抢普通聊天 =================
  function handle(text, storage) {
    const t = String(text || '').trim();
    let m;
    // --- 炼丹炉 ---
    if ((m = t.match(/^(?:喂炉|炼丹|喂资料)[:：]\s*([\s\S]+)$/))) {
      const cand = parseFeed(m[1]);
      const view = candidateView(cand);
      const nQa = Object.keys(cand.qa).length, nFacts = Object.values(view.kb).reduce((a, o) => a + Object.keys(o).length, 0);
      if (!nQa && !nFacts && !cand.samples.length) return { text: '没喂进去。格式一行一条：问题=>答案；类:水果：苹果很好吃；小明 颜色=红色 年龄=9。', topic: '炼丹炉' };
      cand.id = hash(m[1]); cand.at = Date.now();
      save(storage, FURNACE_KEY, cand);
      const conf = conflictsWith(storage, cand);
      return { text: '已进炉出候选：问答' + nQa + '条、属性' + nFacts + '条、分类样本' + cand.samples.length + '条' +
        (cand.rejected.length ? '，拒收' + cand.rejected.length + '条（' + cand.rejected.join('；') + '）' : '') +
        (conf.length ? '。冲突提醒：' + conf.join('；') + '（验收过才覆盖正式）' : '') +
        '。未验收不进正式记忆。先小样试炉：试炉：问题；再验收：验收：新问题=>期望；…；应存疑题=>?', topic: '炼丹炉' };
    }
    if ((m = t.match(/^试炉[:：]\s*(.+)$/s))) {
      const cand = load(storage, FURNACE_KEY, null);
      if (!cand) return { text: '炉里没候选。先喂炉：问题=>答案', topic: '炼丹炉' };
      const r = answerView(candidateView(cand), m[1].trim());
      return { text: '小样体验（候选未晋升）：' + r.text, topic: '炼丹炉' };
    }
    if (/^(炼丹炉状态|炉子状态)$/.test(t)) {
      const s = furnaceStatus(storage);
      return { text: '炼丹炉：候选' + (s.candidate ? '问答' + s.candidate.qa + '/属性行' + s.candidate.facts + '/样本' + s.candidate.samples : '无') +
        '；正式问答' + s.formal.qa + '条、主体' + s.formal.subjects + '个、分类' + s.formal.classes + '类/' + s.formal.samples + '样本；已晋升' + s.promotions + '次。', topic: '炼丹炉' };
    }
    if (/^(丢弃候选|倒炉)$/.test(t)) { save(storage, FURNACE_KEY, null); save(storage, CAND_KEY, null); return { text: '候选已丢弃，正式记忆不动。', topic: '炼丹炉' }; }
    if ((m = t.match(/^复查[:：]\s*([\s\S]+)$/))) {
      const probes = parseQA(m[1]);
      const r = acceptCandidate(formalView(storage), probes);
      return { text: '续课复查正式版：' + r.passed + '/' + r.total + '过' + (r.ok ? '，旧本事还在。' : '，有退步（' + r.results.filter(x => !x.ok).map(x => x.q).join('、') + '），建议重训或回退训练。'), topic: '炼丹炉' };
    }
    // --- 分类 ---
    if ((m = t.match(/^教分类[:：]\s*([\s\S]+)$/))) {
      const samples = parseClassSamples(m[1]);
      if (!samples.length) return { text: '格式：教分类：水果：苹果很好吃；水果：香蕉是黄的；动物：小猫很可爱。教分类只出候选，验收过才启用。', topic: '文字分类' };
      const cand = load(storage, FURNACE_KEY, null) || { qa: {}, factsText: [], samples: [] };
      cand.samples = (cand.samples || []).concat(samples); cand.id = hash(JSON.stringify(cand.samples));
      save(storage, FURNACE_KEY, cand);
      return { text: '分类样本' + samples.length + '条已进炉候选（炉里共' + cand.samples.length + '条），未验收不启用。验收例：验收：苹果真甜=>水果；小狗跑得快=>动物；香蕉黄黄的=>水果；没教过的东西=>?', topic: '文字分类' };
    }
    if ((m = t.match(/^分类[:：]\s*(.+)$/s))) {
      return { text: classify(load(storage, CLS_KEY, emptyClassifier()), m[1].trim()).text, topic: '文字分类' };
    }
    // --- 属性 ---
    if ((m = t.match(/^教属性[:：]\s*([\s\S]+)$/))) {
      const kb = load(storage, KB_KEY, {});
      const n = teachFacts(kb, m[1]);
      save(storage, KB_KEY, kb);
      return { text: n ? '教好了' + n + '条属性。可以问：谁的颜色是红色、颜色是红色的人年龄是多少、谁年龄最大。' : '没看懂格式。例：教属性：小明 颜色=红色 年龄=9；小红 颜色=蓝色 年龄=8', topic: '属性反查' };
    }
    if ((m = t.match(/^忘属性[:：]\s*(\S+)\s+(\S+)$/))) {
      const kb = load(storage, KB_KEY, {});
      if (kb[m[1]]) { delete kb[m[1]][m[2]]; save(storage, KB_KEY, kb); return { text: '已忘掉' + m[1] + '的' + m[2] + '。', topic: '属性反查' }; }
      return { text: '存疑：没有' + m[1] + '的记录。', topic: '属性反查' };
    }
    if ((m = t.match(/^谁的(.{1,8}?)是(.{1,12}?)(?:并且|而且|、|,|，)(.{1,8}?)是(.{1,12}?)[？?]?$/))) {
      return { text: reverseMulti(load(storage, KB_KEY, {}), [[m[1], m[2]], [m[3], m[4]]]).text, topic: '属性反查' };
    }
    if ((m = t.match(/^(.{1,8}?)是(.{1,12}?)的(?:人|主体)?[，,]?\s*(?:他的?)?(.{1,16}?)(?:是多少|是什么|呢)?[？?]?$/)) && storage) {
      const kb = load(storage, KB_KEY, {});
      if (Object.keys(kb).length) return { text: chainLookup(kb, m[1], m[2], m[3]).text, topic: '属性反查' };
    }
    if ((m = t.match(/^谁的(.{1,8}?)是(.{1,12}?)[？?]?$/))) {
      return { text: reverseLookup(load(storage, KB_KEY, {}), m[1], m[2]).text, topic: '属性反查' };
    }
    if ((m = t.match(/^谁的?(.{1,8}?)(最大|最小|最高|最低)[？?]?$/))) {
      const kb = load(storage, KB_KEY, {});
      if (Object.keys(kb).length) return { text: compareAttr(kb, m[1], (m[2] === '最小' || m[2] === '最低') ? 'min' : 'max').text, topic: '属性反查' };
    }
    if ((m = t.match(/^谁的(.{1,8}?)(大于|小于|>=|<=|>|<)\s*(\d+(?:\.\d+)?)[？?]?$/))) {
      const op = { '大于': '>', '小于': '<' }[m[2]] || m[2];
      return { text: rangeLookup(load(storage, KB_KEY, {}), m[1], op, Number(m[3])).text, topic: '属性反查' };
    }
    if ((m = t.match(/^(.+?)(?:是多少|是什么)[？?]?$/)) && storage) {
      const kb = load(storage, KB_KEY, {});
      const parts = m[1].split('的');
      // 主体取已教过的前缀(支持 阿强的朋友的城市 多跳),其余为属性路径
      for (let i = parts.length - 1; i >= 1; i--) {
        const subj = parts.slice(0, i).join('的');
        if (kb[subj]) return { text: subjectAttr(kb, subj, parts.slice(i).join('的')).text, topic: '属性反查' };
      }
    }
    if ((m = t.match(/^(\S{1,12})有哪些属性[？?]?$/)) && storage) {
      const kb = load(storage, KB_KEY, {});
      if (kb[m[1]]) return { text: m[1] + '的属性：' + Object.entries(kb[m[1]]).map(([k, v]) => k + '=' + v).join('、') + '。', topic: '属性反查' };
    }
    // --- 训练/验收(兼容旧入口,统一走炉) ---
    if ((m = t.match(/^训练[:：]\s*([\s\S]+)$/))) {
      const qa = parseQA(m[1]);
      if (!Object.keys(qa).length) return { text: '格式：训练：问题=>答案；问题2=>答案2。训练只出候选，验收过才保存。', topic: '训练候选' };
      save(storage, CAND_KEY, qa);
      const cand = load(storage, FURNACE_KEY, null) || { qa: {}, factsText: [], samples: [] };
      cand.qa = Object.assign({}, cand.qa, qa); cand.id = hash(JSON.stringify(cand.qa));
      save(storage, FURNACE_KEY, cand);
      return { text: '候选已备' + Object.keys(qa).length + '条，未验收不保存进正式记忆。发验收题：验收：新问题=>期望答案；…；应存疑题=>?', topic: '训练候选' };
    }
    if ((m = t.match(/^验收[:：]\s*([\s\S]+)$/))) {
      const cand = load(storage, FURNACE_KEY, null);
      const legacy = load(storage, CAND_KEY, null);
      if (!cand && !legacy) return { text: '还没有候选。先发：训练：问题=>答案 或 喂炉：…', topic: '训练候选' };
      const eff = cand || { qa: legacy, factsText: [], samples: [] };
      const probes = parseQA(m[1]);
      const r = acceptCandidate(candidateView(eff), probes);
      if (!r.ok) {
        const bad = r.results.filter(x => !x.ok).map(x => x.q);
        return { text: '验收没过（' + r.passed + '/' + r.total + (r.reasons.length ? '，' + r.reasons.join('、') : '') + (bad.length ? '，错在：' + bad.join('、') : '') + '），候选不启用、正式记忆不动。改好教材重训。', topic: '训练候选' };
      }
      const done = promote(storage, eff);
      return { text: '验收全过（' + r.passed + '/' + r.total + '），已晋升启用：问答' + done.qa + '条、属性' + done.facts + '条、分类样本' + done.samples + '条，旧版留了快照可回退。现在可以直接问学过的问题。', topic: '训练候选' };
    }
    if (/^回退训练$/.test(t)) {
      return rollback(storage) ? { text: '已回退到上一版（问答/属性/分类一起回退）。', topic: '训练候选' } : { text: '没有可回退的旧版。', topic: '训练候选' };
    }
    if (/^证明[:：]/.test(t) || /^证明\s/.test(t)) return { text: prove(t).text, topic: '证明验证' };
    if (/^(造景|场景卡)[:：]/.test(t)) return { text: sceneCard(t).text, topic: '造景场景卡' };
    if (/^(写函数|写代码)[:：]/.test(t)) return { text: codeWrite(t).text, topic: '编程实写' };
    const qa = load(storage, QA_KEY, {});
    if (Object.prototype.hasOwnProperty.call(qa, t)) return { text: answerQA(qa, t).text, topic: '训练候选' };
    return null;
  }

  return { teachFacts, reverseLookup, reverseMulti, chainLookup, subjectAttr, compareAttr, rangeLookup,
    grams, emptyClassifier, trainClassifier, classify, parseClassSamples,
    parseQA, answerQA, answerView, acceptCandidate, parseFeed, candidateView, conflictsWith, promote, rollback, formalView, furnaceStatus,
    prove, sceneCard, codeWrite, handle,
    KB_KEY, CAND_KEY, QA_KEY, QA_BAK, CLS_KEY, FURNACE_KEY, SNAP_KEY, HIST_KEY };
});
