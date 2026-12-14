/** 管理应用离线资源缓存、缓存版本与请求回退 */

const PRECACHE_NAME = 'vibe-pwa-precache-v4';
const RUNTIME_CACHE_NAME = 'vibe-pwa-runtime-v4';
const PRECACHE_URLS = ['/', '/offline', '/manifest.webmanifest', '/icon', '/apple-icon', '/icons/vibe-icon.svg'];

// 判断响应是否可被安全写入缓存
function isCacheableResponse(response) {
  return response.ok || response.type === 'opaque';
}

// 预缓存离线页、主页和安装所需的基础资源
async function precacheApplicationShell() {
  const cache = await caches.open(PRECACHE_NAME);
  await cache.addAll(PRECACHE_URLS);
  await self.skipWaiting();
}

// 清理旧版本缓存并立即接管已打开页面
async function activateServiceWorker() {
  const cacheNames = await caches.keys();
  await Promise.all(
    cacheNames
      .filter(
        (cacheName) =>
          cacheName.startsWith('vibe-pwa-') && cacheName !== PRECACHE_NAME && cacheName !== RUNTIME_CACHE_NAME,
      )
      .map((cacheName) => caches.delete(cacheName)),
  );
  await self.clients.claim();
}

// 写入失败不影响网络响应，按插入顺序限制缓存数量
async function storeResponse(request, response) {
  try {
    const cache = await caches.open(RUNTIME_CACHE_NAME);
    await cache.put(request, response);
    const keys = await cache.keys();
    await Promise.all(keys.slice(0, Math.max(0, keys.length - 180)).map((key) => cache.delete(key)));
  } catch {
    /* 缓存不可用时继续在线使用 */
  }
}

// 对构建资源采用缓存优先，页面和可变资源采用网络优先
async function respond(event, immutable) {
  const { request } = event;
  if (immutable) {
    const cached = await caches.match(request).catch(() => null);
    if (cached) return cached;
  }
  try {
    const response = await fetch(request);
    if (isCacheableResponse(response)) {
      try {
        event.waitUntil(storeResponse(request, response.clone()));
      } catch {
        /* 事件已结束 */
      }
    }
    return response;
  } catch {
    const cached = await caches.match(request).catch(() => null);
    if (cached) return cached;
    if (request.mode === 'navigate') return (await caches.match('/offline').catch(() => null)) || Response.error();
    return Response.error();
  }
}

// 判断请求是否为可离线复用的同源静态资源
function isStaticAssetRequest(request, url) {
  return (
    ['font', 'image', 'script', 'style'].includes(request.destination) ||
    url.pathname === '/manifest.webmanifest' ||
    url.pathname.startsWith('/icons/')
  );
}

// 安装时写入应用外壳缓存
self.addEventListener('install', (event) => {
  event.waitUntil(precacheApplicationShell());
});

// 激活时移除过期缓存
self.addEventListener('activate', (event) => {
  event.waitUntil(activateServiceWorker());
});

// 根据请求类型选择页面或静态资源的缓存策略
self.addEventListener('fetch', (event) => {
  const { request } = event;

  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  // GBA 页面依赖跨源隔离，必须直接从网络读取响应头和 WASM 资源
  if (
    url.pathname === '/lab/gba' ||
    url.pathname.startsWith('/assets/gba/') ||
    (url.pathname.startsWith('/_next/') && !url.pathname.startsWith('/_next/static/'))
  )
    return;

  if (request.mode === 'navigate') {
    event.respondWith(respond(event, false));
    return;
  }

  if (isStaticAssetRequest(request, url)) {
    event.respondWith(respond(event, url.pathname.startsWith('/_next/static/')));
  }
});
