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
  var save = function () { try { localStorage.setItem(key, JSON.stringify(store)); } catch (e) {} };
  var color = s.getAttribute("data-color") || store.c || "#344FE0";
  var left = (s.getAttribute("data-position") || store.p) === "left";
  var st = { ready: 0, failed: 0, open: 0, frame: null, pend: [], cb: { ready: [], error: [], unread: [] }, unread: 0 };

  var host = d.createElement("div"), root = host.attachShadow ? host.attachShadow({ mode: "open" }) : host;
  var side = left ? "left" : "right";
  // 모양: Proofer Design System(런처 56 원, 1차 버튼 그림자, 패널 모서리 26). 근거: WS 프로젝트/quiry/설계/디자인.md
  root.innerHTML = "<style>:host{all:initial}" +
    ".l{position:fixed;" + side + ":24px;bottom:24px;z-index:2147483000;width:56px;height:56px;border-radius:50%;border:0;cursor:pointer;background:" + color + ";color:#fff;box-shadow:0 10px 22px -10px rgba(52,79,224,.85);display:flex;align-items:center;justify-content:center;padding:0;transition:background .18s}" +
    ".l:focus-visible{outline:2px solid " + color + ";outline-offset:2px}.l svg{width:30px;height:30px}.l .x{display:none;width:22px;height:22px}" +
    ".l.o{background:#fff!important;color:#0b1020;box-shadow:inset 0 0 0 1.6px #e9ebf2,0 18px 50px -22px rgba(20,30,80,.34)}.l.o .c,.l.o .b{display:none!important}.l.o .x{display:block}" +
    ".b{position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;box-sizing:border-box;border-radius:10px;background:#fff;color:" + color + ";box-shadow:0 0 0 1.6px " + color + ";font:700 12px/20px sans-serif;text-align:center;padding:0 6px;display:none}" +
    ".p{position:fixed;" + side + ":24px;bottom:96px;z-index:2147483000;width:400px;height:min(700px,calc(100vh - 120px));border-radius:26px;overflow:hidden;box-shadow:0 0 0 1.6px #e9ebf2,0 18px 50px -22px rgba(20,30,80,.34);background:#fff;display:none}" +
    ".p.on{display:block}.p iframe{border:0;width:100%;height:100%}@media (max-width:480px){.p{left:0;right:0;bottom:0;width:100vw;height:100dvh;border-radius:0}.p.on~.l{display:none}}@media (prefers-reduced-motion:reduce){.l{transition:none}}</style>" +
    "<div class='p'></div><button class='l' type='button' aria-label='문의하기' aria-expanded='false'><svg class='c' viewBox='0 0 24 24' fill='currentColor' aria-hidden='true'><path d='M 19.3 8.6 L 19.3 16.2 L 15.4 16.2 L 15.4 15.3 C 14.3 15.9 13.1 16.2 11.8 16.2 C 7.6 16.2 4.3 12.8 4.3 8.6 C 4.3 4.3 7.6 0.9 11.8 0.9 C 15.9 0.9 19.3 4.3 19.3 8.6 Z M 15.4 8.6 C 15.4 5.6 13.8 3.2 11.8 3.2 C 9.8 3.2 8.2 5.6 8.2 8.6 C 8.2 11.5 9.8 13.9 11.8 13.9 C 13.8 13.9 15.4 11.5 15.4 8.6 Z M 19.7 20.7 C 19.7 21.9 18.6 23 17.3 23 C 16 23 15 21.9 15 20.7 C 15 19.4 16 18.3 17.3 18.3 C 18.6 18.3 19.7 19.4 19.7 20.7 Z'/></svg><svg class='x' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.75' stroke-linecap='round' stroke-linejoin='round'><path d='m6 9 6 6 6-6'/></svg><span class='b'></span></button>";
  var panel = root.querySelector(".p"), btn = root.querySelector(".l"), badge = root.querySelector(".b");
  if (s.getAttribute("data-launcher") === "false") btn.style.display = "none";

  function post(m) { m.quiry = true; if (st.ready) st.frame.contentWindow.postMessage(m, base); else st.pend.push(m); }
  function fire(n, a) { st.cb[n].forEach(function (f) { try { f(a); } catch (e) {} }); }
  function mount() {
    if (st.frame) return;
    var f = st.frame = d.createElement("iframe");
    f.title = "문의하기"; f.allow = "clipboard-write";
    f.src = base + "/w/" + encodeURIComponent(ws) + "/" + encodeURIComponent(wk);
    panel.appendChild(f);
    setTimeout(function () { if (!st.ready && !st.failed) { st.failed = 1; fire("error"); } }, 15000);
  }
  function open(o) {
    mount(); st.open = 1; panel.classList.add("on"); btn.classList.add("o"); btn.setAttribute("aria-expanded", "true"); btn.setAttribute("aria-label", "문의하기 닫기");
    post({ type: "open", spot: (o && o.spot) || null, page_url: location.href, conversation_id: (o && o.conversationId) || null });
    badge.style.display = "none";
  }
  function close() { st.open = 0; panel.classList.remove("on"); btn.classList.remove("o"); btn.setAttribute("aria-expanded", "false"); btn.setAttribute("aria-label", "문의하기"); post({ type: "closed" }); if (st.unread) badge.style.display = "block"; }

  btn.addEventListener("click", function () { st.open ? close() : open({ spot: "launcher" }); });
  btn.addEventListener("pointerenter", mount, { once: true });
  btn.addEventListener("focus", mount, { once: true });

  w.addEventListener("message", function (e) {
    var m = e.data;
    if (e.origin !== base || !m || m.quiry !== true || !st.frame || e.source !== st.frame.contentWindow) return;
    if (m.type === "ready" && !st.ready) {
      st.ready = 1;
      if (m.color && m.color !== store.c) { store.c = m.color; btn.style.background = m.color; badge.style.color = m.color; badge.style.boxShadow = "0 0 0 1.6px " + m.color; }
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
  });

  var api = w.Quiry = {
    __q: 1, open: open, close: close,
    identify: function (u) { if (u) post({ type: "identify", user: u }); },
    onReady: function (f) { st.ready ? f() : st.cb.ready.push(f); },
    onError: function (f) { st.failed ? f() : st.cb.error.push(f); },
    onUnread: function (f) { st.cb.unread.push(f); },
    isOpen: function () { return !!st.open; }
  };

  function start() {
    d.body.appendChild(host);
    queued.forEach(function (c) { var f = api[c[0]]; f && f.apply(null, [].slice.call(c[1])); });
    var q = new URLSearchParams(location.search), cid = q.get("quiry_open");
    if (cid) {
      q.delete("quiry_open");
      history.replaceState(history.state, "", location.pathname + (q.toString() ? "?" + q : "") + location.hash);
      open({ spot: "notify-link", conversationId: cid });
    } else if (store.s) {
      // 이전 방문자: 로드가 끝나고 한가할 때만 배지를 위해 연결
      var idle = w.requestIdleCallback || function (f) { setTimeout(f, 3000); };
      var later = function () { idle(mount, { timeout: 8000 }); };
      d.readyState === "complete" ? later() : w.addEventListener("load", later, { once: true });
    }
  }
  d.body ? start() : d.addEventListener("DOMContentLoaded", start);
})(window, document);
