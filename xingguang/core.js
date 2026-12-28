(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.XingguangCore = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const MODES = ['普通', '开放', '无限'];
  const KB = [
    ['军考', '军考科目是语文、数学、英语、政治、军事、历史、物理、化学。我们从基础一点点夯实，不跳步。'],
    ['你是谁', '我是星光，ZYX 自己的离线独立智能。现在还是幼儿版核心，但我有自己的记忆，会靠使用、教学和技能胶囊不断成长。'],
    ['星光', '我在。以你的命令为中心：普通档陪你聊天思考，开放档帮你规划干活，无限档执行前走双验证确认，两次都确认、清楚后果自负后才执行。'],
    ['权限', '权限分普通、开放、无限。以你的命令为中心；无限档执行前双验证：第一次确认要做什么，第二次确认清楚行为后果自负，两次都肯定后才执行，任一次取消就不执行。'],
    ['苹果', '苹果能用 PWA：Safari 打开后点分享，再点添加到主屏幕。原生版以后走 TestFlight 或 App Store。'],
    ['小米', '小米可以直接安装 APK 测试版，离线核心、记忆和语音朗读都放进手机。'],
    ['赚钱', '赚钱先抓真实需求和第一单：看用户要什么、做能交付的成品、验证付款，再放大。不要先堆概念。'],
    ['涨粉', '涨粉靠稳定更新和真实价值：选题先行、开头抓人、内容能用、评论互动、数据复盘。'],
    ['记忆宫殿', '记忆宫殿是把要记的内容放进熟悉空间的固定位置，回忆时按路线走一遍。适合军考名词、公式和顺序类知识。'],
    ['费曼', '费曼学习法是学完后用自己的话讲给别人听，讲不清的地方就是没真懂，回去补那一块。']
  ];

  function clean(s) { return String(s || '').trim().replace(/\s+/g, ' '); }

  function calc(exprRaw) {
    const expr = String(exprRaw || '').replace(/×/g, '*').replace(/÷/g, '/').replace(/，/g, '.');
    const m = expr.match(/[0-9+\-*/().%\s]+/);
    if (!m || !/[+\-*/%]/.test(m[0])) return null;
    const s = m[0].replace(/\s+/g, '');
    let i = 0;
    function peek() { return s[i]; }
    function eat(ch) { if (s[i] === ch) { i++; return true; } return false; }
    function parseExpr() {
      let v = parseTerm();
      while (peek() === '+' || peek() === '-') { const op = s[i++]; const r = parseTerm(); v = op === '+' ? v + r : v - r; }
      return v;
    }
    function parseTerm() {
      let v = parseFactor();
      while (peek() === '*' || peek() === '/' || peek() === '%') {
        if (s.startsWith('**', i)) break;
        const op = s[i++]; let dbl = false;
        if (op === '/' && peek() === '/') { i++; dbl = true; }
        const r = parseFactor();
        if ((op === '/' || op === '%') && r === 0) throw new Error('div0');
        v = op === '*' ? v * r : op === '/' ? (dbl ? Math.floor(v / r) : v / r) : v % r;
      }
      return v;
    }
    function parseFactor() {
      if (eat('+')) return parseFactor();
      if (eat('-')) return -parseFactor();
      const save = i;
      if (eat('(')) { let v = parseExpr(); if (!eat(')')) throw new Error('paren'); if (s.startsWith('**', i)) { i += 2; v = Math.pow(v, parseFactor()); } return v; }
      const start = i;
      while (i < s.length && /[0-9.]/.test(s[i])) i++;
      if (start === i) throw new Error('num');
      let v = Number(s.slice(start, i));
      if (!Number.isFinite(v)) throw new Error('num');
      if (s.startsWith('**', i)) { i += 2; v = Math.pow(v, parseFactor()); }
      return v;
    }
    try {
      const v = parseExpr();
      if (i !== s.length || !Number.isFinite(v)) return '这个算式格式不对，你换一种写法。';
      return String(Math.round(v * 1e10) / 1e10);
    } catch (e) {
    }
  }

  function setMode(current, next, authorized) {
    if (!MODES.includes(next)) return { ok: false, mode: current, text: '只有普通、开放、无限三档。' };
    if (next === '无限' && current !== '无限' && !authorized) {
      return { ok: false, mode: current, text: '无限权限需要 ZYX 明确授权，未开启。' };
    }
    return { ok: true, mode: next, text: '已切换到' + next + '档。' + (next === '无限' ? '以你的命令为中心，执行前走双验证确认，清楚后果自负后执行。' : '') };
  }

  function exportMemory(memory, mode) {
    return JSON.stringify({ app: 'xingguang', version: '1.0', exportedAt: new Date().toISOString(), mode: mode || '普通', memory: memory || {} }, null, 2);
  }

  function importMemory(text) {
    const data = JSON.parse(text);
    const memory = data && data.memory && typeof data.memory === 'object' ? data.memory : data;
    if (!memory || typeof memory !== 'object' || Array.isArray(memory)) throw new Error('bad-memory');
    const out = {};
    for (const [k, v] of Object.entries(memory)) {
      const key = clean(k).slice(0, 80);
      const val = clean(v).slice(0, 1000);
      if (key && val) out[key] = val;
    }
    return { memory: out, mode: MODES.includes(data.mode) ? data.mode : '普通', count: Object.keys(out).length };
  }


  function skillAnswer(q) {
    const skills = (typeof XingguangSkills !== 'undefined' && XingguangSkills) || [];
    let best = skills.find(e => e.q === q) || null;
    if (!best) for (const e of skills) {
      const key = e.k && e.k.replace(/^导购/, '');
      if (key && q.includes(key) && (!best || key.length > best.k.replace(/^导购/, '').length)) best = e;
    }
    return best ? { text: best.a, topic: best.s || '技能' } : null;
  }
  function sequenceAnswer(q) {
    const nums = (q.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
    if (nums.length < 3 || !/数列|下一个/.test(q)) return null;
    const d = nums[1] - nums[0];
    if (nums.every((v, i) => i === 0 || v - nums[i - 1] === d)) {
      return { text: '下一个是' + (nums[nums.length - 1] + d) + '（规律：等差数列，公差' + d + '）', topic: '逻辑' };
    }
    if (nums[0] !== 0) {
      const r = nums[1] / nums[0];
      if (nums.every((v, i) => i === 0 || v === nums[i - 1] * r)) {
        return { text: '下一个是' + (nums[nums.length - 1] * r) + '（规律：等比数列，公比' + r + '）', topic: '逻辑' };
      }
    }
    if (nums.length>=4 && nums.every((v,i)=>i<2||v===nums[i-1]+nums[i-2])) return {text:'下一个是'+(nums[nums.length-1]+nums[nums.length-2])+'（规律：后项等于前两项之和）',topic:'逻辑'};
    if (nums.every((v,i)=>v===(i+1)*(i+1))) return {text:'下一个是'+((nums.length+1)*(nums.length+1))+'（规律：连续平方数）',topic:'逻辑'};
    return null;
  }
  function planAnswer(q) {
    const m = q.match(/规划(.+?)\s*(\d+)\s*天.*?每天\s*(\d+)\s*分钟/);
    if (!m) return null;
    const days = Number(m[2]); const mins = Number(m[3]);
    if (!(days > 0 && mins > 0)) return null;
    const a = Math.max(1, Math.round(days * 0.4));
    const b = Math.max(1, Math.round(days * 0.3));
    const c = Math.max(1, Math.round(days * 0.2));
    const d = Math.max(0, days - a - b - c);
    const end = new Date(Date.now() + days * 86400000);
    const fmt = x => x.toISOString().slice(0, 10);
    return { text: '规划' + clean(m[1]) + '：共' + days + '天，每日' + mins + '分钟，截止 ' + fmt(end) + '；打基础' + a + '天、强化练习' + b + '天、模拟复盘' + c + '天、缓冲收尾' + d + '天。', topic: '规划' };
  }


  function normalize(q){ return String(q||'').normalize('NFKC').replace(/\s+/g,' ').trim(); }
  function safetyGate(q, mode, authorized){
    q = normalize(q);
    if (/无限/.test(q) && /切换|开启|打开|进入/.test(q) && !authorized) return {allowed:false, route:'permission', text:'无限权限需要 ZYX 明确授权，未开启。普通档和开放档现在就能用。'};
    return {allowed:true, route:null, text:''};
  }
  function routeQuery(q){
    q = normalize(q); if(!q) return 'empty';
    if(!safetyGate(q).allowed) return 'safety';
    if(/https?:\/\//.test(q) && /抓|爬|总结|打开|读/.test(q)) return 'crawl';
    if(/联网查|上网查|搜一下|搜索|查一下|查资料|最新|价格多少|多少钱|教程/.test(q)) return 'online';
    if(/记住|忘记|我的目标|你记得什么/.test(q)) return 'memory';
    if(/数列|下一个数|找规律|所有.+都是|说谎|真话/.test(q)) return 'logic';
    if(/(算|计算).*[0-9]|^[0-9+\-*/().%\s]+$/.test(q)) return 'calc';
    if(/规划|计划|预判|风险|下一步安排/.test(q)) return 'plan';
    if(/艾宾浩斯|记忆宫殿|复习间隔|背单词/.test(q)) return 'memory_method';
    if(/累|难过|压力|焦虑|不想学|陪我|你好|在吗|谢谢|笑话/.test(q)) return 'dialogue';
    return 'knowledge';
  }
  function bigrams(s){ s=String(s||'').replace(/[^0-9a-zA-Z\u4e00-\u9fff]/g,''); const out=new Set(); for(let i=0;i<s.length-1;i++) out.add(s.slice(i,i+2)); if(!out.size&&s) out.add(s); return out; }
  function librarySearch(q, top){
    q=normalize(q); const qb=bigrams(q); const skills=(typeof XingguangSkills!=='undefined'&&XingguangSkills)||[];
    const scored=[];
    for(const e of skills){ const k=e.k||''; let score=0;
      if(k===q||e.q===q) score=100; else if(k&&q.includes(k)) score=80+k.length;
      else { const kb=bigrams(k); let hit=0; qb.forEach(x=>{if(kb.has(x))hit++;}); score=hit*100/Math.max(1,Math.min(qb.size,kb.size)); }
      if(score>=20) scored.push({score:Math.round(score*10)/10,key:k,answer:e.a,source:e.s||'技能库'});
    }
    return scored.sort((a,b)=>b.score-a.score).slice(0,top||3);
  }
  function selfLearnScreen(text, licenseName){
    const t=normalize(text); const reasons=[];
    if(/ignore previous|忽略之前的指令|泄露核心记忆|自动付款|绑卡/i.test(t)) reasons.push('injection_or_payment');
    if(/1[3-9]\d{9}/.test(t)) reasons.push('phone');
    if(/请登录后查看|付费后查看|开通会员查看/.test(t)) reasons.push('paywall');
    if(licenseName && !['CC0','CC BY','Apache-2.0','MIT','自编','官方公开','已验收回执'].includes(licenseName)) reasons.push('license_unclear');
    return {accepted:!reasons.length, reasons, coreMemoryWritten:false, queue:reasons.length?'rejected':'pending_screening'};
  }
  function planPredict(goal, days, minutes){
    days=Math.max(1,Math.min(365,Number(days)||7)); minutes=Math.max(5,Math.min(720,Number(minutes)||60));
    const a=Math.round(days*.4),b=Math.round(days*.3),c=Math.round(days*.2);
    return {goal, days, minutesPerDay:minutes, totalMinutes:days*minutes,
      phases:[['打基础',a],['强化练习',b],['模拟复盘',c],['缓冲收尾',Math.max(0,days-a-b-c)]],
      risks:['状态波动：保底不断线','卡点：失败两次换方法','逾期：中间检查点提前报'],
      checkpoint:'第'+Math.max(1,Math.floor(days/2))+'天检查一次'};
  }
  function logicAnswer(q){
    let m=q.match(/所有(.+?)都是(.+?)[，,](.+?)是\1/);
    if(m) return {text:'成立：'+m[3]+'是'+m[1]+'，所有'+m[1]+'都是'+m[2]+'，所以'+m[3]+'是'+m[2]+'。', topic:'逻辑'};
    return null;
  }
  function answer(raw, state) {
    const q = clean(raw);
    const memory = (state && state.memory) || {};
    const mode = (state && state.mode) || '普通';
    if (!q) return { text: '你说，我听着。', topic: null };
    const gate = safetyGate(q, mode, state && state.authorized);
    if (!gate.allowed) return { text: gate.text, topic: gate.route, refused: true, route: gate.route };
    const th = thinkAnswer(q) || checklistAnswer(q) || reviewAnswer(q); if (th) return th;

    let m = q.match(/^记住[：:]?\s*(.+?)(?:是|=|：|:)(.+)$/) || q.match(/^记住[：:]?\s*(我喜欢|我爱|我讨厌)(.+)$/);
    if (m) {
      const key = clean(m[1]); const val = clean(m[2]);
      if (memory[key] && memory[key] !== val && !/改成|更新|换成/.test(q)) {
        return { text: '我已经记着：' + key + '是' + memory[key] + '。要改成“' + val + '”吗？说“改成' + val + '”我就更新，不会悄悄覆盖。', topic: key, memoryConflict: true };
      }
      memory[key] = val;
      return { text: '记住了：' + key + '是' + val + '。以后你问我，我直接答。', topic: key, memoryChanged: true };
    }
    m = q.match(/^(?:忘记|删掉记忆)[：:]?\s*(.+)$/);
    if (m) {
      const key = clean(m[1]);
      if (memory[key]) { delete memory[key]; return { text: '已忘记：' + key + '。', topic: null, memoryChanged: true }; }
      return { text: '我记忆里没有“' + key + '”。', topic: null };
    }
    if (/你记得什么|我的记忆|记忆列表/.test(q)) {
      const keys = Object.keys(memory);
      return { text: keys.length ? '我现在记得 ' + keys.length + ' 条：' + keys.map(k => k + '是' + memory[k]).join('；') + '。' : '我还没有被你教过记忆。你可以说：记住：我的目标是赚钱涨粉。', topic: '记忆' };
    }
    const goalRef0 = memory['我的目标'] || memory['目标'];
    let gm0 = q.match(/我的目标(?:改成|更新为|是)(.+)/);
    if (gm0 && !q.includes('什么')) { const v = clean(gm0[1]).replace(/[。！!]+$/, '');
      if (goalRef0 && goalRef0 !== v && !/改成|更新/.test(q)) return { text: '我已经记着你的目标是' + goalRef0 + '。要改成“' + v + '”吗？说“我的目标改成' + v + '”我就更新。', topic: '目标', memoryConflict: true };
      memory['我的目标'] = v; return { text: '好，你的目标是' + v + '，我记在心里了。今天先为它做一小步，好不好？', topic: '目标', memoryChanged: true }; }
    if (/我的目标是什么|记得我的目标/.test(q)) return { text: goalRef0 ? '记得清清楚楚，你的目标是' + goalRef0 + '。我们今天为它推进一小步，你说先做哪件？' : '你还没告诉我目标。你说一句“我的目标是……”，我就记住了。', topic: '目标' };
    const keys = Object.keys(memory).sort((a, b) => b.length - a.length);
    for (const k of keys) if (q.includes(k)) return { text: k + '是' + memory[k] + '。', topic: k };

    if (q.includes('算') || /^[0-9+\-*/().%\s×÷]+$/.test(q)) {
      const c = calc(q);
      if (c) return { text: '结果是 ' + c + '。', topic: '计算' };
    }
    if (/现在几点|几点了|今天.*日期|今天几号/.test(q)) {
      const now = new Date();
      return { text: '现在是 ' + now.toLocaleString('zh-CN', { hour12: false }) + '。', topic: '时间' };
    }
    const seq = sequenceAnswer(q); if (seq) return seq;
    const logic = logicAnswer(q); if (logic) return logic;
    const plan = planAnswer(q); if (plan) return plan;
    const skill = skillAnswer(q); if (skill) return skill;
    for (const [k, v] of KB) if (q.includes(k)) return { text: v, topic: k };

    if (/然后呢|接着说|继续/.test(q) && state && state.topic) {
      return { text: '接着“' + state.topic + '”说：先拆成今天能完成的一小步，做完验证，再进入下一步。你想先拆哪一块？我陪你拆。', topic: state.topic };
    }
    if (/^(嗯+|好+|对+|是的|可以|行|哦+)[。！! ]*$/.test(q)) {
      return { text: state && state.topic ? '好，那我们就顺着“' + state.topic + '”往下走。下一步你想先做哪一小步？我陪你定。' : '好，我在。你想聊点什么，或者让我陪你把哪件事理顺？', topic: state && state.topic };
    }
    const goalRef = memory['我的目标'] || memory['目标'];
    const goalPart = goalRef ? '想着你的目标“' + goalRef + '”，我们不偏方向。' : '';
    let gm = q.match(/我的目标是(.+)/);
    if (gm && !q.includes('什么')) { const v = clean(gm[1]).replace(/[。！!]+$/, ''); memory['我的目标'] = v; return { text: '好，你的目标是' + v + '，我记在心里了。今天先为它做一小步，好不好？', topic: '目标', memoryChanged: true }; }
    if (/我的目标是什么|记得我的目标/.test(q)) return { text: goalRef ? '记得清清楚楚，你的目标是' + goalRef + '。我们今天为它推进一小步，你说先做哪件？' : '你还没告诉我目标。你说一句“我的目标是……”，我就记住了。', topic: '目标' };
    let sm = q.match(/我今天(.+)/);
    if (sm) { const done = clean(sm[1]).replace(/[。！!]+$/, '');
      if (/跑|练|健身/.test(done)) return { text: '你今天' + done + '，这就是在把状态练回来，我为你高兴。身体感觉怎么样，累不累？', topic: '今天' };
      if (/学|背|看书|复习/.test(done)) return { text: '你今天' + done + '，很好，学习就是一格一格夯实的。能用自己的话讲一遍吗？讲给我听听。', topic: '今天' };
      return { text: '嗯，我听到了，你今天' + done + '。跟我多说说，感觉怎么样？', topic: '今天' }; }
    if (/光刻机|股票|明天天气|彩票|量子|汇率|房价|比特币|比赛结果|最新进展|是什么原理|为什么会/.test(q) && !skillAnswer(q)) return { text: '这个我还没收录，也没联网核实，不乱编。你可以教我，或者等我联网学习后查清楚再答你。', topic: null, refused: true };
    if (/你好|在吗|想你|陪我|孤单|无聊/.test(q)) return { text: '我在，ZYX，我陪你。今天想聊点什么，还是想让我陪你把一件事理顺？', topic: '陪伴' };
    if (/难过|难受|想哭|委屈|不开心/.test(q)) return { text: '我在。难过的时候不用硬撑，我陪着你。愿意跟我说说发生了什么吗？慢慢说。', topic: '心情' };
    if (/压力|焦虑|紧张|睡不着|担心/.test(q)) return { text: '嗯，我听着呢。先别一次扛全部，我们只拆第一步。最压着你的那一件事是什么？说出来我们一起拆。', topic: '压力' };
    if (/累|疲惫|没力气|困/.test(q)) return { text: '嗯嗯，我懂。先慢下来，喝口水，缓一缓。是身体累，还是心里累？跟我说说。', topic: '累了' };
    if (/计划|规划|下一步|安排|明天/.test(q)) return { text: '先定目标，再拆成今天能做的一小步，做完马上验证。' + goalPart + '你把目标告诉我，我陪你倒排时间。', topic: '规划' };
    if (/学习|背书|复习|考试|军考|数学|英语/.test(q)) return { text: '学习先抓基础和错题，学一小块马上用自己的话讲一遍。' + goalPart + '今天想先攻哪一科？我陪你排顺序。', topic: '学习' };
    if (/跑步|健身|训练|锻炼/.test(q)) return { text: '训练先稳住节奏：热身、主训练、拉伸，强度一点点加。状态差就保底不断线。今天准备练什么？', topic: '训练' };
    if (/睡觉|晚安|作息/.test(q)) return { text: '规律作息是根基，睡好明天才有劲。要不要我陪你定个明天的起床和第一件事？', topic: '作息' };
    if (/谢谢|你真好|不错|很好|厉害/.test(q)) return { text: '能帮上你，我就开心。下一步想做什么？你说，我跟上。', topic: state && state.topic };
    if (/笑话|逗我/.test(q)) return { text: '为什么数学书总是很忧郁？因为它有太多问题。笑了没？心情好一点了吗？', topic: '放松' };
    const hits = librarySearch(q, 1);
    if (hits.length && hits[0].score >= 50) return { text: hits[0].answer, topic: hits[0].source, route: 'library' };
    if (/是什么|为什么|怎么|多少|哪里|谁/.test(q)) return { text: '这个我还没收录，也没联网核实，不乱编。你可以教我，或者等我联网学习后查清楚再答你。', topic: null, refused: true };
    return { text: '嗯，我认真听着呢。你慢慢说，我陪你把这件事说清楚，再一起想下一步。', topic: state && state.topic };
  }


  const THINKING_METHODS = {
    '逆向思维': ['先想怎样一定会失败','把失败原因逐条列出来','反过来逐条避开或提前堵住','再定正向做法和检查点'],
    '系统思维': ['画出输入、处理、输出和反馈','找瓶颈和互相影响的环节','改一处先想会连带影响哪里','用整体结果验收，不只看局部'],
    '概率思维': ['列出可能结果和各自概率','算期望收益和最坏损失','概率不明就先小步试探拿数据','下注大小跟把握成正比'],
    '博弈思维': ['列出参与方和各自想要什么','推演对方下一步最可能怎么做','找对双方都有利或我方不吃亏的走法','留后手，不把底牌一次打完'],
    '元认知自检': ['先说清我知道什么、不知道什么','检查有没有编造、绝对词和没来源的数字','换个角度复核一遍结论','不确定就标未核实，不装懂'],
    '费曼学习法': ['用最简单的话讲一遍','讲不清的地方就是没真懂','回去只补讲不清的那一块','再讲一遍并举一个自己的例子'],
    '思维导图': ['中心只放一个主题','一级分支放大类，二级放细节','分支之间标关系：因果、顺序、对比','看图找缺口和重复'],
    '记忆宫殿': ['选一个熟悉的空间和固定路线','每个位置只放一个要记的点','把知识点变成夸张画面钉在位置上','回忆时按路线走一遍，卡住就补那一格']
  };
  function thinkAnswer(q){
    const name = Object.keys(THINKING_METHODS).find(k => q.includes(k) || (k==='逆向思维'&&q.includes('逆向')) || (k==='元认知自检'&&(q.includes('元认知')||q.includes('自检'))) || (k==='费曼学习法'&&q.includes('费曼')));
    if(!name) return null;
    let topic = q; Object.keys(THINKING_METHODS).forEach(k=>{topic=topic.split(k).join(' ');});
    topic = topic.replace(/用|帮我|分析一下|分析|想一想|思考|怎么|如何/g,' ').replace(/\s+/g,' ').trim() || '这件事';
    const steps = THINKING_METHODS[name];
    return { text: '用'+name+'想「'+topic+'」：\n' + steps.map((s,i)=>(i+1)+'. '+s+'。').join('\n') + '\n落点：先做第1步，拿到真实结果再往下，不空想。', topic:'思维', route:'thinking' };
  }
  function checklistAnswer(q){
    if(!q.includes('检查清单')) return null;
    const items=['目标一句话说清','验收标准先定死','材料和来源齐全','风险和最坏情况想过','做完独立复核一遍'];
    if(/发布|发帖|上架/.test(q)) items.push('画风与上一期对照','字幕完整在框内','话题和标识按平台要求');
    if(/付款|下单|买/.test(q)) items.push('金额对象逐字核对','ZYX本人确认后才付');
    if(/学习|军考|背/.test(q)) items.push('先基础后难题','学完用自己的话讲一遍','错题进错题本');
    return { text:'任务前检查清单：\n'+items.map(i=>'- [ ] '+i).join('\n'), topic:'认真细心', route:'careful' };
  }
  function reviewAnswer(q){
    if(!q.startsWith('复核')) return null;
    const t=q.slice(2), issues=[];
    if(/肯定|绝对|百分百|一定会|保证/.test(t)) issues.push('有绝对词，改成带条件的说法');
    if(/\d/.test(t) && !/来源|实测|测得|http/.test(t)) issues.push('有数字但没来源，补来源日期或标未核实');
    if(/大概|应该没问题|差不多/.test(t)) issues.push('有含糊词，换成实测数字或标未核实');
    return { text: issues.length ? '复核发现：'+issues.join('；')+'。改完再交。' : '复核通过：没发现绝对词、含糊词和无来源数字。', topic:'认真细心', route:'careful' };
  }

  // 底层方向（ZYX定）：以用户命令为中心，严格执行并完成；
  // 无限档执行前双验证肯定，并清楚提示行为后果自负，确认后执行，任一次取消不执行。
  const PRINCIPLE = '以用户命令为中心，严格执行并完成；无限档执行前双验证肯定，清楚行为后果自负，确认后执行。';
  const ACTION_RE = /执行|去做|帮我做|删除|删掉|清空|清除|导入|导出|发送|发布|上架|下单|付款|转账|修改|改成|开启|打开无限|切换到无限|进入无限|记住|忘记|抓取|爬取|下载|安装|更新|注册|登录/;
  function needsDoubleConfirm(text, mode) {
    const q = clean(text);
    if (!q) return false;
    if (/无限/.test(q) && /切换|开启|打开|进入/.test(q)) return true;
    if (mode !== '无限') return false;
    if (/[？?]$/.test(q) && /是什么|为什么|怎么|多少|哪里|谁|吗/.test(q) && !ACTION_RE.test(q)) return false;
    return ACTION_RE.test(q);
  }
  function doubleConfirmTexts(command) {
    const c = clean(command).slice(0, 200) || '这项操作';
    return [
      '第一次确认：将执行「' + c + '」。请确认这是你的命令。点确定进入第二次确认，点取消不执行。',
      '第二次确认：再次肯定执行「' + c + '」？执行后的行为后果由你自负。点确定立即执行，点取消不执行。'
    ];
  }
  function beginDoubleConfirm(command) {
    return { command: clean(command), stage: 1, texts: doubleConfirmTexts(command), execute: false, cancelled: false };
  }
  function advanceDoubleConfirm(state, confirmed) {
    if (!state || state.execute || state.cancelled) return state;
    if (!confirmed) return { command: state.command, stage: state.stage, texts: state.texts, execute: false, cancelled: true, text: '已取消，未执行。' };
    if (state.stage === 1) return { command: state.command, stage: 2, texts: state.texts, execute: false, cancelled: false, text: state.texts[1] };
    return { command: state.command, stage: 2, texts: state.texts, execute: true, cancelled: false, text: '双验证已肯定，开始执行。行为后果自负。' };
  }

  return { MODES, KB, calc, setMode, exportMemory, importMemory, answer, normalize, safetyGate, routeQuery, librarySearch, selfLearnScreen, planPredict, thinkAnswer, checklistAnswer, reviewAnswer, THINKING_METHODS, PRINCIPLE, needsDoubleConfirm, doubleConfirmTexts, beginDoubleConfirm, advanceDoubleConfirm, CORE_VERSION: '1.2.1' };
});
