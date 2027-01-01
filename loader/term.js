/* 약관 모듈(/m/term.js): Quiry.term.open(약관, { mode, target, site }), Quiry.term.close(), Quiry.term.consent(항목, 켬 여부), <div data-quiry-consent="항목,...">, data-quiry-term="<약관>" 요소 클릭.
 * <script data-modules="term"> 으로 코어가 불러온다. 코어가 ctx.ws 를 넘기므로 site 는 생략하면 data-workspace 를 쓴다.
 * mode: modal(기본, 휴대폰은 전체 화면) | layer(전체 레이어) | page(공개 주소로 이동) | embed(target 자리에 끼움, 코드 없이는 data-mode="embed").
 * 본문은 공개 주소 term.<호스트>/<사이트>/<약관> 을 ?embed 로 iframe 에 띄운다. */
(function (impl) {
  var Q = window.Quiry = window.Quiry || { q: [] };
  if (Q.module) return Q.module("term", "0.1.0", impl);
  (Q.m = Q.m || []).push(["term", "0.1.0", impl]); // 코어보다 먼저 와도 코어가 등록한다
})(function (x) {
  var w = window, d = document, tb = new URL(x.s.src).origin.replace("://", "://term."), cur, SL = /^[\w-]+$/, K = /^ko/i.test(navigator.language), nq = x.s.getAttribute("data-page-query") == "false", rp = { referrerPolicy: nq ? "strict-origin" : "" }; // data-page-query="false": Referer 를 origin 까지만 보낸다
  function url(t, o, e) { return tb + "/" + encodeURIComponent(o.site || x.ws) + "/" + encodeURIComponent(t) + (e ? "?embed=" + e : ""); }
  function open(t, o) {
    o = o || {};
    if (!SL.test(t)) return;
    var mode = /^(layer|page|embed)$/.test(o.mode) ? o.mode : "modal", f = d.createElement("iframe");
    if (mode == "page") { if (nq) Object.assign(d.createElement("a"), rp, { href: url(t, o) }).click(); else location.href = url(t, o); return; }
    f.title = "quiry"; f.loading = "lazy"; Object.assign(f, rp);
    if (mode == "embed") {
      var el = typeof o.target == "string" ? d.querySelector(o.target) : o.target;
      if (!el || !el.appendChild) { console.warn("[quiry] target not found"); return; }
      f.style.cssText = "display:block;border:0;width:100%;height:420px"; f.src = url(t, o, "inline");
      var em = function (e) { var m = e.data; if (e.origin == tb && m && m.quiry === true && e.source == f.contentWindow && m.type == "term-height" && m.h > 0) f.style.height = m.h + "px"; };
      w.addEventListener("message", em); el.appendChild(f);
      return function () { w.removeEventListener("message", em); f.remove(); };
    }
    cur && cur();
    var h = d.createElement("div"), r = h.attachShadow({ mode: "open" }), pv = d.activeElement, ov = d.body.style.overflow, L = mode == "layer";
    r.innerHTML = "<style>.o{position:fixed;inset:0;z-index:2147483001;display:grid;place-items:start center;padding-top:64px;background:rgba(11,16,32,.45)}" +
      ".c{position:relative;width:640px;max-width:100%;height:772px;max-height:calc(100% - 128px);overflow:hidden;border-radius:16px;background:#fff;box-shadow:0 24px 60px -24px rgba(11,16,32,.5)}" +
      "iframe{display:block;border:0;width:100%;height:100%}" +
      ".x{position:absolute;top:18px;right:24px;z-index:1;display:grid;place-items:center;width:36px;height:36px;border:0;border-radius:8px;background:#fff;color:#5B6172;cursor:pointer}.x:hover{background:#F6F7FA}.x svg{width:18px;height:18px}" +
      ".l{padding:0}.l .c{display:block;width:100%;height:100%;max-height:none;border-radius:0;box-shadow:none;background:#fff}@media(max-width:480px){.o{display:block;padding:0;background:#fff}.c{width:100%;height:100%;max-height:none;border-radius:0;box-shadow:none}}</style>" +
      "<div class='o" + (L ? " l" : "") + "' role='dialog' aria-modal='true'><div class='c'><button class='x' type='button' aria-label='" + (K ? "닫기" : "Close") + "'><svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.75' stroke-linecap='round' stroke-linejoin='round'><path d='M18 6 6 18M6 6l12 12'/></svg></button></div></div>";
    f.src = url(t, o, L ? "layer" : "1"); r.querySelector(".c").appendChild(f);
    function close() { d.removeEventListener("keydown", key); w.removeEventListener("message", msg); h.remove(); d.body.style.overflow = ov; cur = 0; pv && pv.focus && pv.focus(); }
    function key(e) { if (e.key == "Escape") close(); }
    function msg(e) { var m = e.data; e.origin == tb && m && m.quiry === true && e.source == f.contentWindow && m.type == "term-close" && close(); }
    d.addEventListener("keydown", key); w.addEventListener("message", msg); r.querySelector(".x").onclick = close;
    d.body.style.overflow = "hidden"; d.body.appendChild(h); r.querySelector(".x").focus();
    return cur = close;
  }
  // 코드 없이: data-quiry-term 요소 클릭은 연다(data-mode 로 방식 선택). 임베드는 로드와 이후 추가된 요소 안에 그린다
  d.addEventListener("click", function (e) {
    var t = e.target.closest && e.target.closest("[data-quiry-term]"), m = t && t.getAttribute("data-mode");
    if (t && m != "embed" && SL.test(t.getAttribute("data-quiry-term"))) { e.preventDefault(); open(t.getAttribute("data-quiry-term"), { mode: m, site: t.getAttribute("data-site") }); }
  });
  function scan() {
    [].forEach.call(d.querySelectorAll('[data-quiry-term][data-mode="embed"]'), function (el) {
      var t = el.getAttribute("data-quiry-term");
      if (!el.__qe && SL.test(t)) { el.__qe = 1; open(t, { mode: "embed", target: el, site: el.getAttribute("data-site") }); }
    });
  }
  // 동의 기록: 서버 collect 가 cmd_consent 로 쓴다(켜면 동의, 끄면 철회). 서버 키는 브라우저에 없다
  function consent(k, on, src) { x.beacon && x.beacon({ t: "consent", item: k, on: !!on, s: src || "api" }); }
  // 코드 없이: <div data-quiry-consent="marketing,privacy"> 에 체크와 전문 보기를 그린다. 항목 이름은 서버에서 읽는다
  function draw(el) {
    var ks = el.getAttribute("data-quiry-consent").split(",").map(function (k) { return k.trim(); }).filter(function (k) { return SL.test(k); });
    ks.length && fetch(x.base + "/api/widget/consent-items?ws=" + encodeURIComponent(x.ws) + "&keys=" + encodeURIComponent(ks.join(",")), rp).then(function (r) { return r.json(); }).then(function (j) {
      (j.items || []).forEach(function (it) {
        var l = d.createElement("label"), c = d.createElement("input"), t = d.createElement("span"), a = d.createElement("a");
        c.type = "checkbox"; c.onchange = function () { consent(it.key, c.checked, "embed"); };
        t.textContent = " " + it.name + " "; a.textContent = K ? "전문 보기" : "View full text"; a.href = url(it.key, {}); a.target = "_blank"; a.rel = "noopener"; Object.assign(a, rp);
        a.onclick = function (e) { e.preventDefault(); open(it.key); };
        l.style.cssText = "display:block;margin:6px 0"; l.append(c, t, a); el.appendChild(l);
      });
    }).catch(function () {});
  }
  function scanC() { [].forEach.call(d.querySelectorAll("[data-quiry-consent]"), function (el) { if (!el.__qc) { el.__qc = 1; draw(el); } }); }
  scanC(); new MutationObserver(scanC).observe(d.documentElement, { childList: true, subtree: true });
  scan(); new MutationObserver(scan).observe(d.documentElement, { childList: true, subtree: true });
  return { open: open, consent: function (k, on) { SL.test(k) && consent(k, on, "api"); }, close: function () { cur && cur(); } };
});
