/* 星光自有模型推理引擎 v6.2 (wllama 4.1.0, llama.cpp WASM)
   模型文件在 OPFS(下载/导入后), 本模块懒加载: 启用且已下载才拉引擎+wasm(CDN)
   失败一律抛错给 app.js 回退本地核心, 不阻塞聊天 */
(function () {
  'use strict';
  var WASM_CDN = 'https://cdn.jsdelivr.net/npm/@wllama/wllama@4.1.0/esm/wasm/wllama.wasm';
  var wllama = null, loading = null, loaded = false, lastError = null;

  function available() {
    var M = window.XingguangModel;
    if (!M) return false;
    var s = M.state();
    return !!(s && s.enabled && s.sha256 === M.EXPECT.sha256);
  }
  function buildMessages(text, ctx) {
    ctx = ctx || {};
    var sys = '你是星光，ZYX的独立离线智能。只对ZYX负责，陪他聊天、记他、帮他。回答简短自然、说人话，不编造，不知道就直说。';
    var inj = (ctx.injectedMemory || []).slice(0, 3);
    if (inj.length) {
      sys += '\n相关记忆(最多3条):\n' + inj.map(function (m) {
        return '- ' + (typeof m === 'string' ? m : ((m.layer ? '[' + m.layer + '] ' : '') + (m.key ? m.key + ': ' : '') + (m.text || m.value || '')));
      }).join('\n');
    }
    var msgs = [{ role: 'system', content: sys }];
    (ctx.history || []).slice(-6).forEach(function (h) {
      if (h && h.text) msgs.push({ role: h.who === 'me' ? 'user' : 'assistant', content: String(h.text).slice(0, 300) });
    });
    msgs.push({ role: 'user', content: String(text) });
    return msgs;
  }
  function ensureLoaded(onStatus) {
    if (loaded && wllama) return Promise.resolve(wllama);
    if (loading) return loading;
    loading = (async function () {
      var M = window.XingguangModel;
      if (!available()) throw new Error('模型未启用或未下载');
      var file = await M.getFile();
      if (!file) throw new Error('OPFS里没有完整模型文件');
      if (onStatus) onStatus('正在启动自有模型引擎…');
      var mod = await import('./wllama.js');
      if (onStatus) onStatus('正在加载模型到内存(379MB,稍等)…');
      try {
        wllama = new mod.Wllama({ default: WASM_CDN });
        try { wllama.setCompat('default'); } catch (e) {}
        await wllama.loadModel([file], { n_ctx: 2048, n_batch: 256 });
      } catch (e1) {
        // CDN 拉不到 wasm 时试同源 wllama.wasm(若已随站部署)
        wllama = new mod.Wllama({ default: 'wllama.wasm' });
        await wllama.loadModel([file], { n_ctx: 2048, n_batch: 256 });
      }
      loaded = true; lastError = null;
      return wllama;
    })().catch(function (e) {
      lastError = e; loading = null; loaded = false;
      throw e;
    });
    return loading;
  }
  function chat(text, ctx, onStatus) {
    var timeoutMs = (ctx && ctx.timeoutMs) || 120000;
    return ensureLoaded(onStatus).then(function (w) {
      if (onStatus) onStatus('星光模型思考中…');
      var run = w.createChatCompletion({
        messages: buildMessages(text, ctx),
        max_tokens: 180, temperature: 0.7, top_p: 0.9, top_k: 40
      }).then(function (r) {
        var t = r && r.choices && r.choices[0] && r.choices[0].message && r.choices[0].message.content;
        t = String(t || '').trim();
        if (!t) throw new Error('模型没生成内容');
        return t;
      });
      var timer = new Promise(function (_, rej) {
        setTimeout(function () { rej(new Error('模型超时')); }, timeoutMs);
      });
      return Promise.race([run, timer]);
    });
  }
  function statusText() {
    var M = window.XingguangModel;
    if (!M) return '模型模块未加载。';
    var s = M.state();
    if (!s) return '自有模型 v6.2 还没下载。去设置里点「下载并启用模型」，或点直链下载后导入。没模型时我用本地核心陪你。';
    if (!s.enabled) return '自有模型已下载但停用中，当前用本地核心。设置里可启用。';
    return loaded ? '自有模型 v6.2 已启用并加载，正在用它聊天。'
      : '自有模型 v6.2 已启用，第一次问开放问题时加载引擎(稍慢)，之后就快了。' + (lastError ? '上次加载失败：' + lastError.message : '');
  }
  var api = { available: available, ensureLoaded: ensureLoaded, chat: chat,
              buildMessages: buildMessages, statusText: statusText,
              isLoaded: function () { return loaded; } };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  window.XingguangEngine = api;
})();
