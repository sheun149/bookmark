/* 책갈피 서비스 워커 — 앱 셸은 오프라인 캐시, 외부 CDN(Tesseract)·폰트는 네트워크 우선 */
const CACHE = 'bookmark-shell-v1.1.1';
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
    caches.open(CACHE)
      /* HTTP 캐시를 건너뛰고(cache: 'reload') 새 앱 셸을 받아 둔다 — 배포 직후 폰에서도 바로 반영 */
      .then((cache) => cache.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((k) => k !== CACHE && k !== CACHE + '-ext').map((k) => caches.delete(k))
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
    /* 화면 이동은 네트워크 우선 — 새 배포가 다음 실행에 바로 보이고, 오프라인이면 캐시로 */
    if (req.mode === 'navigate') {
      event.respondWith(
        fetch(req).then((res) => {
          if (res && res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put('./index.html', copy)).catch(() => {});
          }
          return res;
        }).catch(() => caches.match(req).then((hit) => hit || caches.match('./index.html')))
      );
      return;
    }

    /* 나머지 파일은 캐시 먼저 주고, 뒤에서 조용히 새 것으로 갱신(stale-while-revalidate) */
    event.respondWith(
      caches.match(req).then((hit) => {
        const net = fetch(req).then((res) => {
          if (res && res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        });
        if (hit) { net.catch(() => {}); return hit; }
        return net.catch(() => Response.error());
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
