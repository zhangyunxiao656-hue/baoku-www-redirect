const CACHE = 'xingguang-v2.8.0-autonomy';
const ASSETS = [
  './', './index.html', './style.css', './core.js', './boost.js', './frontier.js', './game.js', './voice.js', './act.js', './feed.js', './evolve.js', './state.js', './own-capability.js', './autonomy.js', './model-capsule.js', './model-engine.js', './wllama.js', './app.js', './skills.js', './online-search.js', './crawl.js', './skill-pack.json',
  './manifest.webmanifest', './avatar.webp',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'
];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  if (event.request.url.includes('/model-parts/') || event.request.url.includes('model-parts.json')) return; // 模型分片走 OPFS, 不进 SW 缓存
  // 只缓存同源成功响应:跨域搜索/中继结果不进缓存(防隐私留存与缓存投毒),version.json不缓存保更新检查新鲜
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || url.pathname.endsWith('/version.json')) return;
  event.respondWith(
    caches.match(event.request).then(hit => hit || fetch(event.request).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(cache => cache.put(event.request, copy)); }
      return res;
    }).catch(() => caches.match('./index.html')))
  );
});
