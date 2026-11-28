/* quiry 로더. <script src="https://quiry.vercel.app/w.js" data-workspace="proofer" data-widget="proofer" async></script>
 * 첫 로드에는 네트워크 요청이 없다. iframe 은 런처에 손이 가거나(hover, focus, click), Quiry.open 이 불리거나,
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

  var host = d.createElement("div"), root = host.attachShadow ? host.attachShadow({ mode: "open" }) : host;
  // 모양: Proofer Design System(런처 56 원, 1차 버튼 그림자, 패널 모서리 16). 근거: WS 프로젝트/quiry/설계/디자인.md
  root.innerHTML = "<style>:host{all:initial}" +
    ".l{position:fixed;left:var(--l);right:var(--r);bottom:var(--y);z-index:2147483000;width:56px;height:56px;border-radius:50%;border:0;cursor:pointer;background:" + color + ";color:#fff;box-shadow:0 10px 24px -10px rgba(20,30,80,.45);display:flex;align-items:center;justify-content:center;padding:0;transition:background .18s}" +
    ".i{display:none;width:44px;height:44px;object-fit:contain}.l.g{background:#fff!important;border:1px solid #e9ebf2}.l.g .c{display:none}.l.g .i{display:block}" +
    ".l:focus-visible{outline:2px solid " + color + ";outline-offset:2px}.l svg{width:30px;height:30px}.l .x{display:none;width:22px;height:22px}" +
    ".l.o{background:#fff!important;color:#0b1020;box-shadow:inset 0 0 0 1px #e9ebf2,0 18px 50px -22px rgba(20,30,80,.34)}.l.o .c,.l.o .b{display:none!important}.l.o .x{display:block}.l.o .i{display:none!important}" +
    ".b{position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;box-sizing:border-box;border-radius:10px;background:#fff;color:" + color + ";box-shadow:0 0 0 1.6px " + color + ";font:400 12px/20px sans-serif;text-align:center;padding:0 6px;display:none}" +
    ".p{position:fixed;left:var(--l);right:var(--r);bottom:calc(var(--y) + 72px);z-index:2147483000;width:400px;height:min(700px,calc(100vh - 120px));border-radius:16px;overflow:hidden;box-shadow:0 0 0 1px #e9ebf2,0 18px 50px -22px rgba(20,30,80,.34);--s:linear-gradient(#ecedf3,#ecedf3);background:var(--s) 20px 24px/40px 40px,var(--s) 72px 28px/72px 14px,var(--s) 72px 50px/132px 10px,var(--s) 16px 104px/368px 96px,var(--s) 16px 214px/368px 48px,#fff;background-repeat:no-repeat;display:none}" +
    ".p.on{display:block}.p iframe{border:0;width:100%;height:100%}@media (max-width:480px){.p{left:0;right:0;bottom:0;width:100vw;height:100dvh;border-radius:0}.p.on~.l{display:none}}@media (prefers-reduced-motion:reduce){.l{transition:none}}</style>" +
    "<div class='p'></div><button class='l' type='button' aria-label='문의하기' aria-expanded='false'><svg class='c' viewBox='0 0 24 24' fill='currentColor' aria-hidden='true'><path d='M 19.3 8.6 L 19.3 16.2 L 15.4 16.2 L 15.4 15.3 C 14.3 15.9 13.1 16.2 11.8 16.2 C 7.6 16.2 4.3 12.8 4.3 8.6 C 4.3 4.3 7.6 0.9 11.8 0.9 C 15.9 0.9 19.3 4.3 19.3 8.6 Z M 15.4 8.6 C 15.4 5.6 13.8 3.2 11.8 3.2 C 9.8 3.2 8.2 5.6 8.2 8.6 C 8.2 11.5 9.8 13.9 11.8 13.9 C 13.8 13.9 15.4 11.5 15.4 8.6 Z M 19.7 20.7 C 19.7 21.9 18.6 23 17.3 23 C 16 23 15 21.9 15 20.7 C 15 19.4 16 18.3 17.3 18.3 C 18.6 18.3 19.7 19.4 19.7 20.7 Z'/></svg><svg class='x' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.75' stroke-linecap='round' stroke-linejoin='round'><path d='m6 9 6 6 6-6'/></svg><img class='i' alt=''><span class='b'></span></button>";
  var panel = root.querySelector(".p"), btn = root.querySelector(".l"), badge = root.querySelector(".b"), img = root.querySelector(".i"), cur;
  host.setAttribute("data-quiry", "");
  // 런처 위치: 테마(위젯 ready, 테마 편집기 미리보기)가 정한 쪽과 여백
  function place(p, x, y) {
    left = p == "left"; x = (x == null ? 24 : x) + "px";
    host.style.cssText = "--l:" + (left ? x : "auto") + ";--r:" + (left ? "auto" : x) + ";--y:" + (y == null ? 24 : y) + "px";
  }
  function paint(c) { btn.style.background = c; badge.style.color = c; badge.style.boxShadow = "0 0 0 1.6px " + c; }
  // 테마 로고: 있으면 흰 바탕에 로고, 이미지가 깨지면 quiry 표시로 돌아간다
  function logo(u) { if (u === cur) return; cur = u; btn.classList.toggle("g", !!u); if (u) img.src = u; }
  img.onerror = function () { btn.classList.remove("g"); };
  logo(store.g || null);
  // 처음 방문: 설정(로고, 색, 위치)을 받기 전에는 런처를 감춘다. 최대 1.5초 기다린 뒤 기본 모양으로 보인다
  function apply(m) {
    if (m.color) { store.c = m.color; paint(m.color); }
    var l = m.launcher;
    if (l && !pv && !s.getAttribute("data-position")) { store.p = l.position; store.x = l.offsetX; store.y = l.offsetY; place(l.position, l.offsetX, l.offsetY); }
    store.g = m.logo || ""; logo(m.logo || null); save();
  }
  var reveal = function () { btn.style.visibility = ""; };
  place(left ? "left" : "right", store.x, store.y);
  if (s.getAttribute("data-launcher") === "false") btn.style.display = "none";
  else if (!pv && store.g == null) {
    btn.style.visibility = "hidden"; setTimeout(reveal, 1500);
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
    f.title = "문의하기"; f.allow = "clipboard-write";
    f.src = base + "/w/" + encodeURIComponent(ws) + "/" + encodeURIComponent(wk) + (pv ? "?preview=1" : "");
    panel.appendChild(f);
    setTimeout(function () { if (!st.ready && !st.failed) { st.failed = 1; fire("error"); } }, 15000);
  }
  function open(o) {
    mount(); st.open = 1; panel.classList.add("on"); btn.classList.add("o"); btn.setAttribute("aria-expanded", "true"); btn.setAttribute("aria-label", "닫기");
    post({ type: "open", spot: (o && o.spot) || null, page_url: location.href, conversation_id: (o && o.conversationId) || null, key: (o && o.key) || null });
    badge.style.display = "none";
  }
  function close() { st.open = 0; panel.classList.remove("on"); btn.classList.remove("o"); btn.setAttribute("aria-expanded", "false"); btn.setAttribute("aria-label", "문의하기"); post({ type: "closed" }); if (st.unread) badge.style.display = "block"; }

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

  var api = w.Quiry = {
    __q: 1, open: open, close: close,
    identify: function (u) { if (u) post({ type: "identify", user: u }); },
    onReady: function (f) { st.ready ? f() : st.cb.ready.push(f); },
    onError: function (f) { st.failed ? f() : st.cb.error.push(f); },
    onUnread: function (f) { st.cb.unread.push(f); },
    isOpen: function () { return !!st.open; },
    // 테마 편집기 미리보기: 편집 중인 테마를 위젯에 보내고 런처를 바로 옮긴다
    theme: function (t) {
      var l = t.launcher || {};
      logo(t.logo && t.logo.light || null);
      post({ type: "preview-theme", theme: t }); place(l.position, l.offsetX, l.offsetY);
      t.color && t.color.primary && paint(t.color.primary);
    },
    destroy: function () { w.removeEventListener("message", onMsg); host.remove(); delete w.Quiry; }
  };

  function start() {
    d.body.appendChild(host);
    queued.forEach(function (c) { var f = api[c[0]]; f && f.apply(null, [].slice.call(c[1])); });
    if (pv) return open({ spot: "preview" });
    var q = new URLSearchParams(location.search), cid = q.get("quiry_open"), qk = q.get("quiry_key");
    if (cid) {
      q.delete("quiry_open"); q.delete("quiry_key");
      history.replaceState(history.state, "", location.pathname + (q.toString() ? "?" + q : "") + location.hash);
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
