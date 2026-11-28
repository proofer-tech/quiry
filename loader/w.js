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
  root.innerHTML = "<style>:host{all:initial}" +
    ".l{position:fixed;" + side + ":20px;bottom:20px;z-index:2147483000;width:56px;height:56px;border-radius:50%;border:0;cursor:pointer;background:" + color + ";color:#fff;box-shadow:0 6px 20px rgba(11,16,32,.2);display:flex;align-items:center;justify-content:center;padding:0}" +
    ".l svg{width:26px;height:26px}.b{position:absolute;top:-2px;right:-2px;min-width:18px;height:18px;border-radius:9px;background:#E5484D;color:#fff;font:700 11px/18px sans-serif;text-align:center;padding:0 5px;display:none}" +
    ".p{position:fixed;" + side + ":20px;bottom:88px;z-index:2147483000;width:384px;height:min(680px,calc(100vh - 112px));border-radius:16px;overflow:hidden;box-shadow:0 12px 40px rgba(11,16,32,.22);background:#fff;display:none}" +
    ".p.on{display:block}.p iframe{border:0;width:100%;height:100%}@media (max-width:480px){.p{left:0;right:0;bottom:0;width:100vw;height:100dvh;border-radius:0}.p.on~.l{display:none}}</style>" +
    "<div class='p'></div><button class='l' type='button' aria-label='문의하기'><svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z'/></svg><span class='b'></span></button>";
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
    mount(); st.open = 1; panel.classList.add("on");
    post({ type: "open", spot: (o && o.spot) || null, page_url: location.href, conversation_id: (o && o.conversationId) || null });
    badge.style.display = "none";
  }
  function close() { st.open = 0; panel.classList.remove("on"); post({ type: "closed" }); if (st.unread) badge.style.display = "block"; }

  btn.addEventListener("click", function () { st.open ? close() : open({ spot: "launcher" }); });
  btn.addEventListener("pointerenter", mount, { once: true });
  btn.addEventListener("focus", mount, { once: true });

  w.addEventListener("message", function (e) {
    var m = e.data;
    if (e.origin !== base || !m || m.quiry !== true || !st.frame || e.source !== st.frame.contentWindow) return;
    if (m.type === "ready" && !st.ready) {
      st.ready = 1;
      if (m.color && m.color !== store.c) { store.c = m.color; btn.style.background = m.color; }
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
