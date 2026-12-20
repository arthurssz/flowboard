/* FlowBoard service worker.
 * Cache somente do app shell, páginas legais/offline e assets estáticos
 * da própria origem. Nunca cacheia Supabase, autenticação, APIs, respostas
 * com query string ou qualquer requisição de outra origem.
 * Uma versão nova espera a pessoa confirmar no aviso do app; o worker não
 * troca o código no meio de uma edição com skipWaiting automático.
 */
const CACHE_VERSION = 'flowboard-v6-2026-12-20';
const APP_SHELL = [
  '/',
  '/index.html',
  '/offline.html',
  '/privacidade.html',
  '/termos.html',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-192.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_VERSION).then((cache) => cache.addAll(APP_SHELL)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('flowboard-') && key !== CACHE_VERSION)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    void self.skipWaiting();
  }
});

function isCacheableStatic(request, url) {
  if (request.method !== 'GET') return false;
  if (url.origin !== self.location.origin) return false;
  if (url.search) return false;
  if (
    url.pathname.startsWith('/auth/') ||
    url.pathname.startsWith('/api/') ||
    url.pathname.includes('supabase')
  ) {
    return false;
  }
  return (
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname === '/favicon.svg' ||
    url.pathname === '/manifest.webmanifest'
  );
}

function navigationCacheKey(url) {
  if (url.pathname === '/' || url.pathname === '/index.html') return '/index.html';
  if (url.pathname === '/privacidade') return '/privacidade.html';
  if (url.pathname === '/termos') return '/termos.html';
  if (url.pathname === '/offline') return '/offline.html';
  return url.pathname;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Navegação: rede primeiro para não prender em versão velha. Offline,
  // usa a página exata já cacheada, o shell do app ou a página offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && !url.search && url.origin === self.location.origin) {
            const copy = response.clone();
            void caches
              .open(CACHE_VERSION)
              .then((cache) => cache.put(navigationCacheKey(url), copy));
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_VERSION);
          return (
            (await cache.match(navigationCacheKey(url))) ||
            (await cache.match('/index.html')) ||
            (await cache.match('/offline.html')) ||
            Response.error()
          );
        }),
    );
    return;
  }

  if (!isCacheableStatic(request, url)) return;

  // Assets versionados pelo Vite: cache primeiro, atualização em segundo plano.
  event.respondWith(
    caches.open(CACHE_VERSION).then(async (cache) => {
      const cached = await cache.match(request);
      const network = fetch(request)
        .then((response) => {
          if (response.ok && response.type === 'basic') {
            void cache.put(request, response.clone());
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    }),
  );
});
