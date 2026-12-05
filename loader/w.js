/* quiry 로더. <script src="https://quiry.me/w.js" data-workspace="proofer" data-widget="proofer" async></script>
 * 첫 로드에는 테마 config 한 번만 받는다(캐시가 있으면 캐시로 먼저 그리고 뒤에서 갱신). iframe 은 런처에 손이 가거나(hover, focus, click), Quiry.open 이 불리거나,
 * 이전에 대화한 방문자라 안 읽은 배지가 필요할 때(로드 뒤 유휴 시간)만 만든다. */
(function (w, d) {
  if (w.Quiry && w.Quiry.__q) return;
  var Q = w.Quiry || {}, queued = Q.q || [];
  var s = d.currentScript || d.querySelector('script[src*="/w.js"]');
  if (!s) return;
  var base = new URL(s.src).origin, ws = s.getAttribute("data-workspace"), wk = s.getAttribute("data-widget");
  var key = "quiry:" + ws + "/" + wk, store = {};
  try { store = JSON.parse(localStorage.getItem(key) || "{}"); } catch (e) {}
  var pv = s.getAttribute("data-preview") == "1";
  var save = function () { if (!pv) try { localStorage.setItem(key, JSON.stringify(store)); } catch (e) {} };
  var color = s.getAttribute("data-color") || store.c || "#344FE0";
  var left = (s.getAttribute("data-position") || store.p) === "left";
  var st = { ready: 0, failed: 0, open: 0, frame: null, pend: [], cb: { ready: [], error: [], unread: [] }, unread: 0 };

  var host = d.createElement("div"), root = host.attachShadow({ mode: "open" });
  // 모양: Proofer Design System(런처 56 원, 1차 버튼 그림자, 패널 모서리 16). 근거: WS 프로젝트/quiry/설계/디자인.md
  root.innerHTML = "<style>:host{all:initial}" +
    ".l,.p{position:fixed;left:var(--l);right:var(--r);z-index:2147483000}.l{bottom:var(--y);width:56px;height:56px;border-radius:50%;border:0;cursor:pointer;background:" + color + ";color:#fff;box-shadow:0 10px 24px -10px rgba(20,30,80,.45);display:grid;place-items:center;padding:0}" +
    ".i{display:none;width:44px;height:44px;object-fit:contain;border-radius:50%}.l.g{background:#fff!important;border:1px solid #e9ebf2}.l.g .c{display:none}.l.g .i{display:block}" +
    ".l:focus-visible{outline:2px solid " + color + ";outline-offset:2px}.l svg{width:30px;height:30px}.l .x{display:none;width:22px;height:22px}" +
    ".l.o{background:#fff!important;color:#0b1020;box-shadow:inset 0 0 0 1px #e9ebf2,0 18px 50px -22px rgba(20,30,80,.34)}.l.o .c,.l.o .b,.l.o .i{display:none!important}.l.o .x{display:block}" +
    ".b{display:none}" +
    ".p{display:none}</style>" +
    "<div class='p'></div><button class='l' type='button'><svg class='c' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='30' stroke-linecap='round' stroke-linejoin='round' aria-hidden='true'><path transform='matrix(0.0982 0 0 0.0982 -0.37 -11.02)' d='M150,136 V200 A60,60 0 0 0 30,200 A60,60 0 0 0 150,200 V292 C150,352 212,350 212,306 C212,282 182,268 154,262 C180,256 200,240 210,216'/></svg><svg class='x' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.75' stroke-linecap='round' stroke-linejoin='round'><path d='m6 9 6 6 6-6'/></svg><img class='i' alt=''><span class='b'></span></button>";
  var panel = root.querySelector(".p"), btn = root.querySelector(".l"), badge = root.querySelector(".b"), img = root.querySelector(".i"), cur;
  badge.style.color = color;
  host.setAttribute("data-quiry", "");
  // 런처 위치: 테마(위젯 ready, 테마 편집기 미리보기)가 정한 쪽과 여백
  function place(p, x, y) {
    left = p == "left"; x = (x == null ? 24 : x) + "px";
    host.style.cssText = "--l:" + (left ? x : "auto") + ";--r:" + (left ? "auto" : x) + ";--y:" + (y == null ? 24 : y) + "px";
  }
  // 런처 보이기: data-launcher 속성이 있으면 콘솔 설정보다 우선(기존 설치 호환). 숨기면 Quiry.open() 으로만 열리고 위젯은 런처 자리 높이에 뜬다
  var da = s.getAttribute("data-launcher");
  function vis(v) { if (da != null) v = da !== "false"; btn.style.display = v ? "" : "none"; host.toggleAttribute("data-h", !v); }
  vis(store.v !== false);
  function paint(c) { btn.style.background = c; badge.style.color = c; }
  // 테마 로고: 있으면 흰 바탕에 로고, 이미지가 깨지면 quiry 표시로 돌아간다
  function logo(u) { if (u === cur) return; cur = u; btn.classList.toggle("g", !!u); if (u) img.src = u; }
  img.onerror = function () { btn.classList.remove("g"); };
  logo(store.g || null);
  // 처음 방문: 설정(로고, 색, 위치)을 받기 전에는 런처를 감춘다. 최대 1.5초 기다린 뒤 기본 모양으로 보인다
  function apply(m) {
    if (m.color) { store.c = m.color; paint(m.color); }
    if (m.label) { store.n = m.label; store.q = m.close; lb(); }
    var l = m.launcher;
    if (l && !pv) { store.v = l.visible !== false; vis(store.v); }
    if (l && !pv && !s.getAttribute("data-position")) { store.p = l.position; store.x = l.offsetX; store.y = l.offsetY; place(l.position, l.offsetX, l.offsetY); }
    store.g = m.logo || ""; logo(m.logo || null); save();
  }
  // 런처 이름: 서버가 위젯 언어대로 보내 준다(config, ready). 받기 전에는 영어
  function lb() { btn.setAttribute("aria-expanded", !!st.open); btn.setAttribute("aria-label", st.open ? store.q || "Close" : store.n || "Contact us"); }
  lb();
  var reveal = function () { btn.style.visibility = ""; };
  place(left ? "left" : "right", store.x, store.y);
  if (!pv && da !== "false") {
    // 깜빡임 방지: 캐시(g, v)가 없는 첫 방문은 설정을 받을 때까지 런처를 감춘다(최대 1.5초). 이후 방문은 캐시된 v 로 처음부터 맞게 그린다
    if (store.g == null || (store.v == null && da == null)) { btn.style.visibility = "hidden"; setTimeout(reveal, 1500); }
    img.onload = reveal; // 로고 이미지까지 받은 뒤에 보인다
    fetch(base + "/api/widget/config?ws=" + encodeURIComponent(ws) + "&w=" + encodeURIComponent(wk)).then(function (r) { return r.json(); }).then(function (c) {
      apply(c); c.logo || reveal();
    }).catch(reveal);
  }

  function post(m) { m.quiry = true; if (st.ready) st.frame.contentWindow.postMessage(m, base); else st.pend.push(m); }
  function fire(n, a) { st.cb[n].forEach(function (f) { try { f(a); } catch (e) {} }); }
  function mount() {
    if (st.frame) return;
    var f = st.frame = d.createElement("iframe");
    f.title = btn.ariaLabel || "Contact us"; f.allow = "clipboard-write";
    // quiry link 클릭(처음,마지막)은 해시로 넘긴다(서버 로그에 남기지 않는다). 위젯이 대화 시작, identify 때 서버로 보낸다
    f.src = base + "/w/" + encodeURIComponent(ws) + "/" + encodeURIComponent(wk) + (pv ? "?preview=1" : "") + "#k=" + api.k;
    panel.appendChild(f);
    fetch(base + "/w.css").then(r => r.text()).then(t => { var e = d.createElement("style"); e.textContent = t; root.append(e); });
    setTimeout(function () { if (!st.ready && !st.failed) { st.failed = 1; fire("error"); } }, 15000);
  }
  function open(o) {
    mount(); st.open = 1; panel.classList.add("on"); btn.classList.add("o"); lb();
    post({ type: "open", spot: (o && o.spot) || null, page_url: location.href, conversation_id: (o && o.conversationId) || null, key: (o && o.key) || null });
    badge.style.display = "none";
  }
  function close() { st.open = 0; panel.classList.remove("on"); btn.classList.remove("o"); lb(); post({ type: "closed" }); if (st.unread) badge.style.display = "block"; }

  btn.addEventListener("click", function () { pv || (st.open ? close() : open({ spot: "launcher" })); });
  btn.addEventListener("pointerenter", mount, { once: true });
  btn.addEventListener("focus", mount, { once: true });

  function onMsg(e) {
    var m = e.data;
    if (e.origin !== base || !m || m.quiry !== true || !st.frame || e.source !== st.frame.contentWindow) return;
    if (m.type === "ready" && !st.ready) {
      st.ready = 1; apply(m); reveal();
      store.s = 1; save();
      st.pend.splice(0).forEach(function (x) { st.frame.contentWindow.postMessage(x, base); });
      fire("ready");
    }
    if (m.type === "error" && !st.failed) { st.failed = 1; fire("error"); }
    if (m.type === "close") close();
    if (m.type === "unread") {
      st.unread = m.count || 0; badge.textContent = st.unread > 9 ? "9+" : st.unread;
      badge.style.display = st.unread && !st.open ? "block" : "none"; fire("unread", st.unread);
    }
  }
  w.addEventListener("message", onMsg);

  // 모듈: <script src=".../m/<이름>.js" async> 가 Quiry.module(이름, 버전, 구현) 을 부른다. 코어보다 먼저 오면 Quiry.m 에 쌓여 있다.
  // 모듈 등록, 점 이름 호출('form.open') 재실행, 경고, 설치 보고는 /m.js(런타임)가 맡고 api.r 에 호출기를 건다. 모듈 호출이 없으면 받지 않는다
  var held = [], ex;
  function ext() { ex || (ex = d.createElement("script"), ex.src = base + "/m.js", d.head.append(ex)); }
  var api = w.Quiry = function (n) { var c = [n, [].slice.call(arguments, 1)]; api.r ? api.r(c) : (held.push(c), ext()); };
  Object.assign(api, {
    __q: 1, held: held, module: function () { api.m.push(arguments); ext(); }, open: open, close: close,
    identify: function (u) { if (u) post({ type: "identify", user: u }); },
    onReady: function (f) { st.ready ? f() : st.cb.ready.push(f); },
    onError: function (f) { st.failed ? f() : st.cb.error.push(f); },
    onUnread: function (f) { st.cb.unread.push(f); },
    isOpen: function () { return !!st.open; },
    // 테마 편집기 미리보기: 편집 중인 테마를 위젯에 보내고 런처를 바로 옮긴다
    theme: function (t) {
      var l = t.launcher || {};
      logo(t.logo && t.logo.light || null);
      vis(l.visible !== false);
      post({ type: "preview-theme", theme: t }); place(l.position, l.offsetX, l.offsetY);
      t.color && t.color.primary && paint(t.color.primary);
    },
    destroy: function () { w.removeEventListener("message", onMsg); host.remove(); delete w.Quiry; }
  });
  api.form = new Proxy({}, { get: (_, k) => function () { held.push(["form." + k, arguments]); ext(); } });
  Q.m && ext(); api.m = Q.m || [];

  function start() {
    d.body.appendChild(host);
    queued.forEach(function (c) { var f = api[c[0]]; f ? f.apply(null, [].slice.call(c[1])) : (held.push(c), ext()); });
    if (pv) return open({ spot: "preview" });
    var q = new URLSearchParams(location.search), cid = q.get("quiry_open"), qk = q.get("quiry_key"), lk = q.get("qlk"), n = Date.now();
    // quiry link: 도착 주소의 qlk(클릭 id)를 이 기기에 30일(마지막 클릭부터) 기억한다. f 처음 클릭, l 마지막 클릭. 설문 모듈은 Quiry.k 로 읽는다(용량 예산 때문에 짧게 쓴다)
    lk && (store.f = store.t > n - 2592e6 && store.f || lk, store.l = lk, store.t = n, save());
    api.k = store.t > n - 2592e6 && store.f + "," + store.l;
    if (cid || lk) {
      q.delete("quiry_open"); q.delete("quiry_key"); q.delete("qlk");
      history.replaceState(history.state, "", location.pathname + (q.toString() ? "?" + q : "") + location.hash);
    }
    if (cid) {
      open({ spot: "notify-link", conversationId: cid, key: qk });
    } else if (store.s) {
      // 이전 방문자: 로드가 끝나고 한가할 때만 배지를 위해 연결
      var idle = w.requestIdleCallback || function (f) { setTimeout(f, 3000); };
      var later = function () { idle(mount, { timeout: 8000 }); };
      d.readyState === "complete" ? later() : w.addEventListener("load", later, { once: true });
    }
  }
  d.body ? start() : d.addEventListener("DOMContentLoaded", start);
})(window, document);
