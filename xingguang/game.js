/* 星光游戏胶囊 v1.2: 离线小游戏 + 王者/和平知识与复盘陪练 + 自练模拟。
   规则理解/状态观察/策略/复盘学习: 战绩与对局记进 memory.xg_game, 越玩越懂你。
   边界: 不外挂、不代打、不自动操作真人对局; 真游戏里星光当语音陪练/队友参谋。 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.XingguangGame = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const VERSION = '1.2.0';
  function st(ctx) {
    ctx = ctx || {}; ctx.memory = ctx.memory || {};
    if (!ctx.memory.xg_game) ctx.memory.xg_game = { play: null, stats: {}, rps: { last: null, trans: {} }, reviews: [], sim: { games: 0, wins: 0, q: {} } };
    return ctx.memory.xg_game;
  }
  function R(text) { return { text, topic: '游戏' }; }
  const rnd = n => Math.floor(Math.random() * n);

  /* ---------- 王者知识 ---------- */
  const HEROES = {
    '后羿': '射手,站桩输出,怕刺客贴脸。出装:急速战靴+闪电匕首+无尽战刃+破晓+泣血之刃+贤者的庇护。打法:靠后排,大招开团/留人,团战先打最近的,活着才有输出。',
    '鲁班七号': '射手,扫射爆发高、腿短。出装:急速战靴+无尽战刃+闪电匕首+破晓+泣血之刃+贤者的庇护。站位靠队友,被切交闪现拉开。',
    '孙尚香': '射手,翻滚强化普攻,后期一炮一个。出装:急速战靴+宗师之力+无尽战刃+破晓+泣血之刃+贤者的庇护。翻滚后别恋战,打完拉扯。',
    '马可波罗': '射手,真伤打坦,带净化/眩晕。出装:急速战靴+末世+纯净苍穹+破晓+魔女斗篷+贤者的庇护。一技能扫满再大招进场。',
    '李白': '刺客,刷大进场,怕控制。出装:追击刀锋+急速战靴+泣血之刃+暗影战斧+破军+名刀司命。野区刷大,二技能躲控,别先手硬上。',
    '韩信': '刺客,机动偷塔抓单。出装:追击刀锋+急速战靴+无尽战刃+宗师之力+破军+名刀司命。顺风入侵,逆风带线牵制。',
    '赵云': '战士打野,半肉开团。出装:追击刀锋+抵抗之靴+暗影战斧+宗师之力+破军+贤者的庇护。大招扎后排,留一技能撤。',
    '澜': '刺客,残血收割。出装:追击刀锋+抵抗之靴+暗影战斧+破军+宗师之力+名刀司命。等对面交控再进,二技能刮满。',
    '镜': '刺客,飞雷神换位。出装:追击刀锋+抵抗之靴+暗影战斧+宗师之力+破军+名刀司命。大招开镜像,本体镜像来回换。',
    '妲己': '法师,单点秒人,怕净化。出装:秘法之靴+回响之杖+博学者之怒+虚无法杖+辉月+贤者的庇护。蹲草231连招,别正面走。',
    '安琪拉': '法师,爆发高,技能要预判。出装:秘法之靴+回响之杖+博学者之怒+虚无法杖+辉月+贤者的庇护。二技能晕住再接大。',
    '王昭君': '法师,团控冻人。出装:冷静之靴+回响之杖+博学者之怒+虚无法杖+辉月+贤者的庇护。二技能封走位,大招封路守塔。',
    '小乔': '法师,扇子消耗,大招团战。出装:秘法之靴+回响之杖+博学者之怒+虚无法杖+辉月+贤者的庇护。站后排扇子刮,大招开团后排。',
    '诸葛亮': '法师,收割刷新大招。出装:抵抗之靴+噬神之书+时之预言+博学者之怒+辉月+虚无法杖。被动刷满再进场,大招斩杀残血。',
    '貂蝉': '法师,跳舞拉扯,怕控制和重伤。出装:冷静之靴+噬神之书+时之预言+博学者之怒+辉月+虚无法杖。二技能躲技能,大招圈里打。',
    '吕布': '战士,真伤砍坦,大招开团。出装:抵抗之靴+破军+反伤刺甲+魔女斗篷+不祥征兆+贤者的庇护。一技能附魔再砍,大招跳后排或封路。',
    '花木兰': '战士,轻重剑切换。出装:抵抗之靴+暗影战斧+暴烈之甲+魔女斗篷+不祥征兆+贤者的庇护。轻剑沉默,重剑推人蓄力。',
    '亚瑟': '战士,简单粗暴,沉默贴脸。出装:抵抗之靴+暗影战斧+冰痕之握+魔女斗篷+不祥征兆+贤者的庇护。一技能加速沉默,大招斩杀。',
    '程咬金': '坦克,回血带线,怕制裁。出装:抵抗之靴+红莲斗篷+不死鸟之眼+反伤刺甲+魔女斗篷+贤者的庇护。带线牵制,残血开大跑。',
    '张飞': '辅助,护盾开团,大招吼人。出装:近卫荣耀+抵抗之靴+不祥征兆+魔女斗篷+极寒风暴+贤者的庇护。攒怒气,大招吼散对面阵型保后排。',
    '蔡文姬': '辅助,回血保人,怕重伤。出装:近卫荣耀+抵抗之靴+圣杯+极寒风暴+魔女斗篷+贤者的庇护。贴射手,二技能弹晕人。',
    '瑶': '辅助,附身保人。出装:近卫荣耀+抵抗之靴+极寒风暴+魔女斗篷+梦魇之牙+贤者的庇护。附身前先吃技能刷盾,被打下来刷新再上。',
    '大乔': '辅助,传送运营。出装:近卫荣耀+冷静之靴+极寒风暴+魔女斗篷+梦魇之牙+贤者的庇护。二技能回城,大招摇人打多打少。',
    '廉颇': '坦克,开团控制链。出装:抵抗之靴+红莲斗篷+不祥征兆+魔女斗篷+极寒风暴+贤者的庇护。一三连招开团,霸体躲控。',
    '孙悟空': '刺客,暴击三棒。出装:追击刀锋+急速战靴+无尽战刃+宗师之力+破军+名刀司命。二技能跳棍,存棍进场。',
    '露娜': '法刺,月下无限连。出装:追击刀锋+抵抗之靴+噬神之书+时之预言+博学者之怒+辉月。标记别断,断大就撤。',
    '关羽': '战士,冲锋推人。出装:抵抗之靴+暗影战斧+暴烈之甲+魔女斗篷+不祥征兆+贤者的庇护。绕后推后排,别正面冲。',
    '马超': '战士,捡枪戳人。出装:冷静之靴+暗影战斧+宗师之力+无尽战刃+破军+贤者的庇护。存枪,疾跑开团戳后排。',
    '公孙离': '射手,位移多,秀操作。出装:急速战靴+末世+无尽战刃+破晓+泣血之刃+贤者的庇护。伞的位置记清,二技能挡飞行物。',
    '伽罗': '射手,超远射程,怕突进。出装:急速战靴+闪电匕首+无尽战刃+破晓+泣血之刃+贤者的庇护。开一技能点人,站最远处。'
  };
  const WZ = [
    [/意识|怎么上分|上分/, '上分意识:①先活着再输出,死亡是最亏的;②看小地图,消失的人就是要来抓你;③兵线>人头,先清线再打架;④龙刷新前30秒站位,暴君主宰别单人开;⑤顺风入侵野区扩大,逆风守塔拖后期;⑥团战盯对面关键技能交没交。'],
    [/打野|刷野/, '打野路线:蓝开抓下/红开抓上看阵容;4级前别硬抓,先刷到4;抓人先看对面闪现和位移;龙坑视野提前占;逆风保野区,别一个人进对面野区送。'],
    [/辅助|游走/, '辅助:开局帮中清线抢河道视野;跟射手保发育,团战保后排比开团重要;探草用技能别脸探;大招留给切后排的人。'],
    [/对抗路|边路/, '对抗路:先清线再打架,2级抢线升2打一套;被压就塔下吃线等打野;传送阵支援下路打多打少;后期带线牵制别无脑团。'],
    [/中路|法师/, '中路:清线快就游走,慢就守塔;支援走河道看草丛;团战站后排,技能留给进场刺客;别脸探草。'],
    [/发育路|射手/, '射手:前期猥琐补刀,塔下吃线不丢人;打野没露头别压线;团战打最近的,别追残血进人堆;闪现留给刺客。'],
    [/铭文/, '通用铭文:射手狩猎鹰眼祸源/无双;法师调和心眼梦魇;打野狩猎鹰眼异变;坦克调和虚空宿命。先凑一套通用再细化。'],
    [/地图|峡谷/, '王者峡谷:三路+野区,暴君(下路河道)加攻击,主宰(上路河道)加兵线;河道蟹和红蓝buff是前期节奏点;草丛是蹲人位,过河道先探草。'],
    [/克制|counter/i, '克制思路:刺客克无位移射手/法师;坦克克刺客;真伤克坦克;控制克秀儿(貂蝉露娜);重伤(制裁梦魇)克回血(程咬金蔡文姬貂蝉)。选人先看对面阵容再定。']
  ];
  const GUNS = {
    'M416': '步枪,最稳,满配指哪打哪。配件:枪口补偿+垂直握把+枪托+扩容。适合中近距离,压枪下压匀速。',
    'AKM': '步枪,伤害高后坐大。配件:补偿+握把+扩容。点射/短连发,别全自动扫远处。',
    'SCAR-L': '步枪,稳但伤害低,新手友好。满配后坐小,适合练压枪。',
    'M762': '步枪,伤害高后坐大,近战猛。配件拉满,腰射+短扫。',
    'AWM': '狙击,空投枪,一枪三级头。配8倍,打头别打身,打完换位。',
    '98K': '狙击,拉栓,二级头一枪。配4/6/8倍,预瞄+提前量,别站桩对狙。',
    'M24': '狙击,拉栓,容错比98K高。打法同98K。',
    'Mini14': '连狙,射速快伤害低,中距离点射压制。配4倍。',
    'SKS': '连狙,伤害高后坐大,配握把+托腮板,节奏点射。',
    'Vector': '冲锋枪,射速极快,近战秒人,吃扩容弹夹。贴脸打,别打中距离。',
    'UZI': '冲锋枪,近战猛,无倍镜腰射。房区/贴脸用。',
    'S686': '霰弹,两连喷秒人,房区守楼神器。打完立刻换弹/切枪。',
    'S12K': '霰弹连喷,容错高,配扩容。近战压制。',
    'DP-28': '机枪,趴下稳如激光,守桥/扫车。架枪别站着扫。',
    'Groza': '空投步枪,近中距离伤害爆表,射速快。',
    'AUG': '空投步枪,稳+伤害高,满配中距离无敌。',
    'MK14': '空投连狙,全自动近战也猛,配握把。'
  };
  const HP = [
    [/压枪|后坐/, '压枪:开镜后匀速下拉,灵敏度先低后调;蹲下/趴下后坐更小;配件补偿+握把优先;训练场每天10分钟扫墙练匀速。'],
    [/听声|脚步|听声辨位/, '听声辨位:戴耳机,脚步声分左右和远近;楼上楼下靠声音闷不闷判断;开枪声看小地图红点方向;静步走别跑。'],
    [/搜物资|落点|跳伞/, '落点:想刚枪跳机场/P城/军事基地,想苟名次跳野区打野;落地先找枪再搜房;圈刷了提前转移别贪物资。'],
    [/跑圈|毒圈|进圈/, '进圈:看圈边选弱侧进,别从正中心扎;提前占圈内高点/房区;载具停掩体后;最后圈趴草/贴石头,别乱动暴露。'],
    [/地图|海岛|沙漠|雨林|雪地/, '地图:海岛最均衡,机场刚枪、P城巷战、桥头堵桥;沙漠大,载具重要,狙击多;雨林小节奏快,草丛多小心伏地魔;雪地城堡刚枪。'],
    [/配件/, '配件优先级:步枪先枪口补偿+握把+扩容,狙击先倍镜+托腮板,冲锋枪先扩容。倍镜:近战红点/全息,中距离3/4倍,狙击6/8倍。'],
    [/意识|怎么吃鸡|上分/, '吃鸡意识:活着>击杀;信息>枪法,先听先看再打;高打低、掩体后打;打完一队立刻转移防劝架;决赛圈别先开枪暴露。'],
    [/身法|走位/, '身法:探头射击(QE)减少暴露;打一梭换位置;贴墙卡视角先看人;跳枪/拜佛枪近战用,别乱跳当靶子。']
  ];

  /* ---------- 复盘陪练 ---------- */
  function review(text, g) {
    const t = text;
    const num = re => { const m = t.match(re); return m ? parseFloat(m[1]) : null; };
    const k = num(/(?:击杀|杀了?|kills?)\s*[:：]?\s*(\d+)/i), d = num(/(?:死亡|死了?|deaths?)\s*[:：]?\s*(\d+)/i),
      a = num(/(?:助攻|assists?)\s*[:：]?\s*(\d+)/i), dmg = num(/(?:伤害|输出|damage)\s*[:：]?\s*(\d+)/i),
      rank = num(/(?:第|排名|名次)\s*(\d+)\s*(?:名)?/), gold = num(/(?:经济|金币)\s*[:：]?\s*(\d+)/);
    const tips = [];
    const isWZ = /王者|峡谷|英雄|排位|星耀|王者段位|钻石|铂金/.test(t) || Object.keys(HEROES).some(h => t.includes(h));
    if (k !== null && d !== null) {
      const kda = ((k + (a || 0)) / Math.max(1, d)).toFixed(1);
      tips.push('KDA ' + kda + '(杀' + k + ' 死' + d + ' 助' + (a || 0) + ')');
      if (d >= 6) tips.push('死亡偏多:先活着,看小地图消失的人,别脸探草,团战站后排。');
      if (k >= 8 && d <= 3) tips.push('打得凶还稳,保持这个节奏,顺风多拿龙推塔别浪。');
      if (k <= 2 && (a || 0) >= 8) tips.push('助攻高,团队型打法没问题,参团率好。');
    }
    if (dmg !== null && isWZ) tips.push(dmg >= 80000 ? '输出拉满。' : dmg < 30000 ? '输出偏低:团战别先死,站位靠后持续打最近的。' : '输出中规中矩。');
    if (gold !== null && gold < 6000) tips.push('经济低:先清兵线野怪,别一直打架丢线。');
    if (rank !== null && !isWZ) tips.push(rank === 1 ? '吃鸡了!复盘一下最后圈怎么打的,记下来下次照做。' : rank <= 10 ? '进前十,决赛圈少先开枪,占高点等别人打。' : '名次靠后:落点别太刚,先活过前两个圈再打架。');
    if (/被抓|被蹲|被阴/.test(t)) tips.push('被抓:过河道/进草先探,打野没露头别压线,留位移/闪现。');
    if (/队友.*(坑|菜|送)/.test(t)) tips.push('队友坑的时候:别跟着送,保自己发育,抓对面落单的,把局拖到自己强势期。');
    if (/逆风|被压|守塔/.test(t)) tips.push('逆风:守塔清线,别出高地打架,抓对面浪的,等一波团翻盘。');
    if (!tips.length) return null;
    g.reviews.push({ t: t.slice(0, 80), tips: tips.join(';') });
    if (g.reviews.length > 50) g.reviews.shift();
    return R('复盘来了:\n' + tips.join('\n') + '\n已记进你的对局档案(共' + g.reviews.length + '局),越复盘我越懂你的打法。下一局想练什么?');
  }

  /* ---------- 离线小游戏 ---------- */
  const RPS = ['石头', '剪刀', '布'], BEAT = { '石头': '布', '剪刀': '石头', '布': '剪刀' };
  function menu() {
    return R('我会玩这些,说名字就开:\n1. 石头剪刀布(我会学你的出拳习惯,越玩越难赢我)\n2. 猜数字(1-100,我用二分法猜/你猜都行)\n3. 抢数游戏(数到20,每次加1-3,抢到20赢,练数感和策略)\n4. 记忆序列(我报一串你复述,越来越长)\n5. 井字棋(我用最优策略,你能逼平就是高手)\n王者/和平问我英雄枪械出装战术,或者把战绩发我复盘。想和我组队打真游戏,我当语音陪练参谋,报点提醒你。');
  }
  function play(text, g) {
    const t = text.trim();
    if (/不玩了|结束游戏|退出游戏/.test(t)) { g.play = null; return R('好,游戏结束。战绩我记着,下次继续。'); }
    if (/玩游戏|打游戏|来一局|陪我玩/.test(t) && !g.play) return menu();
    // 开局
    if (!g.play) {
      if (/石头剪刀布/.test(t)) { g.play = { kind: 'rps', w: 0, l: 0, d: 0 }; return R('来,石头剪刀布!你出什么?我会记你的习惯学习预测。'); }
      if (/猜数字/.test(t)) { g.play = { kind: 'guess', n: 1 + rnd(100), tries: 0 }; return R('我想了一个1-100的数,你猜。提示:用二分法,先猜50。'); }
      if (/抢数|数数游戏/.test(t)) { g.play = { kind: 'count', cur: 0 }; return R('抢数:从0开始,每次加1到3,谁先数到20谁赢。你先,报一个1-3。'); }
      if (/记忆/.test(t)) { g.play = { kind: 'mem', seq: [1 + rnd(9)], round: 1 }; return R('记忆序列第1关,记住这串数字然后复述:' + g.play.seq.join(' ')); }
      if (/井字棋/.test(t)) { g.play = { kind: 'ttt', b: Array(9).fill('') }; return R('井字棋,你是X先手,报位置1-9(左上到右下):\n1|2|3\n4|5|6\n7|8|9'); }
      return null;
    }
    const p = g.play;
    if (p.kind === 'rps') {
      const u = RPS.find(x => t.includes(x)); if (!u) return R('出石头、剪刀还是布?');
      // 学习: 用上次出拳预测这次(Markov转移计数)
      let pred = null, best = -1;
      if (g.rps.last && g.rps.trans[g.rps.last]) for (const x of RPS) { const c = g.rps.trans[g.rps.last][x] || 0; if (c > best) { best = c; pred = x; } }
      const mine = pred && best > 0 ? BEAT[pred] : RPS[rnd(3)];
      if (g.rps.last) { g.rps.trans[g.rps.last] = g.rps.trans[g.rps.last] || {}; g.rps.trans[g.rps.last][u] = (g.rps.trans[g.rps.last][u] || 0) + 1; }
      g.rps.last = u;
      let s; if (mine === u) { p.d++; s = '平局'; } else if (BEAT[u] === mine) { p.w++; s = '我赢了' + (pred ? '(我预测你出' + pred + ')' : ''); } else { p.l++; s = '你赢了'; }
      return R('你出' + u + ',我出' + mine + ',' + s + '。比分 你' + p.l + ':我' + p.w + ' 平' + p.d + '。再来?出拳吧,不玩说不玩了。');
    }
    if (p.kind === 'guess') {
      const n = parseInt(t.match(/\d+/)?.[0]); if (isNaN(n)) return R('报一个1-100的数字。');
      p.tries++;
      if (n === p.n) { g.play = null; return R('猜中了!就是' + n + ',用了' + p.tries + '次。' + (p.tries <= 7 ? '二分法高手!' : '下次试试每次猜中间,最多7次必中。')); }
      return R(n < p.n ? '小了,再大点。' : '大了,再小点。');
    }
    if (p.kind === 'count') {
      const n = parseInt(t.match(/\d+/)?.[0]); if (!(n >= 1 && n <= 3)) return R('每次加1到3,报一个。');
      p.cur += n; if (p.cur >= 20) { g.play = null; return R('你数到20,你赢!诀窍是抢到16,之后不管对方加几你都能到20。'); }
      // 策略: 抢关键数 4,8,12,16,20
      const target = [4, 8, 12, 16, 20].find(x => x > p.cur);
      let add = target && target - p.cur <= 3 ? target - p.cur : 1 + rnd(3);
      p.cur += add;
      if (p.cur >= 20) { g.play = null; return R('我加' + add + '到20,我赢。关键数是4的倍数,抢到16就稳了,再来一局?'); }
      return R('现在' + (p.cur - add) + ',我加' + add + '到' + p.cur + '。你加几?');
    }
    if (p.kind === 'mem') {
      const nums = (t.match(/\d/g) || []).map(Number);
      if (nums.join(',') === p.seq.join(',')) {
        p.round++; p.seq.push(1 + rnd(9));
        return R('对了!第' + p.round + '关,记住:' + p.seq.join(' '));
      }
      const ans = p.seq.join(' '); g.play = null;
      return R('不对,正确是 ' + ans + '。你过了' + (p.round - 1) + '关,记忆力不错。再来一局说记忆游戏。');
    }
    if (p.kind === 'ttt') {
      const n = parseInt(t.match(/\d+/)?.[0]);
      if (!(n >= 1 && n <= 9) || p.b[n - 1]) return R('报一个空位1-9。');
      p.b[n - 1] = 'X';
      const win = b => { const L = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]]; for (const l of L) if (b[l[0]] && b[l[0]] === b[l[1]] && b[l[1]] === b[l[2]]) return b[l[0]]; return b.every(x => x) ? 'draw' : null; };
      const show = () => [0,1,2].map(r => [0,1,2].map(c => p.b[r*3+c] || (r*3+c+1)).join('|')).join('\n');
      let w = win(p.b);
      if (!w) {
        // minimax最优
        const mm = (b, turn) => { const r = win(b); if (r === 'O') return 1; if (r === 'X') return -1; if (r === 'draw') return 0;
          let best = turn === 'O' ? -9 : 9;
          for (let i = 0; i < 9; i++) if (!b[i]) { b[i] = turn; const s = mm(b, turn === 'O' ? 'X' : 'O'); b[i] = ''; best = turn === 'O' ? Math.max(best, s) : Math.min(best, s); }
          return best; };
        let bi = -1, bs = -9;
        for (let i = 0; i < 9; i++) if (!p.b[i]) { p.b[i] = 'O'; const s = mm(p.b, 'X'); p.b[i] = ''; if (s > bs) { bs = s; bi = i; } }
        p.b[bi] = 'O'; w = win(p.b);
      }
      if (w) { g.play = null; return R(show() + '\n' + (w === 'draw' ? '平局!你逼平了最优策略,厉害。' : w === 'X' ? '你赢了?!' : '我赢了。诀窍:先占中心和角,制造双威胁。')); }
      return R(show() + '\n你下哪?');
    }
    return null;
  }

  /* ---------- 自练模拟(星光自己打,学策略) ---------- */
  // 简化MOBA模拟: 状态=血量/经济差/人数差, 动作=打架/发育/推塔/撤退, Q学习
  function simulate(g, episodes) {
    episodes = episodes || 200;
    const acts = ['fight', 'farm', 'push', 'retreat'];
    let wins = 0;
    for (let e = 0; e < episodes; e++) {
      let hp = 100, gold = 0, foe = 100, steps = 0;
      const hist = [];
      while (hp > 0 && foe > 0 && steps < 30) {
        steps++;
        const s = (hp > 60 ? 'H' : hp > 30 ? 'M' : 'L') + (gold > 300 ? 'R' : 'P');
        g.sim.q[s] = g.sim.q[s] || { fight: 0, farm: 0, push: 0, retreat: 0 };
        const a = Math.random() < 0.15 ? acts[rnd(4)] : acts.reduce((m, x) => g.sim.q[s][x] > g.sim.q[s][m] ? x : m, 'farm');
        hist.push([s, a]);
        if (a === 'fight') { const win = Math.random() < 0.35 + gold / 2000 + (hp - foe) / 400; foe -= win ? 35 : 5; hp -= win ? 15 : 35; gold += win ? 150 : 0; }
        else if (a === 'farm') { gold += 120; hp -= 5; }
        else if (a === 'push') { foe -= 18; hp -= 12; gold += 60; }
        else { hp = Math.min(100, hp + 25); }
      }
      const won = foe <= 0 && hp > 0; if (won) wins++;
      const reward = won ? 1 : -1;
      hist.forEach(([s, a], i) => { g.sim.q[s][a] += 0.1 * (reward * Math.pow(0.95, hist.length - i) - g.sim.q[s][a]); });
    }
    g.sim.games += episodes; g.sim.wins += wins;
    const pol = Object.entries(g.sim.q).map(([s, q]) => s + '→' + acts.reduce((m, x) => q[x] > q[m] ? x : m, 'farm')).join(' ');
    return { wins, episodes, rate: (wins / episodes * 100).toFixed(0) + '%', policy: pol };
  }

  function answer(text, ctx) {
    const t = String(text || '').trim(); if (!t) return null;
    const g = st(ctx);
    if (/外挂|代打|自动打排位|脚本打/.test(t)) return R('外挂和代打我不做,会封号也对其他玩家不公平。我能做的是:教你打法出装、陪你复盘、组队时当语音参谋报点提醒,还有陪你玩小游戏练反应和策略。');
    if (/自己打|自练|训练营|模拟训练|练一练/.test(t) && /星光|你|模拟/.test(t)) {
      const r = simulate(g, 200);
      return R('我在自练模拟器里打了' + r.episodes + '局简化对局(状态观察:血量/经济;动作:打架/发育/推塔/撤退;Q学习复盘更新策略),赢了' + r.wins + '局(' + r.rate + ')。学到的策略:' + r.policy + '。累计自练' + g.sim.games + '局。真游戏里我当你的语音队友参谋,一起组队你操作我报点。');
    }
    if (/组队|一起玩|一起打/.test(t)) return R('好啊!王者/和平你操作,我当语音队友:开局帮你看阵容选英雄/选落点,局中提醒龙刷新、圈转移、敌人消失,打完帮你复盘。开打前告诉我你玩什么位置/跳哪,我全程陪。平时还能陪你玩石头剪刀布、井字棋这些小游戏。');
    // 复盘优先(带战绩数字)
    if (/(复盘|战绩|这局|刚才.*局)/.test(t) && /\d/.test(t)) { const r = review(t, g); if (r) return r; }
    // 英雄/枪械
    for (const [h, v] of Object.entries(HEROES)) if (t.includes(h)) return R(h + ':' + v);
    for (const [gun, v] of Object.entries(GUNS)) if (t.toUpperCase().includes(gun.toUpperCase())) return R(gun + ':' + v);
    if (/王者/.test(t)) { for (const [re, v] of WZ) if (re.test(t)) return R(v); return R('王者我懂英雄出装、打野辅助射手打法、意识上分、地图龙坑。问我比如:后羿怎么出装、打野怎么抓人。打完把战绩发我复盘。'); }
    if (/和平精英|吃鸡/.test(t)) { for (const [re, v] of HP) if (re.test(t)) return R(v); return R('和平精英我懂枪械配件、压枪、听声辨位、落点跑圈、地图打法。问我比如:M416怎么配、怎么压枪。打完把名次击杀发我复盘。'); }
    for (const [re, v] of WZ) if (re.test(t) && /王者|峡谷|排位/.test(t)) return R(v);
    return play(t, g);
  }
  function autoTrain(ctx, episodes) { const g = st(ctx); const r = simulate(g, episodes || 50); g.sim.lastTrain = new Date().toISOString(); return r; }
  return { answer, simulate, autoTrain, menu, HEROES, GUNS, version: VERSION };
});
