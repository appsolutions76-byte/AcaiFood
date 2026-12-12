// AçaíFood: service worker mínimo (Play Store / TWA).
// Só mostra a página "sem internet" quando a navegação falha.
// NÃO guarda páginas, API, pedidos nem pagamentos em cache: tudo continua vindo da rede.
const OFFLINE_CACHE = 'acaifood-offline-v1';
const OFFLINE_URL = '/offline.html';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(OFFLINE_CACHE).then((cache) => cache.add(new Request(OFFLINE_URL, { cache: 'reload' })))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== OFFLINE_CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return; // tudo que não é troca de página segue direto para a rede
  event.respondWith(
    fetch(event.request).catch(() =>
      caches.open(OFFLINE_CACHE)
        .then((cache) => cache.match(OFFLINE_URL))
        .then((cached) => cached || new Response('Sem conexão com a internet.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }))
    )
  );
});

// R68d: ao tocar na notificação de pedido/corrida, abre (ou traz para frente) o app no painel
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl = (event.notification.data && event.notification.data.url) || '/';
  const url = typeof rawUrl === 'string' && rawUrl.startsWith('/') && !rawUrl.startsWith('//') ? rawUrl : '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (list) => {
      for (const client of list) {
        if ('focus' in client) {
          try {
            const currentPath = new URL(client.url).pathname;
            if ('navigate' in client && currentPath !== url) {
              await client.navigate(url).catch(() => {});
            }
          } catch (_e) {}
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(url);
      return undefined;
    })
  );
});

// R69: aviso push vindo do servidor (chega mesmo com o app fechado)
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (_e) {
    data = { title: 'AçaíFood', body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'AçaíFood';
  const options = {
    body: data.body || '',
    tag: data.tag || undefined,
    renotify: !!data.tag,
    requireInteraction: data.kind !== 'teste',
    icon: '/icon-192x192.png',
    badge: '/icon-192x192.png',
    vibrate: [300, 150, 300, 150, 600],
    timestamp: Date.now(),
    data: { url: data.url || '/', kind: data.kind || '', orderId: data.orderId || '' },
  };
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, options),
      // com o app aberto, avisa a página para tocar o som e mostrar o aviso na tela
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
        list.forEach((client) => {
          try { client.postMessage({ type: 'acaifood-push', payload: data }); } catch (_e) {}
        });
      }),
    ])
  );
});

// R69: o navegador trocou a inscrição (ex.: expirou); o app reinscreve ao abrir
self.addEventListener('pushsubscriptionchange', () => {});
