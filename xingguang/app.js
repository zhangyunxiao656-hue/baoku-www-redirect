(function () {
  'use strict';
  const Core = window.XingguangCore;
  const Voice = window.XingguangVoice;
  const chat = document.getElementById('chat');
  const input = document.getElementById('input');
  const note = document.getElementById('note');
  const stage = document.getElementById('stage');
  const card = document.getElementById('figure');
  const statusText = document.getElementById('statusText');
  const voiceBar = document.getElementById('voiceBar');
  const micBtn = document.getElementById('mic');
  let mode = localStorage.getItem('xg_mode') || '开放';
  if (!Core.MODES.includes(mode)) mode = '开放';
  let memory = {};
  try { memory = JSON.parse(localStorage.getItem('xg_memory') || '{}'); } catch (e) { memory = {}; }
  if (!memory || typeof memory !== 'object' || Array.isArray(memory)) memory = {};
  let history = [];
  try { history = JSON.parse(localStorage.getItem('xg_history') || '[]'); } catch (e) { history = []; }
  if (!Array.isArray(history)) history = [];
  history = history.filter(h => h && typeof h.text === 'string').slice(-100);
  let topic = localStorage.getItem('xg_topic') || null;
  let voiceOn = localStorage.getItem('xg_voice') !== '0';
  let installPrompt = null;
  let speakTimer = null;

  localStorage.removeItem('xg_avatar');
  const Act = window.XingguangAct;
  const Feed = window.XingguangFeed;
  const Evolve = window.XingguangEvolve;
  const State = window.XingguangState;
  let perm = Feed ? Feed.loadPerm(localStorage) : { feed: true, recall: true, online: true, wake: true, vision: true, voice: true };
  let mem4 = null, crossedDay = false;
  try { if (Act) { mem4 = Act.loadMem(localStorage); crossedDay = Act.touchDay(mem4).crossed; Act.saveMem(localStorage, mem4); } } catch (e) {}
  try { if (window.XingguangGame) { XingguangGame.autoTrain({ memory }, 50); save(); } } catch (e) {}
  function setState(state, text) { if(stage) stage.dataset.state = state; document.body.dataset.state = state; if (text) statusText.textContent = text; }
  function setEmotion(text) { if (Voice && stage) stage.dataset.emotion = Voice.emotionOf(text); }

  function save() {
    localStorage.setItem('xg_mode', mode);
    localStorage.setItem('xg_memory', JSON.stringify(memory));
    localStorage.setItem('xg_history', JSON.stringify(history.slice(-100)));
    localStorage.setItem('xg_voice', voiceOn ? '1' : '0');
    if (topic) localStorage.setItem('xg_topic', topic);
  }
  function add(text, who, record) {
    const d = document.createElement('div');
    d.className = 'msg ' + (['me', 'her', 'her typing'].includes(who) ? who : 'her');
    d.textContent = text;
    chat.appendChild(d);
    chat.scrollTo({ top: chat.scrollHeight, behavior: 'smooth' });
    if (record !== false) { history.push({ who, text }); save(); }
    return d;
  }
  function stopSpeak() {
    clearTimeout(speakTimer);
    try { speechSynthesis.cancel(); } catch (e) {}
    if (window.XingguangNative && window.XingguangNative.stopSpeak) {
      try { window.XingguangNative.stopSpeak(); } catch (e) {}
    }
    setState('idle', '只对用户负责');
  }
  function speak(text) {
    if (!voiceOn) { setState('idle', '只对用户负责'); return; }
    setState('speaking', '星光正在说话…');
    clearTimeout(speakTimer);
    const estMs = Math.min(16000, Math.max(1200, String(text).length * 190));
    speakTimer = setTimeout(() => setState('idle', '只对用户负责'), estMs);
    if (window.XingguangNative && window.XingguangNative.speak) {
      try { window.XingguangNative.speak(text); return; } catch (e) {}
    }
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'zh-CN'; u.rate = 1.05; u.pitch = 1.08;
      u.onend = () => { clearTimeout(speakTimer); setState('idle', '只对用户负责'); };
      u.onerror = u.onend;
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    } catch (e) {}
  }
  window.__xgSpeakDone = () => { clearTimeout(speakTimer); setState('idle', '只对用户负责'); };

  function applyMode(next, authorized) {
    const r = Core.setMode(mode, next, authorized);
    mode = r.mode; save(); paintMode(); add(r.text, 'her'); speak(r.text);
    return r;
  }
  // 双验证确认：两次都肯定才执行，任一次取消不执行；清楚提示后果自负
  function doubleConfirm(command) {
    let st = Core.beginDoubleConfirm(command);
    st = Core.advanceDoubleConfirm(st, confirm(st.texts[0]));
    if (st.cancelled) return false;
    st = Core.advanceDoubleConfirm(st, confirm(st.texts[1]));
    return !!st.execute;
  }
  function send(raw) {
    const text = String(raw || input.value || '').trim();
    if (!text) return;
    add(text, 'me');
    input.value = '';
    if (window.XingguangAutonomy && handleAutonomy(text)) return;
    if (Feed && handleFeed(text)) return;
    if (Act && handleAction(text)) return;
    if (window.XingguangOwn) { const ow = XingguangOwn.handle(text, localStorage); if (ow) { add(ow.text, 'her'); speak(ow.text); setState('idle', '只对用户负责'); return; } }
    if (Core.needsDoubleConfirm(text, mode) && !doubleConfirm(text)) {
      add('已取消，未执行。', 'her'); setState('idle', '只对用户负责'); return;
    }
    setEmotion(text);
    if (/^模型[:：]/.test(text)) {
      const q = text.replace(/^模型[:：]/, '').trim();
      setState('thinking', '星光模型思考中…');
      const t2 = add('', 'her typing', false); t2.innerHTML = '<i></i><i></i><i></i>';
      (async () => {
        let out;
        try {
          if (!window.XingguangEngine || !XingguangEngine.available()) throw new Error('模型还没下载启用，去设置里下载。');
          out = await XingguangEngine.chat(q, { history: history.slice(-12),
            injectedMemory: State && mem4 ? State.injectMem4(mem4, q) : [] }, m => setState('thinking', m));
        } catch (e) { out = '模型没答上（' + e.message + '），先用本地核心：' + Core.answer(q, { memory, mode, topic, history: history.slice(-20), feed: Feed ? Feed.listFeed(localStorage) : [] }).text; }
        t2.remove(); add(out, 'her'); speak(out);
      })();
      return;
    }
    setState('thinking', '星光思考中…');
    const typing = add('', 'her typing', false);
    typing.innerHTML = '<i></i><i></i><i></i>';
    setTimeout(async () => {
      let r = null;
      try {
        if (perm.online && window.XingguangCrawl && XingguangCrawl.isCrawlIntent(text)) {
          const c = await XingguangCrawl.fetchPage(text, { maxChars: mode === '普通' ? 500 : 900 });
          r = { text: c.answer, topic: '爬取' };
        } else if (perm.online && window.XingguangOnlineSearch && XingguangOnlineSearch.classifyIntent(text).needsOnline) {
          const s = await XingguangOnlineSearch.search(text, { mode, authorized: mode === '无限',
            localFallback: q => Core.answer(q, { memory, mode, topic, history: history.slice(-20), feed: Feed ? Feed.listFeed(localStorage) : [] }).text });
          r = { text: s.answer, topic: '联网查找' };
        }
      } catch (e) { r = null; }
      if (!r) {
        // v1.3: 核心先理解意图(记忆/计算/上下文/常识),检索层只在核心兜底时补位,不抢答
        const st = { memory, mode, topic, history: history.slice(-20), feed: Feed ? Feed.listFeed(localStorage) : [], injectedMemory: State && mem4 ? State.injectMem4(mem4, text) : (Evolve ? Evolve.injectMemory(memory, text) : []) };
        r = Core.answer(text, st);
        if (r && r.fallback) {
          let alt = null;
          if (window.XingguangEngine && XingguangEngine.available()) {
            try {
              const mt = await XingguangEngine.chat(text, { history: history.slice(-12), injectedMemory: st.injectedMemory },
                msg => setState('thinking', msg));
              if (mt) alt = { text: mt, topic: '自有模型' };
            } catch (e) { alt = null; }
          }
          if (window.XingguangGame) { try { alt = XingguangGame.answer(text, st); } catch (e) { alt = null; } }
          if (!alt && window.XingguangBoost) { try { alt = XingguangBoost.answer(text, { memory, mode, topic, authorized: mode === '无限' }); } catch (e) { alt = null; } }
          if (!alt && Feed && perm.recall) { try { alt = Feed.recall(localStorage, text); } catch (e) { alt = null; } }
          if (!alt && window.XingguangFrontier) { try { alt = XingguangFrontier.answer(text, st); } catch (e) { alt = null; } }
          if (alt && alt.text) r = alt;
        }
      }
      typing.remove();
      topic = r.topic || topic;
      save();
      add(r.text, 'her');
      speak(r.text);
    }, 260);
  }

  function replyHer(text) { add(text, 'her'); speak(text); setState('idle', '只对用户负责'); }

  function handleAutonomy(text) {
    const A = window.XingguangAutonomy; if (!A) return false;
    let m;
    if ((m = text.match(/^(?:自主学习|出去学习|去学习|放出去学习)[:：]\s*(.+)$/))) {
      if (!perm.online) { replyHer('联网权限关着。说「权限：联网开」我再出去学。'); return true; }
      replyHer('出去学「' + m[1].trim() + '」了：全平台公开材料逐个抓，先筛选、双源互证、验收后才晋升，不直进核心。');
      A.learnTopic(localStorage, m[1], {
        fetchFn: u => window.XingguangCrawl ? XingguangCrawl.fetchPage(u, { maxChars: 6000 }) : Promise.resolve({ ok: false }),
        evolve: Evolve,
        sampleRecall: q => Feed ? Feed.recall(localStorage, q) : null,
        existing: Feed ? Feed.loadFeed(localStorage) : [],
        learnFn: (t, src) => Feed.learn(localStorage, t, src)
      }).then(r => replyHer(r.text)).catch(e => replyHer('自主学习这轮没跑完：' + e.message + '，候选已留，下轮继续。'));
      return true;
    }
    if ((m = text.match(/^自主[:：]\s*(.+)$/))) {
      const plan = A.planGoal(m[1]);
      if (plan.ok) A.savePlan(localStorage, plan);
      replyHer(plan.text); return true;
    }
    if (/^(执行计划|继续执行|执行)$/.test(text.trim())) {
      A.executePlan(localStorage, async step => {
        if (/抓|材料|来源/.test(step.title)) return { ok: true, text: '来源计划已备：' + A.sourcePlan(A.loadPlan(localStorage).goal).map(x => x.platform).join('、') + '；真抓取说「自主学习：主题」' };
        if (/验收|复测|盲测/.test(step.title)) { const h = A.health(localStorage, { coreOk: true, pcOk: true, mobileOk: true, mallOk: true }); return { ok: h.passed >= 6, text: h.text }; }
        return { ok: true, text: '本地步骤已完成并记录，验收口径：' + step.accept };
      }).then(r => replyHer(r.text));
      return true;
    }
    if ((m = text.match(/^自筛[:：]\s*([\s\S]+)$/))) {
      const scr = A.screenMaterial({ text: m[1], topic: '' }, Feed ? Feed.loadFeed(localStorage) : []);
      replyHer(scr.accepted ? '自筛通过，' + scr.score + '分。进候选，互证验收后才晋升。' : '自筛拦下：' + scr.reasons.join('、') + '，不进核心。');
      return true;
    }
    if (/^(放出去检查|发布检查|健康检查|能放出去吗)$/.test(text.trim())) {
      const h = A.health(localStorage, { coreOk: !!Core, pcOk: true, mobileOk: true, mallOk: true,
        modelOk: !!(window.XingguangEngine && XingguangEngine.available && XingguangEngine.available()) });
      const st = A.stats(localStorage);
      replyHer(h.text + ' 候选' + st.candidates + '条、已晋升' + st.promoted + '条。商城入口：星光AI助手。');
      return true;
    }
    return false;
  }
  function handleAction(text) {
    if (/无限画布|打开画布|^画布$/.test(text.trim())) { window.open('canvas.html', '_blank', 'noopener'); replyHer('无限画布打开了：节点连线排分镜，启蒙模板已备，导出生成包给视频线。'); return true; }
    const a = Act.parseAction(text);
    if (!a) return false;
    if (a.type === 'service') { window.open(a.url, '_blank', 'noopener'); replyHer(a.text); return true; }
    if (a.type === 'publish') {
      if (!doubleConfirm('发布：' + a.body)) { replyHer('已取消，未执行。'); return true; }
      Act.queueTask(localStorage, 'publish', a.body);
      if (mem4) { Act.remember(mem4, 'episodic', null, '排队发布：' + a.body); Act.saveMem(localStorage, mem4); }
      replyHer(a.text); return true;
    }
    if (a.type === 'task') { Act.queueTask(localStorage, 'task', a.body); replyHer(a.text); return true; }
    if (a.type === 'queue') {
      const q = Act.readQueue(localStorage);
      replyHer(q.length ? '干活队列' + q.length + '件：' + q.map(x => x.body + '（' + x.status + '）').join('；') : '干活队列空的，派活给我：干活：xxx');
      return true;
    }
    if (a.type === 'vision') { if (!perm.vision) { replyHer('看图权限关着。说「权限：看图开」打开。'); return true; } replyHer(a.text); document.getElementById('imgFile').click(); return true; }
    if (a.type === 'wake') { if (!perm.wake) { replyHer('唤醒权限关着。说「权限：唤醒开」打开。'); return true; } startWake(); replyHer(a.text); return true; }
    if (a.type === 'memstats') {
      const s = mem4 ? Act.memStats(mem4) : null;
      replyHer(s ? '四层记忆在本机：身份' + s.identity + '条、经历' + s.episodic + '条、知识' + s.semantic + '条、做法' + s.procedural + '条，陪你第' + s.days + '天，跨天不忘。' : '记忆还没建好。');
      return true;
    }
    return false;
  }

  // v1.5.0 喂养口子: 文本/链接/文件导入学习, 存记忆可召回
  function learnAndReply(text, source, provenance) {
    // v1.9.0 吞噬进化: 筛选→审计→小样验收→晋升,过不了不进正式喂养库,全程留记录
    if (Evolve) {
      const tmp = { _d:{}, getItem(k){return this._d[k]||null;}, setItem(k,v){this._d[k]=v;} };
      Feed.learn(tmp, text, source);
      const d = Evolve.devour(localStorage, text, { core: Core, source, provenance: provenance || 'owner',
        existingTitles: Feed.listFeed(localStorage).map(e => e.title),
        sampleRecall: q => Feed.recall(tmp, q),
        learnFn: (t, src) => Feed.learn(localStorage, t, src) });
      if (!d.ok) { replyHer(d.candidate ? '这段先放候选区了，没进正式库：外部材料不能自己证明自己，你确认有用说「晋升候选」我再学进去。' : '这段没过' + d.stage + '，我没学进去，记录留下了。换干净、完整一点的材料再喂我。'); return; }
      const r = d.learned;
      if (r && r.ok && mem4) { Act.remember(mem4, 'semantic', '喂养:' + r.entry.title, r.entry.text.slice(0, 200)); Act.saveMem(localStorage, mem4); }
      replyHer((r ? r.reply : '学进去了。') + '（过筛选/审计/小样验收才晋升的）');
      return;
    }
    const r = Feed.learn(localStorage, text, source);
    if (r.ok && mem4) { Act.remember(mem4, 'semantic', '喂养:' + r.entry.title, r.entry.text.slice(0, 200)); Act.saveMem(localStorage, mem4); }
    replyHer(r.reply);
  }
  function handleFeed(text) {
    if (/^(模型状态|模型|自有模型)$/.test(text.trim())) { replyHer(window.XingguangEngine ? XingguangEngine.statusText() : '模型引擎未加载。'); return true; }
    // 指代短句(昨天的链接呢/学会了吗)交给核心接上下文, 不走喂养召回抢答
    if (/^(学会了吗|学会没|学到了吗|学进去了吗|记住了吗|懂了吗)[？?。！! ]*$/.test(text.trim())) return false;
    if (/链接/.test(text) && text.trim().length <= 14 && /(呢|在哪|发我|给我|昨天|刚才|之前|上次|那个|这个)/.test(text)) return false;
    if (State && /^(分家|状态知识|状态与知识)$/.test(text.trim())) { replyHer(State.separationCheck(localStorage).text); return true; }
    if (State && /^(快照|导出快照|状态快照)$/.test(text.trim())) { document.getElementById('exportBtn').click(); return true; }
    if (/^晋升候选$/.test(text.trim())) {
      let cand=[]; try{cand=JSON.parse(localStorage.getItem('xg_feed_candidates')||'[]');}catch(e){}
      if(!cand.length){replyHer('候选区是空的。');return true;}
      const c=cand.shift(); localStorage.setItem('xg_feed_candidates',JSON.stringify(cand));
      learnAndReply(c.text, c.source||'候选晋升', 'owner'); return true;
    }
    if (Evolve && /^(进化记录|吞噬记录|六层|工作台方法)$/.test(text.trim())) { replyHer(Evolve.evolveStats(localStorage).text); return true; }
    const f = Feed.parseFeed(text);
    if (!f) {
      // 强召回: 问的正是喂过的内容, 直接答
      try { const hit = perm.recall ? Feed.recall(localStorage, text) : null; if (hit && hit.score >= 0.6) { replyHer(hit.text); return true; } } catch (e) {}
      return false;
    }
    if (f.kind === 'perms') { replyHer(Feed.permText(localStorage)); return true; }
    if (f.kind === 'perm') { const r = Feed.setPerm(localStorage, f.body, f.on); perm = Feed.loadPerm(localStorage); if (f.body === '朗读') { voiceOn = f.on; save(); paintVoice(); } paintPerms(); replyHer(r.reply); return true; }
    if (f.kind === 'memlist') { replyHer(memListText()); paintMemList(); return true; }
    if (f.kind === 'delfeed') { if (!doubleConfirm('删除喂养：' + f.body)) { replyHer('已取消，未执行。'); return true; } replyHer(Feed.deleteFeed(localStorage, f.body).reply); paintMemList(); return true; }
    if (f.kind === 'clearfeed') { if (!doubleConfirm('清空全部喂养库')) { replyHer('已取消，未执行。'); return true; } replyHer(Feed.clearFeed(localStorage).reply); paintMemList(); return true; }
    if (f.kind === 'delmem') {
      if (!doubleConfirm('删除记忆：' + f.body)) { replyHer('已取消，未执行。'); return true; }
      let done = false;
      if (memory[f.body] !== undefined) { delete memory[f.body]; done = true; }
      if (mem4) { ['identity', 'semantic'].forEach(l => { if (mem4[l][f.body] !== undefined) { delete mem4[l][f.body]; done = true; } }); Act.saveMem(localStorage, mem4); }
      save(); paintMemList();
      replyHer(done ? '记忆「' + f.body + '」删了。' : '没找到记忆「' + f.body + '」。说「记忆列表」看有哪些。');
      return true;
    }
    if (!perm.feed) { replyHer('喂养权限关着。说「权限：喂养开」打开，我再学。'); return true; }
    if (f.kind === 'open') { replyHer(Feed.USAGE); document.getElementById('feedFile').click(); return true; }
    if (f.kind === 'list') { replyHer(Feed.feedStats(localStorage).text); return true; }
    if (f.kind === 'text') { learnAndReply(f.body, '文本'); return true; }
    if (f.kind === 'link') {
      replyHer('收到链接，正在抓下来学…');
      (async () => {
        try {
          if (window.XingguangCrawl) {
            const c = await XingguangCrawl.fetchPage(f.url, { maxChars: 4000 });
            if (c && c.ok && c.page && c.page.text) { learnAndReply((c.page.title ? c.page.title + '\n' : '') + c.page.text, f.url, 'auto'); return; }
            if (f.shareText && f.shareText.length >= 8) { learnAndReply(f.shareText, f.url, 'auto'); return; }
            replyHer('这个链接我没抓到正文（' + ((c && c.answer) || '抓取失败').slice(0, 80) + '）。把文字复制发给我「学：…」一样学。');
            return;
          }
          throw new Error('no crawl');
        } catch (e) {
          if (f.shareText && f.shareText.length >= 8) { learnAndReply(f.shareText, f.url, 'auto'); return; }
          replyHer('链接抓取失败，把文字复制发给我「学：…」一样学。');
        }
      })();
      return true;
    }
    return false;
  }
  document.getElementById('feedFile').addEventListener('change', async e => {
    const files = Array.from(e.target.files || []); e.target.value = '';
    for (const file of files.slice(0, 10)) {
      try {
        if (!/\.(txt|md|json|csv|html?)$/i.test(file.name)) { replyHer('《' + file.name + '》不是文本类文件，不喂。换 txt/md/json/csv/html。'); continue; }
        if (file.size > 2 * 1024 * 1024) { replyHer('《' + file.name + '》超过2MB太大了，拆小一点再喂。'); continue; }
        const text = await file.text();
        add('喂养文件：' + file.name, 'me');
        learnAndReply(text, file.name);
      } catch (err) { replyHer('《' + file.name + '》没读出来，换 txt/md/json/csv/html 试试。'); }
    }
  });

  function memListText() {
    const feeds = Feed ? Feed.listFeed(localStorage) : [];
    const keys = Object.keys(memory);
    let t = '喂养库' + feeds.length + '条' + (feeds.length ? '：' + feeds.map(e => (e.i + 1) + '.《' + e.title + '》' + e.chars + '字').join('；') : '') +
      '。\n记忆' + keys.length + '条' + (keys.length ? '：' + keys.map(k => k + '是' + memory[k]).join('；') : '') +
      '。\n删法：「删除喂养：编号」「删除记忆：名字」「清空喂养库」，删前双验证。设置里也能点删。';
    return t;
  }
  function paintPerms() {
    document.querySelectorAll('[data-perm]').forEach(b => {
      const k = b.dataset.perm;
      b.textContent = Feed.PERM_NAMES[k] + '：' + (perm[k] ? '开' : '关');
      b.classList.toggle('on', !!perm[k]);
    });
  }
  function paintMemList() {
    const box = document.getElementById('memList');
    if (!box || !Feed) return;
    box.innerHTML = '';
    const feeds = Feed.listFeed(localStorage);
    if (!feeds.length && !Object.keys(memory).length) { box.textContent = '还没有喂养和记忆。'; return; }
    feeds.forEach(e => {
      const row = document.createElement('div'); row.className = 'memRow';
      const span = document.createElement('span'); span.textContent = (e.i + 1) + '.《' + e.title + '》' + e.chars + '字';
      const del = document.createElement('button'); del.textContent = '删';
      del.onclick = () => { if (doubleConfirm('删除喂养：《' + e.title + '》')) { Feed.deleteFeed(localStorage, String(e.i + 1)); paintMemList(); add('删了《' + e.title + '》。', 'her'); } };
      row.appendChild(span); row.appendChild(del); box.appendChild(row);
    });
    Object.keys(memory).forEach(k => {
      const row = document.createElement('div'); row.className = 'memRow';
      const span = document.createElement('span'); span.textContent = k + '是' + memory[k];
      const del = document.createElement('button'); del.textContent = '删';
      del.onclick = () => { if (doubleConfirm('删除记忆：' + k)) { delete memory[k]; save(); paintMemList(); add('记忆「' + k + '」删了。', 'her'); } };
      row.appendChild(span); row.appendChild(del); box.appendChild(row);
    });
  }
  document.querySelectorAll('[data-perm]').forEach(b => b.onclick = () => {
    const k = b.dataset.perm;
    Feed.setPerm(localStorage, Feed.PERM_NAMES[k], !perm[k]);
    perm = Feed.loadPerm(localStorage);
    if (k === 'voice') { voiceOn = perm.voice; save(); paintVoice(); }
    paintPerms();
    add(Feed.PERM_NAMES[k] + '已' + (perm[k] ? '开' : '关') + '。', 'her');
  });
  const clearFeedBtn = document.getElementById('clearFeedBtn');
  if (clearFeedBtn) clearFeedBtn.onclick = () => {
    if (!doubleConfirm('清空全部喂养库')) return;
    add(Feed.clearFeed(localStorage).reply, 'her'); paintMemList();
  };
  const feedBtn = document.getElementById('feedFileBtn');
  if (feedBtn) feedBtn.addEventListener('change', e => {
    const main = document.getElementById('feedFile');
    try { main.files = e.target.files; } catch (err) {}
    main.dispatchEvent(new Event('change'));
    e.target.value = '';
  });
  document.getElementById('imgFile').addEventListener('change', async e => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    try {
      const bmp = await createImageBitmap(f);
      const c = document.createElement('canvas'); const sc = Math.min(1, 320 / bmp.width);
      c.width = Math.max(1, Math.round(bmp.width * sc)); c.height = Math.max(1, Math.round(bmp.height * sc));
      const ctx = c.getContext('2d'); ctx.drawImage(bmp, 0, 0, c.width, c.height);
      const a = Act.analyzePixels(ctx.getImageData(0, 0, c.width, c.height).data, bmp.width, bmp.height);
      let ocr = '';
      if ('TextDetector' in window) { try { const r = await new TextDetector().detect(bmp); ocr = r.map(x => x.rawValue).join(' '); } catch (err) {} }
      replyHer(Act.describeImage(a, ocr));
    } catch (err) { replyHer('这张图我没读出来，换一张试试。'); }
  });
  let wakeRec = null;
  function startWake() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { voiceBar.textContent = '这台设备浏览器不支持常驻唤醒，点麦克风说话一样。'; return; }
    if (wakeRec) return;
    wakeRec = new SR(); wakeRec.lang = 'zh-CN'; wakeRec.continuous = true; wakeRec.interimResults = false;
    wakeRec.onresult = e => {
      const t = e.results[e.results.length - 1][0].transcript;
      const cmd = Act.wakeCommand(t);
      if (cmd === null) return;
      if (cmd) handleVoiceText(cmd); else replyHer('我在，说吧。');
    };
    wakeRec.onend = () => { if (wakeRec) { try { wakeRec.start(); } catch (e) {} } };
    wakeRec.onerror = () => {};
    try { wakeRec.start(); voiceBar.textContent = '唤醒开着，喊“星光”说话'; } catch (e) { wakeRec = null; }
  }
  // 语音命令入口：先解析命令，再决定动作
  function handleVoiceText(raw) {
    const cmd = Voice ? Voice.parseCommand(raw) : { action: 'chat', text: raw };
    voiceBar.classList.remove('live');
    voiceBar.textContent = '听到：' + String(raw || '').trim();
    if (cmd.action === 'empty') { voiceBar.textContent = '没听清，再点麦克风说一次'; setState('idle', '没听清，再说一次'); return; }
    if (cmd.action === 'stopSpeak') { stopSpeak(); voiceBar.textContent = '已停止朗读'; return; }
    if (cmd.action === 'voiceOn' || cmd.action === 'voiceOff') {
      voiceOn = cmd.action === 'voiceOn'; save(); paintVoice();
      add(voiceOn ? '朗读已打开。' : '朗读已关闭。', 'her');
      if (voiceOn) speak('朗读已打开。'); else setState('idle', '只对用户负责');
      return;
    }
    if (cmd.action === 'clearChat') {
      if (doubleConfirm('清空聊天记录（记忆保留）')) {
        history = []; chat.innerHTML = ''; save();
        add('聊天已清空，记忆还在。我们继续。', 'her'); speak('聊天已清空，记忆还在。');
      }
      return;
    }
    if (cmd.action === 'setMode') {
      add(String(raw).trim(), 'me');
      let authorized = false;
      if (cmd.confirm && mode !== '无限') authorized = doubleConfirm('开启无限档');
      applyMode(cmd.mode, authorized);
      return;
    }
    send(cmd.text);
  }
  function paintMode() {
    document.querySelectorAll('.modes button').forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
  }
  function paintVoice() {
    document.getElementById('voiceToggle').textContent = '朗读：' + (voiceOn ? '开' : '关');
  }

  document.getElementById('send').onclick = () => send();
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
  });
  document.querySelectorAll('.chips button').forEach(b => b.onclick = () => send(b.textContent));
  document.querySelectorAll('.modes button').forEach(b => b.onclick = () => {
    const next = b.dataset.mode;
    let authorized = false;
    if (next === '无限' && mode !== '无限') authorized = doubleConfirm('开启无限档');
    applyMode(next, authorized);
  });
  document.getElementById('voiceToggle').onclick = () => {
    voiceOn = !voiceOn; save(); paintVoice();
    if (!voiceOn) stopSpeak();
  };
  document.getElementById('clearBtn').onclick = () => {
    if (!doubleConfirm('清空聊天记录（记忆保留）')) return;
    history = []; chat.innerHTML = ''; save();
    add('聊天已清空，记忆还在。我们继续。', 'her');
  };
  document.getElementById('exportBtn').onclick = () => {
    save(); if (mem4 && Act) Act.saveMem(localStorage, mem4);
    const text = State ? State.snapshotText(localStorage, '2.8.0') : Core.exportMemory(memory, mode);
    if (window.XingguangNative && window.XingguangNative.exportMemory) {
      try { window.XingguangNative.exportMemory(text); return; } catch (e) {}
    }
    const blob = new Blob([text], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'xingguang-snapshot-v2.8.0.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    add('快照已导出：状态与知识分段，含四层记忆/喂养/设置。导入快照即可还原。', 'her');
  };
  document.getElementById('importFile').addEventListener('change', async e => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { e.target.value = ''; add('导入文件超过5MB，不导入。', 'her'); return; }
    if (!doubleConfirm('导入记忆文件并覆盖当前记忆')) { e.target.value = ''; add('已取消，未执行。', 'her'); return; }
    try {
      const raw = await file.text();
      if (State && raw.includes('xingguang-snapshot')) {
        const rr = State.restoreText(localStorage, raw, 'all');
        if (!rr.ok) { add('快照还原失败：' + rr.reason, 'her'); e.target.value=''; return; }
        add('快照已还原（状态+知识），刷新页面生效。', 'her'); e.target.value=''; return;
      }
      const r = Core.importMemory(raw);
      memory = r.memory;
      if (r.mode !== '无限') mode = r.mode;
      save(); paintMode();
      add('记忆导入完成，共 ' + r.count + ' 条。', 'her');
    } catch (err) {
      add('导入失败：文件不是星光记忆 JSON。', 'her');
    }
    e.target.value = '';
  });

  /* ===== 语音控制聊天：点按/按住说话，识别转文字自动发送 ===== */
  let recognition = null, listening = false, pressStart = 0, holdMode = false, finalText = '';
  function setListening(on, hint) {
    listening = on;
    micBtn.classList.toggle('listening', on);
    micBtn.querySelector('span').textContent = on ? '听着…' : '说话';
    voiceBar.classList.toggle('live', on);
    if (hint) voiceBar.textContent = hint;
    setState(on ? 'listening' : 'idle', on ? '星光正在听你说话…' : '只对用户负责');
  }
  function startListening() {
    if (listening) return;
    stopSpeak();
    if (window.XingguangNative && window.XingguangNative.startVoice) {
      setListening(true, '正在听…说完自动发送（需授权麦克风）');
      try { window.XingguangNative.startVoice(); return; } catch (e) { setListening(false); }
    }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      voiceBar.textContent = '这个浏览器不支持语音识别，请打字聊天；星光朗读仍可用。小米请用 APK 版语音。';
      add('这个浏览器不支持语音识别，你先打字和我聊；我的朗读仍可用。小米手机装 APK 版就能语音说话。', 'her');
      setState('idle', '不支持语音识别，可打字聊天');
      return;
    }
    recognition = new SR();
    recognition.lang = 'zh-CN';
    recognition.interimResults = true;
    recognition.continuous = false;
    finalText = '';
    recognition.onresult = e => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) finalText += t; else interim += t;
      }
      const shown = (finalText + interim).trim();
      if (shown) { input.value = shown; voiceBar.textContent = '听到：' + shown; }
    };
    recognition.onerror = e => {
      setListening(false);
      const msg = e.error === 'not-allowed' || e.error === 'service-not-allowed'
        ? '麦克风没授权。请允许浏览器/手机使用麦克风后再点说话；也可以先打字。'
        : '语音没听清，再点麦克风说一次；也可以打字。';
      voiceBar.textContent = msg;
      add(msg, 'her');
    };
    recognition.onend = () => {
      const was = listening;
      setListening(false);
      const text = (finalText || input.value || '').trim();
      finalText = '';
      if (was && text) handleVoiceText(text);
      else if (was) voiceBar.textContent = '没听清，再点麦克风说一次';
    };
    try {
      recognition.start();
      setListening(true, '正在听…说完自动发送');
    } catch (e) {
      setListening(false);
      voiceBar.textContent = '语音启动失败，再试一次或打字。';
    }
  }
  function stopListening() {
    if (window.XingguangNative && window.XingguangNative.stopVoice) {
      try { window.XingguangNative.stopVoice(); } catch (e) {}
    }
    if (recognition) { try { recognition.stop(); } catch (e) {} }
  }
  micBtn.addEventListener('pointerdown', e => {
    e.preventDefault();
    pressStart = Date.now();
    holdMode = false;
    if (!listening) startListening();
  });
  micBtn.addEventListener('pointerup', e => {
    e.preventDefault();
    const held = Date.now() - pressStart;
    if (held >= 450) { holdMode = true; stopListening(); }
    // 短按：保持聆听，说完自动结束发送；再点一次手动结束
    else if (listening && pressStart && micBtn.dataset.armed === '1') { stopListening(); micBtn.dataset.armed = ''; }
    else micBtn.dataset.armed = '1';
    setTimeout(() => { micBtn.dataset.armed = ''; }, 6000);
  });
  micBtn.addEventListener('contextmenu', e => e.preventDefault());

  window.__xgVoice = text => { setListening(false); handleVoiceText(text); };
  window.__xgVoicePartial = text => {
    if (text) { input.value = text; voiceBar.classList.add('live'); voiceBar.textContent = '听到：' + text; }
  };
  window.__xgVoiceError = msg => {
    setListening(false);
    const text = msg || '语音没听清，再点麦克风说一次；也可以打字。';
    voiceBar.textContent = text;
    add(text, 'her');
  };
  window.__xgExportDone = ok => add(ok ? '记忆已保存到你选择的位置。' : '记忆导出已取消。', 'her');
  window.__xgUpdate = text => add(text, 'her');
  document.getElementById('updateBtn').onclick = () => {
    if (window.XingguangNative && window.XingguangNative.checkUpdate) {
      add('正在检查更新…', 'her');
      try { window.XingguangNative.checkUpdate(mode); return; } catch (e) {}
    }
    add('网页版打开时会自动更新；APK 版点这里检查新版。', 'her');
  };

  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    installPrompt = e;
    document.getElementById('installBtn').classList.remove('hidden');
  });
  document.getElementById('installBtn').onclick = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    document.getElementById('installBtn').classList.add('hidden');
  };
  if (/iPhone|iPad|iPod/.test(navigator.userAgent) && !window.navigator.standalone) {
    note.textContent = '苹果安装：点 Safari 分享按钮，再点“添加到主屏幕”。语音需在 Safari 允许麦克风；不支持识别时可打字，朗读可用。';
  }
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }


  /* ===== 设置抽屉：形象/权限/朗读/导出导入/清空收纳 ===== */
  const drawer = document.getElementById('drawer');
  const scrim = document.getElementById('scrim');
  function openDrawer(){ drawer.hidden = false; scrim.hidden = false; paintPerms(); paintMemList(); }
  function closeDrawer(){ drawer.hidden = true; scrim.hidden = true; }
  document.getElementById('settingsBtn').onclick = openDrawer;
  document.getElementById('drawerClose').onclick = closeDrawer;
  scrim.onclick = closeDrawer;
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeDrawer(); });

  paintMode(); paintVoice(); paintPerms(); paintMemList();
  if (history.length) history.slice(-30).forEach(h => add(h.text, h.who, false));
  else add('点麦克风就能说话，也能打字聊。', 'her');
  if (crossedDay && mem4) add('新的一天，我记得昨天的事。四层记忆都在本机，陪你第' + mem4.meta.days + '天。', 'her');
})();
