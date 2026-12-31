/* quiry 모듈 런타임. w.js 가 모듈 호출이나 모듈 등록을 만났을 때만 받는다(w.js 3KB 예산 밖).
 * 모듈 파일(/m/<이름>.js)은 Quiry.module(이름, 버전, 구현)을 부르거나, 코어보다 먼저 오면 Quiry.m 에 [이름, 버전, 구현] 을 쌓는다.
 * 'form.open' 같은 점 이름 호출은 w.js 가 Quiry.held 에 쌓아 둔 것을 모듈이 등록되면 다시 실행한다. 모듈이 끝내 안 오면 경고만 하고 사이트는 멈추지 않는다. */
(function (w, d) {
  var Q = w.Quiry, s = d.querySelector('script[src*="/w.js"]');
  if (!Q || !Q.__q || Q.r || !s) return;
  var base = new URL(d.currentScript.src).origin, mods = {}, held = Q.held, rt;
  function run(c) {
    var n = c[0] + "", i = n.indexOf("."), o = Q, f = n;
    if (i > 0) { f = n.slice(i + 1); n = n.slice(0, i); if (!mods[n]) return held.push(c); o = Q[n]; }
    try { typeof o[f] == "function" && o[f].apply(o, [].slice.call(c[1])); } catch (e) { console.error(e); }
  }
  function reg(n, v, o) {
    mods[n] = v; Q[n] = o; held.splice(0).forEach(run);
    if (s.getAttribute("data-preview") == "1") return;
    clearTimeout(rt);
    rt = setTimeout(function () {
      var u = base + "/api/widget/seen", b = JSON.stringify({ ws: s.getAttribute("data-workspace"), w: s.getAttribute("data-widget"), modules: mods });
      // data-page-query="false": Referer 를 origin 까지만 보낸다(core.js 의 send 와 같다)
      s.getAttribute("data-page-query") == "false" ? fetch(u, { method: "POST", body: b, keepalive: true, mode: "no-cors", credentials: "include", referrerPolicy: "strict-origin" }).catch(function () {}) : navigator.sendBeacon(u, b);
    }, 500);
  }
  Q.r = run; Q.module = reg;
  Q.m.splice(0).forEach(function (m) { reg.apply(0, m); });
  held.splice(0).forEach(run);
  // 3초 안에 모듈이 안 오면(설치 안 함) 한 번만 알린다
  setTimeout(function () {
    var seen = {};
    held.forEach(function (c) { var n = String(c[0]).split(".")[0]; seen[n] || (seen[n] = 1, console.warn("[quiry] Quiry." + n + " module is not installed: " + base + "/docs/" + n + "-install")); });
  }, 3000);
})(window, document);
