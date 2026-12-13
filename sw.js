/* 책갈피 서비스 워커 — 앱 셸은 오프라인 캐시, 외부 CDN(Tesseract)·폰트는 네트워크 우선 */
const CACHE = 'bookmark-shell-v1.1.0';
const SHELL = [
  './',
  './index.html',
  './manifest.json',
  './PretendardVariable.woff2',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-180.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))
    )).then(() => self.clients.claim())
  );
});

/* 외부 요청 중 캐시하면 안 되는 것: Tesseract 엔진·언어 데이터(수십 MB, 직접 받아 씀) */
const PASSTHROUGH = /(^|\.)jsdelivr\.net$|(^|\.)unpkg\.com$|projectnaptha\.com$/i;

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  /* Tesseract.js 엔진/한국어 데이터는 네트워크로 그대로 통과 (브라우저 캐시 사용) */
  if (PASSTHROUGH.test(url.hostname)) return;

  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(req).then((hit) => {
        if (hit) return hit;
        return fetch(req).then((res) => {
          if (res && res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(req, copy));
          }
          return res;
        }).catch(() => {
          if (req.mode === 'navigate') return caches.match('./index.html');
          return Response.error();
        });
      })
    );
    return;
  }

  /* 구글 폰트 등 외부 리소스: 네트워크 우선, 실패하면 캐시 */
  event.respondWith(
    fetch(req).then((res) => {
      if (res && (res.ok || res.type === 'opaque')) {
        const copy = res.clone();
        caches.open(CACHE + '-ext').then((cache) => cache.put(req, copy)).catch(() => {});
      }
      return res;
    }).catch(() => caches.match(req))
  );
});
