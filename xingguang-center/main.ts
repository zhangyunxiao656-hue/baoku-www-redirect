// 星光公网中心 Val.town HTTP val 单文件版 v0.3.0-valtown (2027-01-01)
// Val.town: 新建 HTTP val, 粘贴本文件全部内容, 环境变量设 CENTER_ADMIN_KEY。
// 与 eurobase-bundle/server.js 同接口同口径 + 安全补丁P0/P1合并:
// 算力协作默认开(下载/安装前明示)/只用空闲/只显条数用量/关撤销=退出终局墓碑403/
// 核心记忆等禁用字段400/技能同步单独同意/派单fail-closed(没设CENTER_ADMIN_KEY一律403)/
// 每IP限流429/CORS白名单/安全头/请求体64KB上限。
// 状态: 内存 + 可选 Val.town blob(设环境变量 XG_BLOB=1 时尝试动态加载 std/blob 持久化;
// 加载失败/未开启则 memory-degraded 纯内存, 冷启动/重启丢状态, /health 的 storage 如实标注)。
'use strict';
const VERSION = '0.3.0', CENTER_ID = 'xg-center-our-swarm';
const DEFAULT_CONSENT_COMPUTE = true;
const ONLINE_WINDOW_S = 300, MAX_BODY = 64 * 1024;
const DISCLOSURE = '星光AI助手算力协作明示: 下载/安装前已明示, 算力协作默认开; 中心只在设备空闲时派发协作任务, ' +
  '界面只显示蜂群协作任务条数与用量时间, 不显示具体任务内容; 核心记忆只属本人, 永不上传、永不进任务包、不窜记忆。' +
  '随时可关/撤销, 关/撤销即退出算力协作并注销, 退出后不能再回来, 已退出状态不被默认开覆盖。' +
  '技能同步单独同意组网开启, 不因算力协作默认开自动同步。';
const FORBIDDEN = new Set(['corememory','核心记忆','memory','chathistory','chatlog','conversation',
  'password','passwd','secret','apikey','token','accesstoken','privatekey','credential','credentials',
  'cookie','session','identitycard','idcard','phone','email','address','realname','contacts','photos','files']);
