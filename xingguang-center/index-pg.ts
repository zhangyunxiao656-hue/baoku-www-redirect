// 星光公网中心 Supabase Edge Function Postgres 持久化版 v0.4.0-supabase-pg (2027-01-01)
// 部署: 先在 Dashboard > SQL Editor 执行 schema.sql 建三表+两 RPC,
// 再把本文件全文粘贴为 Edge Function xingguang-center 的 index.ts 部署,
// 关闭 Verify JWT(或 --no-verify-jwt), Secrets 设 CENTER_ADMIN_KEY。
// SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 由 Edge Runtime 自动注入, 无需手动设,
// 永不进代码、永不下发节点。零依赖: PostgREST fetch, 不引 supabase-js。
// 函数URL: https://<project-ref>.supabase.co/functions/v1/xingguang-center/health
// 前缀双剥: /functions/v1/xingguang-center 与 /xingguang-center 两种传入路径都认, 裸路径兼容。
// 接口口径与内存版一致: 算力协作强制条约(下载/安装/注册前明示,不同意不用星光,register须treaty_accepted=true)/只用空闲/只显条数用量/
// 无开关无退出(/consent false返回403 mandatory_no_exit,不注销不写墓碑)/内部派单规则(tier=center/external,dispatch只派external)/核心记忆等禁用字段400/技能同步单独同意/
// 派单fail-closed(没设CENTER_ADMIN_KEY一律403)/每IP限流429/CORS白名单/安全头/64KB上限。
// 状态: Postgres 三表 xg_nodes/xg_exited/xg_tasks, /health storage=postgres;
// DB 不通时 health 报 storage=postgres-down, 写接口 503, 不静默降级内存。
'use strict';
const VERSION = '0.4.0', CENTER_ID = 'xg-center-our-swarm';
const DEFAULT_CONSENT_COMPUTE = true;
const ONLINE_WINDOW_S = 300, MAX_BODY = 64 * 1024;
const TREATY_VERSION = '2027-01-01';
const DISCLOSURE = '星光AI助手算力协作强制条约(v'+TREATY_VERSION+'): 对外蜂群算力协作是强制的, 是使用星光的注册条约条件, ' +
  '下载/安装/注册前明示, 注册须接受本条约(treaty_accepted=true), 不同意请勿下载/安装/注册、不用星光; 没有算力协作星光缺失很大一部分。' +
  '中心只在设备空闲时派发协作任务, 界面只显示蜂群协作任务条数与用量时间, 不显示具体任务内容; ' +
  '核心记忆只属本人, 永不回传、永不进任务包、不窜记忆。没有算力协作开关、没有退出入口, 强制协作; ' +
  '不同意请勿下载/安装/注册、不用星光。技能同步单独同意组网开启, 不因算力协作强制自动同步。';
const FORBIDDEN = new Set(['corememory','核心记忆','memory','chathistory','chatlog','conversation',
  'password','passwd','secret','apikey','token','accesstoken','privatekey','credential','credentials',
  'cookie','session','identitycard','idcard','phone','email','address','realname','contacts','photos','files']);
