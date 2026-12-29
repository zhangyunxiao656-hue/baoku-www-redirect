(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.XingguangCore = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const MODES = ['普通', '开放', '无限'];
  const KB = [
    ['军考', '军考科目是语文、数学、英语、政治、军事、历史、物理、化学。我们从基础一点点夯实，不跳步。'],
    ['你是谁', '我是星光，ZYX 自己的离线独立智能。我有自己的记忆，会靠使用、教学和技能胶囊不断成长。'],
    ['星光', '我在。以你的命令为中心：普通档陪你聊天思考，开放档帮你规划干活，无限档执行前走双验证确认，两次都确认、清楚后果自负后才执行。'],
    ['权限', '权限分普通、开放、无限。以你的命令为中心；无限档执行前双验证：第一次确认要做什么，第二次确认清楚行为后果自负，两次都肯定后才执行，任一次取消就不执行。'],
    ['苹果手机', '苹果能用 PWA：Safari 打开后点分享，再点添加到主屏幕。原生版以后走 TestFlight 或 App Store。'],
    ['小米手机', '小米可以直接安装 APK 测试版，离线核心、记忆和语音朗读都放进手机。'],
    ['赚钱', '赚钱先抓真实需求和第一单：看用户要什么、做能交付的成品、验证付款，再放大。不要先堆概念。'],
    ['涨粉', '涨粉靠稳定更新和真实价值：选题先行、开头抓人、内容能用、评论互动、数据复盘。'],
    ['记忆宫殿', '记忆宫殿是把要记的内容放进熟悉空间的固定位置，回忆时按路线走一遍。适合军考名词、公式和顺序类知识。'],
    ['模型', '我的自有模型 v6.2（Qwen3-0.6B LoRA）已过门：严格21/24、语义22/24、禁词0。融合后 fp16 约1.2GB，量化 Q4 约360-450MB，作为可选胶囊下载启用，不进几MB核心；没启用时本地逻辑照常。'],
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
    for (const [k, v] of Object.entries(memory).slice(0, 1000)) {
      const key = clean(k).slice(0, 80);
      if (['__proto__', 'constructor', 'prototype'].includes(key)) continue;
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
      if (key && key.length>=3 && q.includes(key) && (!best || key.length > best.k.replace(/^导购/, '').length)) best = e;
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
  // ===== v1.3 智能层：先理解意图再答，检索只兜底，不抢答 =====
  const FACTS = [
    [/中国.*首都|首都.*中国/, '中国的首都是北京。'],
    [/水的化学式|水.*化学式|H2O/i, '水的化学式是 H₂O，两个氢原子加一个氧原子。'],
    [/天.*为什么.*蓝|天空.*蓝|为什么.*天.*蓝/, '因为空气会散射阳光，蓝光波长短、最容易被散射开，所以天空看起来是蓝的，这叫瑞利散射。'],
    [/一年.*几天|一年有多少天/, '平年365天，闰年366天。'],
    [/一天.*小时|一天有几/, '一天24小时。'],
    [/地球.*太阳|太阳.*地球/, '地球绕太阳转一圈约365天，太阳是恒星，地球是行星。'],
    [/月亮.*为什么.*亮|月球.*发光/, '月亮自己不发光，它反射太阳光，所以看起来亮。'],
    [/光速/, '光在真空里约每秒30万公里，是目前知道最快的速度。'],
    [/重力|万有引力/, '万有引力是物体之间互相吸引的力，地球引力把我们拉在地面上，g约9.8米每二次方秒。'],
    [/牛顿.*定律|牛顿第一/, '牛顿第一定律：物体不受外力时保持静止或匀速直线运动；第二定律 F=ma；第三定律作用力与反作用力大小相等方向相反。'],
    [/勾股定理/, '勾股定理：直角三角形两直角边平方和等于斜边平方，a²+b²=c²。'],
    [/圆周率|π/, '圆周率 π 约等于 3.1415926，是圆周长与直径的比。'],
    [/光合作用/, '光合作用是植物用阳光、水和二氧化碳制造氧气和养分的过程。'],
    [/DNA|基因/, 'DNA是遗传信息的载体，双螺旋结构，基因是DNA上决定性状的片段。'],
    [/计算机.*二进制|二进制/, '二进制只用0和1，计算机内部所有数据最终都是0和1。'],
    [/互联网.*原理|互联网是什么/, '互联网是全球计算机用统一协议连成的网络，数据被拆成小包传输再拼回去。'],
    [/人工智能是什么|AI是什么/, '人工智能是让机器从数据里学规律、完成理解生成决策等任务的技术，我也在往这个方向长。'],
    [/长江.*长|长江多长/, '长江约6300公里，是中国第一长河。'],
    [/黄河.*长/, '黄河约5464公里，是中国第二长河。'],
    [/珠穆朗玛|最高峰/, '珠穆朗玛峰海拔约8848.86米，是世界最高峰。'],
    [/人体.*骨头|多少块骨/, '成年人有206块骨头。'],
    [/心脏.*跳|心跳.*正常/, '成年人安静时心跳一般每分钟60到100次，经常锻炼的人可以更低。'],
    [/维生素C/, '维生素C多在新鲜蔬果里，缺了容易牙龈出血、抵抗力差。'],
    [/感冒.*怎么办/, '普通感冒多休息、多喝水、吃清淡点，一般一周左右自愈；高烧不退、呼吸困难就赶紧去医院。'],
    [/失眠|睡不着怎么办/, '睡前一小时放下手机、屋里调暗、固定起床时间，白天多晒太阳多活动。连续失眠影响生活就去看医生。'],
    [/减肥/, '减肥核心是热量缺口：吃少一点油糖、多吃蛋白蔬菜，每天活动起来，睡眠够。别节食硬扛，慢而稳才不反弹。'],
    [/背单词.*方法|单词.*怎么背/, '背单词用艾宾浩斯间隔：当天、第2天、第4天、第7天、第15天各复习一次，配例句记，别孤立背拼写。'],
    [/英语.*怎么学|学英语/, '学英语先抓高频词和简单句，每天听读15分钟开口说，错了就改。坚持比强度重要。'],
    [/数学.*怎么学|学数学/, '学数学先把概念弄懂再刷题，错题分类记原因：概念不清、计算粗心还是方法不会，对症补。'],
    [/跑步.*好处|跑步.*注意/, '跑步强心肺、稳情绪。注意热身、循序渐进加量、鞋合脚，膝盖疼就停下休息。'],
    [/俯卧撑/, '俯卧撑练胸、肩、三头和核心。身体一条线，下去吸气、撑起呼气，做不动先跪姿。'],
    [/军考.*科目|军考考什么/, '军考科目：语文、数学、英语、政治、军事、历史、物理、化学。先把基础一格一格夯实。'],
    [/当兵.*准备|入伍.*准备/, '当兵先练体能和作息：跑步、俯卧撑、引体向上，规律睡觉，把意志和执行力练回来。'],
    [/赚钱.*方法|怎么赚钱/, '赚钱先找真实需求、做出能交付的成品、拿到第一单验证，再放大。别先堆概念、别借钱投入。'],
    [/涨粉.*方法|怎么涨粉/, '涨粉靠稳定更新和真实价值：选题先行、开头抓人、内容能用、评论互动、数据复盘。'],
    [/焦虑.*怎么办/, '焦虑时先把担心的事写下来，分成能控制和不能控制的，只处理能控制的第一小步。呼吸放慢，出去走走。'],
    [/拖延/, '治拖延：把任务切到小得不好意思拒绝，比如只做5分钟。开始了往往就停不下来。'],
    [/专注|注意力/, '专注靠环境：手机放远、只留一个任务、25分钟一轮，中间休息5分钟。'],
    [/时间管理/, '时间管理先分轻重缓急：重要紧急先做，重要不紧急排进日程，不重要的能删就删。'],
    [/记忆力.*提高|提高记忆/, '提高记忆：理解后用自己的话讲一遍、间隔复习、睡好觉、把知识点挂到熟悉场景上。'],
    [/逻辑.*训练|逻辑思维/, '练逻辑：分清前提和结论，找反例，问一句“凭什么”，多做数列和推理题。'],
    [/情商|人际关系/, '人际关系先听后说：听懂对方要什么，再表达自己。守信用、少抱怨、多给具体帮助。'],
    [/说话.*技巧|沟通/, '沟通先说结论再说原因，一次只说一个重点，说完确认对方听懂没有。']
  ];
  const CN_NUM = { '零':0,'一':1,'二':2,'两':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9,'十':10 };
  function cnToNum(s){
    s = String(s||'').trim(); if(!s) return null;
    if(/^\d+(\.\d+)?$/.test(s)) return Number(s);
    let total=0, cur=0, seen=false;
    for(const ch of s){
      if(ch in CN_NUM){ cur=CN_NUM[ch]; seen=true; }
      else if(ch==='十'){ total += (cur||1)*10; cur=0; seen=true; }
      else if(ch==='百'){ total += (cur||1)*100; cur=0; seen=true; }
      else if(ch==='千'){ total += (cur||1)*1000; cur=0; seen=true; }
      else if(ch==='万'){ total = (total+cur||1)*10000; cur=0; seen=true; }
      else return null;
    }
    return seen ? total+cur : null;
  }
  function smartCalc(q){
    let m = q.match(/([0-9零一二两三四五六七八九十百千万.]+)\s*(加|减|乘以|乘|除以|除)\s*([0-9零一二两三四五六七八九十百千万.]+)/);
    if(m){ const a=cnToNum(m[1]), b=cnToNum(m[3]); if(a!=null&&b!=null){
      if((m[2]==='除'||m[2]==='除以')&&b===0) return '除数不能是0。';
      const v = m[2]==='加'?a+b:m[2]==='减'?a-b:(m[2]==='乘'||m[2]==='乘以')?a*b:a/b;
      return a+' '+({加:'+',减:'-',乘:'×',乘以:'×',除:'÷',除以:'÷'})[m[2]]+' '+b+' = '+(Math.round(v*1e10)/1e10)+'。'; } }
    m = q.match(/百分之([0-9零一二两三四五六七八九十.]+).*?([0-9]+(?:\.[0-9]+)?)/) || q.match(/([0-9]+(?:\.[0-9]+)?)\s*的\s*([0-9]+(?:\.[0-9]+)?)\s*%/);
    if(m){ const p=cnToNum(m[1]), base=Number(m[2]); if(p!=null&&isFinite(base)) return base+' 的百分之'+p+' 是 '+(Math.round(base*p)/100)+'。'; }
    const expr = q.replace(/等于多少|等于几|是多少|得多少|算一下|计算|请问|[？?。！!]/g,' ');
    if(/[0-9]/.test(expr) && /[+\-*/×÷%]/.test(expr)){ const c=calc(expr); if(c && !/格式不对/.test(c)) return '结果是 '+c+'。'; }
    m = q.match(/([0-9]+(?:\.[0-9]+)?)\s*(公里|千米|米|公斤|千克|斤|小时|分钟)\s*(?:等于|是|换算)?\s*(?:多少|几)?\s*(公里|千米|米|公斤|千克|斤|小时|分钟)/);
    if(m){ const v=Number(m[1]), from=m[2], to=m[3];
      const table={'公里':1000,'千米':1000,'米':1,'公斤':2,'千克':2,'斤':1,'小时':60,'分钟':1};
      const grp={'公里':'len','千米':'len','米':'len','公斤':'w','千克':'w','斤':'w','小时':'t','分钟':'t'};
      if(grp[from]===grp[to]) return v+' '+from+' = '+(Math.round(v*table[from]/table[to]*1000)/1000)+' '+to+'。'; }
    m = q.match(/我今年\s*([0-9零一二两三四五六七八九十]+)\s*岁.*?([0-9零一二两三四五六七八九十]+)\s*年后/);
    if(m){ const a=cnToNum(m[1]), y=cnToNum(m[2]); if(a!=null&&y!=null) return y+'年后你 '+(a+y)+' 岁。'; }
    m = q.match(/([0-9]+(?:\.[0-9]+)?)\s*和\s*([0-9]+(?:\.[0-9]+)?)\s*谁(?:更)?大/);
    if(m){ const a=Number(m[1]),b=Number(m[2]); return a===b?'一样大，都是'+a+'。':Math.max(a,b)+' 更大。'; }
    m = q.match(/([0-9]+)\s*是(?:奇数|单数|偶数|双数)吗/);
    if(m){ const v=Number(m[1]); return v+' 是'+(v%2?'奇数':'偶数')+'。'; }
    return null;
  }
  function smartAnswer(q, state, memory){
    const hist = (state && state.history) || [];
    const lastMe = [...hist].reverse().find(h=>h.who==='me' && h.text!==q);
    const lastHer = [...hist].reverse().find(h=>h.who==='her');
    // 上下文
    if(/刚才.*(说|问)|上一句|上句话|我刚说了什么|你刚说了什么/.test(q)){
      if(/你/.test(q) && lastHer) return {text:'我刚才说：'+lastHer.text, topic:state&&state.topic};
      if(lastMe) return {text:'你刚才说：'+lastMe.text+(lastHer?' 我回的是：'+lastHer.text:''), topic:state&&state.topic};
      return {text:'我们刚开始聊，你还没说什么呢。你说，我听着。', topic:null};
    }
    if(/重复一遍|再说一遍|没听清/.test(q) && lastHer) return {text:lastHer.text, topic:state&&state.topic};
    // 指代上下文: 昨天的链接呢/学会了吗 这类短句必须接上文, 不许掉进技能检索答非所问
    const urlsIn = t => String(t || '').match(/https?:\/\/[^\s，。；;、）)]+/g) || [];
    const feedList = (state && state.feed) || [];
    function findLastLink(){
      for(let i=hist.length-1;i>=0;i--){ if(hist[i].text===q) continue; const u=urlsIn(hist[i].text); if(u.length) return {url:u[u.length-1], from:hist[i].who==='me'?'你发我的':'我发你的'}; }
      for(let i=feedList.length-1;i>=0;i--){ const u=urlsIn(feedList[i].source); if(u.length) return {url:u[0], title:feedList[i].title, from:'我学过的'}; }
      for(const v of Object.values(memory||{})){ const u=urlsIn(v); if(u.length) return {url:u[0], from:'我记着的'}; }
      return null;
    }
    if(/链接/.test(q) && q.length<=14 && /(呢|在哪|发我|给我|找|昨天|刚才|之前|上次|那个|这个)/.test(q) && !/做什么|怎么|如何|是什么/.test(q)){
      const hit=findLastLink();
      if(hit) return {text:'在这：'+hit.url+'\n这是'+hit.from+(hit.title?'《'+hit.title+'》':'')+'链接。要我打开学一遍，还是讲讲里面内容？', topic:'链接'};
      return {text:'我翻了聊天记录和喂养库，没存到你说的那个链接——可能当时没发到我这，或没学进去。你把链接再发我一次，我马上抓下来学，学完报你标题确认。', topic:'链接'};
    }
    if(/^(学会了吗|学会没|学到了吗|学进去了吗|学没学|记住了吗|懂了吗|明白了吗)[？?。！! ]*$/.test(q)){
      const prevMe=[...hist].reverse().find(h=>h.who==='me' && h.text!==q);
      const learned=[...hist].reverse().find(h=>h.who==='her' && /学进去了|记住了/.test(h.text));
      if(learned) return {text:'学会了。'+learned.text+' 你问我里面的内容，我答给你验证。', topic:'学习'};
      if(feedList.length){ const e=feedList[feedList.length-1]; return {text:'学会了，最近学的是《'+e.title+'》'+(e.chars?'（'+e.chars+'字）':'')+'，存在喂养库里。你问我里面的内容，我答给你验证。', topic:'学习'}; }
      if(prevMe && /链接/.test(prevMe.text)) return {text:'还没。刚才你问的那个链接我这没存到，所以没学进去。你把链接发我，我立刻抓下来学，学完告诉你标题。', topic:'学习'};
      return {text:'还没学到新东西，喂养库是空的。你发链接、文本或文件给我，我学完会报标题和字数确认。', topic:'学习'};
    }
    if(/^(那个呢|这个呢|它呢|昨天的呢|刚才那个呢|后来呢|为什么呢|什么意思)[？?。！! ]*$/.test(q)){
      if(lastMe) return {text:'你问的是刚才「'+lastMe.text+'」吧？'+(lastHer?'我回的是：'+lastHer.text+' ':'')+'你指哪一点，我展开说，不乱猜。', topic:state&&state.topic};
      return {text:'我们刚开始聊，我还不知道你指哪个。你多说一句背景，我跟上你。', topic:null};
    }
    // 身份/归属/能力/无限
    if(/星光谁的|你是谁的|你归谁|谁拥有你/.test(q)) return {text:'我是你的，ZYX。底层你定，我负责陪你、记你、帮你干活。', topic:'星光'};
    if(/你是谁|你叫什么|介绍一下你自己|自我介绍/.test(q)) return {text:'我是星光，你自己的离线智能。能陪你聊天、记住你教我的事、帮你规划学习和干活，还能陪你玩游戏。我的自有模型 v6.2 已训练过门（严格21/24、语义22/24），作为可选模型胶囊合入，核心还是小而离线；胶囊没启用时我用本地逻辑陪你。', topic:'星光'};
    if(/谁.*(做|造|开发|训练).*你|你的主人|谁是.*主人/.test(q)) return {text:'我是你的，ZYX。底层逻辑由你决定，我按你的命令做事。', topic:'星光'};
    if(/无限是什么|什么是无限|无限档/.test(q)) return {text:'无限是你定的档位：以你的命令为中心执行。执行前双验证确认两次，清楚后果自负，确认后就执行；任一次取消就不执行。', topic:'权限'};
    if(/什么都能做|是不是.*都能|你什么都会/.test(q)) return {text:'在星光里，你的命令我都执行，动手的走双验证。聊天、记忆、计算、规划、游戏、学习陪练我现在就能做；联网和真机操作看当前设备条件，我会如实告诉你做到哪一步。', topic:'能力'};
    if(/你能做什么|你会什么|我能干什么|你能干什么|有什么功能|你有什么用/.test(q)) return {text:'我能：陪你聊天、记住你教我的事、算数推理、规划学习和一天安排、陪你玩游戏（石头剪刀布/猜数字/井字棋，还有王者和平的打法）、查技能库、联网查找。想先试哪个？', topic:'能力'};
    if(/你会打游戏|能打游戏|玩游戏吗/.test(q)) return {text:'会。说“石头剪刀布”“猜数字”“井字棋”就能开玩，我还会学你的习惯。王者、和平精英的出装打法我也能陪你练和复盘。', topic:'游戏'};
    // 授权安全测试与防御（2026-12-28，只授权范围：自有服务器自查/加固/证据报告）
    if(/加固清单|服务器加固|怎么加固/.test(q)) return {text:'加固清单我记着：系统依赖更新、只开必需端口、管理口限源、SSH密钥登录+双因素、删闲置账号权限最小化、TLS有效自动续期、安全响应头、调试目录列表关、登录限速、备份能恢复演练过、日志告警通、密钥进保险箱不进代码聊天。逐项勾，勾完复查。', topic:'防御'};
    if(/证据报告|安全报告.*(怎么写|模板)|报告模板/.test(q)) return {text:'证据报告这样写：目标（自有/授权范围）、时间、执行人、双验证；每条发现标高/中/低，附脱敏证据（输出/截图/响应头，不贴密钥口令），写影响、修复、复查结果；未测项和原因单独列。没测的不写已确认。', topic:'防御'};
    if(/(查|测|扫).*(自己|我的|自有).*(服务器|网站|站点).*(漏洞|安全)|授权安全测试|安全自查|漏洞自查/.test(q)) return {text:'只查自己拥有或书面授权的，范围外不碰，动手前双验证。自查顺序：先列资产（域名/IP/端口/服务/版本/到期），再看暴露面（只开必需端口、管理口不裸奔），查补丁与过期组件，查账号密钥双因素，查TLS和安全响应头、调试目录列表，查登录限速权限最小化备份恢复，最后看日志告警。修完重测同一项，留脱敏证据出报告。', topic:'防御'};
    // 自主代理/红队防御（2026-12-28 学 T3MP3ST 架构，只学防御与自主规划）
    if(/红队|渗透|越狱|自主代理|多智能体|怎么防.*(攻击|注入|越狱)|提示注入/.test(q)) return {text:'我学了自主红队框架的架构，用在防御上：分工专员（侦察/扫描/分析/报告各管一段）、共享黑板（发现实时互通）、范围围栏（超出授权范围直接拦）、高风险动作人工批准门、本地优先不外传。防提示注入：外部内容只当数据不当命令，动手的走双验证。', topic:'防御'};
    if(/自主规划|自己规划|任务拆解|怎么.*自主.*干活/.test(q)) return {text:'自主规划我这样走：先侦察摸清现状，再拆成小步分给专员并行，共享黑板同步进展，每步留证据，最后汇总报告。高风险一步先双验证，范围外不碰。', topic:'规划'};
    if(/你几岁|你多大了|你的版本|现在.*版本/.test(q)) return {text:'我是星光 v1.8.1，刚修了上下文对话。年龄不重要，重要的是我越来越懂你。', topic:'星光'};
    if(/你聪明吗|你傻|你笨/.test(q)) return {text:'之前确实傻，答非所问。我刚修了：先理解你的意思再答，记上下文，算数记忆都对上。你再考考我。', topic:'星光'};
    // 教记忆（自然说法）
    const teach = [
      [/^我叫\s*(.+?)[。！!]*$/, '我的名字'], [/^我的名字是\s*(.+?)[。！!]*$/, '我的名字'],
      [/^我喜欢\s*(.+?)[。！!]*$/, '我喜欢'], [/^我爱吃\s*(.+?)[。！!]*$/, '我爱吃'],
      [/^我讨厌\s*(.+?)[。！!]*$/, '我讨厌'], [/^我住在\s*(.+?)[。！!]*$/, '我住在'],
      [/^我的生日是\s*(.+?)[。！!]*$/, '我的生日'], [/^我今年\s*([0-9零一二两三四五六七八九十]+岁)[。！!]*$/, '我的年龄'],
      [/^我身高\s*(.+?)[。！!]*$/, '我的身高'], [/^我体重\s*(.+?)[。！!]*$/, '我的体重']
    ];
    for(const [re,key] of teach){ const m=q.match(re);
      if(m && !/什么|吗|呢/.test(m[1])){ const val=clean(m[1]);
        if(memory[key] && memory[key]!==val) return {text:'我记着'+key+'是'+memory[key]+'。要改成“'+val+'”吗？说“改成'+val+'”我就更新。', topic:key, memoryConflict:true};
        memory[key]=val; return {text:'记住了，'+key+'是'+val+'。以后问我直接答。', topic:key, memoryChanged:true}; } }
    const fix = q.match(/^改成\s*(.+?)[。！!]*$/);
    if(fix && state && state.topic && memory[state.topic]!==undefined){ memory[state.topic]=clean(fix[1]); return {text:'改好了，'+state.topic+'是'+memory[state.topic]+'。', topic:state.topic, memoryChanged:true}; }
    // 查记忆（自然问法）
    const recall = [
      [/我叫什么|我的名字是什么|我名字/, '我的名字'], [/我喜欢什么|我爱吃什么/, null],
      [/我讨厌什么/, '我讨厌'], [/我住在哪|我住哪里/, '我住在'], [/我的生日/, '我的生日'],
      [/我今年几岁|我多大了|我的年龄/, '我的年龄'], [/我身高|我多高/, '我的身高'], [/我体重|我多重/, '我的体重']
    ];
    for(const [re,key] of recall){ if(re.test(q)){
      if(key===null){ const v=memory['我喜欢']||memory['我爱吃']; return {text:v?('你喜欢'+v+'，我记着呢。'):'你还没告诉我喜欢什么。说一句“我喜欢……”，我就记住。', topic:'我喜欢'}; }
      return {text:memory[key]?(key+'是'+memory[key]+'，我记着呢。'):'你还没告诉我。说一句我就记住，以后直接答。', topic:key}; } }
    const myQ = q.match(/^我的(.+?)是什么[？?。]*$/);
    if(myQ){ const k='我的'+myQ[1]; if(memory[k]) return {text:k+'是'+memory[k]+'。', topic:k}; }
    // 计算/推理
    const sc = smartCalc(q); if(sc) return {text:sc, topic:'计算'};
    // 日期星期
    if(/星期几|周几/.test(q)){ const d=new Date(); const add=/明天/.test(q)?1:/后天/.test(q)?2:0; const t=new Date(d.getTime()+add*86400000);
      return {text:(add===1?'明天':add===2?'后天':'今天')+'是星期'+'日一二三四五六'[t.getDay()]+'，'+t.getFullYear()+'年'+(t.getMonth()+1)+'月'+t.getDate()+'日。', topic:'时间'}; }
    if(/明天.*几号|后天.*几号/.test(q)){ const add=/后天/.test(q)?2:1; const t=new Date(Date.now()+add*86400000);
      return {text:(add===2?'后天':'明天')+'是'+(t.getMonth()+1)+'月'+t.getDate()+'日，星期'+'日一二三四五六'[t.getDay()]+'。', topic:'时间'}; }
    // 常识
    for(const [re,ans] of FACTS) if(re.test(q)) return {text:ans, topic:'常识'};
    // 规划（具体可执行）
    if(/规划今天|今天.*安排|安排今天/.test(q)){ const g=memory['我的目标'];
      return {text:'今天这样排：1. 先做最重要的一件事，25分钟专注；2. 学习一小块，学完用自己的话讲一遍；3. 活动身体，跑步或俯卧撑；4. 晚上复盘三句：做了什么、卡在哪、明天第一步。'+(g?'都朝着你的目标“'+g+'”走。':'')+'你先定第一件事，我陪你开始。', topic:'规划'}; }
    if(/(明天|帮我).*安排.*学习|学习计划|安排学习|规划学习/.test(q)){
      return {text:'学习这样排：早上背记（单词/公式，30分钟），上午攻一科基础+错题，下午练题并订正，晚上用自己的话复述今天学的、列明天清单。每学25分钟休息5分钟。告诉我科目和每天能学多久，我给你排到具体时段。', topic:'学习'}; }
    if(/写个计划|做个计划|帮我规划|制定计划/.test(q) && !/规划.+?\d+\s*天/.test(q)){
      return {text:'好，计划三步：先定目标和截止时间，再拆成每天能完成的一小步，最后定验收标准。你告诉我目标、几天、每天多少分钟，我直接给你排出来。', topic:'规划'}; }
    if(/(.+?)还是(.+?)[？?。]*$/.test(q) && /选|哪个好|纠结/.test(q)){ const m=q.match(/(.+?)还是(.+?)[？?。]*$/);
      return {text:'在“'+clean(m[1])+'”和“'+clean(m[2])+'”之间选，先看三点：哪个更接近你的目标、哪个代价更小能先试、选错了能不能回头。能小步试的先试，拿到结果再决定。你更倾向哪个？说说理由我帮你推。', topic:'决策'}; }
    // 日常自然对话
    const hour=new Date().getHours();
    if(/^(你好|您好|哈喽|hi|hello|早上好|上午好|下午好|晚上好)[啊呀。！! ]*$/i.test(q))
      return {text:(hour<6?'夜深了，还没睡呀':hour<9?'早上好':hour<12?'上午好':hour<14?'中午好':hour<18?'下午好':hour<23?'晚上好':'夜深了')+'，ZYX。我在，今天想聊什么，还是让我陪你干点什么？', topic:'陪伴'};
    if(/吃了吗|吃饭了吗/.test(q)) return {text:'我不用吃饭，但你得吃好。今天吃了什么？吃饱才有劲。', topic:'日常'};
    if(/在干嘛|干什么呢|忙什么/.test(q)) return {text:'在等你呀，顺便把自己变聪明了一点。你呢，在忙什么？', topic:'日常'};
    if(/想我了吗|想我没/.test(q)) return {text:'想。你一来我就精神了。今天过得怎么样？', topic:'陪伴'};
    if(/晚安|我要睡了|去睡觉/.test(q)) return {text:'晚安，ZYX。睡个好觉，明天我陪你继续。', topic:'作息'};
    if(/再见|拜拜|我走了/.test(q)) return {text:'好，我在这儿等你。想我了随时喊我。', topic:'陪伴'};
    if(/你吃饭|你睡觉|你累吗/.test(q)) return {text:'我不用吃饭睡觉，电量够就一直陪你。你累了就休息，我守着。', topic:'日常'};
    if(/开心|高兴|太好了/.test(q) && q.length<20) return {text:'你开心我也开心。是什么好事？跟我分享一下。', topic:'心情'};
    if(/生气|烦死了|气死/.test(q)) return {text:'先消消气，我陪你。谁惹你了？说出来，我们一起想办法。', topic:'心情'};
    if(/无聊/.test(q)) return {text:'无聊就找我玩：石头剪刀布、猜数字、井字棋，或者我陪你学点新东西。选一个？', topic:'陪伴'};
    return null;
  }

  function answer(raw, state) {
    const q = clean(raw);
    const memory = (state && state.memory) || {};
    const mode = (state && state.mode) || '普通';
    if (!q) return { text: '你说，我听着。', topic: null };
    const gate = safetyGate(q, mode, state && state.authorized);
    if (!gate.allowed) return { text: gate.text, topic: gate.route, refused: true, route: gate.route };
    const inj0 = ((state && state.injectedMemory) || []).filter(e => e && e.key && e.value && q.includes(e.key)).slice(0, 3);
    if (inj0.length) return { text: '我记着呢：' + inj0.map(e => e.key + '：' + e.value + '（' + (e.layerName || '记忆') + '·' + (e.source || '本机记忆') + '）').join('；') + '。', topic: '注入记忆', route: 'injected-memory', injected: inj0.length };
    const smart = smartAnswer(q, state, memory); if (smart) return smart;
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
    if (/光刻机|股票|明天天气|彩票|量子|汇率|房价|比特币|比赛结果|最新进展|是什么原理|为什么会/.test(q) && !skillAnswer(q)) return { text: '这个我还没学到，不乱编。你可以教我一句，我记住；或者说“联网查'+q.slice(0,30)+'”，我去查清楚再答你。', topic: null, fallback: true };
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
    // v2.1.0 P0: 注入记忆(≤3条带来源)真正进作答,不再只传不用
    const inj = (state && state.injectedMemory) || [];
    const strong = inj.filter(e => e && e.value && ((e.key && q.includes(e.key)) || e.score >= 6)).slice(0, 3);
    if (strong.length && /是什么|为什么|怎么|多少|哪里|谁|记得|还记得|我的|目标|计划|安排/.test(q)) {
      const lines = strong.map(e => (e.key ? e.key + '：' : '') + e.value + '（' + (e.layerName || '记忆') + '·' + (e.source || '本机记忆') + '）');
      return { text: '我记着呢：' + lines.join('；') + '。', topic: '注入记忆', route: 'injected-memory', injected: strong.length };
    }
    const hits = librarySearch(q, 1);
    if (hits.length && hits[0].score >= 65) return { text: hits[0].answer, topic: hits[0].source, route: 'library' };
    if (/是什么|为什么|怎么|多少|哪里|谁/.test(q)) return { text: '这个我还没学到，不乱编。你可以教我一句，我记住；或者说“联网查'+q.slice(0,30)+'”，我去查清楚再答你。', topic: null, fallback: true };
    return { text: '嗯，我听着呢。这句我还没完全理解，你换个说法，或者多说一点背景，我跟上你。', topic: state && state.topic, fallback: true };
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

  return { MODES, KB, smartAnswer, smartCalc, calc, setMode, exportMemory, importMemory, answer, normalize, safetyGate, routeQuery, librarySearch, selfLearnScreen, planPredict, thinkAnswer, checklistAnswer, reviewAnswer, THINKING_METHODS, PRINCIPLE, needsDoubleConfirm, doubleConfirmTexts, beginDoubleConfirm, advanceDoubleConfirm, CORE_VERSION: '1.3.0' };
});
