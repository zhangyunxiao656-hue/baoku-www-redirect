(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.XingguangState = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  /* v2.7.0 状态/知识分家 + 四层记忆注入(≤3带来源) + 快照还原 + 语音链路。
     状态=当前进度/设置(可丢可重建): mode/voice/topic/history/perm/queue
     知识=技能/记忆(核心资产,只属ZYX): mem4四层/feed喂养/进化记录/胶囊候选
     两类分开存储管理,快照分段,还原一段不动另一段,互不污染。记忆四臂(词法/激活/图扩散/画像)RRF上线。底层ZYX定,小黑只训练。 */
  const VERSION = '2.7.0';
  const STATE_KEYS = ['xg_mode', 'xg_voice', 'xg_topic', 'xg_history', 'xg_perm', 'xg_queue', 'xg_boost_store', 'xg_canvas', 'xingguang-model-v62'];
  const KNOWLEDGE_KEYS = ['xg_memory', 'xg_mem4', 'xg_feed', 'xg_feed_candidates', 'xg_evolve_log', 'xg_capsule_candidates', 'xg_boost_memory', 'xg_frontier_facts'];
  const MAX_VALUE = 1000000, MAX_TOTAL = 4000000;
  const JSON_KEYS = new Set(['xg_history','xg_perm','xg_queue','xg_boost_store','xg_canvas','xingguang-model-v62','xg_memory','xg_mem4','xg_feed','xg_feed_candidates','xg_evolve_log','xg_capsule_candidates','xg_boost_memory','xg_frontier_facts']);
  const MEM_LAYERS = { identity: '身份', episodic: '经历', semantic: '知识', procedural: '做法' };
  const INJECT_MAX = 3;

  function grams(s) {
    const t = String(s || '').toLowerCase(), set = new Set();
    (t.match(/[a-z0-9]{2,}/g) || []).forEach(w => set.add(w));
    const zh = t.replace(/[^一-鿿]/g, '');
    for (let i = 0; i + 1 < zh.length; i++) set.add(zh.slice(i, i + 2));
    return set;
  }
  // 四层记忆注入 v2.7.0: Nebula四臂(词法/激活/图扩散/画像)+RRF,三分数新近×重要×相关,
  // 访问强化,superseded降权0.3/invalid强降权留历史,限3带层+来源+why,无关不注入
  function redactMemoryText(text) {
    // 写入/注入前脱敏:手机/身份证/邮箱/密钥样式不进索引与注入,原文不留
    return String(text == null ? '' : text)
      .replace(/\b1[3-9]\d{9}\b/g, '[手机号已脱敏]')
      .replace(/\b\d{17}[\dXx]\b/g, '[身份证已脱敏]')
      .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[邮箱已脱敏]')
      .replace(/\b(?:sk|key|token)[-_][A-Za-z0-9_-]{8,}\b/gi, '[密钥已脱敏]');
  }
  function memEntries(mem4) {
    const out = [];
    ['identity', 'semantic'].forEach(layer => {
      Object.entries(mem4[layer] || {}).forEach(([k, v]) => {
        const o = (v && typeof v === 'object') ? v : { value: v };
        out.push({ layer, key: k, value: redactMemoryText(o.value != null ? o.value : (o.text || '')),
          text: k + ' ' + (o.value != null ? o.value : (o.text || '')),
          source: o.source || ('mem4.' + layer + ':' + k),
          importance: o.importance, ts: o.ts, lastAccess: o.lastAccess,
          accessCount: o.accessCount, pinned: o.pinned, superseded: o.superseded, invalidAt: o.invalidAt });
      });
    });
    ['episodic', 'procedural'].forEach(layer => {
      (mem4[layer] || []).forEach((e, i) => {
        const o = (e && typeof e === 'object') ? e : { text: String(e || '') };
        const text = redactMemoryText(o.text || o.value || '');
        out.push({ layer, key: o.key || null, value: text, text,
          source: o.source || ('mem4.' + layer + '#' + i),
          importance: o.importance, ts: o.ts || o.at, lastAccess: o.lastAccess,
          accessCount: o.accessCount, pinned: o.pinned, superseded: o.superseded, invalidAt: o.invalidAt });
      });
    });
    return out;
  }
  function injectMem4(mem4, query, max, now) {
    const cap = Math.min(max || INJECT_MAX, INJECT_MAX);
    if (!mem4 || !query) return [];
    now = now || Date.now();
    const q = grams(query), ents = memEntries(mem4);
    const eg = ents.map(e => grams(e.text));
    const arms = { lexical: {}, activation: {}, graph: {}, profile: {} };
    ents.forEach((e, i) => {
      let hit = 0; q.forEach(w => { if (eg[i].has(w)) hit++; });
      if (e.key && String(query).includes(e.key)) hit += 10;
      if (hit) arms.lexical[i] = hit / Math.max(1, q.size);
      const last = e.lastAccess || e.ts || now;
      const ageD = Math.max(0, (now - last) / 86400000);
      const imp = e.importance != null ? e.importance : (e.layer === 'identity' ? 0.9 : 0.5);
      arms.activation[i] = imp * Math.exp(-ageD / 30) * (1 + Math.log1p(e.accessCount || 0) * 0.3);
      arms.profile[i] = e.pinned ? 1 : (e.layer === 'identity' || e.layer === 'semantic') ? 0.5 : 0.2;
    });
    Object.keys(arms.lexical).forEach(i => {
      ents.forEach((e, j) => {
        if (+i === j) return;
        let shared = 0; eg[i].forEach(w => { if (eg[j].has(w)) shared++; });
        if (shared) arms.graph[j] = (arms.graph[j] || 0) + shared / Math.max(20, eg[j].size);
      });
    });
    const W = { lexical: 2, profile: 1, activation: 0.5, graph: 0.5 }, fused = {};
    Object.entries(arms).forEach(([arm, scores]) => {
      Object.entries(scores).sort((a, b) => b[1] - a[1]).forEach(([i], rank) => {
        fused[i] = (fused[i] || 0) + W[arm] / (60 + rank);
      });
    });
    return Object.entries(fused)
      .filter(([i]) => arms.lexical[i] || arms.graph[i])
      .map(([i, s]) => {
        const e = ents[i];
        const invalid = e.invalidAt && e.invalidAt <= now;
        const score = s * (invalid ? 0.05 : e.superseded ? 0.3 : 1);
        return { layer: e.layer, layerName: MEM_LAYERS[e.layer], key: e.key, value: String(e.value).slice(0, 200), arms: ['lexical', 'activation', 'graph', 'profile'],
          source: e.source, score: Math.round(score * 100000) / 100000,
          why: { lexical: +(arms.lexical[i] || 0).toFixed(3), activation: +(arms.activation[i] || 0).toFixed(3),
                 graph: +(arms.graph[i] || 0).toFixed(3), profile: +(arms.profile[i] || 0).toFixed(3) } };
      })
      .sort((a, b) => b.score - a.score).slice(0, cap);
  }
  // 遗忘复测探针: 每道 top3 必须含期望词
  function memProbe(mem4, probes) {
    const results = (probes || []).map(p => {
      const hits = injectMem4(mem4, p.q);
      return { q: p.q, expect: p.expect, ok: hits.some(h => String(h.value).includes(p.expect) || String(h.key || '').includes(p.expect)) };
    });
    return { total: results.length, passed: results.filter(r => r.ok).length,
             failed: results.filter(r => !r.ok).map(r => r.q), results };
  }
  // 访问强化:命中的记忆 accessCount+1/lastAccess 更新,激活臂下次更靠前
  function touchMem4(mem4, hits, now) {
    now = now || Date.now(); let touched = 0;
    (hits || []).forEach(h => {
      const layer = mem4 && mem4[h.layer];
      if (!layer) return;
      if (!Array.isArray(layer)) {
        const cur = layer[h.key];
        if (cur == null) return;
        const o = (cur && typeof cur === 'object') ? cur : { value: cur };
        o.accessCount = (o.accessCount || 0) + 1; o.lastAccess = now;
        layer[h.key] = o; touched++;
      } else {
        const e = layer.find(x => x && typeof x === 'object' &&
          ((h.key && x.key === h.key) || String(x.text || x.value || '').includes(String(h.value).slice(0, 20))));
        if (e) { e.accessCount = (e.accessCount || 0) + 1; e.lastAccess = now; touched++; }
      }
    });
    return touched;
  }
  // 遗忘检查:候选合并前后旧探针对比,退步即报(学新忘旧拦截)
  function forgettingCheck(before, after, probes) {
    const b = memProbe(before, probes), a = memProbe(after, probes);
    const regressed = (probes || []).filter((p, i) => b.results[i].ok && !a.results[i].ok).map(p => p.q);
    return { ok: regressed.length === 0, before: b, after: a, regressed,
      text: regressed.length ? '遗忘退步:' + regressed.join('、') : '旧题复测无遗忘(' + a.passed + '/' + a.total + ')' };
  }
  // 睡眠整理: 去重/冲突清单/反思候选,只出候选不自动晋升
  function consolidateMem4(mem4) {
    const ents = memEntries(mem4 || {}), seen = {}, dups = [], stale = [];
    ents.forEach(e => {
      const k = e.text.slice(0, 40);
      if (seen[k]) dups.push(e.text.slice(0, 60)); seen[k] = e;
      if (e.superseded || (e.invalidAt && e.invalidAt <= Date.now())) stale.push(e.text.slice(0, 60));
    });
    return { entries: ents.length, duplicates: dups, superseded: stale,
             reflectionCandidates: ents.filter(e => e.pinned).slice(0, 5).map(e => '反思候选: ' + e.text.slice(0, 50)),
             autoPromoted: 0 };
  }
  // 验收门(智巢/DSH): >=3有答案覆盖>=2种+1应存疑,新题召回过+旧探针不退步才晋升
  function acceptanceGate(mem4, candidateText, tests, oldProbes) {
    tests = tests || [];
    const real = tests.filter(t => t.expect !== '?' && t.expect !== '存疑');
    const doubt = tests.filter(t => t.expect === '?' || t.expect === '存疑');
    if (real.length < 3 || new Set(real.map(t => t.expect)).size < 2 || doubt.length < 1)
      return { accepted: false, reason: '验收题不够:需>=3有答案覆盖>=2种+1应存疑' };
    const trial = JSON.parse(JSON.stringify(mem4 || {}));
    trial.semantic = trial.semantic || {};
    trial.semantic['__candidate__'] = { value: candidateText, pinned: true, importance: 1 };
    const newOk = real.every(t => injectMem4(trial, t.q).some(h => String(h.value).includes(t.expect)));
    if (!newOk) return { accepted: false, reason: '新题召回不过,留候选' };
    const old = oldProbes && oldProbes.length ? memProbe(mem4, oldProbes) : { passed: 0, total: 0, failed: [] };
    if (old.failed.length) return { accepted: false, reason: '旧题复测退步:' + old.failed.join(',') };
    return { accepted: true, newTests: real.length, doubtTests: doubt.length, oldProbe: old };
  }
  function mem4Stats(mem4) {
    if (!mem4) return null;
    return { identity: Object.keys(mem4.identity || {}).length, episodic: (mem4.episodic || []).length,
      semantic: Object.keys(mem4.semantic || {}).length, procedural: (mem4.procedural || []).length };
  }

  // 简单校验和(FNV-1a),快照完整性核对
  function checksum(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return ('0000000' + h.toString(16)).slice(-8);
  }
  function readKeys(storage, keys) {
    const o = {};
    keys.forEach(k => { const v = storage.getItem(k); if (v != null) o[k] = v; });
    return o;
  }
  // 快照导出: state/knowledge 分段,各带校验和
  function snapshot(storage, version) {
    const state = readKeys(storage, STATE_KEYS);
    const knowledge = readKeys(storage, KNOWLEDGE_KEYS);
    return { app: 'xingguang-snapshot', schema: 1, version: version || '2.0.0', at: new Date().toISOString(),
      state, knowledge,
      checksum: { state: checksum(JSON.stringify(state)), knowledge: checksum(JSON.stringify(knowledge)) } };
  }
  function snapshotText(storage, version) { return JSON.stringify(snapshot(storage, version), null, 2); }
  // 快照还原 v2.1.0 原子性: 先全量校验(两段校验和/键白名单/值类型),再备份旧值,
  // 写临时键回读核对后才换正式键;任一步失败回滚到备份,不半写。which只还原指定段。
  function restore(storage, snap, which) {
    if (!snap || snap.app !== 'xingguang-snapshot' || snap.schema !== 1) return { ok: false, reason: '不是星光快照' };
    which = which || 'all';
    const segs = ['state', 'knowledge'].filter(seg => which === 'all' || which === seg);
    // 阶段1: 全量校验,校验不过一个字节都不写
    let total = 0;
    for (const seg of segs) {
      const data = snap[seg] || {};
      if (typeof data !== 'object' || Array.isArray(data)) return { ok: false, reason: seg + '段格式不对,拒绝还原' };
      if (!snap.checksum || snap.checksum[seg] !== checksum(JSON.stringify(data)))
        return { ok: false, reason: seg + '段校验和缺失或不对,拒绝还原' };
      const allowed = seg === 'state' ? STATE_KEYS : KNOWLEDGE_KEYS;
      for (const [k, v] of Object.entries(data)) {
        if (!allowed.includes(k)) return { ok: false, reason: seg + '段含非法键' + k + ',拒绝还原' };
        if (typeof v !== 'string') return { ok: false, reason: seg + '段键' + k + '值非字符串,拒绝还原' };
        if (v.length > MAX_VALUE) return { ok: false, reason: seg + '段键' + k + '过大,拒绝还原' };
        total += v.length;
        if (total > MAX_TOTAL) return { ok: false, reason: '快照总大小超限,拒绝还原' };
        if (JSON_KEYS.has(k)) { try { JSON.parse(v); } catch (e) { return { ok: false, reason: seg + '段键' + k + '不是合法JSON,拒绝还原' }; } }
      }
      // 快照不得绕过双验证开启无限档,也不得伪造模型已下载状态:还原时降档/丢弃,ZYX在界面重新确认
      if (seg === 'state') {
        if (data.xg_mode === '无限') data.xg_mode = '开放';
        else if (data.xg_mode != null && !['普通', '开放'].includes(data.xg_mode)) return { ok: false, reason: 'state段模式值非法,拒绝还原' };
        if (data.xg_voice != null && !['0', '1'].includes(data.xg_voice)) return { ok: false, reason: 'state段朗读值非法,拒绝还原' };
        delete data['xingguang-model-v62'];
      }
    }
    // 阶段2: 备份现值
    const backup = {};
    segs.forEach(seg => { (seg === 'state' ? STATE_KEYS : KNOWLEDGE_KEYS).forEach(k => { backup[k] = storage.getItem(k); }); });
    const rollback = () => { Object.entries(backup).forEach(([k, v]) => {
      try { if (v == null) { if (storage.removeItem) storage.removeItem(k); } else storage.setItem(k, v); } catch (e) {} }); };
    try {
      // 阶段3: 写临时键并回读核对
      for (const seg of segs) {
        const data = snap[seg] || {};
        for (const [k, v] of Object.entries(data)) {
          storage.setItem(k + '__xg_tmp', v);
          if (storage.getItem(k + '__xg_tmp') !== v) throw new Error('回读不一致:' + k);
        }
      }
      // 阶段4: 换正式键(清旧+写新),清临时键
      for (const seg of segs) {
        const allowed = seg === 'state' ? STATE_KEYS : KNOWLEDGE_KEYS;
        const data = snap[seg] || {};
        allowed.forEach(k => { if (storage.removeItem) storage.removeItem(k); });
        Object.entries(data).forEach(([k, v]) => storage.setItem(k, v));
        Object.keys(data).forEach(k => { if (storage.removeItem) storage.removeItem(k + '__xg_tmp'); });
      }
    } catch (e) {
      // 失败: 清临时键+回滚正式键到备份
      segs.forEach(seg => (seg === 'state' ? STATE_KEYS : KNOWLEDGE_KEYS).forEach(k => {
        try { if (storage.removeItem) storage.removeItem(k + '__xg_tmp'); } catch (err) {} }));
      rollback();
      return { ok: false, reason: '还原失败已回滚:' + e.message, rolledBack: true };
    }
    return { ok: true, restored: segs, atomic: true };
  }
  function restoreText(storage, text, which) {
    let snap; try { snap = JSON.parse(text); } catch (e) { return { ok: false, reason: 'JSON解析失败' }; }
    return restore(storage, snap, which);
  }
  // 分家核查: 状态键里混进知识/反之,报出来
  function separationCheck(storage) {
    const overlap = STATE_KEYS.filter(k => KNOWLEDGE_KEYS.includes(k));
    return { stateKeys: STATE_KEYS.slice(), knowledgeKeys: KNOWLEDGE_KEYS.slice(), overlap,
      ok: overlap.length === 0,
      text: '状态与知识分家：状态' + STATE_KEYS.length + '键（模式/朗读/话题/历史/权限/队列/画布，可重建），知识' +
        KNOWLEDGE_KEYS.length + '键（四层记忆/喂养/候选/进化记录，核心资产），重叠' + overlap.length + '键。快照分段还原互不污染。' };
  }

  /* 语音链路: 识别文本→命令解析→理解回复→播报文本,纯函数可测;真识别/播报由app层SR/TTS做 */
  function voiceChain(raw, deps) {
    deps = deps || {};
    const steps = [];
    const heard = String(raw || '').trim();
    steps.push({ step: '识别', ok: !!heard, text: heard });
    if (!heard) return { ok: false, stage: '识别', steps, speak: '没听清，再说一次。' };
    const cmd = deps.parseCommand ? deps.parseCommand(heard) : { action: 'chat', text: heard };
    steps.push({ step: '理解', ok: true, action: cmd.action, text: cmd.text || heard });
    let reply = null;
    if (cmd.action === 'chat' && deps.answer) reply = deps.answer(cmd.text || heard);
    else if (deps.commandReply) reply = deps.commandReply(cmd);
    const replyText = reply ? (typeof reply === 'string' ? reply : reply.text) : null;
    steps.push({ step: '回复', ok: !!replyText, text: replyText });
    steps.push({ step: '播报', ok: !!replyText, text: replyText });
    return { ok: !!replyText, stage: replyText ? '播报' : '回复', steps, cmd, speak: replyText };
  }

  return { VERSION, STATE_KEYS, KNOWLEDGE_KEYS, MEM_LAYERS, INJECT_MAX,
    injectMem4, memEntries, memProbe, touchMem4, forgettingCheck, redactMemoryText, consolidateMem4, acceptanceGate,
    mem4Stats, checksum, snapshot, snapshotText, restore, restoreText,
    separationCheck, voiceChain };
});
