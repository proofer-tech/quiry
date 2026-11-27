/* quiry widget. 사용법: <script src="https://<quiry>/widget.js" data-site="proofer" async></script>
 * 로드 전에 부르려면 먼저 스텁을 둔다:
 * window.Quiry=window.Quiry||{q:[]};["open","close","identify","onReady","onError"].forEach(function(m){Quiry[m]=Quiry[m]||function(){Quiry.q.push([m,arguments])}});
 */
(function () {
  if (window.Quiry && window.Quiry.__loaded) return;
  var queued = (window.Quiry && window.Quiry.q) || [];
  var script = document.currentScript || document.querySelector('script[src*="/widget.js"]');
  if (!script) return;
  var base = new URL(script.src).origin;
  var site = script.getAttribute("data-site") || "";
  var showLauncher = script.getAttribute("data-launcher") !== "false";
  var color = script.getAttribute("data-color") || "#111318";
  var BOOT_TIMEOUT = 10000;

  var state = { ready: false, failed: false, open: false, readyCbs: [], errorCbs: [], pending: [] };

  var host = document.createElement("div");
  host.setAttribute("data-quiry", "");
  var root = host.attachShadow ? host.attachShadow({ mode: "open" }) : host;
  root.innerHTML =
    '<style>' +
    ':host{all:initial}' +
    '.l{position:fixed;right:20px;bottom:20px;z-index:2147483000;width:56px;height:56px;border-radius:50%;border:0;cursor:pointer;background:' + color + ';color:#fff;box-shadow:0 6px 20px rgba(0,0,0,.2);display:flex;align-items:center;justify-content:center}' +
    '.l svg{width:26px;height:26px}' +
    '.b{position:absolute;top:-2px;right:-2px;min-width:18px;height:18px;border-radius:9px;background:#e11d48;color:#fff;font:600 11px/18px -apple-system,sans-serif;text-align:center;padding:0 5px;display:none}' +
    '.p{position:fixed;right:20px;bottom:88px;z-index:2147483000;width:380px;height:min(640px,calc(100vh - 120px));border-radius:16px;overflow:hidden;box-shadow:0 12px 40px rgba(0,0,0,.22);background:#fff;display:none}' +
    '.p.on{display:block}' +
    '.p iframe{border:0;width:100%;height:100%}' +
    '@media (max-width:480px){.p{right:0;bottom:0;width:100vw;height:100dvh;border-radius:0}}' +
    '</style>' +
    '<button class="l" type="button" aria-label="문의하기"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg><span class="b"></span></button>' +
    '<div class="p"><iframe title="프루퍼 문의" allow="clipboard-write"></iframe></div>';
  var launcher = root.querySelector(".l");
  var badge = root.querySelector(".b");
  var panel = root.querySelector(".p");
  var frame = root.querySelector("iframe");
  if (!showLauncher) launcher.style.display = "none";

  function send(msg) {
    msg.quiry = true;
    if (state.ready) frame.contentWindow.postMessage(msg, base);
    else state.pending.push(msg);
  }

  function open(opts) {
    opts = opts || {};
    state.open = true;
    panel.classList.add("on");
    send({ type: "open", spot: opts.spot || null, page_url: location.href });
  }
  function close() {
    state.open = false;
    panel.classList.remove("on");
    send({ type: "closed" });
  }

  launcher.addEventListener("click", function () { state.open ? close() : open({ spot: "launcher" }); });

  window.addEventListener("message", function (e) {
    if (e.origin !== base || !e.data || e.data.quiry !== true) return;
    var d = e.data;
    if (d.type === "ready" && !state.ready) {
      state.ready = true;
      var p = state.pending; state.pending = [];
      p.forEach(function (m) { frame.contentWindow.postMessage(m, base); });
      state.readyCbs.forEach(function (cb) { try { cb(); } catch (x) {} });
    }
    if (d.type === "error") fail();
    if (d.type === "close") close();
    if (d.type === "unread") {
      badge.textContent = d.count > 9 ? "9+" : String(d.count);
      badge.style.display = d.count > 0 && !state.open ? "block" : "none";
    }
  });

  function fail() {
    if (state.ready || state.failed) return;
    state.failed = true;
    state.errorCbs.forEach(function (cb) { try { cb(); } catch (x) {} });
  }
  setTimeout(fail, BOOT_TIMEOUT);

  var api = {
    __loaded: true,
    open: open,
    close: close,
    identify: function (user) { if (user) send({ type: "identify", user: user }); },
    onReady: function (cb) { if (state.ready) cb(); else state.readyCbs.push(cb); },
    onError: function (cb) { if (state.failed) cb(); else state.errorCbs.push(cb); },
    isReady: function () { return state.ready; },
  };
  window.Quiry = api;

  function mount() {
    document.body.appendChild(host);
    frame.src = base + "/embed?site=" + encodeURIComponent(site);
    queued.forEach(function (c) { var fn = api[c[0]]; if (fn) fn.apply(null, Array.prototype.slice.call(c[1])); });
  }
  if (document.body) mount(); else document.addEventListener("DOMContentLoaded", mount);
})();
