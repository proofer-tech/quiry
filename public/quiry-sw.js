/* quiry 운영자 웹 푸시 서비스 워커 */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch (e) { d = { title: "quiry", body: event.data ? event.data.text() : "" }; }
  const title = d.title || "quiry";
  event.waitUntil(self.registration.showNotification(title, {
    body: d.body || "",
    tag: d.tag || undefined,
    renotify: !!d.tag,
    data: { url: d.url || "/" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    // 열린 앱 창이 있으면 주소가 달라도 그 창을 focus 하고 payload.url 로 이동시킨다
    const target = new URL(url, self.location.origin).href;
    const c = all.find((w) => "focus" in w);
    if (c) { await c.focus(); if (c.url !== target && "navigate" in c) { try { await c.navigate(target); } catch (e) { /* 제어 밖 창 */ } } return; }
    return self.clients.openWindow(url);
  })());
});