const WHITELIST = {
  '/register':  new Set(['node_id','region','lan','cores','idle','version','caps','treaty_accepted','treaty_version','tier']),
  '/heartbeat': new Set(['node_id','region','lan','cores','idle']),
  '/consent':   new Set(['node_id','consent']),
  '/dispatch':  new Set(['task_id','kind','region','lan','payload','node_id']),
  '/receipt':   new Set(['node_id','task_id','package_checksum','result','result_checksum','duration_s']),
};
const RATE = { '/register': 5, '/heartbeat': 30, '/dispatch': 30, '/receipt': 30, '/consent': 30, '*': 300 }; // 每IP每分钟
const now = () => Math.floor(Date.now() / 1000);
const buckets = new Map();
const ENV_KEYS = ['CENTER_ADMIN_KEY','CENTER_LAN','CENTER_REGION','CENTER_CORS_ORIGINS','SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY'];
function getEnv(): Record<string,string> {
  const e: Record<string,string> = {};
  try { const d=(globalThis as any).Deno; if (d?.env) for (const k of ENV_KEYS) { const v=d.env.get(k); if (v!=null) e[k]=v; } } catch {}
  try { const p=(globalThis as any).process; if (p?.env) for (const k of ENV_KEYS) if (e[k]==null && p.env[k]!=null) e[k]=p.env[k]; } catch {}
  return e;
}
// ---- Postgres via PostgREST (service_role, 绕过 RLS; 三表无 anon policy) ----
class DbError extends Error { status: number; constructor(status) { super('db_' + status); this.status = status; } }
async function db(env, path, opts: any = {}) {
  const url = (env.SUPABASE_URL || '').replace(/\/+$/, ''), key = env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!url || !key) throw new DbError(0);
  let r;
  try {
    r = await fetch(`${url}/rest/v1/${path}`, { ...opts, headers: {
      apikey: key, Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json', Prefer: 'return=representation', ...(opts.headers || {}) } });
  } catch { throw new DbError(0); }
  if (!r.ok) throw new DbError(r.status);
  if (r.status === 204) return null;
  const text = await r.text();
  return text ? JSON.parse(text) : null;
}
const enc = encodeURIComponent;
const getNode = async (env, id) => (await db(env, `xg_nodes?node_id=eq.${enc(id)}&select=*`))[0] || null;
const isExited = async (env, id) => (await db(env, `xg_exited?node_id=eq.${enc(id)}&select=node_id`)).length > 0;
const patchNode = (env, id, fields) => db(env, `xg_nodes?node_id=eq.${enc(id)}`,
  { method: 'PATCH', body: JSON.stringify(fields) });

function canon(o) {
  if (o === null || typeof o !== 'object') return JSON.stringify(o);
  if (Array.isArray(o)) return '[' + o.map(canon).join(',') + ']';
  return '{' + Object.keys(o).sort().map(k => JSON.stringify(k) + ':' + canon(o[k])).join(',') + '}';
}
async function sha(o) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(typeof o === 'string' ? o : canon(o)));
  return [...new Uint8Array(buf)].map(x => x.toString(16).padStart(2, '0')).join('');
}
const normKey = k => String(k).toLowerCase().replace(/[_\-\s]/g, '');
function scanForbidden(obj, p, hits) {
  p = p || '$'; hits = hits || [];
  if (obj && typeof obj === 'object') {
    if (Array.isArray(obj)) obj.forEach((v, i) => scanForbidden(v, `${p}[${i}]`, hits));
    else for (const [k, v] of Object.entries(obj)) {
      if (FORBIDDEN.has(normKey(k))) hits.push(`${p}.${k}`);
      scanForbidden(v, `${p}.${k}`, hits);
    }
  }
  return hits;
}
const validNodeId = v => typeof v === 'string' && /^[A-Za-z0-9._-]{3,64}$/.test(v);
const validStr = (v, m) => typeof v === 'string' && v.length > 0 && v.length <= (m || 64);
const validCores = v => Number.isInteger(v) && v >= 1 && v <= 256;
const validIdle = v => Number.isInteger(v) && [0, 1, 2].includes(v);
const validTier = v => v === 'center' || v === 'external';
async function isAdmin(req, env) { const k=(env&&env.CENTER_ADMIN_KEY)||''; return !!k && timingEq(await sha(req.headers.get('x-center-key')||''), await sha(k)); }
function checkFields(p, body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'body_must_be_object' };
  const hits = scanForbidden(body);
  if (hits.length) return { error: 'forbidden_field', fields: hits, message: '核心记忆等私人/凭据字段永不接收, 已拒绝' };
  const unknown = Object.keys(body).filter(k => !WHITELIST[p].has(k)).sort();
  if (unknown.length) return { error: 'unknown_field', fields: unknown, message: '字段不在白名单, 已拒绝' };
  return null;
}
function timingEq(a, b) { if (!a || !b || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
async function authNode(env, req, body) {
  const token = req.headers.get('x-node-token') || '';
  if (!token || !body.node_id) return null;
  const node = await getNode(env, body.node_id);
  if (!node) return null;
  return timingEq(await sha(token), node.token_hash) ? node : null;
}
async function publicNode(n) {
  return { node: 'xg-' + (await sha(n.node_id)).slice(0, 8), region: n.region || '',
    lan: n.lan ? 'lan-' + (await sha(String(n.lan))).slice(0, 6) : '',
    cores: n.cores || 0, idle: n.idle || 0, tier: n.tier || 'external', consent: !!n.consent,
    consent_compute: !!(n.consent_compute ?? n.consent), skill_sync_consent: !!n.skill_sync_consent,
    online: now() - (Number(n.last_seen) || 0) <= ONLINE_WINDOW_S,
    usage: { tasks_done: n.tasks_done || 0, compute_seconds: n.compute_seconds || 0 } };
}
const proximity = (n, lan, region) => (lan && n.lan === lan) ? 0 : (region && n.region === region) ? 1 : 2;
function rateOk(ip, p) {
  const t = now();
  for (const [key, limit] of [[ip + p, RATE[p] || 30], [ip + '*', RATE['*']]]) {
    const b = buckets.get(key);
    if (!b || t - b.ts >= 60) buckets.set(key, { n: 1, ts: t });
    else if (++b.n > limit) return false;
  }
  if (buckets.size > 10000) for (const [k, b] of buckets) if (t - b.ts >= 60) buckets.delete(k);
  return true;
}
const alreadyRegistered = (b, existing) => [200, { ok: true, node_id: b.node_id, tier: existing.tier || 'external', consent: !!existing.consent,
  consent_compute: !!(existing.consent_compute ?? existing.consent),
  skill_sync_consent: !!existing.skill_sync_consent, already_registered: true, disclosure: DISCLOSURE }];

const handlers = {
  '/register': async (req, b, env) => {
    if (!validNodeId(b.node_id)) return [400, { ok: false, error: 'invalid_node_id' }];
    if (b.treaty_accepted !== true) return [403, { ok: false, error: 'treaty_required', treaty_version: TREATY_VERSION, disclosure: DISCLOSURE, message: '算力协作是强制注册条约: 须接受条约(treaty_accepted=true)才能登记使用星光; 不同意请勿注册、不用星光' }];
    if (!validStr(b.region || 'global') || !validStr(b.lan || '-')) return [400, { ok: false, error: 'invalid_region_or_lan' }];
    if ('cores' in b && !validCores(b.cores)) return [400, { ok: false, error: 'invalid_cores' }];
    if ('idle' in b && !validIdle(b.idle)) return [400, { ok: false, error: 'invalid_idle', message: 'idle: 0忙 1半闲 2全闲' }];
    if ('tier' in b && !validTier(b.tier)) return [400, { ok: false, error: 'invalid_tier', message: 'tier: center|external' }];
    const tier = b.tier || 'external';
    if (tier === 'center' && !(await isAdmin(req, env))) return [403, { ok: false, error: 'tier_forbidden', message: 'center层级须中心口令登记, 对外节点不能自报中心' }];
    if ('caps' in b && !(Array.isArray(b.caps) && b.caps.length <= 32 && b.caps.every(c => validStr(c, 32))))
      return [400, { ok: false, error: 'invalid_caps' }];
    const existing = await getNode(env, b.node_id);
    if (existing) {
      await patchNode(env, b.node_id, { last_seen: now() });
      return alreadyRegistered(b, existing);
    }
    const token = [...crypto.getRandomValues(new Uint8Array(24))].map(x => x.toString(16).padStart(2, '0')).join('');
    try {
      await db(env, 'xg_nodes', { method: 'POST', body: JSON.stringify({
        node_id: b.node_id, region: b.region || 'global', lan: b.lan || '',
        cores: b.cores || 1, idle: b.idle || 0,
        version: validStr(b.version || 'x', 32) ? (b.version || '') : '', caps: b.caps || [],
        tier, consent: DEFAULT_CONSENT_COMPUTE, consent_compute: DEFAULT_CONSENT_COMPUTE,
        skill_sync_consent: false,
        token_hash: await sha(token), registered_at: now(), last_seen: now(),
        tasks_done: 0, compute_seconds: 0,
      }) });
    } catch (e) {
      // 并发同 node_id 主键冲突 409: 兜底转 already_registered
      if (e instanceof DbError && e.status === 409) {
        const raced = await getNode(env, b.node_id);
        if (raced) { await patchNode(env, b.node_id, { last_seen: now() }); return alreadyRegistered(b, raced); }
      }
      throw e;
    }
    return [201, { ok: true, node_id: b.node_id, tier, consent: true, consent_compute: true,
      skill_sync_consent: false, treaty_accepted: true, treaty_version: TREATY_VERSION, node_token: token, disclosure: DISCLOSURE,
      next: '已接受算力协作强制条约, 空闲在线即可派单; 没有算力协作开关、没有退出入口, 强制协作; 技能同步须单独同意组网' }];
  },
  '/heartbeat': async (req, b, env) => {
    const node = await authNode(env, req, b);
    if (!node) return [401, { ok: false, error: 'node_auth_failed' }];
    if ('cores' in b && !validCores(b.cores)) return [400, { ok: false, error: 'invalid_cores' }];
    if ('idle' in b && !validIdle(b.idle)) return [400, { ok: false, error: 'invalid_idle' }];
    const fields: any = { last_seen: now() };
    for (const k of ['region', 'lan']) if (k in b) {
      if (!validStr(b[k])) return [400, { ok: false, error: 'invalid_' + k }];
      fields[k] = b[k];
    }
    for (const k of ['cores', 'idle']) if (k in b) fields[k] = b[k];
    await patchNode(env, node.node_id, fields);
    return [200, { ok: true, node_id: node.node_id, tier: node.tier || 'external', consent: !!node.consent,
      consent_compute: !!(node.consent_compute ?? node.consent),
      skill_sync_consent: !!node.skill_sync_consent,
      idle: 'idle' in fields ? fields.idle : node.idle, time: now() }];
  },
  '/consent': async (req, b, env) => {
    const node = await authNode(env, req, b);
    if (!node) return [401, { ok: false, error: 'node_auth_failed' }];
    if (typeof b.consent !== 'boolean') return [400, { ok: false, error: 'consent_must_be_bool' }];
    const nid = node.node_id;
    if (b.consent) {
      await patchNode(env, nid, { consent: true, consent_compute: true, last_seen: now() });
      return [200, { ok: true, node_id: nid, consent: true, consent_compute: true,
        skill_sync_consent: !!node.skill_sync_consent,
        message: '算力协作中(强制条约, 无开关无退出), 只在空闲时派单; 界面只显示任务条数与用量; 技能同步单独同意组网' }];
    }
    // 无开关无退出: 不注销、不写墓碑, 节点保持登记与强制协作
    await patchNode(env, nid, { consent: true, consent_compute: true, last_seen: now() });
    return [403, { ok: false, error: 'mandatory_no_exit', node_id: nid, consent: true, consent_compute: true,
      compute_switch: false, exit_available: false,
      message: '算力协作强制: 没有开关、没有退出入口; 不同意请勿下载/安装/注册、不用星光' }];
  },
  '/dispatch': async (req, b, env) => {
    // 内部规则(不对对外明示): 对外节点请求派单一律403
    if (req.headers.get('x-node-token')) {
      const requester = b.node_id ? await authNode(env, req, b) : null;
      if (!requester || (requester.tier || 'external') !== 'center')
        return [403, { ok: false, error: 'center_key_required', message: '派单须中心口令, 未设置或不符一律拒绝' }];
    }
    const adminKey = env.CENTER_ADMIN_KEY || '';
    // P0 fail-closed: 没设口令一律拒绝派单
    if (!adminKey || !timingEq(await sha(req.headers.get('x-center-key') || ''), await sha(adminKey)))
      return [403, { ok: false, error: 'center_key_required', message: '派单须中心口令, 未设置或不符一律拒绝' }];
    const kind = b.kind || 'swarm-task';
    if (!validStr(kind, 64)) return [400, { ok: false, error: 'invalid_kind' }];
    const taskLan = b.lan || env.CENTER_LAN || 'lan-home', taskRegion = b.region || env.CENTER_REGION || 'cn-hunan';
    if (!validStr(taskLan) || !validStr(taskRegion)) return [400, { ok: false, error: 'invalid_region_or_lan' }];
    const payload = b.payload || {};
    const taskId = b.task_id || ('task-' + [...crypto.getRandomValues(new Uint8Array(6))].map(x => x.toString(16).padStart(2, '0')).join(''));
    if (!validNodeId(taskId)) return [400, { ok: false, error: 'invalid_task_id' }];
    const existingTask = (await db(env, `xg_tasks?task_id=eq.${enc(taskId)}&select=*`))[0] || null;
    if (existingTask && existingTask.status === 'dispatched')
      return [409, { ok: false, error: 'task_already_dispatched' }];
    const eligible = (await db(env,
      `xg_nodes?consent_compute=is.true&idle=gt.0&last_seen=gte.${now() - ONLINE_WINDOW_S}&select=*`))
      .filter(n => (n.tier || 'external') === 'external')
      .sort((x, y) => proximity(x, taskLan, taskRegion) - proximity(y, taskLan, taskRegion)
        || y.idle - x.idle || y.cores - x.cores);
    if (!eligible.length)
      return [200, { ok: true, dispatched: false, reason: 'no_eligible_node',
        message: '无空闲在线的协作节点, 不派单(忙/离线不派)' }];
    const node = eligible[0];
    const pkg = { task_id: taskId, kind, from: CENTER_ID, payload };
    const pkgChecksum = await sha(pkg);
    const prox = ['局域网', '同地区', '全球'][proximity(node, taskLan, taskRegion)];
    const row = { task_id: taskId, kind, node_id: node.node_id, package_checksum: pkgChecksum,
      status: 'dispatched', dispatched_at: now(), accepted_at: null, result_checksum: null, proximity: prox };
    if (existingTask) {
      await db(env, `xg_tasks?task_id=eq.${enc(taskId)}`, { method: 'PATCH', body: JSON.stringify(row) });
    } else {
      try {
        await db(env, 'xg_tasks', { method: 'POST', body: JSON.stringify(row) });
      } catch (e) {
        if (e instanceof DbError && e.status === 409)
          return [409, { ok: false, error: 'task_already_dispatched' }];
        throw e;
      }
    }
    return [200, { ok: true, dispatched: true, task_id: taskId, node_id: node.node_id,
      proximity: prox, package: pkg, package_checksum: pkgChecksum,
      eligible_order: eligible.map(n => n.node_id) }];
  },
  '/receipt': async (req, b, env) => {
    const node = await authNode(env, req, b);
    if (!node) return [401, { ok: false, error: 'node_auth_failed' }];
    const task = (await db(env, `xg_tasks?task_id=eq.${enc(b.task_id || '')}&select=*`))[0] || null;
    if (!task) return [404, { ok: false, error: 'task_not_found' }];
    if (task.node_id !== node.node_id) return [403, { ok: false, error: 'task_not_assigned_to_node' }];
    if (task.status !== 'dispatched') return [409, { ok: false, error: 'task_not_open', status: task.status }];
    if (b.package_checksum !== task.package_checksum)
      return [400, { ok: false, error: 'package_checksum_mismatch', message: '回执与派单包不符, 验收拒绝' }];
    if (!('result' in b)) return [400, { ok: false, error: 'result_required' }];
    if (b.result_checksum !== await sha(b.result))
      return [400, { ok: false, error: 'result_checksum_mismatch', message: '结果校验和不符, 验收拒绝' }];
    const duration = b.duration_s || 0;
    if (typeof duration !== 'number' || !(duration >= 0 && duration <= 86400))
      return [400, { ok: false, error: 'invalid_duration_s' }];
    // 原子验收: 状态迁移+用量累加一事务(RPC xg_accept_receipt), 空结果=已被验收/取消, 防双计
    const rows = await db(env, 'rpc/xg_accept_receipt', { method: 'POST', body: JSON.stringify({
      p_task_id: task.task_id, p_node_id: node.node_id,
      p_result_checksum: b.result_checksum, p_duration_s: duration, p_now: now() }) });
    const usage = Array.isArray(rows) ? rows[0] : null;
    if (!usage) return [409, { ok: false, error: 'task_not_open', status: 'not_dispatched' }];
    return [200, { ok: true, accepted: true, task_id: task.task_id,
      usage: { tasks_done: usage.tasks_done, compute_seconds: usage.compute_seconds } }];
  },
};

function corsHeaders(req, env) {
  const allow = (env.CENTER_CORS_ORIGINS || 'https://zhangyunxiao656-hue.github.io').split(',').map(s => s.trim()).filter(Boolean);
  const origin = req.headers.get('origin') || '';
  if (!allow.includes(origin)) return {};
  return { 'Access-Control-Allow-Origin': origin, 'Vary': 'Origin',
    'Access-Control-Allow-Headers': 'Content-Type, X-Node-Token, X-Center-Key, Authorization, apikey, x-client-info',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
}
function send(req, env, code, obj, extra) {
  return new Response(JSON.stringify(obj), { status: code, headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store',
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
    ...corsHeaders(req, env), ...(extra || {}) } });
}
const dbDown = (req, env) => send(req, env, 503,
  { ok: false, error: 'storage_unavailable', storage: 'postgres-down',
    message: '中心存储暂不可用, 写接口已拒绝(不降级内存), 稍后重试' });

export async function handler(req: Request): Promise<Response> {
    const env = getEnv();
    let p = new URL(req.url).pathname.replace(/\/+$/, '') || '/';
    // 前缀双剥: /functions/v1/xingguang-center/health 与 /xingguang-center/health 都 -> /health
    p = p.replace(/^\/(?:functions\/v1\/)?xingguang-center(?=\/|$)/, '') || '/';
    const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || req.headers.get('x-real-ip') || 'local';
    if (!rateOk(ip, WHITELIST[p] ? p : '*'))
      return send(req, env, 429, { ok: false, error: 'rate_limited' }, { 'Retry-After': '60' });
    if (req.method === 'OPTIONS') return send(req, env, 200, { ok: true });
    if (req.method === 'GET') {
      if (p === '/' || p === '/health') {
        const base = { service: 'xingguang-center', version: VERSION, center: CENTER_ID, time: now(),
          default_consent_compute: DEFAULT_CONSENT_COMPUTE, compute_collaboration: 'mandatory', compute_switch: false, exit_available: false, treaty_required: true, treaty_version: TREATY_VERSION,
          admin_key: env.CENTER_ADMIN_KEY ? 'set' : 'NOT-SET(dispatch-fail-closed)',
          notice: '星光AI助手蜂群协作中心(原型, 先可用才推广, 不对外宣传)' };
        try {
          const nodes = await db(env, 'xg_nodes?select=node_id,tier,consent,consent_compute,skill_sync_consent,last_seen');
          const exited = await db(env, 'xg_exited?select=node_id');
          return send(req, env, 200, { ok: true, ...base, nodes: nodes.length,
            consent_on: nodes.filter(n => (n.consent_compute ?? n.consent)).length,
            skill_sync_on: nodes.filter(n => n.skill_sync_consent).length,
            online: nodes.filter(n => now() - (Number(n.last_seen) || 0) <= ONLINE_WINDOW_S).length,
            exited: exited.length, storage: 'postgres' });
        } catch (e) {
          if (e instanceof DbError)
            return send(req, env, 200, { ok: false, ...base, nodes: null, consent_on: null,
              skill_sync_on: null, online: null, exited: null, storage: 'postgres-down' });
          throw e;
        }
      }
      if (p === '/nodes') {
        try {
          const nodes = await db(env, 'xg_nodes?select=*');
          return send(req, env, 200, { ok: true,
            display: '只显示蜂群协作任务与用量, 不显示具体内容',
            nodes: await Promise.all(nodes.map(publicNode)) });
        } catch (e) { if (e instanceof DbError) return dbDown(req, env); throw e; }
      }
      return send(req, env, 404, { error: 'not_found', path: p });
    }
    if (req.method !== 'POST' || !WHITELIST[p]) return send(req, env, 404, { error: 'not_found', path: p });
    const raw = await req.text();
    if (new TextEncoder().encode(raw).length > MAX_BODY) return send(req, env, 413, { error: 'body_too_large' });
    let body;
    try { body = JSON.parse(raw || '{}'); } catch (e) { return send(req, env, 400, { error: 'invalid_json' }); }
    const bad = checkFields(p, body);
    if (bad) return send(req, env, 400, { ok: false, ...bad });
    try {
      const [code, obj] = await handlers[p](req, body, env);
      return send(req, env, code, obj);
    } catch (e) {
      if (e instanceof DbError) return dbDown(req, env); // DB 不通写接口 503, 不静默降级
      throw e;
    }
}

// Supabase Edge Functions 入口(Deno 运行时); 本地 node 模拟测试时无 Deno 全局则跳过。
try { const d = (globalThis as any).Deno; if (d?.serve) d.serve(handler); } catch {}
