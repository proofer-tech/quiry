/* 설문 모듈(/m/form.js): Quiry.form.open(id, { mode, values, onSubmit }), Quiry.form.close(), data-quiry-form="<설문 id>" 요소 클릭.
 * <script src="https://quiry.me/m/form.js" async> 로 붙고 코어(w.js)보다 먼저 와도 된다. 등록은 Quiry.module(이름, 버전, 구현).
 * mode: modal(기본, 휴대폰은 전체 화면) | layer(전체 레이어) | page(form 호스트 단독 주소로 이동) | embed(target 자리에 끼움, Partner 전용, 코드 없이는 <div data-quiry-form="id" data-mode="embed">).
 * 설문 내용은 form 호스트 /f/<id>?embed 를 iframe 으로 띄운다. values 는 주소 해시(#v=JSON)로 넘겨 서버 로그에 남기지 않는다. 시작 페이지는 site 쿼리(해시 없는 사이트 주소)로 넘긴다. */
(function (w, d) {
  var s = d.currentScript;
  if (!s) return;
  var fb = new URL(s.src).origin.replace("://", "://form."), cur;
  function open(id, o) {
    o = o || {};
    if (!/^[0-9a-f-]{36}$/i.test(id)) return;
    var mode = o.mode == "layer" || o.mode == "page" || o.mode == "embed" ? o.mode : "modal", v = o.values && Object.keys(o.values).length ? "#v=" + encodeURIComponent(JSON.stringify(o.values)) : "";
    if (mode == "page") { location.href = fb + "/f/" + id + v; return; }
    var site = "&site=" + encodeURIComponent(location.href.split("#")[0]);
    if (mode == "embed") {
      // 임베드: 모달(cur)과 따로 관리한다. 오버레이, 잠금, Escape, 포커스 이동이 없고 한 페이지에 여럿이어도 된다
      var t = typeof o.target == "string" ? d.querySelector(o.target) : o.target, ef = d.createElement("iframe"), efired = 0;
      if (!t || !t.appendChild) { console.warn("[quiry] 임베드 target 을 찾지 못했어요: " + o.target); return; }
      ef.title = "quiry"; ef.allow = "clipboard-write"; ef.style.cssText = "display:block;border:0;width:100%;height:420px";
      ef.src = fb + "/f/" + id + "?embed=inline" + site + v;
      var eoff = function () { w.removeEventListener("message", em); ef.remove(); };
      var em = function (e) {
        var m = e.data;
        if (e.origin != fb || !m || m.quiry !== true || e.source != ef.contentWindow) return;
        if (m.type == "form-height" && m.h > 0) ef.style.height = m.h + "px";
        if (m.type == "form-unavailable") { eoff(); console.warn("[quiry] 임베드는 Partner 요금제에서만 그려져요"); }
        if (m.type == "form-submitted" && !efired) { efired = 1; try { o.onSubmit && o.onSubmit(m.values); } catch (x) {} }
      };
      w.addEventListener("message", em); t.appendChild(ef);
      return eoff;
    }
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
    f.src = fb + "/f/" + id + "?embed=" + (mode == "layer" ? "layer" : "1") + site + v;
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
      // 닫힌 설문: 같은 사이트의 문의 위젯(코어 w.js)이 있을 때만 문의 버튼을 보이고, 누르면 팝업을 닫고 위젯 창을 연다
      if (m.type == "form-closed") f.contentWindow.postMessage({ quiry: true, type: "form-ctx", widget: !!(w.Quiry && w.Quiry.__q) }, fb);
      if (m.type == "form-contact") { close(); w.Quiry.open && w.Quiry.open({ spot: "form-closed" }); }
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
  }
  var impl = { open: open, close: function () { cur && cur(); } },
    Q = w.Quiry = w.Quiry || { q: [] };
  // 코드 없이: data-quiry-form 요소를 누르면 연다. 문서에 걸어 두어 나중에 추가된 요소도 된다
  d.addEventListener("click", function (e) {
    var t = e.target.closest && e.target.closest("[data-quiry-form]");
    if (t && t.getAttribute("data-mode") != "embed" && /^[0-9a-f-]{36}$/i.test(t.getAttribute("data-quiry-form"))) { e.preventDefault(); open(t.getAttribute("data-quiry-form")); }
  });
  // 코드 없이 임베드: 로드 때와 이후 추가된 [data-quiry-form][data-mode=embed] 요소 안에 그린다
  function scan() {
    [].forEach.call(d.querySelectorAll('[data-quiry-form][data-mode="embed"]'), function (el) {
      var id = el.getAttribute("data-quiry-form");
      if (!el.__qe && /^[0-9a-f-]{36}$/i.test(id)) { el.__qe = 1; open(id, { mode: "embed", target: el }); }
    });
  }
  scan(); new MutationObserver(scan).observe(d.documentElement, { childList: true, subtree: true });
  if (Q.module) return Q.module("form", "0.1.0", impl);
  (Q.m = Q.m || []).push(["form", "0.1.0", impl]);
  setTimeout(function () { w.Quiry.__q || console.warn("[quiry] 설치 코드가 먼저 필요해요. 설치 코드(w.js)를 붙인 뒤 모듈을 더하세요"); }, 3000);
})(window, document);
