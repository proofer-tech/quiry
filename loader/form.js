/* 설문 모듈(/m/form.js): Quiry.form.open(id, { mode, values, onSubmit }), Quiry.form.close(), data-quiry-form="<설문 id>" 요소 클릭.
 * <script src="https://quiry.me/m/form.js" async> 로 붙고 코어(core.js)보다 먼저 와도 된다. 등록은 Quiry.module(이름, 버전, 구현).
 * mode: modal(기본, 휴대폰은 전체 화면) | layer(전체 레이어) | page(form 호스트 단독 주소로 이동) | embed(target 자리에 끼움, Business+ 와 Partner 전용, 코드 없이는 <div data-quiry-form="id" data-mode="embed">).
 * 설문 내용은 form 호스트 /f/<id>?embed 를 iframe 으로 띄운다. values 는 주소 해시(#v=JSON)로 넘겨 서버 로그에 남기지 않는다. 시작 페이지는 site 쿼리(해시 없는 사이트 주소)로 넘긴다.
 * 코어 태그의 data-page-query="false": site 에서 쿼리도 빼고 Referer 는 origin 까지만 보낸다. 옛 코어와 섞여도 되게 태그를 직접 읽는다. */
(function (w, d) {
  var s = d.currentScript;
  if (!s) return;
  var sb = new URL(s.src).origin, fb = sb.replace("://", "://form."), cur, K = /^ko/i.test(navigator.language), T = K ? ["설문을 불러오고 있어요", "설문을 불러오지 못했어요", "조금 오래 걸리고 있어요", "다시 시도", "닫기", "설문"] : ["Loading survey", "Couldn't load survey", "Still loading", "Retry", "Close", "form"], ID = /^[0-9a-f-]{36}$/i;
  function open(id, o) {
    o = o || {};
    if (!ID.test(id)) return;
    var rp = w.Quiry.nq || d.querySelector("[data-page-query=false]") ? "strict-origin" : ""; // 빈 문자열이면 옵션이 꺼진 것이고 사이트의 referrer 정책 그대로다
    // mode 가 layer, page, embed 가 아니면 모두 modal 이다
    var mode = o.mode, v = JSON.stringify(o.values || {});
    v = v == "{}" ? "" : "#v=" + encodeURIComponent(v);
    var u = fb + "/f/" + id;
    if (mode == "page") { rp ? Object.assign(d.createElement("a"), { referrerPolicy: rp, href: u + v }).click() : location.href = u + v; return; }
    // 시작 페이지와 quiry link 클릭(코어가 기억한 Quiry.k)을 함께 넘긴다
    var site = "&site=" + encodeURIComponent(location.href.split(rp ? /[?#]/ : "#")[0]) + (w.Quiry.k ? "&k=" + w.Quiry.k : "");
    var fired;
    function mkf(m) { return Object.assign(d.createElement("iframe"), { title: "quiry", allow: "clipboard-write", referrerPolicy: rp, src: u + "?embed=" + m + site + v }); }
    function ok(e, f) { var m = e.data; return e.origin == fb && m && m.quiry === true && e.source == f.contentWindow && m; }
    function sub(m) { if (!fired) { fired = 1; try { o.onSubmit && o.onSubmit(m.values); } catch (x) {} return 1; } }
    if (mode == "embed") {
      // 임베드: 모달(cur)과 따로 관리한다. 오버레이, 잠금, Escape, 포커스 이동이 없고 한 페이지에 여럿이어도 된다
      var t = typeof o.target == "string" ? d.querySelector(o.target) : o.target, ef = mkf("inline");
      if (!t || !t.appendChild) return console.warn("[quiry] target not found");
      ef.style.cssText = "display:block;border:0;width:100%;height:420px";
      var eoff = function () { w.removeEventListener("message", em); ef.remove(); };
      var em = function (e) {
        var m = ok(e, ef), y = m && m.type;
        if (y == "form-height" && m.h > 0) ef.style.height = m.h + "px";
        if (y == "form-unavailable") { eoff(); console.warn("[quiry] Business+ and Partner plans only"); }
        if (y == "form-submitted") sub(m);
      };
      w.addEventListener("message", em); t.appendChild(ef);
      return eoff;
    }
    if (cur) cur();
    var host = d.createElement("div"), root = host.attachShadow({ mode: "open" }), prev = d.activeElement, over = d.body.style.overflow, timer;
    root.innerHTML = "<style>.o{position:fixed;inset:0;z-index:2147483001;display:grid;place-items:center;background:rgba(11,16,32,.45)}" +
      ".c{position:relative;width:440px;max-width:100%;max-height:100%;overflow:auto;border-radius:16px;background:#fff;box-shadow:0 24px 60px -20px rgba(11,16,32,.45)}" +
      "iframe{display:block;border:0;width:100%;height:var(--h,420px)}" +
      ".x{position:absolute;top:14px;right:14px;display:grid;place-items:center;width:36px;height:36px;border:0;border-radius:8px;background:0;color:#5B6172;cursor:pointer}.x svg{width:18px;height:18px}" +
      ".c.w iframe,.c.p iframe{visibility:hidden;position:absolute}</style>" +
      "<div class='o" + (mode == "layer" ? " l" : "") + "' role=dialog aria-modal=true><div class=c><button class=x type=button aria-label='" + T[4] + "'><svg viewBox='0 0 24 24' fill=none stroke=currentColor stroke-width=1.75 stroke-linecap=round stroke-linejoin=round><path d='M18 6 6 18M6 6l12 12'/></svg></button></div></div><link rel=stylesheet referrerpolicy='" + rp + "' href='" + sb + "/m/form.css'>";
    var c = root.querySelector(".c"), f, L, R, g, gt, t8, tf, p, st = setTimeout(mk, 300);
    root.querySelector("link").onload = function () { L = 1; g && (g.style.visibility = ""); };
    // iframe 을 (다시) 만든다. 8초 안에 준비 신호가 없으면 '오래 걸림', load 뒤 4초 안에 없으면 '실패'(오류 페이지도 load 는 오므로)로 본다
    function stop() { clearTimeout(st); clearTimeout(t8); clearTimeout(tf); }
    function load() {
      clearTimeout(t8); clearTimeout(tf); f && f.remove();
      f = mkf(mode == "layer" ? "layer" : "1");
      f.onload = function () { clearTimeout(tf); tf = setTimeout(say, 4000, T[1]); };
      t8 = setTimeout(say, 8000, T[2]);
      c.className = g ? "c w" : "c p"; c.appendChild(f);
    }
    // 무대를 그리고 문구를 바꾼다. 문구가 불러오는 중이 아니면 다시 시도 버튼을 둔다
    function say(t) {
      if (R) return;
      mk(); p.textContent = t;
      if (!g.querySelector(".r")) {
        var r = Object.assign(d.createElement("button"), { className: "r", textContent: T[3], onclick: function () { r.remove(); p.textContent = T[0]; load(); } });
        p.after(r);
      }
    }
    function mk() {
      if (g || R) return;
      c.className = "c w"; g = d.createElement("div"); g.className = "g"; g.style.visibility = L ? "" : "hidden"; gt = Date.now();
      var im = function (n, bg, l, dl) { return "<i style='background:" + bg + ";left:" + l + "px;animation-delay:" + dl + "s'><img alt='' referrerpolicy='" + rp + "' src='" + sb + "/avatars/" + n + ".webp'></i>"; };
      g.innerHTML = "<span aria-hidden=true><u class=s1></u><u class=s2></u><u class=s3></u><u class=s4></u><u class=s5></u><u class=s6></u></span>" +
        "<div class=k aria-hidden=true><svg viewBox='0 0 240 120'><path d='M8 92C40 96 52 60 36 50C22 42 14 66 34 72C70 84 96 40 120 56C142 70 120 96 108 84C96 72 140 50 170 64C190 74 196 68 212 62'/><circle cx=212 cy=62 r=6 /></svg>" +
        im("fox", "#FFD9B8", 30, 0) + im("otter", "#BFE4E8", 92, .18) + im("panda", "#FCE7A1", 154, .36) +
        "</div><p role=status>" + T[0] + "</p><div class=b><svg viewBox='0 0 24 24' width=13 height=13 fill=none stroke=#0E7581 stroke-width=2 stroke-linecap=round stroke-linejoin=round><rect x=4 y=3 width=16 height=18 rx='2.5'/><path d='M8 8h8M8 12h8M8 16h4'/></svg><span><b>quiry</b> " + T[5] + "</span></div>";
      p = g.querySelector("p"); c.appendChild(g);
    }
    // 준비 신호(첫 메시지)가 0.3초 안에 오면 무대 없이 설문을, 늦으면 무대를 그리고 최소 0.6초 유지한다
    function ready() {
      if (R) return;
      R = 1; stop();
      var done = function () { g && g.remove(); c.className = "c"; };
      g ? setTimeout(done, gt + 600 - Date.now()) : done();
    }
    load();
    function close() {
      stop(); clearTimeout(timer); w.removeEventListener("message", onMsg); d.removeEventListener("keydown", key);
      host.remove(); d.body.style.overflow = over; cur = 0; prev && prev.focus && prev.focus();
    }
    function key(e) { if (e.key == "Escape") close(); }
    function onMsg(e) {
      var m = ok(e, f), y = m && m.type;
      m && ready();
      if (y == "form-height" && m.h > 0) f.style.setProperty("--h", m.h + "px");
      if (y == "form-close") close();
      // 닫힌 설문: 같은 사이트의 문의 위젯(코어 w.js)이 있을 때만 문의 버튼을 보이고, 누르면 팝업을 닫고 위젯 창을 연다
      if (y == "form-closed") f.contentWindow.postMessage({ quiry: true, type: "form-ctx", widget: !!w.Quiry.__q }, fb);
      if (y == "form-contact") { close(); w.Quiry.open && w.Quiry.open({ spot: "form-closed" }); }
      if (y == "form-submitted" && sub(m) && m.closeAfter != null) timer = setTimeout(close, m.closeAfter * 1000);
    }
    w.addEventListener("message", onMsg); d.addEventListener("keydown", key);
    root.querySelector(".x").onclick = close;
    d.body.style.overflow = "hidden"; d.body.appendChild(host); root.querySelector(".x").focus();
    return cur = close;
  }
  var impl = { open: open, close: function () { cur && cur(); } },
    Q = w.Quiry = w.Quiry || { q: [] };
  // 코드 없이: data-quiry-form 요소를 누르면 연다. 문서에 걸어 두어 나중에 추가된 요소도 된다
  d.addEventListener("click", function (e) {
    var t = e.target.closest && e.target.closest("[data-quiry-form]");
    if (t && t.getAttribute("data-mode") != "embed" && ID.test(t.getAttribute("data-quiry-form"))) { e.preventDefault(); open(t.getAttribute("data-quiry-form")); }
  });
  // 코드 없이 임베드: 로드 때와 이후 추가된 [data-quiry-form][data-mode=embed] 요소 안에 그린다
  function scan() {
    d.querySelectorAll('[data-quiry-form][data-mode="embed"]').forEach(function (el) {
      var id = el.getAttribute("data-quiry-form");
      if (!el.__qe && ID.test(id)) { el.__qe = 1; open(id, { mode: "embed", target: el }); }
    });
  }
  scan(); new MutationObserver(scan).observe(d.documentElement, { childList: true, subtree: true });
  if (Q.module) return Q.module("form", "0.1.0", impl);
  (Q.m = Q.m || []).push(["form", "0.1.0", impl]);
  setTimeout(function () { w.Quiry.__q || console.warn("[quiry] core.js is required first: " + sb + "/docs/install"); }, 3000);
})(window, document);
