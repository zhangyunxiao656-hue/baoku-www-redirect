(function () {
  'use strict';
  const Core = window.XingguangCore;
  const Voice = window.XingguangVoice;
  const chat = document.getElementById('chat');
  const input = document.getElementById('input');
  const note = document.getElementById('note');
  const stage = document.getElementById('stage');
  const card = document.getElementById('card3d');
  const statusText = document.getElementById('statusText');
  const voiceBar = document.getElementById('voiceBar');
  const micBtn = document.getElementById('mic');
  let mode = localStorage.getItem('xg_mode') || '普通';
  if (!Core.MODES.includes(mode)) mode = '普通';
  let memory = {};
  try { memory = JSON.parse(localStorage.getItem('xg_memory') || '{}'); } catch (e) { memory = {}; }
  let history = [];
  try { history = JSON.parse(localStorage.getItem('xg_history') || '[]'); } catch (e) { history = []; }
  let topic = localStorage.getItem('xg_topic') || null;
  let voiceOn = localStorage.getItem('xg_voice') !== '0';
  let installPrompt = null;
  let speakTimer = null;

  /* ===== 3D 立体星光：分层视差 + 拖动转视角 + 低端降级 ===== */
  const lowFx = (navigator.hardwareConcurrency || 8) <= 2 || (navigator.deviceMemory || 8) <= 2 ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (lowFx) document.body.classList.add('lowfx');
  // 形象模式：3d / star / q / minimal；低端机默认灵动小星星
  let avatarMode = localStorage.getItem('xg_avatar') || (lowFx ? 'star' : '3d');
  if (!['3d','star','q','minimal'].includes(avatarMode)) avatarMode = '3d';
  function paintAvatar() {
    stage.dataset.avatar = avatarMode;
    document.querySelectorAll('[data-avatar-mode]').forEach(b => b.classList.toggle('on', b.dataset.avatarMode === avatarMode));
    localStorage.setItem('xg_avatar', avatarMode);
  }
  document.querySelectorAll('[data-avatar-mode]').forEach(b => b.onclick = () => {
    avatarMode = b.dataset.avatarMode; paintAvatar(); syncGl();
    const names = {'3d':'真3D星光少女','star':'灵动小星星','q':'Q版星光','minimal':'极简低耗'};
    statusText.textContent = '形象已切换：' + names[avatarMode];
  });
  paintAvatar();
  /* v0.6 true 3D character (Three.js procedural), fallback to star on failure */
  const glBox = document.getElementById('gl3d');
  let glOk = false;
  function syncGl() {
    if (!window.Xingguang3D) return;
    if (avatarMode === '3d') {
      if (!glOk) glOk = Xingguang3D.init(glBox);
      if (glOk) { Xingguang3D.start(); Xingguang3D.wave(); }
      else { avatarMode = 'star'; paintAvatar(); statusText.textContent = '此设备不支持真3D，已降级灵动小星星'; }
    } else if (glOk) Xingguang3D.stop();
  }
  syncGl();
  let rotX = -4, rotY = -10, targetX = -4, targetY = -10, dragging = false, lastX = 0, lastY = 0, idleT = 0, dragHoldUntil = 0;
  (function stars() {
    const box = document.getElementById('stars');
    for (let i = 0; i < 26; i++) {
      const s = document.createElement('i');
      const size = 2 + Math.random() * 3;
      s.style.cssText = 'left:' + (Math.random() * 100) + '%;top:' + (Math.random() * 88) + '%;width:' + size + 'px;height:' + size + 'px;animation-delay:' + (Math.random() * 2.8) + 's;transform:translateZ(' + (Math.round(Math.random() * 70 - 20)) + 'px)';
      box.appendChild(s);
    }
  })();
  function render3d() {
    idleT += 0.016;
    if (!dragging && !lowFx && Date.now() > dragHoldUntil) {
      targetY = -10 + Math.sin(idleT * 0.55) * 11;
      targetX = -4 + Math.cos(idleT * 0.42) * 5;
    }
    rotX += (targetX - rotX) * 0.08;
    rotY += (targetY - rotY) * 0.08;
    const bob = lowFx ? 0 : Math.sin(idleT * 1.5) * 5;
    card.style.transform = 'translateY(' + bob + 'px) rotateX(' + rotX + 'deg) rotateY(' + rotY + 'deg)';
    const starEl = document.getElementById('starAvatar');
    if (starEl && avatarMode === 'star') starEl.style.transform = 'translateY(' + bob + 'px) rotateX(' + (rotX*0.6) + 'deg) rotateY(' + rotY + 'deg)';
    requestAnimationFrame(render3d);
  }
  requestAnimationFrame(render3d);
  stage.addEventListener('pointerdown', e => { if (avatarMode === '3d') return; dragging = true; lastX = e.clientX; lastY = e.clientY; stage.setPointerCapture(e.pointerId); });
  stage.addEventListener('pointermove', e => {
    if (!dragging) return;
    targetY = Math.max(-42, Math.min(42, targetY + (e.clientX - lastX) * 0.35));
    targetX = Math.max(-26, Math.min(22, targetX - (e.clientY - lastY) * 0.28));
    lastX = e.clientX; lastY = e.clientY;
  });
  ['pointerup', 'pointercancel'].forEach(ev => stage.addEventListener(ev, () => { dragging = false; dragHoldUntil = Date.now() + 4000; }));
  (function blinkLoop() {
    setTimeout(() => {
      stage.classList.add('blinking');
      setTimeout(() => stage.classList.remove('blinking'), 240);
      blinkLoop();
    }, 2200 + Math.random() * 2600);
  })();
  function setState(state, text) {
    stage.dataset.state = state;
    if (window.Xingguang3D && glOk) Xingguang3D.setState(state);
    if (text) statusText.textContent = text;
  }
  function setEmotion(text) {
    if (Voice) { stage.dataset.emotion = Voice.emotionOf(text); if (window.Xingguang3D && glOk) Xingguang3D.setEmotion(stage.dataset.emotion); }
  }

  function save() {
    localStorage.setItem('xg_mode', mode);
    localStorage.setItem('xg_memory', JSON.stringify(memory));
    localStorage.setItem('xg_history', JSON.stringify(history.slice(-100)));
    localStorage.setItem('xg_voice', voiceOn ? '1' : '0');
    if (topic) localStorage.setItem('xg_topic', topic);
  }
  function add(text, who, record) {
    const d = document.createElement('div');
    d.className = 'msg ' + who;
    d.textContent = text;
    chat.appendChild(d);
    chat.scrollTo({ top: chat.scrollHeight, behavior: 'smooth' });
    if (record !== false) { history.push({ who, text }); save(); }
    return d;
  }
  function stopSpeak() {
    clearTimeout(speakTimer);
    try { speechSynthesis.cancel(); } catch (e) {}
    if (window.XingguangNative && window.XingguangNative.stopSpeak) {
      try { window.XingguangNative.stopSpeak(); } catch (e) {}
    }
    setState('idle', '我在，陪你聊天');
  }
  function speak(text) {
    if (!voiceOn) { setState('idle', '我在，陪你聊天'); return; }
    setState('speaking', '星光正在说话…');
    clearTimeout(speakTimer);
    const estMs = Math.min(16000, Math.max(1200, String(text).length * 190));
    speakTimer = setTimeout(() => setState('idle', '我在，陪你聊天'), estMs);
    if (window.XingguangNative && window.XingguangNative.speak) {
      try { window.XingguangNative.speak(text); return; } catch (e) {}
    }
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'zh-CN'; u.rate = 1.05; u.pitch = 1.08;
      u.onend = () => { clearTimeout(speakTimer); setState('idle', '我在，陪你聊天'); };
      u.onerror = u.onend;
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    } catch (e) {}
  }
  window.__xgSpeakDone = () => { clearTimeout(speakTimer); setState('idle', '我在，陪你聊天'); };

  function applyMode(next, authorized) {
    const r = Core.setMode(mode, next, authorized);
    mode = r.mode; save(); paintMode(); add(r.text, 'her'); speak(r.text);
    return r;
  }
  function send(raw) {
    const text = String(raw || input.value || '').trim();
    if (!text) return;
    add(text, 'me');
    input.value = '';
    setEmotion(text);
    setState('thinking', '星光思考中…');
    const typing = add('', 'her typing', false);
    typing.innerHTML = '<i></i><i></i><i></i>';
    setTimeout(() => {
      typing.remove();
      const r = Core.answer(text, { memory, mode, topic });
      topic = r.topic || topic;
      save();
      add(r.text, 'her');
      speak(r.text);
    }, 260);
  }
  // 语音命令入口：先解析命令，再决定动作
  function handleVoiceText(raw) {
    const cmd = Voice ? Voice.parseCommand(raw) : { action: 'chat', text: raw };
    voiceBar.classList.remove('live');
    voiceBar.textContent = '听到：' + String(raw || '').trim();
    if (cmd.action === 'empty') { voiceBar.textContent = '没听清，再点麦克风说一次'; setState('idle', '没听清，再说一次'); return; }
    if (cmd.action === 'stopSpeak') { stopSpeak(); voiceBar.textContent = '已停止朗读'; return; }
    if (cmd.action === 'voiceOn' || cmd.action === 'voiceOff') {
      voiceOn = cmd.action === 'voiceOn'; save(); paintVoice();
      add(voiceOn ? '朗读已打开。' : '朗读已关闭。', 'her');
      if (voiceOn) speak('朗读已打开。'); else setState('idle', '我在，陪你聊天');
      return;
    }
    if (cmd.action === 'clearChat') {
      if (confirm('只清空聊天记录，记忆保留。确认吗？')) {
        history = []; chat.innerHTML = ''; save();
        add('聊天已清空，记忆还在。我们继续。', 'her'); speak('聊天已清空，记忆还在。');
      }
      return;
    }
    if (cmd.action === 'setMode') {
      add(String(raw).trim(), 'me');
      let authorized = false;
      if (cmd.confirm && mode !== '无限') authorized = confirm('无限权限需要 ZYX 明确授权。确认开启吗？');
      applyMode(cmd.mode, authorized);
      return;
    }
    send(cmd.text);
  }
  function paintMode() {
    document.querySelectorAll('.modes button').forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
  }
  function paintVoice() {
    document.getElementById('voiceToggle').textContent = '朗读：' + (voiceOn ? '开' : '关');
  }

  document.getElementById('send').onclick = () => send();
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
  });
  document.querySelectorAll('.chips button').forEach(b => b.onclick = () => send(b.textContent));
  document.querySelectorAll('.modes button').forEach(b => b.onclick = () => {
    const next = b.dataset.mode;
    let authorized = false;
    if (next === '无限' && mode !== '无限') authorized = confirm('无限权限需要 ZYX 明确授权。确认开启吗？');
    applyMode(next, authorized);
  });
  document.getElementById('voiceToggle').onclick = () => {
    voiceOn = !voiceOn; save(); paintVoice();
    if (!voiceOn) stopSpeak();
  };
  document.getElementById('clearBtn').onclick = () => {
    if (!confirm('只清空聊天记录，记忆保留。确认吗？')) return;
    history = []; chat.innerHTML = ''; save();
    add('聊天已清空，记忆还在。我们继续。', 'her');
  };
  document.getElementById('exportBtn').onclick = () => {
    const text = Core.exportMemory(memory, mode);
    if (window.XingguangNative && window.XingguangNative.exportMemory) {
      try { window.XingguangNative.exportMemory(text); return; } catch (e) {}
    }
    const blob = new Blob([text], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'xingguang-memory-v0.6.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    add('记忆已导出，共 ' + Object.keys(memory).length + ' 条。', 'her');
  };
  document.getElementById('importFile').addEventListener('change', async e => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const r = Core.importMemory(await file.text());
      memory = r.memory;
      if (r.mode !== '无限') mode = r.mode;
      save(); paintMode();
      add('记忆导入完成，共 ' + r.count + ' 条。', 'her');
    } catch (err) {
      add('导入失败：文件不是星光记忆 JSON。', 'her');
    }
    e.target.value = '';
  });

  /* ===== 语音控制聊天：点按/按住说话，识别转文字自动发送 ===== */
  let recognition = null, listening = false, pressStart = 0, holdMode = false, finalText = '';
  function setListening(on, hint) {
    listening = on;
    micBtn.classList.toggle('listening', on);
    micBtn.querySelector('span').textContent = on ? '听着…' : '说话';
    voiceBar.classList.toggle('live', on);
    if (hint) voiceBar.textContent = hint;
    setState(on ? 'listening' : 'idle', on ? '星光正在听你说话…' : '我在，陪你聊天');
  }
  function startListening() {
    if (listening) return;
    stopSpeak();
    if (window.XingguangNative && window.XingguangNative.startVoice) {
      setListening(true, '正在听…说完自动发送（需授权麦克风）');
      try { window.XingguangNative.startVoice(); return; } catch (e) { setListening(false); }
    }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      voiceBar.textContent = '这个浏览器不支持语音识别，请打字聊天；星光朗读仍可用。小米请用 APK 版语音。';
      add('这个浏览器不支持语音识别，你先打字和我聊；我的朗读仍可用。小米手机装 APK 版就能语音说话。', 'her');
      setState('idle', '不支持语音识别，可打字聊天');
      return;
    }
    recognition = new SR();
    recognition.lang = 'zh-CN';
    recognition.interimResults = true;
    recognition.continuous = false;
    finalText = '';
    recognition.onresult = e => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) finalText += t; else interim += t;
      }
      const shown = (finalText + interim).trim();
      if (shown) { input.value = shown; voiceBar.textContent = '听到：' + shown; }
    };
    recognition.onerror = e => {
      setListening(false);
      const msg = e.error === 'not-allowed' || e.error === 'service-not-allowed'
        ? '麦克风没授权。请允许浏览器/手机使用麦克风后再点说话；也可以先打字。'
        : '语音没听清，再点麦克风说一次；也可以打字。';
      voiceBar.textContent = msg;
      add(msg, 'her');
    };
    recognition.onend = () => {
      const was = listening;
      setListening(false);
      const text = (finalText || input.value || '').trim();
      finalText = '';
      if (was && text) handleVoiceText(text);
      else if (was) voiceBar.textContent = '没听清，再点麦克风说一次';
    };
    try {
      recognition.start();
      setListening(true, '正在听…说完自动发送');
    } catch (e) {
      setListening(false);
      voiceBar.textContent = '语音启动失败，再试一次或打字。';
    }
  }
  function stopListening() {
    if (window.XingguangNative && window.XingguangNative.stopVoice) {
      try { window.XingguangNative.stopVoice(); } catch (e) {}
    }
    if (recognition) { try { recognition.stop(); } catch (e) {} }
  }
  micBtn.addEventListener('pointerdown', e => {
    e.preventDefault();
    pressStart = Date.now();
    holdMode = false;
    if (!listening) startListening();
  });
  micBtn.addEventListener('pointerup', e => {
    e.preventDefault();
    const held = Date.now() - pressStart;
    if (held >= 450) { holdMode = true; stopListening(); }
    // 短按：保持聆听，说完自动结束发送；再点一次手动结束
    else if (listening && pressStart && micBtn.dataset.armed === '1') { stopListening(); micBtn.dataset.armed = ''; }
    else micBtn.dataset.armed = '1';
    setTimeout(() => { micBtn.dataset.armed = ''; }, 6000);
  });
  micBtn.addEventListener('contextmenu', e => e.preventDefault());

  window.__xgVoice = text => { setListening(false); handleVoiceText(text); };
  window.__xgVoicePartial = text => {
    if (text) { input.value = text; voiceBar.classList.add('live'); voiceBar.textContent = '听到：' + text; }
  };
  window.__xgVoiceError = msg => {
    setListening(false);
    const text = msg || '语音没听清，再点麦克风说一次；也可以打字。';
    voiceBar.textContent = text;
    add(text, 'her');
  };
  window.__xgExportDone = ok => add(ok ? '记忆已保存到你选择的位置。' : '记忆导出已取消。', 'her');
  window.__xgUpdate = text => add(text, 'her');
  document.getElementById('updateBtn').onclick = () => {
    if (window.XingguangNative && window.XingguangNative.checkUpdate) {
      add('正在检查更新…', 'her');
      try { window.XingguangNative.checkUpdate(mode); return; } catch (e) {}
    }
    add('网页版打开时会自动更新；APK 版点这里检查新版。', 'her');
  };

  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    installPrompt = e;
    document.getElementById('installBtn').classList.remove('hidden');
  });
  document.getElementById('installBtn').onclick = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    document.getElementById('installBtn').classList.add('hidden');
  };
  if (/iPhone|iPad|iPod/.test(navigator.userAgent) && !window.navigator.standalone) {
    note.textContent = '苹果安装：点 Safari 分享按钮，再点“添加到主屏幕”。语音需在 Safari 允许麦克风；不支持识别时可打字，朗读可用。';
  }
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }


  /* ===== 设置抽屉：形象/权限/朗读/导出导入/清空收纳 ===== */
  const drawer = document.getElementById('drawer');
  const scrim = document.getElementById('scrim');
  function openDrawer(){ drawer.hidden = false; scrim.hidden = false; }
  function closeDrawer(){ drawer.hidden = true; scrim.hidden = true; }
  document.getElementById('settingsBtn').onclick = openDrawer;
  document.getElementById('drawerClose').onclick = closeDrawer;
  scrim.onclick = closeDrawer;
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeDrawer(); });

  paintMode(); paintVoice();
  if (history.length) history.slice(-30).forEach(h => add(h.text, h.who, false));
  else add('ZYX，我是星光。点麦克风就能和我说话，也能打字聊。', 'her');
})();