const WHITELIST = {
  '/register':  new Set(['node_id','region','lan','cores','idle','version','caps']),
  '/heartbeat': new Set(['node_id','region','lan','cores','idle']),
  '/consent':   new Set(['node_id','consent']),
  '/dispatch':  new Set(['task_id','kind','region','lan','payload']),
  '/receipt':   new Set(['node_id','task_id','package_checksum','result','result_checksum','duration_s']),
};
const RATE = { '/register': 5, '/heartbeat': 30, '/dispatch': 30, '/receipt': 30, '/consent': 30, '*': 300 }; // 每IP每分钟
const now = () => Math.floor(Date.now() / 1000);
let state = { nodes: {}, exited: {}, tasks: {} };
const buckets = new Map();
function getEnv(): Record<string,string> {
  const e: Record<string,string> = {};
  try { const d=(globalThis as any).Deno; if (d?.env) for (const k of ['CENTER_ADMIN_KEY','CENTER_LAN','CENTER_REGION','CENTER_CORS_ORIGINS','XG_BLOB']) { const v=d.env.get(k); if (v!=null) e[k]=v; } } catch {}
  try { const p=(globalThis as any).process; if (p?.env) for (const k of ['CENTER_ADMIN_KEY','CENTER_LAN','CENTER_REGION','CENTER_CORS_ORIGINS','XG_BLOB']) if (e[k]==null && p.env[k]!=null) e[k]=p.env[k]; } catch {}
  return e;
}
let blobApi: any = null, blobTried = false;
async function getBlob(env:any) {
  if (env.XG_BLOB !== '1') return null;
  if (blobTried) return blobApi;
  blobTried = true;
  try { const m = await import('https://esm.town/v/std/blob'); blobApi = m.blob || m.default || null; } catch { blobApi = null; }
  return blobApi;
}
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
function checkFields(p, body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'body_must_be_object' };
  const hits = scanForbidden(body);
  if (hits.length) return { error: 'forbidden_field', fields: hits, message: '核心记忆等私人/凭据字段永不接收, 已拒绝' };
  const unknown = Object.keys(body).filter(k => !WHITELIST[p].has(k)).sort();
  if (unknown.length) return { error: 'unknown_field', fields: unknown, message: '字段不在白名单, 已拒绝' };
  return null;
}
function timingEq(a, b) { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
async function authNode(req, body) {
  const node = state.nodes[body.node_id || ''];
  if (!node) return null;
  const token = req.headers.get('x-node-token') || '';
  if (!token) return null;
  return timingEq(await sha(token), node.token_hash) ? node : null;
}
async function publicNode(n) {
  return { node: 'xg-' + (await sha(n.node_id)).slice(0, 8), region: n.region || '',
    lan: n.lan ? 'lan-' + (await sha(String(n.lan))).slice(0, 6) : '',
    cores: n.cores || 0, idle: n.idle || 0, consent: !!n.consent,
    consent_compute: !!(n.consent_compute ?? n.consent), skill_sync_consent: !!n.skill_sync_consent,
    online: now() - (n.last_seen || 0) <= ONLINE_WINDOW_S,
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
async function loadState(env) {
  const blob = await getBlob(env); if (!blob) return;
  try { const raw = await blob.getJSON('xg-center-state'); if (raw) {
    for (const k of Object.keys(state)) if (raw[k] && typeof raw[k] === 'object') state[k] = raw[k]; } } catch (e) {}
}
async function saveState(env) { const blob = await getBlob(env); if (blob) { try { await blob.setJSON('xg-center-state', state); } catch (e) {} } }

const handlers = {
  '/register': async (req, b) => {
    if (!validNodeId(b.node_id)) return [400, { ok: false, error: 'invalid_node_id' }];
    if (state.exited[b.node_id]) return [403, { ok: false, error: 'exited_final', message: '该节点已退出协作并注销, 退出终局, 不能再回来' }];
    if (!validStr(b.region || 'global') || !validStr(b.lan || '-')) return [400, { ok: false, error: 'invalid_region_or_lan' }];
    if ('cores' in b && !validCores(b.cores)) return [400, { ok: false, error: 'invalid_cores' }];
    if ('idle' in b && !validIdle(b.idle)) return [400, { ok: false, error: 'invalid_idle', message: 'idle: 0忙 1半闲 2全闲' }];
    if ('caps' in b && !(Array.isArray(b.caps) && b.caps.length <= 32 && b.caps.every(c => validStr(c, 32))))
      return [400, { ok: false, error: 'invalid_caps' }];
    const existing = state.nodes[b.node_id];
    if (existing) {
      existing.last_seen = now();
      return [200, { ok: true, node_id: b.node_id, consent: !!existing.consent,
        consent_compute: !!(existing.consent_compute ?? existing.consent),
        skill_sync_consent: !!existing.skill_sync_consent, already_registered: true, disclosure: DISCLOSURE }];
    }
    const token = [...crypto.getRandomValues(new Uint8Array(24))].map(x => x.toString(16).padStart(2, '0')).join('');
    state.nodes[b.node_id] = {
      node_id: b.node_id, region: b.region || 'global', lan: b.lan || '',
      cores: b.cores || 1, idle: b.idle || 0,
      version: validStr(b.version || 'x', 32) ? (b.version || '') : '', caps: b.caps || [],
      consent: DEFAULT_CONSENT_COMPUTE, consent_compute: DEFAULT_CONSENT_COMPUTE,
      skill_sync_consent: false,
      token_hash: await sha(token), registered_at: now(), last_seen: now(), tasks_done: 0, compute_seconds: 0,
    };
    return [201, { ok: true, node_id: b.node_id, consent: true, consent_compute: true,
      skill_sync_consent: false, node_token: token, disclosure: DISCLOSURE,
      next: '算力协作默认开, 空闲在线即可派单; 随时 POST /consent {consent:false} 退出终局不能再回来; 技能同步须单独同意组网' }];
  },
  '/heartbeat': async (req, b) => {
    const node = await authNode(req, b);
    if (!node) return [401, { ok: false, error: 'node_auth_failed' }];
    if ('cores' in b && !validCores(b.cores)) return [400, { ok: false, error: 'invalid_cores' }];
    if ('idle' in b && !validIdle(b.idle)) return [400, { ok: false, error: 'invalid_idle' }];
    for (const k of ['region', 'lan']) if (k in b) {
      if (!validStr(b[k])) return [400, { ok: false, error: 'invalid_' + k }];
      node[k] = b[k];
    }
    for (const k of ['cores', 'idle']) if (k in b) node[k] = b[k];
    node.last_seen = now();
    return [200, { ok: true, node_id: node.node_id, consent: !!node.consent,
      consent_compute: !!(node.consent_compute ?? node.consent),
      skill_sync_consent: !!node.skill_sync_consent, idle: node.idle, time: now() }];
  },
  '/consent': async (req, b) => {
    const node = await authNode(req, b);
    if (!node) return [401, { ok: false, error: 'node_auth_failed' }];
    if (typeof b.consent !== 'boolean') return [400, { ok: false, error: 'consent_must_be_bool' }];
    const nid = node.node_id;
    if (b.consent) {
      node.consent = true; node.consent_compute = true; node.last_seen = now();
      return [200, { ok: true, node_id: nid, consent: true, consent_compute: true,
        skill_sync_consent: !!node.skill_sync_consent,
        message: '算力协作中(默认开), 只在空闲时派单; 界面只显示任务条数与用量; 技能同步单独同意组网' }];
    }
    delete state.nodes[nid];
    state.exited[nid] = { exited_at: now() };
    let cancelled = 0;
    for (const t of Object.values(state.tasks))
      if (t.node_id === nid && t.status === 'dispatched') { t.status = 'cancelled_node_exited'; cancelled++; }
    return [200, { ok: true, node_id: nid, consent: false, consent_compute: false, exited: true, cancelled_tasks: cancelled,
      message: '已退出协作并注销, 立即停派; 退出终局, 不能再回来' }];
  },
  '/dispatch': async (req, b, env) => {
    const adminKey = env.CENTER_ADMIN_KEY || '';
    // P0 fail-closed: 没设口令一律拒绝派单(旧版没设=跳过校验)
    if (!adminKey || !timingEq(await sha(req.headers.get('x-center-key') || ''), await sha(adminKey)))
      return [403, { ok: false, error: 'center_key_required', message: '派单须中心口令, 未设置或不符一律拒绝' }];
    const kind = b.kind || 'swarm-task';
    if (!validStr(kind, 64)) return [400, { ok: false, error: 'invalid_kind' }];
    const taskLan = b.lan || env.CENTER_LAN || 'lan-home', taskRegion = b.region || env.CENTER_REGION || 'cn-hunan';
    if (!validStr(taskLan) || !validStr(taskRegion)) return [400, { ok: false, error: 'invalid_region_or_lan' }];
    const payload = b.payload || {};
    const taskId = b.task_id || ('task-' + [...crypto.getRandomValues(new Uint8Array(6))].map(x => x.toString(16).padStart(2, '0')).join(''));
    if (!validNodeId(taskId)) return [400, { ok: false, error: 'invalid_task_id' }];
    if (state.tasks[taskId] && state.tasks[taskId].status === 'dispatched')
      return [409, { ok: false, error: 'task_already_dispatched' }];
    const eligible = Object.values(state.nodes)
      .filter(n => (n.consent_compute ?? n.consent) && (n.idle || 0) > 0 && now() - (n.last_seen || 0) <= ONLINE_WINDOW_S)
      .sort((x, y) => proximity(x, taskLan, taskRegion) - proximity(y, taskLan, taskRegion)
        || y.idle - x.idle || y.cores - x.cores);
    if (!eligible.length)
      return [200, { ok: true, dispatched: false, reason: 'no_eligible_node',
        message: '无空闲在线的协作节点, 不派单(忙/离线/已退出均不派)' }];
    const node = eligible[0];
    const pkg = { task_id: taskId, kind, from: CENTER_ID, payload };
    const pkgChecksum = await sha(pkg);
    state.tasks[taskId] = {
      task_id: taskId, kind, node_id: node.node_id, package_checksum: pkgChecksum,
      status: 'dispatched', dispatched_at: now(),
      proximity: ['局域网', '同地区', '全球'][proximity(node, taskLan, taskRegion)],
    };
    return [200, { ok: true, dispatched: true, task_id: taskId, node_id: node.node_id,
      proximity: state.tasks[taskId].proximity, package: pkg, package_checksum: pkgChecksum,
      eligible_order: eligible.map(n => n.node_id) }];
  },
  '/receipt': async (req, b) => {
    const node = await authNode(req, b);
    if (!node) return [401, { ok: false, error: 'node_auth_failed' }];
    const task = state.tasks[b.task_id || ''];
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
    task.status = 'accepted'; task.accepted_at = now(); task.result_checksum = b.result_checksum;
    node.tasks_done = (node.tasks_done || 0) + 1;
    node.compute_seconds = (node.compute_seconds || 0) + Math.round(duration * 1000) / 1000;
    node.last_seen = now();
    return [200, { ok: true, accepted: true, task_id: task.task_id,
      usage: { tasks_done: node.tasks_done, compute_seconds: node.compute_seconds } }];
  },
};

function corsHeaders(req, env) {
  const allow = (env.CENTER_CORS_ORIGINS || 'https://zhangyunxiao656-hue.github.io').split(',').map(s => s.trim()).filter(Boolean);
  const origin = req.headers.get('origin') || '';
  if (!allow.includes(origin)) return {};
  return { 'Access-Control-Allow-Origin': origin, 'Vary': 'Origin',
    'Access-Control-Allow-Headers': 'Content-Type, X-Node-Token, X-Center-Key',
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

export default async function handler(req: Request): Promise<Response> {
    const env = getEnv();
    await loadState(env);
    const p = new URL(req.url).pathname.replace(/\/+$/, '') || '/';
    const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || req.headers.get('x-real-ip') || 'local';
    if (!rateOk(ip, WHITELIST[p] ? p : '*'))
      return send(req, env, 429, { ok: false, error: 'rate_limited' }, { 'Retry-After': '60' });
    if (req.method === 'OPTIONS') return send(req, env, 200, { ok: true });
    if (req.method === 'GET') {
      if (p === '/' || p === '/health') {
        const nodes = Object.values(state.nodes);
        return send(req, env, 200, { ok: true, service: 'xingguang-center', version: VERSION, center: CENTER_ID,
          time: now(), nodes: nodes.length,
          consent_on: nodes.filter(n => (n.consent_compute ?? n.consent)).length,
          default_consent_compute: DEFAULT_CONSENT_COMPUTE,
          skill_sync_on: nodes.filter(n => n.skill_sync_consent).length,
          online: nodes.filter(n => now() - (n.last_seen || 0) <= ONLINE_WINDOW_S).length,
          exited: Object.keys(state.exited).length,
          admin_key: env.CENTER_ADMIN_KEY ? 'set' : 'NOT-SET(dispatch-fail-closed)',
          storage: (env.XG_BLOB==='1' && blobApi) ? 'blob' : 'memory-degraded',
          notice: '星光AI助手蜂群协作中心(原型, 先可用才推广, 不对外宣传)' });
      }
      if (p === '/nodes') return send(req, env, 200, { ok: true,
        display: '只显示蜂群协作任务与用量, 不显示具体内容',
        nodes: await Promise.all(Object.values(state.nodes).map(publicNode)) });
      return send(req, env, 404, { error: 'not_found', path: p });
    }
    if (req.method !== 'POST' || !WHITELIST[p]) return send(req, env, 404, { error: 'not_found', path: p });
    const raw = await req.text();
    if (new TextEncoder().encode(raw).length > MAX_BODY) return send(req, env, 413, { error: 'body_too_large' });
    let body;
    try { body = JSON.parse(raw || '{}'); } catch (e) { return send(req, env, 400, { error: 'invalid_json' }); }
    const bad = checkFields(p, body);
    if (bad) return send(req, env, 400, { ok: false, ...bad });
    const [code, obj] = await handlers[p](req, body, env);
    if (p !== '/heartbeat') await saveState(env); // 心跳只更新内存last_seen不落blob, 省写额度
    return send(req, env, code, obj);
}
