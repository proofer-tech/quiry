/* quiry 고객 앱 서비스 워커. scope /c/ (운영자용 /quiry-sw.js 는 scope / 로 따로 둔다) */
// 오프라인 탐색용 화면을 설치 때 저장해 두고, 탐색 요청이 네트워크로 실패하면 그 화면을 같은 주소로 보여 준다
const OFFLINE = "/c/offline", CACHE = "c-offline-v1";
// 화면 한 장이 쓰는 것(html, css, 글꼴, 그림)을 같이 저장한다. 서버가 없어도 같은 모양으로 떠야 한다
async function precache() {
  const c = await caches.open(CACHE);
  const res = await fetch(OFFLINE);
  await c.put(OFFLINE, res.clone());
  const base = new URL(OFFLINE, self.location.origin);
  const urls = new Set();
  const pick = (text, re) => { for (const m of text.matchAll(re)) { try { const u = new URL(m[1], base); if (u.origin === base.origin) urls.add(u.pathname + u.search); } catch (e) {} } };
  pick(await res.text(), /(?:href|src)="([^"]+\.(?:css|svg|webp|png|woff2?)[^"]*)"/g);
  for (const u of [...urls].filter((x) => x.includes(".css"))) {
    const r = await fetch(u); await c.put(u, r.clone());
    pick(await r.text(), /url\(["']?([^"')]+)["']?\)/g);
  }
  await Promise.all([...urls].map((u) => c.match(u).then((hit) => hit || c.add(u))).map((p) => p.catch(() => {})));
}
self.addEventListener("install", (e) => e.waitUntil(precache().catch(() => {}).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
// 배포로 css 파일 이름이 바뀌므로 워커가 깨어난 뒤 첫 탐색이 성공하면 저장해 둔 화면을 한 번 새로 받는다
// ponytail: 워커 한 번 깨어날 때마다 갱신. 불필요한 요청이 거슬리면 저장 시각을 두고 하루에 한 번으로 줄인다
let fresh = false;
self.addEventListener("fetch", (e) => {
  const nav = e.request.mode === "navigate";
  e.respondWith(fetch(e.request).then((r) => {
    if (nav && !fresh) { fresh = true; e.waitUntil(precache().catch(() => {})); }
    return r;
  }, async () => (await caches.match(nav ? OFFLINE : e.request)) || Response.error()));
});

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
