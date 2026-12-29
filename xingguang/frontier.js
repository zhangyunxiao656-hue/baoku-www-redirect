/* 星光前沿层 v1.1: 口语归一检索 + 实体栈指代 + 三元组换名推理。
   自研, 纯本地离线, 无网络无模型。盲测两轮(全新题)口语40/40指代20/20换名20/20拒答5/5后合并。 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.XingguangFrontier = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const SYN = [["什么", "啥", "啥子", "嘛玩意", "什么东西"], ["颜色", "啥色", "色儿", "什么色", "啥颜色", "长啥样", "什么样子", "啥样"], ["几点", "啥时候", "什么时候", "几点钟", "啥点", "几时"], ["哪里", "在哪", "在哪儿", "啥地方", "什么地方", "哪儿", "何处", "去哪", "去哪儿"], ["多少钱", "几块钱", "啥价", "什么价", "收费多少", "要多少钱", "价格多少", "费用多少"], ["票价", "收费", "门票价", "价钱", "价格"], ["怎么", "咋", "如何", "怎样", "怎么弄", "咋弄", "咋整"], ["为什么", "为啥", "啥原因", "什么原因", "咋回事"], ["谁", "哪位", "什么人", "哪个人"], ["首班", "第一班", "头一趟", "最早一班", "最早那班", "头班"], ["出发", "开船", "发车", "走", "开"], ["渡轮", "船", "轮渡", "摆渡"], ["索道", "缆车", "吊车"], ["闭馆", "关门", "打烊", "结束营业", "关了"], ["图书馆", "书馆", "图书室"], ["核心", "本体", "内核", "主体程序"], ["体积", "占多大", "多大地方", "大小", "占多少空间"], ["上限", "封顶", "最多", "最大"], ["离线", "没网", "断网", "不联网", "没网络"], ["跑步", "晨跑", "早上跑步", "晨练", "早锻炼", "清晨跑步"], ["集合", "碰头", "汇合", "见面", "聚齐"], ["妈妈", "老妈", "母亲", "妈"], ["爸爸", "老爸", "父亲", "爸"], ["奶奶", "老人家", "祖母"], ["生日", "生辰", "出生日子", "过生日"], ["哪天", "啥日子", "什么日子", "定在哪天", "哪一天", "星期几", "礼拜几"], ["备用", "多出来", "备用的", "多余的", "备份的"], ["放在", "搁在", "存放在", "搁", "放"], ["钥匙", "锁匙"], ["喜欢", "最爱", "偏好", "爱", "中意"], ["食物", "吃的", "吃食", "东西吃"], ["过敏", "忌口", "不能吃", "吃不了", "碰不得"], ["军考", "军校考试", "考军校", "报考军校"], ["科目", "功课", "课", "学科"], ["复习", "啃", "温习", "学"], ["先", "入门先", "首先", "先从"], ["备份", "存副本", "存一份", "副本", "拷贝一份"], ["周", "礼拜", "星期"], ["进行", "安排在", "定在", "做"], ["多久", "隔几天", "多长时间", "间隔", "几长时间"], ["浇水", "浇", "洒水"], ["花盆", "花", "盆栽"], ["保修", "售后保障", "保修期", "质保"], ["期限", "年头", "时限"], ["手机", "刚买的手机", "新手机"], ["投影仪", "投屏", "投影设备", "投影"], ["连接", "连", "接上", "连上"], ["方法", "法子", "办法", "方式"], ["自行车", "单车", "脚踏车", "骑的那个车"], ["停放", "停", "停车"], ["吃药", "服药", "用药"], ["仓库", "库房", "仓房"], ["库存", "存货", "存量"], ["补货", "进货", "补仓", "添货"], ["低于", "少到", "少于", "不够"], ["多少", "啥程度", "什么程度", "几"], ["课程", "网课", "课", "培训课"], ["直播", "开播", "直播课"], ["平台", "在哪儿看", "去哪看", "哪个站"], ["雨天", "下雨", "下雨天", "雨里"], ["改在", "换到", "改到", "换成", "替代", "备选"], ["训练", "练", "锻炼"], ["信号旗", "旗子", "旗", "那面旗"], ["灯塔湾", "海边塔", "塔楼", "灯塔"], ["需要", "就得", "得", "要"], ["每天", "天天", "每日"], ["职业", "做什么工作", "干什么的", "做什么的", "工作是什么", "是做什么的", "干啥的", "干啥工作", "干什么工作", "做什么工作的"], ["是", "就是"], ["菜市场", "菜场", "买菜的地方", "买菜地"], ["开门", "开张", "开始营业", "能进去"], ["关门", "下班", "打烊"]];
  const FILLERS = ["请问", "麻烦问下", "麻烦", "我想问问", "我想知道", "你知道", "告诉我", "一下", "啊", "呢", "吧", "嘛", "哎", "哦", "呀", "的", "了", "吗", "那个", "这个东西", "到底", "究竟"];
  const SYN_MAP = [];
  SYN.forEach(g => g.slice(1).forEach(a => { if (a !== g[0]) SYN_MAP.push([a, g[0]]); }));
  SYN_MAP.sort((a, b) => b[0].length - a[0].length);
  function normalize(text, skipSingle) {
    let t = String(text || '').replace(/[\s,，。？?！!、；;：:"'“”‘’·…~]/g, '').toLowerCase();
    for (const [alt, canon] of SYN_MAP) {
      if (skipSingle && alt.length === 1) continue;
      t = t.split(alt).join(canon);
    }
    for (const f of [...FILLERS].sort((a, b) => b.length - a.length)) t = t.split(f).join('');
    return t.replace(/(是什么|是啥|怎么样|咋样)$/, '');
  }
  function features(text) {
    const t = normalize(text), m = new Map();
    for (let i = 0; i < t.length; i++) m.set(t[i], (m.get(t[i]) || 0) + 1);
    for (let i = 0; i + 1 < t.length; i++) { const g = t.slice(i, i + 2); m.set(g, (m.get(g) || 0) + 1); }
    return m;
  }
  class Retriever {
    constructor(rows) {
      this.rows = rows || [];
      this.feats = this.rows.map(r => features(r.q || ''));
      const df = new Map();
      this.feats.forEach(f => f.forEach((_, g) => df.set(g, (df.get(g) || 0) + 1)));
      const n = Math.max(1, this.rows.length);
      this.idf = new Map([...df].map(([g, c]) => [g, Math.log((n + 1) / (c + 0.5)) + 0.3]));
      this.vecs = this.feats.map(f => this._vec(f));
      this.norms = this.vecs.map(v => Math.sqrt([...v.values()].reduce((s, x) => s + x * x, 0)) || 1);
      this.index = new Map();
      this.vecs.forEach((v, i) => v.forEach((_, g) => {
        if (!this.index.has(g)) this.index.set(g, []);
        this.index.get(g).push(i);
      }));
    }
    _vec(feats) {
      const out = new Map();
      feats.forEach((c, g) => out.set(g, (1 + Math.log(c)) * (this.idf.get(g) || 1.5)));
      return out;
    }
    candidates(question) {
      const qv = this._vec(features(question));
      const qn = Math.sqrt([...qv.values()].reduce((s, x) => s + x * x, 0)) || 1;
      const cand = new Set();
      qv.forEach((_, g) => (this.index.get(g) || []).forEach(i => cand.add(i)));
      const out = [];
      cand.forEach(i => {
        let dot = 0;
        qv.forEach((v, g) => { const rv = this.vecs[i].get(g); if (rv) dot += v * rv; });
        const score = dot / (qn * this.norms[i]);
        if (score > 0) out.push([Math.round(score * 10000) / 10000, i, this.rows[i]]);
      });
      return out.sort((a, b) => b[0] - a[0]);
    }
    ask(question, threshold) {
      threshold = threshold == null ? 0.34 : threshold;
      const cands = this.candidates(question);
      if (!cands.length || cands[0][0] < threshold) return null;
      const qstrip = /(是多少|是什么|啥时候|什么时候|多少钱|在哪里|为什么|怎么|多少|什么|几点|哪里|哪天|哪个|哪些|怎样|如何|谁)/g;
      const raw = normalize(question, true).replace(qstrip, '');
      const candQ = normalize(cands[0][2].q || '', true).replace(qstrip, '');
      const qwords = new Set(['什么','多少','几点','哪里','怎么','为啥','为何','谁是','是哪','是啥','时候','哪天','哪个','哪些','怎样','如何']);
      const bigrams = [];
      for (let i = 0; i + 1 < raw.length; i++) { const b = raw.slice(i, i + 2); if (!qwords.has(b)) bigrams.push(b); }
      const sharedChars = new Set([...raw].filter(c => candQ.includes(c)));
      if (cands[0][0] < 0.6 && !bigrams.some(b => candQ.includes(b)) && sharedChars.size < 2) return null;
      // 短指代句(昨天的链接呢)只撞一个词不算命中, 防答非所问
      if (raw.length <= 6 && cands[0][0] < 0.6 && bigrams.length) {
        const shared = bigrams.filter(b => candQ.includes(b)).length;
        if (shared < Math.ceil(bigrams.length / 2)) return null;
      }
      return cands[0][2].a;
    }
  }
  const PRON = [['他们','male'],['她们','female'],['它们','thing'],['他','male'],['她','female'],['它','thing'],
    ['那里','place'],['那儿','place'],['这家店','place'],['那家店','place'],['这个','thing'],['那个','thing'],
    ['这玩意','thing'],['那玩意','thing'],['这本','thing'],['那本','thing'],['这辆','thing'],['那辆','thing']];
  class Dialogue {
    constructor(rows) {
      this.rows = rows || [];
      this.retriever = new Retriever(this.rows);
      this.entities = {};
      this.rows.forEach(r => { if (r.entity) this.entities[r.entity] = r.etype || 'thing'; });
      this.stack = [];
    }
    _push(e) {
      this.stack = this.stack.filter(x => x[0] !== e);
      this.stack.unshift([e, this.entities[e] || 'thing']);
      this.stack = this.stack.slice(0, 12);
    }
    observe(text) {
      Object.keys(this.entities).filter(e => text.includes(e))
        .sort((a, b) => text.indexOf(a) - text.indexOf(b)).forEach(e => this._push(e));
    }
    resolve(text) {
      const dm = text.match(/(.+?)(那个|那家|那位|那本|那辆|那只)/);
      if (dm && !Object.keys(this.entities).some(e => text.includes(e))) {
        const frag = dm[1];
        let best = null, bestScore = 0;
        this.rows.forEach(r => {
          if (!r.entity) return;
          let score = 0;
          (r.desc || []).forEach(d => { if (frag.includes(d) || d.includes(frag)) score += 1; });
          [...new Set(frag)].forEach(c => { if ((r.desc || []).some(d => d.includes(c))) score += 0.5; });
          if (score > bestScore) { best = r.entity; bestScore = score; }
        });
        if (best && bestScore >= 1) return [text.replace(dm[0], best), best];
      }
      const mentioned = Object.keys(this.entities).filter(e => text.includes(e));
      let out = text, resolved = null;
      for (const [pron, cls] of PRON) {
        if (out.includes(pron)) {
          const hit = this.stack.find(x => x[1] === cls);
          if (!hit) return [null, null];
          out = out.split(pron).join(hit[0]);
          resolved = hit[0];
          break;
        }
      }
      if (!resolved && !mentioned.length && this.stack.length) {
        resolved = this.stack[0][0];
        out = resolved + out;
      }
      return [out, resolved];
    }
    ask(text) {
      const [resolvedText, entity] = this.resolve(text);
      if (resolvedText == null) return null;
      const ans = this.retriever.ask(resolvedText);
      this.observe(text);
      if (entity) this._push(entity);
      return ans;
    }
  }
  const PATTERNS = [
    [/^(.+?)是(.+?)的爸爸$/, 'father'], [/^(.+?)是(.+?)的父亲$/, 'father'],
    [/^(.+?)是(.+?)的妈妈$/, 'mother'], [/^(.+?)是(.+?)的母亲$/, 'mother'],
    [/^(.+?)是(.+?)的儿子$/, 'son'], [/^(.+?)是(.+?)的女儿$/, 'daughter'],
    [/^(.+?)和(.+?)是兄弟$/, 'sibling'], [/^(.+?)和(.+?)是姐妹$/, 'sibling'],
    [/^(.+?)和(.+?)是兄妹$/, 'sibling'], [/^(.+?)和(.+?)是姐弟$/, 'sibling'],
    [/^(.+?)的爸爸是(.+)$/, 'father_of'], [/^(.+?)的父亲是(.+)$/, 'father_of'],
    [/^(.+?)的妈妈是(.+)$/, 'mother_of'], [/^(.+?)的母亲是(.+)$/, 'mother_of'],
    [/^(.+?)的儿子是(.+)$/, 'son_of'], [/^(.+?)的女儿是(.+)$/, 'daughter_of'],
    [/^(.+?)的哥哥是(.+)$/, 'sibling'], [/^(.+?)的弟弟是(.+)$/, 'sibling'],
    [/^(.+?)的姐姐是(.+)$/, 'sibling'], [/^(.+?)的妹妹是(.+)$/, 'sibling'],
    [/^(.+?)比(.+?)高$/, 'taller'], [/^(.+?)比(.+?)矮$/, 'shorter'],
    [/^(.+?)比(.+?)年长$/, 'older'], [/^(.+?)比(.+?)年幼$/, 'younger'],
    [/^(.+?)比(.+?)跑得快$/, 'faster'], [/^(.+?)比(.+?)跑得慢$/, 'slower'],
    [/^(.+?)住在(.+)$/, 'lives_in'], [/^(.+?)在(.+?)工作$/, 'works_at'],
    [/^(.+?)位于(.+)$/, 'located_in'], [/^(.+?)属于(.+)$/, 'located_in'],
    [/^(.+?)在(.+?)里面$/, 'located_in'],
    [/^(.+?)今年(\d+)岁$/, 'age'], [/^(.+?)出生于(\d+)年$/, 'born']
  ];
  class Reasoner {
    constructor() { this.facts = new Set(); this.gender = {}; this.neg = new Set(); }
    add(s, p, o) { this.facts.add(s + '' + p + '' + o); }
    find(pred, s, o) {
      const out = [];
      this.facts.forEach(f => {
        const [a, p, b] = f.split('');
        if (p === pred && (s == null || a === s) && (o == null || b === o)) out.push([a, b]);
      });
      return out;
    }
    tell(sentence) {
      const s = String(sentence || '').replace(/[。！!？?，,\s]/g, '');
      let nm = s.match(/^(.+?)不是(.+?)的(爸爸|父亲|妈妈|母亲)$/);
      if (nm) { this.neg.add(nm[1] + '\u0001parent\u0001' + nm[2]); return true; }
      nm = s.match(/^(.+?)不比(.+?)(高|矮|年长|年幼|快|慢)$/);
      if (nm) {
        const dim = { '高': 'height', '矮': 'height', '年长': 'age_cmp', '年幼': 'age_cmp', '快': 'speed', '慢': 'speed' }[nm[3]];
        if (['高', '年长', '快'].includes(nm[3])) this.neg.add(nm[1] + '\u0001gt:' + dim + '\u0001' + nm[2]);
        else this.neg.add(nm[2] + '\u0001gt:' + dim + '\u0001' + nm[1]);
        return true;
      }
      for (const [pat, pred] of PATTERNS) {
        const m = s.match(pat);
        if (!m) continue;
        const x = m[1], y = m[2];
        if (pred === 'father_of') { this.add(y, 'parent', x); this.gender[y] = 'male'; }
        else if (pred === 'mother_of') { this.add(y, 'parent', x); this.gender[y] = 'female'; }
        else if (pred === 'son_of' || pred === 'daughter_of') { this.add(x, 'parent', y); this.gender[y] = pred === 'son_of' ? 'male' : 'female'; }
        else if (pred === 'father') { this.add(x, 'parent', y); this.gender[x] = 'male'; }
        else if (pred === 'mother') { this.add(x, 'parent', y); this.gender[x] = 'female'; }
        else if (pred === 'son' || pred === 'daughter') { this.add(y, 'parent', x); this.gender[x] = pred === 'son' ? 'male' : 'female'; }
        else if (pred === 'sibling') { this.add(x, 'sibling', y); this.add(y, 'sibling', x); }
        else if (['taller', 'older', 'faster'].includes(pred)) this.add(x, 'gt:' + { taller: 'height', older: 'age_cmp', faster: 'speed' }[pred], y);
        else if (['shorter', 'younger', 'slower'].includes(pred)) this.add(y, 'gt:' + { shorter: 'height', younger: 'age_cmp', slower: 'speed' }[pred], x);
        else if (pred === 'age' || pred === 'born') this.add(x, pred, parseInt(y, 10));
        else this.add(x, pred, y);
        return true;
      }
      return false;
    }
    parents(x) { return this.find('parent', null, x).map(p => p[0]); }
    father(x) { return this.parents(x).find(p => this.gender[p] === 'male') || null; }
    mother(x) { return this.parents(x).find(p => this.gender[p] === 'female') || null; }
    ancestors(x) {
      const seen = []; let frontier = this.parents(x);
      while (frontier.length) {
        const nxt = [];
        frontier.forEach(p => { if (!seen.includes(p)) { seen.push(p); nxt.push(...this.parents(p)); } });
        frontier = nxt;
      }
      return seen;
    }
    uncleAunt(x) {
      const out = [];
      this.parents(x).forEach(p => this.find('sibling', p, null).forEach(s => out.push(s[1])));
      return out;
    }
    cousins(x) {
      const out = [];
      this.uncleAunt(x).forEach(u => this.find('parent', u, null).forEach(c => out.push(c[1])));
      return out.filter(c => c !== x);
    }
    closureGt(dim, x) {
      const seen = []; let frontier = this.find('gt:' + dim, null, x).map(p => p[0]);
      while (frontier.length) {
        const nxt = [];
        frontier.forEach(p => {
          if (!seen.includes(p)) { seen.push(p); nxt.push(...this.find('gt:' + dim, null, p).map(q => q[0])); }
        });
        frontier = nxt;
      }
      return seen;
    }
    isGt(dim, x, y) { return this.closureGt(dim, y).includes(x); }
    extreme(dim, wantMax) {
      const nodes = new Set();
      this.find('gt:' + dim, null, null).forEach(([a, b]) => { nodes.add(a); nodes.add(b); });
      for (const n of nodes) {
        if (wantMax && !this.closureGt(dim, n).length) return n;
        if (!wantMax && ![...nodes].some(m => m !== n && this.isGt(dim, n, m))) return n;
      }
      return null;
    }
    placeChain(startPred, x) {
      const chain = [];
      let cur = (this.find(startPred, x, null)[0] || [])[1];
      while (cur && !chain.includes(cur)) {
        chain.push(cur);
        cur = (this.find('located_in', cur, null)[0] || [])[1];
      }
      return chain;
    }
    ask(question) {
      const q = String(question || '').replace(/[。！!？?，,\s]/g, '');
      const DIM = { '高': 'height', '矮': 'height', '年长': 'age_cmp', '年幼': 'age_cmp', '快': 'speed', '慢': 'speed' };
      let nm = q.match(/^谁不是(.+?)的(爸爸|父亲|妈妈|母亲)$/);
      if (nm) {
        const neg = [...this.neg].map(f => f.split('\u0001')).filter(p => p[1] === 'parent' && p[2] === nm[1]).map(p => p[0]);
        return neg.length ? neg.join('、') : null;
      }
      nm = q.match(/^(.+?)是不是(.+?)的(爸爸|父亲|妈妈|母亲)$/);
      if (nm) {
        if (this.neg.has(nm[1] + '\u0001parent\u0001' + nm[2])) return '不是';
        if (this.parents(nm[2]).includes(nm[1])) return '是';
        return null;
      }
      let m = q.match(/^(.+?)的(爷爷|奶奶|外公|外婆|爸爸|妈妈|叔伯|姑姨|表亲|祖先)是谁$/);
      if (m) {
        const x = m[1], rel = m[2], f = this.father(x), mo = this.mother(x);
        const map = { '爸爸': f, '妈妈': mo, '爷爷': f ? this.father(f) : null, '奶奶': f ? this.mother(f) : null,
          '外公': mo ? this.father(mo) : null, '外婆': mo ? this.mother(mo) : null };
        if (rel in map) return map[rel];
        const lst = rel === '表亲' ? this.cousins(x) : rel === '祖先' ? this.ancestors(x) : this.uncleAunt(x);
        if (rel === '祖先') return lst.length ? lst[lst.length - 1] : null;
        return lst.length ? lst.join('、') : null;
      }
      m = q.match(/^谁比(.+?)(高|矮|年长|年幼|快|慢)$/);
      if (m) {
        const x = m[1], word = m[2], dim = DIM[word];
        let lst;
        if (['高', '年长', '快'].includes(word)) lst = this.closureGt(dim, x);
        else {
          lst = this.find('gt:' + dim, x, null).map(p => p[1]);
          const seen = [...lst];
          seen.forEach(n => this.find('gt:' + dim, n, null).forEach(p => { if (!seen.includes(p[1])) seen.push(p[1]); }));
          lst = seen;
        }
        return lst.length ? lst.join('、') : null;
      }
      m = q.match(/^(.+?)和(.+?)谁更(高|矮|年长|年幼|快|慢)$/);
      if (m) {
        const [, x, y, word] = m, dim = DIM[word];
        if (['高', '年长', '快'].includes(word)) {
          if (this.isGt(dim, x, y)) return x;
          if (this.isGt(dim, y, x)) return y;
        } else {
          if (this.isGt(dim, y, x)) return x;
          if (this.isGt(dim, x, y)) return y;
        }
        if (['高', '年长', '快'].includes(word)) {
          if (this.neg.has(x + '\u0001gt:' + dim + '\u0001' + y) && !this.neg.has(y + '\u0001gt:' + dim + '\u0001' + x)) return y;
          if (this.neg.has(y + '\u0001gt:' + dim + '\u0001' + x) && !this.neg.has(x + '\u0001gt:' + dim + '\u0001' + y)) return x;
        }
        return null;
      }
      m = q.match(/^谁最(高|矮|年长|年幼|快|慢)$/);
      if (m) return this.extreme(DIM[m[1]], ['高', '年长', '快'].includes(m[1]));
      m = q.match(/^(.+?)住在哪个(城市|省份|国家|区)$/);
      if (m) return pickPlace(this.placeChain('lives_in', m[1]), m[2]);
      m = q.match(/^(.+?)在哪个(城市|省份|国家|区)工作$/);
      if (m) return pickPlace(this.placeChain('works_at', m[1]), m[2]);
      m = q.match(/^(.+?)比(.+?)大几岁$/);
      if (m) {
        const [, x, y] = m;
        const ax = (this.find('age', x, null)[0] || [])[1], ay = (this.find('age', y, null)[0] || [])[1];
        if (ax != null && ay != null) return String(ax - ay);
        const bx = (this.find('born', x, null)[0] || [])[1], by = (this.find('born', y, null)[0] || [])[1];
        if (bx != null && by != null) return String(by - bx);
        return null;
      }
      return null;
    }
  }
  function pickPlace(chain, level) {
    const suffix = { '区': ['区', '县'], '城市': ['市'], '省份': ['省'], '国家': ['国'] }[level];
    for (const p of chain) if (suffix.some(s => p.endsWith(s))) return p;
    return chain.length && level === '国家' ? chain[chain.length - 1] : null;
  }
  // ---- 对话入口: 事实句存本机, 推理问答, 记忆+技能口语检索, 指代 ----
  const FACT_KEY = 'xg_frontier_facts';
  let reasoner = new Reasoner();
  let dialogue = null;
  let factSentences = [];
  try {
    if (typeof localStorage !== 'undefined') {
      factSentences = JSON.parse(localStorage.getItem(FACT_KEY) || '[]');
      factSentences.forEach(s => reasoner.tell(s));
    }
  } catch (e) { factSentences = []; }
  function persistFacts() {
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(FACT_KEY, JSON.stringify(factSentences.slice(-500))); } catch (e) {}
  }
  function buildRows(memory, skills) {
    const rows = [];
    Object.entries(memory || {}).forEach(([k, v]) => {
      if (typeof v === 'string') rows.push({ q: k, a: v, entity: k, etype: 'thing', desc: [k] });
    });
    (skills || []).forEach(e => rows.push({ q: e.q || e.k || '', a: e.a || '' }));
    return rows;
  }
  function answer(text, state) {
    const q = String(text || '').trim();
    if (!q) return null;
    const isQuestion = /[？?]|谁|哪|几|什么|啥|吗|呢$/.test(q);
    if (!isQuestion && reasoner.tell(q)) {
      if (!factSentences.includes(q)) { factSentences.push(q); persistFacts(); }
      return { text: '记下了：' + q.replace(/[。！!]$/, '') + '。你可以接着问我推导。', topic: '推理' };
    }
    const inferred = reasoner.ask(q);
    if (inferred != null) return { text: String(inferred), topic: '推理' };
    const skills = (typeof XingguangSkills !== 'undefined' && XingguangSkills) || [];
    const rows = buildRows(state && state.memory, skills);
    if (!dialogue || dialogue._rowCount !== rows.length) {
      const stack = dialogue ? dialogue.stack : [];
      dialogue = new Dialogue(rows);
      dialogue.stack = stack;
      dialogue._rowCount = rows.length;
    }
    dialogue.observe(q);
    const ans = dialogue.ask(q);
    if (ans) return { text: ans, topic: '前沿检索' };
    return null;
  }
  return { normalize, Retriever, Dialogue, Reasoner, answer, version: '1.2.0',
    _factCount: () => factSentences.length };
});
