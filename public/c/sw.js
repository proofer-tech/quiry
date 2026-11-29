/* quiry 고객 앱 서비스 워커. scope /c/ (운영자용 /quiry-sw.js 는 scope / 로 따로 둔다) */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
// 설치 가능 조건용 빈 fetch 핸들러: 캐시 없이 네트워크로 통과시킨다
self.addEventListener("fetch", () => {});

self.addEventListener("push", (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch (e) { d = { title: "콰이어리", body: event.data ? event.data.text() : "" }; }
  event.waitUntil(self.registration.showNotification(d.title || "콰이어리", {
    body: d.body || "",
    tag: d.tag || undefined,
    renotify: !!d.tag,
    icon: "/c/icons/icon-192.png",
    data: { url: d.url || "/c/" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/c/";
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) if (new URL(c.url).pathname.startsWith("/c/") && "focus" in c) { await c.navigate(url); return c.focus(); }
    return self.clients.openWindow(url);
  })());
});
