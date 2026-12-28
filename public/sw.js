// Internet nélkül is elindul: hálózatról frissít, ha tud, különben az utolsó mentett változat jön.
const CACHE = 'cobble-2'
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(['./', './icon.svg', './manifest.webmanifest']))); self.skipWaiting() })
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => /^(cobble|lapka)-/.test(k) && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())))
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)) } return r }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('./'))))
})
