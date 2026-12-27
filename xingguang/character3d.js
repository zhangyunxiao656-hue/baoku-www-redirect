/* Xingguang true-3D character: Three.js procedural modelling, no model file. MIT three.js bundled. */
(function () {
  'use strict';
  var container = null, renderer = null, scene = null, camera = null, clock = null;
  var root = null, body = null, headG = null, armL = null, armR = null, mouth = null;
  var eyeL = null, eyeR = null, lidL = null, lidR = null, hairBack = null, dust = null, ring1 = null, ring2 = null;
  var running = false, raf = 0, ready = false;
  var state = 'idle', emotion = 'idle';
  var rotY = 0, rotX = 0, velY = 0, dragging = false, lastX = 0, lastY = 0, holdUntil = 0;
  var waveUntil = 0, nodUntil = 0, blinkAt = 0, nextBlink = 1800;

  function mat(color, rough, metal, emissive, ei) {
    return new THREE.MeshStandardMaterial({ color: color, roughness: rough == null ? 0.55 : rough, metalness: metal || 0, emissive: emissive || 0x000000, emissiveIntensity: ei || 0 });
  }
  function mesh(geo, material, x, y, z, sx, sy, sz) {
    var m = new THREE.Mesh(geo, material);
    m.position.set(x || 0, y || 0, z || 0);
    if (sx != null) m.scale.set(sx, sy == null ? sx : sy, sz == null ? sx : sz);
    return m;
  }
  function starGeo(R, r, depth) {
    var s = new THREE.Shape();
    for (var i = 0; i < 10; i++) {
      var rad = i % 2 === 0 ? R : r, a = Math.PI / 2 + i * Math.PI / 5;
      var x = Math.cos(a) * rad, y = Math.sin(a) * rad;
      if (i === 0) s.moveTo(x, y); else s.lineTo(x, y);
    }
    s.closePath();
    return new THREE.ExtrudeGeometry(s, { depth: depth, bevelEnabled: true, bevelThickness: depth * 0.35, bevelSize: R * 0.08, bevelSegments: 2, curveSegments: 4 });
  }

  function build() {
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(34, 1, 0.1, 50);
    camera.position.set(0, 0.55, 7.2);
    camera.lookAt(0, 0.25, 0);
    scene.add(new THREE.AmbientLight(0xcfd8ff, 0.85));
    var key = new THREE.DirectionalLight(0xffffff, 1.15); key.position.set(3, 5, 5); scene.add(key);
    var rim = new THREE.PointLight(0x8f7bff, 1.4, 12); rim.position.set(-3.5, 2, -2); scene.add(rim);
    var warm = new THREE.PointLight(0xffc7e3, 0.8, 10); warm.position.set(3, 0.5, 3); scene.add(warm);

    var skin = mat(0xffe3d3, 0.5), hairM = mat(0x2c2a6e, 0.42, 0.05, 0x17124d, 0.35),
      hairHi = mat(0x4a3fa3, 0.38, 0.05, 0x241a6e, 0.4), dressM = mat(0x4b3fb8, 0.45, 0.08, 0x1d1460, 0.35),
      dress2 = mat(0x7a5cff, 0.4, 0.05, 0x2a1a80, 0.4), gold = mat(0xffd166, 0.25, 0.65, 0x8a5a00, 0.45),
      white = mat(0xffffff, 0.35), pink = mat(0xff9ec7, 0.6, 0, 0x7a1f4d, 0.25);

    root = new THREE.Group(); scene.add(root);
    body = new THREE.Group(); root.add(body);

    /* dress: lathe bell skirt + torso + hem + stars */
    var pts = [];
    [[0.16,0.62],[0.34,0.42],[0.52,0.12],[0.72,-0.28],[0.92,-0.72],[1.02,-1.05]].forEach(function(p){ pts.push(new THREE.Vector2(p[0], p[1])); });
    body.add(mesh(new THREE.LatheGeometry(pts, 40), dressM, 0, 0, 0));
    var hem = mesh(new THREE.TorusGeometry(1.0, 0.055, 12, 48), dress2, 0, -1.05, 0); hem.rotation.x = Math.PI / 2; body.add(hem);
    body.add(mesh(new THREE.SphereGeometry(0.42, 28, 22), dress2, 0, 0.62, 0, 0.92, 1.05, 0.78));
    var collar = mesh(new THREE.TorusGeometry(0.27, 0.07, 10, 32), white, 0, 0.98, 0.05); collar.rotation.x = Math.PI / 2.25; body.add(collar);
    var chestStar = mesh(starGeo(0.17, 0.075, 0.05), gold, 0, 0.72, 0.36); body.add(chestStar);
    for (var i = 0; i < 14; i++) {
      var a = i / 14 * Math.PI * 2, rr = 0.62 + (i % 3) * 0.14, yy = -0.25 - (i % 4) * 0.2;
      var st = mesh(starGeo(0.055, 0.025, 0.02), gold, Math.cos(a) * rr, yy, Math.sin(a) * rr);
      st.rotation.y = -a + Math.PI / 2; body.add(st);
    }
    /* shoes */
    [-0.28, 0.28].forEach(function (x) {
      body.add(mesh(new THREE.SphereGeometry(0.17, 18, 14), mat(0x2a2160, 0.4), x, -1.32, 0.18, 1, 0.62, 1.45));
      body.add(mesh(starGeo(0.07, 0.032, 0.025), gold, x, -1.24, 0.4));
    });

    /* arms with shoulder pivots */
    function arm(side) {
      var g = new THREE.Group(); g.position.set(0.42 * side, 0.88, 0);
      var sleeve = mesh(new THREE.SphereGeometry(0.2, 18, 14), dress2, 0.08 * side, -0.05, 0, 1, 1.15, 1); g.add(sleeve);
      var upper = mesh(new THREE.CylinderGeometry(0.105, 0.09, 0.62, 14), skin, 0.17 * side, -0.38, 0.03);
      upper.rotation.z = 0.38 * side; g.add(upper);
      g.add(mesh(new THREE.SphereGeometry(0.13, 16, 12), skin, 0.3 * side, -0.68, 0.06));
      g.rotation.z = 0.35 * side;
      body.add(g); return g;
    }
    armL = arm(-1); armR = arm(1);

    /* head group */
    headG = new THREE.Group(); headG.position.set(0, 1.62, 0); body.add(headG);
    headG.add(mesh(new THREE.SphereGeometry(0.78, 40, 32), skin, 0, 0, 0, 0.94, 1, 0.92));
    headG.add(mesh(new THREE.SphereGeometry(0.09, 12, 10), skin, -0.72, -0.05, 0.05));
    headG.add(mesh(new THREE.SphereGeometry(0.09, 12, 10), skin, 0.72, -0.05, 0.05));
    /* hair cap + back mass + long side locks + bangs */
    hairBack = mesh(new THREE.SphereGeometry(0.86, 40, 32), hairM, 0, 0.14, -0.17, 1, 1.08, 0.98); headG.add(hairBack);
    var cap = mesh(new THREE.SphereGeometry(0.82, 40, 28, 0, Math.PI * 2, 0, Math.PI * 0.52), hairHi, 0, 0.1, 0.02, 0.97, 1, 0.95);
    cap.rotation.x = -0.32; headG.add(cap);
    [-1, 1].forEach(function (side) {
      var lock = mesh(new THREE.CylinderGeometry(0.17, 0.07, 1.85, 14), hairM, 0.74 * side, -0.85, -0.08);
      lock.rotation.z = 0.1 * side; headG.add(lock);
      var lock2 = mesh(new THREE.CylinderGeometry(0.12, 0.05, 1.35, 12), hairHi, 0.6 * side, -0.62, 0.3);
      lock2.rotation.z = 0.16 * side; headG.add(lock2);
      var bang = mesh(new THREE.SphereGeometry(0.3, 20, 14), hairHi, 0.34 * side, 0.52, 0.62, 1.05, 0.72, 0.55);
      bang.rotation.z = -0.35 * side; headG.add(bang);
    });
    headG.add(mesh(new THREE.SphereGeometry(0.3, 20, 14), hairHi, 0, 0.62, 0.58, 1.1, 0.66, 0.55));
    var ahoge = mesh(new THREE.TorusGeometry(0.2, 0.045, 8, 20, Math.PI * 1.15), hairHi, 0.08, 0.92, 0.05);
    ahoge.rotation.z = -0.5; headG.add(ahoge);
    /* star hairpin + bow */
    var pin = mesh(starGeo(0.19, 0.085, 0.06), gold, 0.58, 0.55, 0.62); pin.rotation.z = 0.3; headG.add(pin);
    [-1, 1].forEach(function (side) {
      var loop = mesh(new THREE.SphereGeometry(0.16, 16, 12), pink, -0.52 + 0.15 * side, 0.72, 0.45, 1.25, 0.72, 0.5);
      loop.rotation.z = 0.55 * side; headG.add(loop);
    });
    headG.add(mesh(new THREE.SphereGeometry(0.09, 14, 10), gold, -0.52, 0.72, 0.52));

    /* eyes: white, iris, pupil, highlight, eyelid for blink */
    function eye(side) {
      var g = new THREE.Group(); g.position.set(0.3 * side, 0.02, 0.68);
      g.add(mesh(new THREE.SphereGeometry(0.145, 20, 16), white, 0, 0, 0, 0.9, 1.18, 0.45));
      g.add(mesh(new THREE.SphereGeometry(0.095, 18, 14), mat(0x5a4bd8, 0.25, 0, 0x1c1160, 0.5), 0, -0.01, 0.055, 0.9, 1.15, 0.4));
      g.add(mesh(new THREE.SphereGeometry(0.045, 14, 10), mat(0x14102e, 0.3), 0, -0.01, 0.095, 0.9, 1.2, 0.4));
      g.add(mesh(new THREE.SphereGeometry(0.032, 10, 8), mat(0xffffff, 0.2, 0, 0xffffff, 0.9), 0.035, 0.05, 0.12));
      var lid = mesh(new THREE.SphereGeometry(0.155, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), skin, 0, 0.03, 0.02, 0.95, 1.2, 0.5);
      lid.scale.y = 0.02; g.add(lid);
      var lash = mesh(new THREE.TorusGeometry(0.14, 0.018, 6, 20, Math.PI), mat(0x241d4d, 0.5), 0, 0.06, 0.07);
      g.add(lash);
      headG.add(g);
      return { g: g, lid: lid };
    }
    var eL = eye(-1), eR = eye(1); eyeL = eL.g; eyeR = eR.g; lidL = eL.lid; lidR = eR.lid;
    /* blush, nose, mouth */
    [-1, 1].forEach(function (side) {
      headG.add(mesh(new THREE.SphereGeometry(0.13, 16, 12), pink, 0.47 * side, -0.24, 0.6, 1.25, 0.62, 0.32));
    });
    headG.add(mesh(new THREE.SphereGeometry(0.035, 10, 8), mat(0xf2b79b, 0.5), 0, -0.13, 0.74));
    mouth = mesh(new THREE.SphereGeometry(0.075, 16, 12), mat(0xc24d6d, 0.45, 0, 0x5c1030, 0.3), 0, -0.34, 0.68, 1.25, 0.55, 0.45);
    headG.add(mouth);

    /* orbit rings + stardust */
    ring1 = mesh(new THREE.TorusGeometry(1.75, 0.018, 8, 90), mat(0xa99bff, 0.3, 0.3, 0x4a3fa3, 0.7), 0, 0.15, 0);
    ring1.rotation.x = Math.PI / 2.35; root.add(ring1);
    ring2 = mesh(new THREE.TorusGeometry(2.05, 0.013, 8, 90), mat(0xffd166, 0.3, 0.4, 0x8a5a00, 0.6), 0, 0.05, 0);
    ring2.rotation.x = Math.PI / 1.85; ring2.rotation.y = 0.5; root.add(ring2);
    for (var k = 0; k < 5; k++) {
      var aa = k / 5 * Math.PI * 2;
      var os = mesh(starGeo(0.09, 0.04, 0.03), gold, Math.cos(aa) * 1.75, 0.15 + Math.sin(aa) * 0.42, Math.sin(aa) * 1.1);
      os.userData.orbit = aa; root.add(os); (root.userData.orbitStars = root.userData.orbitStars || []).push(os);
    }
    var N = 260, pos = new Float32Array(N * 3);
    for (var n = 0; n < N; n++) {
      var th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1), rr2 = 1.7 + Math.random() * 1.5;
      pos[n * 3] = rr2 * Math.sin(ph) * Math.cos(th);
      pos[n * 3 + 1] = rr2 * Math.cos(ph) * 0.85 + 0.2;
      pos[n * 3 + 2] = rr2 * Math.sin(ph) * Math.sin(th);
    }
    var dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0xffe9a8, size: 0.045, transparent: true, opacity: 0.9, depthWrite: false }));
    root.add(dust);
    root.position.y = -0.25;
  }

  function resize() {
    if (!renderer || !container) return;
    var w = container.clientWidth || 320, h = container.clientHeight || 320;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }

  function tick() {
    if (!running) return;
    raf = requestAnimationFrame(tick);
    var t = clock.getElapsedTime(), now = performance.now();
    var speaking = state === 'speaking', listening = state === 'listening', thinking = state === 'thinking';
    /* float + breathing */
    body.position.y = Math.sin(t * 1.7) * 0.09;
    var br = 1 + Math.sin(t * 2.1) * 0.018;
    body.scale.set(br, 1 + Math.sin(t * 2.1) * 0.012, br);
    /* head: gentle sway, nod, speaking bob */
    var nod = now < nodUntil ? Math.sin((nodUntil - now) / 90) * 0.16 : 0;
    headG.rotation.x = Math.sin(t * 0.9) * 0.05 + nod + (speaking ? Math.abs(Math.sin(t * 7)) * 0.045 : 0) + (thinking ? 0.12 : 0);
    headG.rotation.z = Math.sin(t * 0.7) * 0.045 + (listening ? 0.1 : 0);
    headG.rotation.y = Math.sin(t * 0.55) * 0.14;
    /* mouth speaking */
    var mo = speaking ? 0.55 + Math.abs(Math.sin(t * 11)) * 1.15 : (emotion === 'happy' ? 0.8 : 0.55);
    mouth.scale.set(1.25, mo, 0.45);
    /* blink */
    if (now > nextBlink) { blinkAt = now; nextBlink = now + 2200 + Math.random() * 2600; }
    var bp = (now - blinkAt) / 220, lidS = bp >= 0 && bp < 1 ? Math.sin(bp * Math.PI) : 0;
    lidL.scale.y = lidR.scale.y = 0.02 + lidS * 1.15;
    eyeL.scale.y = eyeR.scale.y = 1 - lidS * 0.82;
    /* arms: wave right, sway left */
    if (now < waveUntil) {
      armR.rotation.z = 2.45 + Math.sin(t * 10) * 0.45;
      armR.rotation.x = -0.25;
    } else {
      armR.rotation.z = 0.35 + Math.sin(t * 1.7 + 1) * 0.09;
      armR.rotation.x = Math.sin(t * 1.3) * 0.08;
    }
    armL.rotation.z = -0.35 + Math.sin(t * 1.7) * 0.09;
    armL.rotation.x = Math.sin(t * 1.3 + 2) * 0.08;
    /* rotation: drag inertia + auto sway */
    if (!dragging) {
      rotY += velY; velY *= 0.94;
      if (now > holdUntil) rotY += (Math.sin(t * 0.45) * 0.55 - rotY) * 0.012;
      rotX += ((Math.sin(t * 0.6) * 0.06) - rotX) * 0.03;
    }
    root.rotation.y = rotY; root.rotation.x = rotX;
    /* rings, orbit stars, dust */
    var spin = thinking ? 2.6 : 1;
    ring1.rotation.z = t * 0.35 * spin; ring2.rotation.z = -t * 0.22 * spin;
    (root.userData.orbitStars || []).forEach(function (s, idx) {
      var a = s.userData.orbit + t * 0.55 * spin;
      s.position.set(Math.cos(a) * 1.75, 0.15 + Math.sin(a * 2) * 0.3, Math.sin(a) * 1.15);
      s.rotation.y = t * 2 + idx; s.rotation.z = Math.sin(t * 3 + idx) * 0.4;
    });
    dust.rotation.y = t * 0.07 * spin; dust.rotation.x = Math.sin(t * 0.2) * 0.08;
    renderer.render(scene, camera);
  }

  function init(el) {
    if (ready) { resize(); return true; }
    if (typeof THREE === 'undefined') return false;
    container = el;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    } catch (e) { return false; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.domElement.className = 'glCanvas';
    renderer.domElement.setAttribute('aria-label', '真3D星光少女，可拖动旋转');
    container.appendChild(renderer.domElement);
    clock = new THREE.Clock();
    build(); resize(); ready = true;
    window.addEventListener('resize', resize);
    /* drag rotate on canvas */
    var cv = renderer.domElement;
    cv.style.touchAction = 'none';
    cv.addEventListener('pointerdown', function (e) { dragging = true; velY = 0; lastX = e.clientX; lastY = e.clientY; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var dx = e.clientX - lastX, dy = e.clientY - lastY; lastX = e.clientX; lastY = e.clientY;
      rotY += dx * 0.012; velY = dx * 0.012;
      rotX = Math.max(-0.45, Math.min(0.45, rotX + dy * 0.006));
    });
    ['pointerup', 'pointercancel'].forEach(function (ev) {
      cv.addEventListener(ev, function () { dragging = false; holdUntil = performance.now() + 4000; });
    });
    return true;
  }

  window.Xingguang3D = {
    init: init,
    start: function () { if (ready && !running) { running = true; clock.start(); tick(); } },
    stop: function () { running = false; cancelAnimationFrame(raf); },
    setState: function (s) { state = s || 'idle'; if (s === 'speaking') nodUntil = performance.now() + 900; },
    setEmotion: function (e) { emotion = e || 'idle'; },
    wave: function () { waveUntil = performance.now() + 2600; nodUntil = performance.now() + 1200; },
    nod: function () { nodUntil = performance.now() + 1200; },
    setRotation: function (y, x) { rotY = y; rotX = x || 0; holdUntil = performance.now() + 60000; },
    getRotation: function () { return { y: rotY, x: rotX }; },
    isReady: function () { return ready; }
  };
})();
