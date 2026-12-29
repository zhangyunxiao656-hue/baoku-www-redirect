/* 星光模型胶囊 v6.2 Q4_K_M 下载/启用入口
   模型已托管 GitHub Release 直链(379MB); 网页内下载顺序: 同源分片(若上线) -> 直链分段Range(断点续传)
   直链无 CORS 头时浏览器会拦, 兜底: 点直链下载到手机后「导入模型文件」(绕开 CORS)
   推理引擎见 model-engine.js(wllama), 通过 XingguangModel.getFile() 取 OPFS 模型 */
(function () {
  'use strict';
  var EXPECT = {
    file: 'qwen3-0.6b-v62-Q4_K_M.gguf',
    bytes: 396700896,
    sha256: '140fab90cf9da6e3dd79f9952e8d5be828a572200a2d9dc81531de96a50b0b51',
    version: 'v6.2', evalStrict: '21/24', evalSemantic: '22/24',
    directUrl: 'https://github.com/zhangyunxiao656-hue/qwen3-0.6b-v62-gguf/releases/download/v6.2/qwen3-0.6b-v62-Q4_K_M.gguf'
  };
  var cancelFlag = false;
  var LS_KEY = 'xingguang-model-v62';
  var OPFS_NAME = EXPECT.file;

  /* ---- 增量 SHA-256(纯JS, 避免 379MB 整包进内存) ---- */
  var K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
  function Sha256() {
    this.h = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    this.buf = new Uint8Array(64); this.bufLen = 0; this.total = 0;
  }
  Sha256.prototype._block = function (b, off) {
    var w = new Int32Array(64), i, t;
    for (i = 0; i < 16; i++) w[i] = (b[off+i*4]<<24)|(b[off+i*4+1]<<16)|(b[off+i*4+2]<<8)|b[off+i*4+3];
    for (i = 16; i < 64; i++) {
      var x = w[i-15], y = w[i-2];
      var s0 = ((x>>>7)|(x<<25)) ^ ((x>>>18)|(x<<14)) ^ (x>>>3);
      var s1 = ((y>>>17)|(y<<15)) ^ ((y>>>19)|(y<<13)) ^ (y>>>10);
      w[i] = (w[i-16] + s0 + w[i-7] + s1) | 0;
    }
    var a=this.h[0],bb=this.h[1],c=this.h[2],d=this.h[3],e=this.h[4],f=this.h[5],g=this.h[6],hh=this.h[7];
    for (i = 0; i < 64; i++) {
      var S1 = ((e>>>6)|(e<<26)) ^ ((e>>>11)|(e<<21)) ^ ((e>>>25)|(e<<7));
      var ch = (e & f) ^ (~e & g);
      t = (hh + S1 + ch + K[i] + w[i]) | 0;
      var S0 = ((a>>>2)|(a<<30)) ^ ((a>>>13)|(a<<19)) ^ ((a>>>22)|(a<<10));
      var mj = (a & bb) ^ (a & c) ^ (bb & c);
      var t2 = (S0 + mj) | 0;
      hh=g; g=f; f=e; e=(d+t)|0; d=c; c=bb; bb=a; a=(t+t2)|0;
    }
    this.h[0]=(this.h[0]+a)|0; this.h[1]=(this.h[1]+bb)|0; this.h[2]=(this.h[2]+c)|0; this.h[3]=(this.h[3]+d)|0;
    this.h[4]=(this.h[4]+e)|0; this.h[5]=(this.h[5]+f)|0; this.h[6]=(this.h[6]+g)|0; this.h[7]=(this.h[7]+hh)|0;
  };
  Sha256.prototype.update = function (data) {
    this.total += data.length;
    var off = 0;
    if (this.bufLen) {
      var take = Math.min(64 - this.bufLen, data.length);
      this.buf.set(data.subarray(0, take), this.bufLen);
      this.bufLen += take; off = take;
      if (this.bufLen === 64) { this._block(this.buf, 0); this.bufLen = 0; }
    }
    while (off + 64 <= data.length) { this._block(data, off); off += 64; }
    if (off < data.length) { this.buf.set(data.subarray(off), 0); this.bufLen = data.length - off; }
  };
  Sha256.prototype.hex = function () {
    var bitLenHi = Math.floor(this.total / 0x20000000), bitLenLo = (this.total << 3) >>> 0;
    var pad = new Uint8Array(72), n = 0;
    pad[n++] = 0x80;
    while ((this.bufLen + n) % 64 !== 56) pad[n++] = 0;
    pad[n++] = (bitLenHi>>>24)&255; pad[n++] = (bitLenHi>>>16)&255; pad[n++] = (bitLenHi>>>8)&255; pad[n++] = bitLenHi&255;
    pad[n++] = (bitLenLo>>>24)&255; pad[n++] = (bitLenLo>>>16)&255; pad[n++] = (bitLenLo>>>8)&255; pad[n++] = bitLenLo&255;
    var saved = this.total;
    this.update(pad.subarray(0, n)); this.total = saved;
    return this.h.map(function (x) { return (x>>>0).toString(16).padStart(8, '0'); }).join('');
  };

  function state() {
    try { return JSON.parse(localStorage.getItem(LS_KEY) || 'null'); } catch (e) { return null; }
  }
  function setState(s) {
    try { s ? localStorage.setItem(LS_KEY, JSON.stringify(s)) : localStorage.removeItem(LS_KEY); } catch (e) {}
  }
  function opfsRoot() {
    if (!navigator.storage || !navigator.storage.getDirectory) return Promise.reject(new Error('此浏览器不支持 OPFS 存储'));
    return navigator.storage.getDirectory();
  }
  function getFile() {
    return opfsRoot().then(function (r) { return r.getFileHandle(OPFS_NAME); })
      .then(function (h) { return h.getFile(); })
      .then(function (f) { return f.size === EXPECT.bytes ? f : null; })
      .catch(function () { return null; });
  }
  function fetchPartsManifest() {
    return fetch('model-parts.json', { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error('分片清单未上线(HTTP ' + r.status + ')，模型还在托管上传中');
      return r.json();
    }).then(function (m) {
      if (!m.parts || !m.parts.length) throw new Error('分片清单为空');
      if (m.sha256 && m.sha256 !== EXPECT.sha256) throw new Error('清单校验值与预期不一致，已停止');
      return m;
    });
  }
  /* 下载全部分片 -> OPFS, 逐片校验 + 整包校验; onProgress(doneBytes,totalBytes,partIdx,partCount) */
  /* 断点续传: OPFS .part 已有字节数即进度; 先把已有部分喂进整包哈希再续写 */
  function partSize(root) {
    return root.getFileHandle(OPFS_NAME + '.part').then(function (h) { return h.getFile(); })
      .then(function (f) { return f.size; }).catch(function () { return 0; });
  }
  function hashExisting(root, whole, size) {
    if (!size) return Promise.resolve();
    return root.getFileHandle(OPFS_NAME + '.part').then(function (h) { return h.getFile(); }).then(function (f) {
      var reader = f.stream().getReader();
      function step() {
        return reader.read().then(function (res) {
          if (res.done) return null;
          whole.update(res.value); return step();
        });
      }
      return step();
    });
  }
  function finalize(root, writable, whole, done) {
    if (done !== EXPECT.bytes) throw new Error('总大小不对: ' + done);
    if (whole.hex() !== EXPECT.sha256) throw new Error('整包 SHA256 校验失败，已下载部分保留可续传重验');
    return writable.close().then(function () {
      return root.getFileHandle(OPFS_NAME + '.part').then(function (h) {
        if (h.move) return h.move(OPFS_NAME);
        return h.getFile().then(function (f) {
          return root.getFileHandle(OPFS_NAME, { create: true }).then(function (th) {
            return th.createWritable().then(function (w) {
              return w.write(f).then(function () { return w.close(); });
            });
          }).then(function () { return root.removeEntry(OPFS_NAME + '.part'); });
        });
      });
    }).then(function () {
      setState({ version: EXPECT.version, bytes: EXPECT.bytes, sha256: EXPECT.sha256, enabled: true, at: Date.now() });
      return true;
    });
  }
  function openAppend(root, size) {
    return root.getFileHandle(OPFS_NAME + '.part', { create: true }).then(function (handle) {
      return handle.createWritable({ keepExistingData: size > 0 }).then(function (writable) {
        return writable.seek(size).then(function () { return writable; });
      });
    });
  }
  /* 路线A 同源分片(断点: 按分片边界续) */
  function downloadParts(m, onProgress) {
    return opfsRoot().then(function (root) {
      return partSize(root).then(function (size) {
        var bounds = [0], acc = 0;
        m.parts.forEach(function (p) { acc += p.bytes || 0; bounds.push(acc); });
        var startIdx = bounds.indexOf(size);
        if (startIdx < 0 || size > EXPECT.bytes) { size = 0; startIdx = 0; }
        var whole = new Sha256();
        return hashExisting(root, whole, size).then(function () {
          return openAppend(root, size).then(function (writable) {
            var done = size, chain = Promise.resolve();
            m.parts.slice(startIdx).forEach(function (part, j) {
              var idx = startIdx + j;
              chain = chain.then(function () {
                if (cancelFlag) throw new Error('已取消，进度保留，下次续传');
                return fetch(part.url, { cache: 'no-store' }).then(function (r) {
                  if (!r.ok) throw new Error('分片 ' + (idx+1) + '/' + m.parts.length + ' 下载失败 HTTP ' + r.status);
                  return r.arrayBuffer();
                }).then(function (ab) {
                  var bytes = new Uint8Array(ab);
                  if (part.bytes && bytes.length !== part.bytes) throw new Error('分片 ' + (idx+1) + ' 大小不对');
                  var ph = new Sha256(); ph.update(bytes);
                  if (part.sha256 && ph.hex() !== part.sha256) throw new Error('分片 ' + (idx+1) + ' 校验失败');
                  whole.update(bytes); done += bytes.length;
                  if (onProgress) onProgress(done, EXPECT.bytes, idx + 1, m.parts.length);
                  return writable.write(bytes);
                });
              });
            });
            return chain.then(function () { return finalize(root, writable, whole, done); })
              .catch(function (e) { return writable.close().catch(function () {}).then(function () { throw e; }); });
          });
        });
      });
    });
  }
  /* 路线B 直链分段 Range(断点: 任意字节续; 无 CORS 时浏览器拦截, 报错引导直链下载+导入) */
  function downloadDirect(onProgress) {
    var CHUNK = 8 * 1024 * 1024;
    return opfsRoot().then(function (root) {
      return partSize(root).then(function (size) {
        if (size > EXPECT.bytes) size = 0;
        var whole = new Sha256();
        return hashExisting(root, whole, size).then(function () {
          return openAppend(root, size).then(function (writable) {
            var done = size;
            function step() {
              if (cancelFlag) throw new Error('已取消，进度保留，下次续传');
              if (done >= EXPECT.bytes) return finalize(root, writable, whole, done);
              var end = Math.min(done + CHUNK, EXPECT.bytes) - 1;
              return fetch(EXPECT.directUrl, { headers: { Range: 'bytes=' + done + '-' + end } })
                .then(function (r) {
                  if (r.status !== 206 && !(done === 0 && r.ok)) throw new Error('直链分段下载 HTTP ' + r.status);
                  return r.arrayBuffer();
                }).then(function (ab) {
                  var bytes = new Uint8Array(ab);
                  if (!bytes.length) throw new Error('直链返回空数据');
                  whole.update(bytes); done += bytes.length;
                  if (onProgress) onProgress(done, EXPECT.bytes, 0, 0);
                  return writable.write(bytes).then(step);
                });
            }
            return step().catch(function (e) {
              return writable.close().catch(function () {}).then(function () {
                if (e && /fetch|network|load failed/i.test(e.message || ''))
                  throw new Error('浏览器拦了直链下载(跨域)。点下面「直链下载模型」存到手机，再「导入模型文件」，一样能启用。已下进度保留。');
                throw e;
              });
            });
          });
        });
      });
    });
  }
  function download(onProgress) {
    cancelFlag = false;
    return fetchPartsManifest().then(function (m) { return downloadParts(m, onProgress); })
      .catch(function (e) {
        if (cancelFlag || /已取消|校验/.test(e.message || '')) throw e;
        return downloadDirect(onProgress);
      });
  }
  function cancelDownload() { cancelFlag = true; }
  function importFile(file, onProgress) {
    if (file.size !== EXPECT.bytes) return Promise.reject(new Error('文件大小不对，应为 ' + EXPECT.bytes + ' 字节'));
    return opfsRoot().then(function (root) {
      return root.getFileHandle(OPFS_NAME + '.part', { create: true }).then(function (handle) {
        return handle.createWritable().then(function (writable) {
          var whole = new Sha256(), done = 0;
          var reader = file.stream().getReader();
          function step() {
            return reader.read().then(function (res) {
              if (res.done) return null;
              whole.update(res.value); done += res.value.length;
              if (onProgress) onProgress(done, EXPECT.bytes, 0, 0);
              return writable.write(res.value).then(step);
            });
          }
          return step().then(function () {
            if (whole.hex() !== EXPECT.sha256) throw new Error('整包 SHA256 校验失败，不是 v6.2 Q4 模型');
            return writable.close();
          }).then(function () {
            return root.getFileHandle(OPFS_NAME + '.part').then(function (h) {
              if (h.move) return h.move(OPFS_NAME);
              return root.removeEntry(OPFS_NAME).catch(function () {}).then(function () { return h.move(OPFS_NAME); });
            });
          }).catch(function (e) {
            return writable.abort().catch(function () {}).then(function () { throw e; });
          });
        });
      });
    }).then(function () {
      setState({ version: EXPECT.version, bytes: EXPECT.bytes, sha256: EXPECT.sha256, enabled: true, at: Date.now() });
      return true;
    });
  }
  function remove() {
    setState(null);
    return opfsRoot().then(function (r) {
      return r.removeEntry(OPFS_NAME).catch(function () {})
        .then(function () { return r.removeEntry(OPFS_NAME + '.part').catch(function () {}); });
    }).catch(function () {});
  }
  function setEnabled(on) {
    var s = state(); if (!s) return false;
    s.enabled = !!on; setState(s); return true;
  }

  var api = { EXPECT: EXPECT, state: state, getFile: getFile, download: download,
              importFile: importFile, remove: remove, setEnabled: setEnabled, Sha256: Sha256, cancelDownload: cancelDownload };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  window.XingguangModel = api;

  /* ---- 设置抽屉入口(自注入, 不改 app.js) ---- */
  function fmtMB(n) { return (n / 1048576).toFixed(0) + 'MB'; }
  function mount() {
    var drawer = document.getElementById('drawer');
    if (!drawer || document.getElementById('modelCapsuleBox')) return;
    var box = document.createElement('div');
    box.id = 'modelCapsuleBox';
    box.innerHTML =
      '<p class="label">自有模型胶囊 v6.2（Q4，' + fmtMB(EXPECT.bytes) + '，评测 ' + EXPECT.evalStrict + '）</p>' +
      '<div class="rows">' +
      '<button id="modelDlBtn">下载并启用模型</button>' +
      '<a class="fileBtn" id="modelDirectLink" href="' + EXPECT.directUrl + '">直链下载模型</a>' +
      '<button id="modelCancelBtn" class="hidden">取消下载(保留进度)</button>' +
      '<label class="fileBtn">导入模型文件<input id="modelImport" type="file" accept=".gguf"></label>' +
      '<button id="modelToggleBtn" class="hidden">停用模型</button>' +
      '<button id="modelDelBtn" class="danger hidden">删除模型</button>' +
      '</div><p class="note" id="modelNote">可选胶囊，不进核心；没下载时用本地核心。建议 Wi-Fi。网页内下载被拦时：点直链下载存手机，再导入。</p>';
    var note = drawer.querySelector('#note');
    if (note) drawer.insertBefore(box, note); else drawer.appendChild(box);
    var dlBtn = box.querySelector('#modelDlBtn'), tgBtn = box.querySelector('#modelToggleBtn'),
        delBtn = box.querySelector('#modelDelBtn'), msg = box.querySelector('#modelNote'),
        imp = box.querySelector('#modelImport'), cancelBtn = box.querySelector('#modelCancelBtn');
    function refresh() {
      var s = state();
      if (s && s.sha256 === EXPECT.sha256) {
        dlBtn.textContent = '模型已下载（' + fmtMB(s.bytes) + '）';
        dlBtn.disabled = true;
        tgBtn.classList.remove('hidden'); delBtn.classList.remove('hidden');
        tgBtn.textContent = s.enabled ? '停用模型' : '启用模型';
        msg.textContent = s.enabled ? '模型胶囊已启用，校验通过。' : '模型已下载但未启用，当前用本地逻辑。';
      } else {
        dlBtn.disabled = false; dlBtn.textContent = '下载并启用模型';
        tgBtn.classList.add('hidden'); delBtn.classList.add('hidden');
      }
    }
    function progress(done, total, idx, count) {
      msg.textContent = '下载中 ' + fmtMB(done) + '/' + fmtMB(total) + '（' + Math.floor(done * 100 / total) + '%）' +
        (count ? '分片 ' + idx + '/' + count : '断点续传') + '，别关页面…';
    }
    dlBtn.addEventListener('click', function () {
      dlBtn.disabled = true; cancelBtn.classList.remove('hidden'); msg.textContent = '正在下载(有进度会自动续传)…';
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
      download(progress).then(function () {
        cancelBtn.classList.add('hidden'); msg.textContent = '下载完成，SHA256 校验通过，模型已启用。问开放问题就用它答。'; refresh();
      }).catch(function (e) {
        cancelBtn.classList.add('hidden'); msg.textContent = '下载没完成：' + e.message; dlBtn.disabled = false;
      });
    });
    imp.addEventListener('change', function () {
      var f = imp.files && imp.files[0]; if (!f) return;
      msg.textContent = '正在导入并校验…';
      importFile(f, progress).then(function () {
        msg.textContent = '导入完成，SHA256 校验通过，模型已启用。'; refresh();
      }).catch(function (e) { msg.textContent = '导入失败：' + e.message; });
    });
    cancelBtn.addEventListener('click', function () { cancelDownload(); msg.textContent = '正在取消，进度保留…'; });
    tgBtn.addEventListener('click', function () { var s = state(); setEnabled(!(s && s.enabled)); refresh(); });
    delBtn.addEventListener('click', function () { remove().then(refresh); });
    refresh();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
