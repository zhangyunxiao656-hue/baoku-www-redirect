// 星光无限画布核心 (自研, 学 Mua 节点工作流方法, 无第三方代码)
// 节点: prompt/image/video/text/storyboard; 连线=依赖; 导出=生成队列包
(function (root) {
  'use strict';
  var TYPES = ['prompt', 'image', 'video', 'text', 'storyboard'];
  var seq = 0;
  function uid(p) { seq++; return p + Date.now().toString(36) + seq.toString(36); }
  function createBoard(name) { return { name: name || '未命名画布', nodes: [], edges: [], view: { x: 0, y: 0, k: 1 } }; }
  function addNode(board, type, title, body, x, y) {
    if (TYPES.indexOf(type) < 0) type = 'text';
    var n = { id: uid('n'), type: type, title: title || type, body: body || '', x: x || 80, y: y || 80, ratio: type === 'video' || type === 'image' ? '9:16' : '', seconds: type === 'video' ? 5 : 0 };
    board.nodes.push(n); return n;
  }
  function find(board, id) { return board.nodes.filter(function (n) { return n.id === id; })[0] || null; }
  function reaches(board, from, to, seen) { // from 沿边能否到 to (防环)
    if (from === to) return true; seen = seen || {};
    return board.edges.some(function (e) { return e.from === from && !seen[e.to] && (seen[e.to] = 1, reaches(board, e.to, to, seen)); });
  }
  function connect(board, from, to) {
    if (!find(board, from) || !find(board, to) || from === to) return { ok: false, why: '节点不存在或自连' };
    if (board.edges.some(function (e) { return e.from === from && e.to === to; })) return { ok: false, why: '已连过' };
    if (reaches(board, to, from)) return { ok: false, why: '会成环' };
    var e = { id: uid('e'), from: from, to: to }; board.edges.push(e); return { ok: true, edge: e };
  }
  function removeNode(board, id) {
    board.nodes = board.nodes.filter(function (n) { return n.id !== id; });
    board.edges = board.edges.filter(function (e) { return e.from !== id && e.to !== id; });
  }
  function topo(board) { // 依赖在前
    var indeg = {}, adj = {}, out = [], q = [];
    board.nodes.forEach(function (n) { indeg[n.id] = 0; adj[n.id] = []; });
    board.edges.forEach(function (e) { if (adj[e.from]) { adj[e.from].push(e.to); indeg[e.to]++; } });
    board.nodes.forEach(function (n) { if (!indeg[n.id]) q.push(n.id); });
    while (q.length) { var id = q.shift(); out.push(find(board, id)); adj[id].forEach(function (t) { if (--indeg[t] === 0) q.push(t); }); }
    return out.length === board.nodes.length ? out : board.nodes.slice();
  }
  function splitStoryboard(text) { // 按「镜头N/第N镜/Shot N」拆分镜
    var parts = String(text || '').split(/(?=镜头\s*\d+|第\s*\d+\s*镜|Shot\s*\d+)/i).map(function (s) { return s.trim(); }).filter(Boolean);
    return parts.length ? parts : (String(text || '').trim() ? [String(text).trim()] : []);
  }
  function storyboardToNodes(board, text, x, y) {
    var shots = splitStoryboard(text), made = [], prev = null;
    shots.forEach(function (s, i) {
      var title = (s.match(/^(镜头\s*\d+|第\s*\d+\s*镜|Shot\s*\d+)/i) || ['镜头' + (i + 1)])[0];
      var n = addNode(board, 'video', title, s, (x || 80) + i * 280, y || 320);
      if (prev) connect(board, prev.id, n.id);
      made.push(n); prev = n;
    });
    return made;
  }
  function exportPack(board) { // 视频线生成队列包: 拓扑序, 带上游引用
    return {
      kind: 'xingguang-canvas-pack', version: 1, name: board.name,
      floor: '基准底线: 52秒数袜子3D水彩毛绒, 低于不发',
      // 封号风险优化: 单号/低频/正常节奏, 不导入主号登录态, 不号池轮转
      pacing: { accounts: 1, concurrency: 1, minIntervalSec: 120, dailyCap: 20, importMainLogin: false, poolRotation: false },
      jobs: topo(board).map(function (n) {
        return { id: n.id, type: n.type, title: n.title, prompt: n.body, ratio: n.ratio, seconds: n.seconds,
          dependsOn: board.edges.filter(function (e) { return e.to === n.id; }).map(function (e) { return e.from; }) };
      })
    };
  }
  function serialize(board) { return JSON.stringify(board); }
  function deserialize(s) {
    try { var b = JSON.parse(s); if (!b || !Array.isArray(b.nodes) || !Array.isArray(b.edges)) return null;
      // 导入文件不可信:类型白名单/数值有限/字符串与数量封顶,防注入与卡死
      var num = function (v, d) { v = Number(v); return Number.isFinite(v) ? Math.max(-100000, Math.min(100000, v)) : d; };
      var seen = {};
      var nodes = b.nodes.slice(0, 500).filter(function (n) { return n && typeof n === 'object'; }).map(function (n, i) {
        var id = String(n.id || ('n' + i)).slice(0, 64);
        if (seen[id]) id = id + '-' + i; seen[id] = 1;
        return { id: id, type: TYPES.indexOf(n.type) >= 0 ? n.type : 'text',
          title: String(n.title || '').slice(0, 200), body: String(n.body || '').slice(0, 5000),
          x: num(n.x, 80), y: num(n.y, 80),
          ratio: /^\d{1,3}:\d{1,3}$/.test(String(n.ratio || '')) ? String(n.ratio) : '',
          seconds: Math.max(0, Math.min(3600, num(n.seconds, 0))) };
      });
      var ids = {}; nodes.forEach(function (n) { ids[n.id] = 1; });
      var edges = b.edges.slice(0, 1000).filter(function (e) {
        return e && ids[e.from] && ids[e.to] && e.from !== e.to;
      }).map(function (e, i) { return { id: String(e.id || ('e' + i)).slice(0, 64), from: e.from, to: e.to }; });
      var v = b.view || {};
      return { name: String(b.name || '未命名画布').slice(0, 100), nodes: nodes, edges: edges,
        view: { x: num(v.x, 0), y: num(v.y, 0), k: Math.max(0.1, Math.min(3, num(v.k, 1))) } };
    } catch (e) { return null; }
  }
  function seedVideoBoard() { // 二线启蒙模板: 角色定妆 -> 分镜链 -> 验收
    var b = createBoard('二线启蒙·一集');
    var ref = addNode(b, 'image', '角色定妆图', '3D水彩毛绒白兔粉蝴蝶结奶油裙(幼儿段), 黄鸭, 圆眼镜绿马甲猫头鹰; 全集同一角色不换装不混段', 60, 60);
    var style = addNode(b, 'prompt', '画风底线', '3D水彩毛绒, 真动态, 完整故事弧, 字幕同步, 无水印; 低于52秒数袜子基准不发', 60, 260);
    var shots = storyboardToNodes(b, '镜头1 开场钩子2秒提问停顿\n镜头2 数1\n镜头3 数2\n镜头4 数3\n镜头5 数4\n镜头6 数5庆祝+评论引导', 380, 60);
    shots.forEach(function (s) { connect(b, ref.id, s.id); connect(b, style.id, s.id); });
    var gate = addNode(b, 'text', '验收门', '抽帧目视+ffprobe: 1080x1920, >=12Mbps, 真动态, 字幕对, 无水印; 过门才发布入合集', 380, 340);
    if (shots.length) connect(b, shots[shots.length - 1].id, gate.id);
    return b;
  }
  var api = { TYPES: TYPES, createBoard: createBoard, addNode: addNode, connect: connect, removeNode: removeNode,
    topo: topo, splitStoryboard: splitStoryboard, storyboardToNodes: storyboardToNodes,
    exportPack: exportPack, serialize: serialize, deserialize: deserialize, seedVideoBoard: seedVideoBoard };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.XingguangCanvas = api;
})(typeof window !== 'undefined' ? window : globalThis);
