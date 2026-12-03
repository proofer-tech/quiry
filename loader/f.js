/* Quiry.openForm(id, { mode, values, onSubmit }). w.js 의 openForm 이 처음 불릴 때만 내려받는다(w.js 3KB 예산 밖에서 늦게 로드).
 * mode: modal(기본, 휴대폰은 전체 화면) | layer(전체 레이어) | page(form 호스트 단독 주소로 이동).
 * 설문 내용은 form 호스트 /f/<id>?embed 를 iframe 으로 띄운다. values 는 주소 해시(#v=JSON)로 넘겨 서버 로그에 남기지 않는다. */
(function (w, d) {
  var s = d.currentScript, Q = w.Quiry;
  if (!s || !Q) return;
  var fb = new URL(s.src).origin.replace("://", "://form."), cur;
  Q.openForm = function (id, o) {
    o = o || {};
    if (!/^[0-9a-f-]{36}$/i.test(id)) return;
    var mode = o.mode == "layer" || o.mode == "page" ? o.mode : "modal", v = o.values && Object.keys(o.values).length ? "#v=" + encodeURIComponent(JSON.stringify(o.values)) : "";
    if (mode == "page") { location.href = fb + "/f/" + id + v; return; }
    if (cur) cur();
    var host = d.createElement("div"), root = host.attachShadow({ mode: "open" }), prev = d.activeElement, over = d.body.style.overflow, fired = 0, timer;
    root.innerHTML = "<style>.o{position:fixed;inset:0;z-index:2147483001;display:grid;place-items:center;background:rgba(11,16,32,.45)}" +
      ".c{position:relative;width:440px;max-width:100%;max-height:100%;overflow:auto;border-radius:16px;background:#fff;box-shadow:0 24px 60px -20px rgba(11,16,32,.45)}" +
      "iframe{display:block;border:0;width:100%;height:var(--h,420px)}" +
      ".x{position:absolute;top:14px;right:14px;display:grid;place-items:center;width:36px;height:36px;border:0;border-radius:8px;background:transparent;color:#5B6172;cursor:pointer}.x:hover{background:#F6F7FA}.x svg{width:18px;height:18px}" +
      ".o.l{display:block;background:#fff}.l .c{width:100%;max-height:none;height:100%;border-radius:0;box-shadow:none;overflow:hidden}.l iframe{height:100%}.l .x{display:none}" +
      "@media (max-width:480px){.o{display:block;background:#fff}.c{width:100%;height:100%;max-height:none;border-radius:0;box-shadow:none}iframe{height:100%}}</style>" +
      "<div class='o" + (mode == "layer" ? " l" : "") + "' role='dialog' aria-modal='true'><div class='c'><button class='x' type='button' aria-label='" + (/^ko/i.test(navigator.language) ? "닫기" : "Close") + "'><svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.75' stroke-linecap='round' stroke-linejoin='round'><path d='M18 6 6 18M6 6l12 12'/></svg></button></div></div>";
    var c = root.querySelector(".c"), f = d.createElement("iframe");
    f.title = "quiry"; f.allow = "clipboard-write";
    f.src = fb + "/f/" + id + "?embed=" + (mode == "layer" ? "layer" : "1") + v;
    c.appendChild(f);
    function close() {
      clearTimeout(timer); w.removeEventListener("message", onMsg); d.removeEventListener("keydown", key);
      host.remove(); d.body.style.overflow = over; cur = 0; prev && prev.focus && prev.focus();
    }
    function key(e) { if (e.key == "Escape") close(); }
    function onMsg(e) {
      var m = e.data;
      if (e.origin != fb || !m || m.quiry !== true || e.source != f.contentWindow) return;
      if (m.type == "form-height" && m.h > 0) f.style.setProperty("--h", m.h + "px");
      if (m.type == "form-close") close();
      if (m.type == "form-submitted" && !fired) {
        fired = 1;
        try { o.onSubmit && o.onSubmit(m.values); } catch (x) {}
        if (m.closeAfter != null) timer = setTimeout(close, m.closeAfter * 1000);
      }
    }
    w.addEventListener("message", onMsg); d.addEventListener("keydown", key);
    root.querySelector(".x").onclick = close;
    d.body.style.overflow = "hidden"; d.body.appendChild(host); root.querySelector(".x").focus();
    cur = close;
    return close;
  };
})(window, document);
