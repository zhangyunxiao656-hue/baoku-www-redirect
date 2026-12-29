const CACHE = 'xingguang-v1.8.1';
const ASSETS = [
  './', './index.html', './style.css', './core.js', './boost.js', './frontier.js', './game.js', './voice.js', './act.js', './feed.js', './app.js', './skills.js', './online-search.js', './crawl.js', './skill-pack.json',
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
  event.respondWith(
    caches.match(event.request).then(hit => hit || fetch(event.request).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(cache => cache.put(event.request, copy));
      return res;
    }).catch(() => caches.match('./index.html')))
  );
});
