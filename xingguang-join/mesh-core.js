/* 星光分身组网核心 mesh-core.js (2027-01-01)
   纯 JS、零依赖:浏览器 <script src> 后用 window.XGMesh;Node 用 require()。
   职责:节点注册 / 心跳 / 技能胶囊同步包 / 版本向量 / 冲突合并 / 离线队列。
   铁律:核心记忆(core memory)只存本机,永不进同步包、永不进离线队列、
        默认不进 serialize() 导出。同步的只有技能/知识/对话/工具/提示词胶囊。
   本模块不做网络传输:同步包与队列消息都是普通 JSON 对象,由调用方
   经任意通道(WebSocket/HTTP/文件/蓝牙…)搬运,收到后 applySyncPackage()。
   时间可注入(各方法 now 参数),便于测试与离线回放。 */
(function (root) {
  'use strict';

  var PROTOCOL = 'xg-mesh-sync';
  var PROTOCOL_VERSION = 1;
  var MAX_CAPSULE_BYTES = 256 * 1024;
  var DEFAULT_HEARTBEAT_TIMEOUT_MS = 30000;
  var DEFAULT_MAX_RETRIES = 5;

  /* 只有这些 kind 的胶囊允许同步;core-memory/memory/core 等一律拒绝。 */
  var SYNCABLE_KINDS = ['skill', 'knowledge', 'dialogue', 'tool', 'prompt', 'workflow'];
  /* 任何层级出现这些键名,打包前剥除;队列载荷里出现则直接拒绝入队。 */
  var FORBIDDEN_KEY_RE = /^(core_?memory|private_?memory|coreMemory|secret|password|passwd|api_?key|access_?token|auth_?token|private_?key)$/i;

  /* ---------- 小工具 ---------- */

  function nowOf(now) { return typeof now === 'number' ? now : Date.now(); }
  function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
  function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }

  var idCounter = 0;
  function genId(prefix) {
    idCounter += 1;
    return (prefix || 'id') + '-' + Date.now().toString(36) + '-' +
      idCounter.toString(36) + '-' + Math.floor(Math.random() * 0xffffffff).toString(36);
  }

  /* FNV-1a 32 位:只做完整性校验/去重,不是密码学签名。 */
  function hashString(s) {
    var h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return ('0000000' + h.toString(16)).slice(-8);
  }

  function stableStringify(v) {
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map(stableStringify).join(',') + ']';
    var keys = Object.keys(v).sort();
    return '{' + keys.map(function (k) {
      return JSON.stringify(k) + ':' + stableStringify(v[k]);
    }).join(',') + '}';
  }

  /* ---------- 版本向量 ---------- */
  /* vv 形如 {nodeA: 3, nodeB: 1};缺失分量视为 0。 */

  function vvGet(vv, nodeId) { return (vv && vv[nodeId]) || 0; }

  /* a 是否 >= b 的每个分量(且至少相等)。 */
  function vvDominatesOrEqual(a, b) {
    var keys = Object.keys(b || {});
    for (var i = 0; i < keys.length; i++) {
      if (vvGet(a, keys[i]) < vvGet(b, keys[i])) return false;
    }
    return true;
  }

  /* 返回 'equal' | 'before'(a<b) | 'after'(a>b) | 'concurrent'(并发,需合并)。 */
  function vvCompare(a, b) {
    a = a || {}; b = b || {};
    var aGe = vvDominatesOrEqual(a, b);
    var bGe = vvDominatesOrEqual(b, a);
    if (aGe && bGe) return 'equal';
    if (aGe) return 'after';
    if (bGe) return 'before';
    return 'concurrent';
  }

  function vvMerge(a, b) {
    var out = {};
    [a, b].forEach(function (vv) {
      Object.keys(vv || {}).forEach(function (k) {
        out[k] = Math.max(out[k] || 0, vv[k] || 0);
      });
    });
    return out;
  }

  function vvIncrement(vv, nodeId) {
    var out = clone(vv || {});
    out[nodeId] = (out[nodeId] || 0) + 1;
    return out;
  }

  /* ---------- 核心记忆防线 ---------- */

  /* 深拷贝并剥除所有禁用键;返回 {value, stripped:[键路径…]}。 */
  function sanitize(value, path, stripped) {
    path = path || ''; stripped = stripped || [];
    if (Array.isArray(value)) {
      return { value: value.map(function (v, i) {
        return sanitize(v, path + '[' + i + ']', stripped).value;
      }), stripped: stripped };
    }
    if (isObj(value)) {
      var out = {};
      Object.keys(value).forEach(function (k) {
        if (FORBIDDEN_KEY_RE.test(k)) { stripped.push(path ? path + '.' + k : k); return; }
        out[k] = sanitize(value[k], path ? path + '.' + k : k, stripped).value;
      });
      return { value: out, stripped: stripped };
    }
    return { value: value, stripped: stripped };
  }

  function findForbiddenKeys(value, path, found) {
    path = path || ''; found = found || [];
    if (Array.isArray(value)) {
      value.forEach(function (v, i) { findForbiddenKeys(v, path + '[' + i + ']', found); });
    } else if (isObj(value)) {
      Object.keys(value).forEach(function (k) {
        if (FORBIDDEN_KEY_RE.test(k)) found.push(path ? path + '.' + k : k);
        findForbiddenKeys(value[k], path ? path + '.' + k : k, found);
      });
    }
    return found;
  }

  /* 打包前最后一道闸:同步包里只要残留禁用键就抛错,宁可不发。 */
  function assertNoCoreMemory(pkg) {
    var bad = findForbiddenKeys(pkg);
    if (bad.length) {
      throw new Error('mesh: 同步包含禁用字段,拒绝打包: ' + bad.join(', '));
    }
    (pkg.capsules || []).forEach(function (c) {
      if (SYNCABLE_KINDS.indexOf(c.kind) === -1) {
        throw new Error('mesh: 胶囊 kind 不可同步: ' + c.kind + ' (' + c.id + ')');
      }
    });
    return true;
  }

  function capsuleHash(c) {
    return hashString(stableStringify({
      id: c.id, kind: c.kind, title: c.title || '', body: c.body || '',
      tags: (c.tags || []).slice().sort(), deleted: !!c.deleted
    }));
  }

  /* ---------- 节点 ---------- */

  function createMeshNode(opts) {
    opts = opts || {};
    if (!opts.id || typeof opts.id !== 'string') {
      throw new Error('mesh: createMeshNode 需要字符串 id');
    }
    var self = {
      id: opts.id,
      name: opts.name || opts.id,
      role: opts.role || 'node',
      caps: Array.isArray(opts.caps) ? opts.caps.slice() : []
    };
    var peers = {};        /* id -> {id,name,role,caps,endpoint,status,firstSeen,lastSeen,meta} */
    var capsules = {};     /* id -> capsule(含墓碑 deleted:true) */
    var outbox = [];       /* 离线队列 */
    var deadLetters = [];  /* 超过重试上限的消息 */
    var conflicts = [];    /* 冲突合并记录 */
    var coreMemory = null; /* 只在本机,永不同步 */
    var seq = 0;           /* 本节点写序号,喂给版本向量 */

    function nodeVV() {
      var vv = {};
      Object.keys(capsules).forEach(function (id) { vv = vvMerge(vv, capsules[id].vv); });
      if (seq > 0) vv[self.id] = Math.max(vv[self.id] || 0, seq);
      return vv;
    }

    /* ----- 注册 / 心跳 ----- */

    function registerPeer(peer, now) {
      if (!peer || !peer.id || typeof peer.id !== 'string') {
        throw new Error('mesh: registerPeer 需要字符串 id');
      }
      if (peer.id === self.id) throw new Error('mesh: 不能把自己注册为对端');
      var t = nowOf(now);
      var prev = peers[peer.id];
      peers[peer.id] = {
        id: peer.id,
        name: peer.name || (prev && prev.name) || peer.id,
        role: peer.role || (prev && prev.role) || 'node',
        caps: Array.isArray(peer.caps) ? peer.caps.slice() : (prev ? prev.caps : []),
        endpoint: peer.endpoint || (prev && prev.endpoint) || null,
        status: 'online',
        firstSeen: prev ? prev.firstSeen : t,
        lastSeen: t,
        meta: prev ? prev.meta : {}
      };
      return clone(peers[peer.id]);
    }

    function unregisterPeer(id) {
      var had = !!peers[id];
      delete peers[id];
      return had;
    }

    function heartbeat(peerId, meta, now) {
      var p = peers[peerId];
      if (!p) throw new Error('mesh: 未注册节点的心跳: ' + peerId);
      p.lastSeen = nowOf(now);
      p.status = 'online';
      if (isObj(meta)) p.meta = sanitize(meta).value;
      return clone(p);
    }

    /* 按超时把对端标 suspect/offline;返回状态发生变化的节点列表。 */
    function sweep(now, timeoutMs) {
      var t = nowOf(now);
      var timeout = typeof timeoutMs === 'number' ? timeoutMs : DEFAULT_HEARTBEAT_TIMEOUT_MS;
      var changed = [];
      Object.keys(peers).forEach(function (id) {
        var p = peers[id];
        var age = t - p.lastSeen;
        var next = age > timeout ? 'offline' : (age > timeout / 2 ? 'suspect' : 'online');
        if (next !== p.status) {
          changed.push({ id: id, from: p.status, to: next, ageMs: age });
          p.status = next;
        }
      });
      return changed;
    }

    /* 可选:定时发心跳。sendFn(heartbeatPayload) 由调用方负责传输。 */
    function startHeartbeat(intervalMs, sendFn) {
      if (typeof setInterval !== 'function') throw new Error('mesh: 当前环境无 setInterval');
      var timer = setInterval(function () {
        sendFn({ type: 'xg-mesh-heartbeat', from: self.id, at: Date.now(),
                 vv: nodeVV(), caps: self.caps.slice() });
      }, intervalMs || 10000);
      if (timer && typeof timer.unref === 'function') timer.unref();
      return function stop() { clearInterval(timer); };
    }

    /* ----- 核心记忆(仅本机) ----- */

    function setCoreMemory(value) { coreMemory = clone(value); return true; }
    function getCoreMemory() { return clone(coreMemory); }

    /* ----- 胶囊 ----- */

    function addCapsule(cap, now) {
      if (!cap || !cap.id || typeof cap.id !== 'string') {
        throw new Error('mesh: 胶囊需要字符串 id');
      }
      if (SYNCABLE_KINDS.indexOf(cap.kind) === -1) {
        throw new Error('mesh: 胶囊 kind 不可同步(核心记忆永不同步): ' + cap.kind);
      }
      var clean = sanitize(cap).value;
      var body = clean.body == null ? '' : String(clean.body);
      if (body.length > MAX_CAPSULE_BYTES) {
        throw new Error('mesh: 胶囊过大: ' + cap.id + ' (' + body.length + ' > ' + MAX_CAPSULE_BYTES + ')');
      }
      seq += 1;
      var prev = capsules[cap.id];
      var stored = {
        id: cap.id,
        kind: cap.kind,
        title: clean.title || '',
        body: body,
        tags: Array.isArray(clean.tags) ? clean.tags.map(String) : [],
        origin: self.id,
        vv: vvMerge(prev ? prev.vv : {}, (function () { var v = {}; v[self.id] = seq; return v; })()),
        updatedAt: nowOf(now),
        deleted: false
      };
      stored.hash = capsuleHash(stored);
      capsules[cap.id] = stored;
      return clone(stored);
    }

    /* 删除=写墓碑并同步出去,防止旧副本把胶囊"复活"。 */
    function removeCapsule(id, now) {
      var prev = capsules[id];
      if (!prev) throw new Error('mesh: 删除不存在的胶囊: ' + id);
      seq += 1;
      var tomb = clone(prev);
      tomb.deleted = true;
      tomb.body = '';
      tomb.origin = self.id;
      tomb.updatedAt = nowOf(now);
      tomb.vv = vvMerge(prev.vv, (function () { var v = {}; v[self.id] = seq; return v; })());
      tomb.hash = capsuleHash(tomb);
      capsules[id] = tomb;
      return clone(tomb);
    }

    function getCapsule(id) { return capsules[id] ? clone(capsules[id]) : null; }

    function listCapsules(opts2) {
      var includeDeleted = !!(opts2 && opts2.includeDeleted);
      return Object.keys(capsules).sort()
        .map(function (id) { return clone(capsules[id]); })
        .filter(function (c) { return includeDeleted || !c.deleted; });
    }

    /* 摘要: {capsuleId: vv},供对端算增量 / 反熵比对。 */
    function digest() {
      var d = {};
      Object.keys(capsules).forEach(function (id) { d[id] = clone(capsules[id].vv); });
      return d;
    }

    /* 对端摘要里比我新/我没有的胶囊 id(我该向对端要的)。 */
    function missingFrom(peerDigest) {
      var want = [];
      Object.keys(peerDigest || {}).forEach(function (id) {
        var mine = capsules[id];
        if (!mine) { want.push(id); return; }
        var cmp = vvCompare(peerDigest[id], mine.vv);
        if (cmp === 'after' || cmp === 'concurrent') want.push(id);
      });
      return want.sort();
    }

    /* ----- 同步包 ----- */

    /* peerVV 给定时只装对端还没有的新版本(增量包);不给则全量。 */
    function makeSyncPackage(opts2) {
      opts2 = opts2 || {};
      var peerVV = opts2.peerVV || null;
      var maxItems = typeof opts2.maxItems === 'number' ? opts2.maxItems : Infinity;
      var items = [];
      Object.keys(capsules).sort().forEach(function (id) {
        if (items.length >= maxItems) return;
        var c = capsules[id];
        if (peerVV && vvDominatesOrEqual(peerVV, c.vv)) return; /* 对端已有更新版本 */
        items.push(sanitize(clone(c)).value);
      });
      var pkg = {
        type: PROTOCOL,
        version: PROTOCOL_VERSION,
        from: self.id,
        createdAt: nowOf(opts2.now),
        vv: nodeVV(),
        capsules: items
      };
      assertNoCoreMemory(pkg);
      pkg.checksum = hashString(stableStringify(pkg));
      return pkg;
    }

    function mergeConcurrent(local, incoming, now) {
      seq += 1;
      var mergedVV = vvMerge(local.vv, incoming.vv);
      mergedVV[self.id] = Math.max(mergedVV[self.id] || 0, seq);
      var merged;
      var reason;
      if (local.deleted !== incoming.deleted) {
        /* 并发删除 vs 编辑:保留编辑(宁可多留,不可误删),并记录冲突。 */
        merged = clone(local.deleted ? incoming : local);
        reason = 'delete-vs-edit';
      } else if (local.deleted && incoming.deleted) {
        merged = clone(local.updatedAt >= incoming.updatedAt ? local : incoming);
        reason = 'delete-vs-delete';
      } else {
        /* 同活:updatedAt 新者胜,平局 origin 字典序大者胜(各节点算出同一结果);
           tags 取并集,不丢任何一边的标注。 */
        var winner;
        if (incoming.updatedAt !== local.updatedAt) {
          winner = incoming.updatedAt > local.updatedAt ? incoming : local;
        } else {
          winner = String(incoming.origin) > String(local.origin) ? incoming : local;
        }
        merged = clone(winner);
        var tagSet = {};
        (local.tags || []).concat(incoming.tags || []).forEach(function (t) { tagSet[t] = true; });
        merged.tags = Object.keys(tagSet).sort();
        reason = 'edit-vs-edit';
      }
      merged.vv = mergedVV;
      merged.updatedAt = Math.max(local.updatedAt || 0, incoming.updatedAt || 0);
      merged.hash = capsuleHash(merged);
      conflicts.push({
        capsuleId: local.id, reason: reason, at: nowOf(now),
        localHash: local.hash, incomingHash: incoming.hash, mergedHash: merged.hash
      });
      return merged;
    }

    function applySyncPackage(pkg, now) {
      if (!isObj(pkg) || pkg.type !== PROTOCOL) {
        throw new Error('mesh: 不是星光组网同步包');
      }
      if (pkg.version !== PROTOCOL_VERSION) {
        throw new Error('mesh: 同步包版本不支持: ' + pkg.version);
      }
      var expect = pkg.checksum;
      var bare = clone(pkg); delete bare.checksum;
      if (!expect || hashString(stableStringify(bare)) !== expect) {
        throw new Error('mesh: 同步包校验和不符,拒绝应用(可能损坏或被篡改)');
      }
      var result = { applied: 0, skipped: 0, conflicts: 0, rejected: 0, rejectedIds: [] };
      (pkg.capsules || []).forEach(function (raw) {
        if (!raw || !raw.id || SYNCABLE_KINDS.indexOf(raw.kind) === -1) {
          result.rejected += 1;
          result.rejectedIds.push(raw && raw.id ? raw.id : '(无id)');
          return;
        }
        var incoming = sanitize(clone(raw)).value;
        incoming.tags = Array.isArray(incoming.tags) ? incoming.tags.map(String) : [];
        incoming.body = incoming.body == null ? '' : String(incoming.body);
        incoming.vv = isObj(incoming.vv) ? incoming.vv : {};
        incoming.deleted = !!incoming.deleted;
        incoming.hash = capsuleHash(incoming);
        var local = capsules[incoming.id];
        if (!local) {
          capsules[incoming.id] = incoming; /* 墓碑也存,防复活 */
          result.applied += 1;
          return;
        }
        var cmp = vvCompare(incoming.vv, local.vv);
        if (cmp === 'after') {
          capsules[incoming.id] = incoming;
          result.applied += 1;
        } else if (cmp === 'before') {
          result.skipped += 1;
        } else if (cmp === 'equal' && incoming.hash === local.hash) {
          result.skipped += 1;
        } else {
          /* concurrent,或 vv 相等但内容不同(异常并发):确定性合并 */
          capsules[incoming.id] = mergeConcurrent(local, incoming, now);
          result.applied += 1;
          result.conflicts += 1;
        }
      });
      return result;
    }

    /* ----- 离线队列 ----- */

    function enqueue(to, payload, opts2) {
      opts2 = opts2 || {};
      if (!to || typeof to !== 'string') throw new Error('mesh: enqueue 需要收件节点 id');
      var bad = findForbiddenKeys(payload);
      if (bad.length) {
        throw new Error('mesh: 队列载荷含禁用字段,拒绝入队: ' + bad.join(', '));
      }
      var msg = {
        id: opts2.id || genId('msg'),
        to: to,
        type: opts2.type || 'message',
        payload: clone(payload),
        createdAt: nowOf(opts2.now),
        attempts: 0,
        maxRetries: typeof opts2.maxRetries === 'number' ? opts2.maxRetries : DEFAULT_MAX_RETRIES,
        nextRetryAt: nowOf(opts2.now),
        status: 'queued'
      };
      outbox.push(msg);
      return clone(msg);
    }

    /* 给某对端排一个同步包(对端离线时先排队,上线后 flush)。 */
    function enqueueSync(to, peerVV, now) {
      return enqueue(to, makeSyncPackage({ peerVV: peerVV, now: now }),
        { type: 'sync-package', now: now });
    }

    /* sendFn(msg) 返回 true=送达;false/抛错=失败退避重试。
       支持返回 Promise。已知离线的对端直接顺延,不消耗重试次数。 */
    function flush(sendFn, now) {
      var t = nowOf(now);
      var report = { sent: 0, deferred: 0, retried: 0, dead: 0 };
      var due = outbox.filter(function (m) { return m.nextRetryAt <= t; });
      var chain = Promise.resolve();
      due.forEach(function (msg) {
        chain = chain.then(function () {
          if (outbox.indexOf(msg) === -1) return;
          var peer = peers[msg.to];
          if (peer && peer.status === 'offline') { report.deferred += 1; return; }
          return Promise.resolve()
            .then(function () { return sendFn(clone(msg)); })
            .then(function (ok) {
              if (ok) {
                outbox.splice(outbox.indexOf(msg), 1);
                report.sent += 1;
              } else { throw new Error('send returned false'); }
            })
            .catch(function () {
              msg.attempts += 1;
              if (msg.attempts > msg.maxRetries) {
                outbox.splice(outbox.indexOf(msg), 1);
                msg.status = 'dead';
                deadLetters.push(msg);
                report.dead += 1;
              } else {
                msg.nextRetryAt = t + Math.min(60000, 1000 * Math.pow(2, msg.attempts));
                report.retried += 1;
              }
            });
        });
      });
      return chain.then(function () { return report; });
    }

    /* ----- 持久化(默认不含核心记忆) ----- */

    function serialize(opts2) {
      var state = {
        format: 'xg-mesh-node', version: PROTOCOL_VERSION,
        self: clone(self), seq: seq,
        peers: clone(peers), capsules: clone(capsules),
        outbox: clone(outbox), deadLetters: clone(deadLetters),
        conflicts: clone(conflicts)
      };
      if (opts2 && opts2.includeCoreMemory) state.coreMemory = clone(coreMemory);
      return JSON.stringify(state);
    }

    function restoreFrom(json) {
      var state = typeof json === 'string' ? JSON.parse(json) : json;
      if (!state || state.format !== 'xg-mesh-node') {
        throw new Error('mesh: 不是星光组网节点存档');
      }
      if (state.self && state.self.id !== self.id) {
        throw new Error('mesh: 存档节点 id 不符: ' + state.self.id + ' != ' + self.id);
      }
      seq = state.seq || 0;
      peers = state.peers || {};
      capsules = state.capsules || {};
      outbox = state.outbox || [];
      deadLetters = state.deadLetters || [];
      conflicts = state.conflicts || [];
      if ('coreMemory' in state) coreMemory = state.coreMemory;
      return api;
    }

    function stats() {
      var alive = 0;
      Object.keys(peers).forEach(function (id) {
        if (peers[id].status === 'online') alive += 1;
      });
      return {
        id: self.id, peers: Object.keys(peers).length, peersOnline: alive,
        capsules: listCapsules().length,
        tombstones: listCapsules({ includeDeleted: true }).length - listCapsules().length,
        queued: outbox.length, deadLetters: deadLetters.length,
        conflicts: conflicts.length, vv: nodeVV()
      };
    }

    var api = {
      id: self.id, name: self.name, role: self.role,
      caps: function () { return self.caps.slice(); },
      registerPeer: registerPeer,
      unregisterPeer: unregisterPeer,
      peers: function () {
        return Object.keys(peers).sort().map(function (id) { return clone(peers[id]); });
      },
      peer: function (id) { return peers[id] ? clone(peers[id]) : null; },
      heartbeat: heartbeat,
      sweep: sweep,
      startHeartbeat: startHeartbeat,
      setCoreMemory: setCoreMemory,
      getCoreMemory: getCoreMemory,
      addCapsule: addCapsule,
      removeCapsule: removeCapsule,
      getCapsule: getCapsule,
      listCapsules: listCapsules,
      digest: digest,
      missingFrom: missingFrom,
      nodeVV: nodeVV,
      makeSyncPackage: makeSyncPackage,
      applySyncPackage: applySyncPackage,
      enqueue: enqueue,
      enqueueSync: enqueueSync,
      outbox: function () { return clone(outbox); },
      deadLetters: function () { return clone(deadLetters); },
      flush: flush,
      conflictLog: function () { return clone(conflicts); },
      serialize: serialize,
      restoreFrom: restoreFrom,
      stats: stats
    };
    return api;
  }

  function restoreMeshNode(json) {
    var state = typeof json === 'string' ? JSON.parse(json) : json;
    if (!state || !state.self) throw new Error('mesh: 存档缺 self');
    return createMeshNode(state.self).restoreFrom(state);
  }

  var XGMesh = {
    PROTOCOL: PROTOCOL,
    PROTOCOL_VERSION: PROTOCOL_VERSION,
    SYNCABLE_KINDS: SYNCABLE_KINDS.slice(),
    createMeshNode: createMeshNode,
    restoreMeshNode: restoreMeshNode,
    vvCompare: vvCompare,
    vvMerge: vvMerge,
    vvIncrement: vvIncrement,
    vvDominatesOrEqual: vvDominatesOrEqual,
    hashString: hashString,
    sanitize: function (v) { return sanitize(v); },
    findForbiddenKeys: findForbiddenKeys,
    assertNoCoreMemory: assertNoCoreMemory
  };

  root.XGMesh = XGMesh;
  if (typeof module !== 'undefined' && module.exports) module.exports = XGMesh;
})(typeof globalThis !== 'undefined' ? globalThis : this);
