/* sw.js — 离线缓存（P1）。file:// 下不会注册，HTTP(S) 首次访问后可用。 */
const CACHE = 'cas-v16';
const ASSETS = [
  './', './index.html', './styles.css', './app.js', './core.js',
  './seat.js', './draw.js', './points.js', './importer.js',
  './manifest.webmanifest', './icon.svg'
];
/* 动画视频（约 20MB）不参与预缓存：
   ① 预缓存会在页面刚打开时抢带宽，慢网下反而拖慢首次抽卡；
   ② 视频走 Range 请求，交给浏览器原生处理最稳（SW 返回整包会破坏拖动/起播）；
   ③ 需要离线播放时用「设置 → 动画资源 → 下载资源」。 */
const MEDIA_RE = /\.(mp4|webm|m4a|mp3|m4v)$/i;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  /* 媒体请求完全交给浏览器：Range/分片/预加载由媒体栈自己处理，
     SW 插手会导致“整包返回”“206 被缓存”等播放异常。 */
  if (req.destination === 'video' || req.destination === 'audio' || MEDIA_RE.test(url.pathname)) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((cache) => cache.put('./index.html', copy)).catch(() => {});
        return res;
      }).catch(() => caches.match('./index.html'))
    );
    return;
  }
  event.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
      return res;
    }))
  );
});
