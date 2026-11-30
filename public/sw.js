// Service worker do Baraiada Poker Club.
// - Arquivos fixos do app (JS/CSS com hash, ícones, fontes): guardados no aparelho para abrir rápido.
// - Páginas: sempre da rede; sem conexão, mostra /offline.html.
// - Dados (/api) e áudios do Supabase: nunca guardados, para não mostrar valor velho.
const VERSION = 'baraiada-v4';
const STATIC_CACHE = `${VERSION}-static`;
const PRECACHE = ['/offline.html', '/baraiada-logo.jpg', '/icons/icon-192.png', '/icons/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(STATIC_CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => !key.startsWith(VERSION)).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

function isStaticAsset(url) {
  return url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/') || /\.(?:png|jpg|jpeg|svg|webp|woff2?|ico)$/.test(url.pathname);
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;          // Supabase, áudios etc.: direto da rede
  if (url.pathname.startsWith('/api/')) return;              // dados sempre da rede

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('/offline.html')));
    return;
  }

  if (isStaticAsset(url)) {
    // Cache primeiro: arquivos com hash nunca mudam; ícones/imagens atualizam em segundo plano.
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const network = fetch(request).then((response) => {
          if (response.ok) cache.put(request, response.clone());
          return response;
        }).catch(() => cached);
        return cached || network;
      }),
    );
  }
});

// Notificações da troca de nível (enviadas pelo servidor). Tocam o som de notificação do celular
// mesmo com o app fechado ou a tela bloqueada.
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { title: event.data ? event.data.text() : 'Baraiada' }; }
  // Confirma ao servidor que a notificação chegou (diagnóstico); não atrasa a exibição.
  const ack = self.registration.pushManager.getSubscription()
    .then((subscription) => subscription && fetch('/api/push/ack', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: subscription.endpoint }) }))
    .catch(() => undefined);
  event.waitUntil(Promise.all([ack, self.registration.showNotification(data.title || 'Baraiada Poker Club', {
    body: data.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: data.tag || 'baraiada',
    data: { url: data.url || '/painel' },
  })]));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || '/painel';
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
    const open = windows.find((w) => new URL(w.url).pathname === target);
    if (open) return open.focus();
    return self.clients.openWindow(target);
  }));
});
