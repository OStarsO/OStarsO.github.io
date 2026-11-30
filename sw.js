/* 临时「自毁」Service Worker
 * 目的：清除此前 CAS 抽卡应用注册的根作用域 SW 与缓存，让回滚后的个人主页对老访客立即生效。
 * 行为：安装后立即接管；激活时删掉所有 Cache、注销自身；之后所有请求直接走网络。
 * 确认站点已恢复、老访客都已更新后，可以直接删除本文件（届时自然 404，不再有新注册）。
 */
self.addEventListener('install', function () { self.skipWaiting(); });

self.addEventListener('activate', function (event) {
  event.waitUntil((async function () {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map(function (k) { return caches.delete(k); }));
    } catch (e) { }
    try { await self.registration.unregister(); } catch (e) { }
    try {
      const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      list.forEach(function (c) { if (c.url) c.navigate(c.url).catch(function () { }); });
    } catch (e) { }
  })());
});

self.addEventListener('fetch', function (event) {
  event.respondWith(fetch(event.request).catch(function () { return new Response('', { status: 504 }); }));
});
