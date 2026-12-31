/* quiry 코어(core.js). <script src="https://quiry.me/core.js" data-workspace="<ws>" data-modules="chat,form" data-widget="<widget>" data-ref="<설치 출처 슬러그, 선택>" async></script>
 * 모듈 런타임(등록, 쌓기, 점 이름 호출 재실행, 모듈 안 오면 경고, seen 보고)과 범용 고객 추적(identify, quiry link 귀속, 방문 기록)을 맡는다.
 * 모듈(/m/<이름>.js)은 Quiry.module(이름, 버전, 구현)을 부르고, 코어보다 먼저 오면 Quiry.m 에 [이름, 버전, 구현] 을 쌓는다.
 * 구현이 함수면 코어가 ctx({s: 코어 script, base, ws, wk, A: data- 속성 읽기, pv}) 로 불러 그 결과를 Quiry[이름] 에 둔다.
 * 수집: POST {base}/api/widget/collect, sendBeacon JSON {ws, w, t, a(익명 키), ...}. t=identify {user} | consent {item, on, s} | batch.
 * 방문(vq: [url, ref, ts] 최대 50)과 링크 유입(qlk 처음,마지막)은 localStorage 에만 담아 두고, 방문자가 행동할 때(첫 메시지, identify, 동의) 그 요청에 실어 한꺼번에 보낸다.
 * data-page-query="false" 면 방문 주소와 referrer 에서 ? 와 # 뒤를 빼고, 여기서 만드는 요청의 Referer 헤더도 origin 까지만 보낸다(사이트가 unsafe-url 이어도). 모듈은 각자 같은 속성을 읽는다(버전이 섞여도 되게).
 * 옛 w.js 는 이 파일을 그대로 복사한 것이고, data-modules 가 없으면 chat 을 불러온다. */
(function (w, d) {
  if (w.Quiry && w.Quiry.__q) return;
  var Q = w.Quiry || {}, queued = Q.q || [], held = [], mods = {}, rt, sent;
  var s = d.currentScript || d.querySelector('script[src*="/core.js"],script[src*="/w.js"]');
  if (!s) return;
  var A = function (n) { return s.getAttribute("data-" + n); };
  var base = new URL(s.src).origin, ws = A("workspace"), wk = A("widget"), pv = A("preview") == "1", ls = w.localStorage;
  var nq = A("page-query") == "false", rp = nq ? "strict-origin" : ""; // 빈 문자열은 사이트의 referrer 정책 그대로
  var key = "quiry:" + ws, st = {};
  try { st = JSON.parse(ls.getItem(key) || "{}"); } catch (e) {}
  var save = function () { if (!pv) try { ls.setItem(key, JSON.stringify(st)); } catch (e) {} };
  // 익명 키: 방문자를 가르는 기기별 랜덤 값. identify 가 오면 서버가 같은 lead 로 합친다
  st.vq = st.vq || [];
  if (!st.a) { st.a = (w.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now() + "" + Math.random()).replace(/-/g, ""); save(); }
  // sendBeacon 은 Referer 정책을 고를 수 없어 옵션이 켜지면 같은 모양의 keepalive fetch 로 보낸다
  function send(op, p) {
    var u = base + "/api/widget/" + op, b = JSON.stringify(p);
    nq ? fetch(u, { method: "POST", body: b, keepalive: true, mode: "no-cors", credentials: "include", referrerPolicy: rp }).catch(function () {}) : navigator.sendBeacon(u, b);
  }
  // 보내는 쪽은 beacon(p) 하나다: 담아 둔 방문과 유입을 p 에 실어 보내고 비운다
  function beacon(p) {
    if (p.vq = st.vq, st.vq = [], st.p) p.qlk = st.f + "," + st.l, st.p = 0;
    if (!pv) { p.ws = ws; p.w = wk; p.a = st.a; save(); try { send("collect", p); } catch (e) {} }
  }
  function run(c) {
    var n = c[0] + "", i = n.indexOf("."), o = Q, f = n;
    if (i > 0) { f = n.slice(i + 1); n = n.slice(0, i); if (!mods[n]) return held.push(c); o = Q[n]; }
    if (typeof o[f] != "function") return held.push(c);
    try { o[f].apply(o, [].slice.call(c[1])); } catch (e) { console.error(e); }
  }
  // 설치 보고: 코어와 모듈 이름, 버전. 등록이 몰리면 한 번으로 묶는다
  function seen() {
    clearTimeout(rt);
    pv || (rt = setTimeout(function () { send("seen", { ws: ws, w: wk, modules: mods, ref: A("ref") }); }, 500));
  }
  function reg(n, v, o) {
    mods[n] = v;
    Q[n] = typeof o == "function" ? o({ s: s, base: base, ws: ws, wk: wk, A: A, pv: pv, beacon: beacon }) : o;
    held.splice(0).forEach(run); seen();
  }
  var api = w.Quiry = function (n) { run([n, [].slice.call(arguments, 1)]); };
  Object.assign(api, {
    __q: 1, nq: nq, held: held, a: st.a, flush: function () { (st.vq.length || st.p) && beacon({ t: "batch" }); }, module: reg, m: Q.m || [],
    identify: function (u) {
      if (!u) return; beacon({ t: "identify", user: u });
      for (var n in mods) try { Q[n] && Q[n].identify && Q[n].identify(u); } catch (e) {}
    }
  });
  Q = api;
  // 설문 모듈이 아직 안 왔을 때의 Quiry.form.open() 호출은 쌓았다가 등록되면 실행한다(옛 설치 호환)
  api.form = new Proxy({}, { get: function (_, k) { return function () { held.push(["form." + k, arguments]); }; } });
  var lk = new URLSearchParams(location.search), c = lk.get("qlk"), n = Date.now();
  // quiry link: 도착 주소의 qlk(클릭 id)를 이 기기에 30일(마지막 클릭부터) 기억한다. f 처음 클릭, l 마지막 클릭. 모듈은 Quiry.k 로 읽는다
  if (c) {
    st.f = st.t > n - 2592e6 && st.f || c; st.l = c; st.t = n; save();
    lk.delete("qlk"); history.replaceState(history.state, "", location.pathname + (lk.toString() ? "?" + lk : "") + location.hash);
    st.p = 1;
  }
  api.k = st.t > n - 2592e6 && st.f + "," + st.l;
  // 옵션을 켜기 전에 담아 둔 방문도 함께 자른다
  var cut = function (u) { return u.split(nq ? /[?#]/ : "#")[0].slice(0, 300); };
  st.vq = (st.vq || []).concat([[location.href, d.referrer, n]]).slice(-50).map(function (v) { return [cut(v[0]), cut(v[1]), v[2]]; }); save();
  // 모듈 자동 로드: data-modules="chat,form". 옛 w.js 는 chat 만
  // 옛 w.js 설치는 한 번 새 설치 코드를 안내한다(미리보기 제외)
  /\/w\.js(\?|$)/.test(s.src) && !pv && console.warn('[quiry] Please move to the new core. Replace your snippet with: <script src="https://quiry.me/core.js" data-workspace="' + ws + '" data-modules="chat" data-widget="' + wk + '" async></script> Guide: https://quiry.me/docs/install');
  var list = A("modules") || (/\/w\.js(\?|$)/.test(s.src) ? "chat" : "");
  list.split(",").forEach(function (m) {
    m = m.trim();
    if (/^[\w-]+$/.test(m)) { var e = d.createElement("script"); e.async = 1; e.referrerPolicy = rp; e.src = base + "/m/" + m + ".js"; d.head.append(e); }
  });
  Q.m.splice(0).forEach(function (m) { reg.apply(0, m); });
  seen();
  queued.forEach(function (c) { run([c[0], [].slice.call(c[1])]); });
  // 임시 워크스페이스(tmp-) 계정 연결 띠: 서버가 미리보기 주소의 요청에만 코드를 내려 주고, 받았을 때만 그린다(그 밖에는 DOM 에 아무것도 없다).
  // 옛 w.js 는 이 파일의 복사본이라 같이 동작한다. ponytail: 런처 위 고정 위치라 패널이 열리면 겹친다. 문제가 되면 패널 위로 옮긴다
  /^tmp-/.test(ws) && !pv && fetch(base + "/api/widget/claim?ws=" + encodeURIComponent(ws) + "&w=" + encodeURIComponent(wk), { referrerPolicy: rp }).then(function (r) { return r.json(); }).then(function (c) {
    if (!c.code) return;
    var h = d.createElement("div"), r = h.attachShadow({ mode: "open" }), e = function (t, x, p) { t = d.createElement(t); t.textContent = x; (p || b).append(t); return t; }, b = d.createElement("section"), k;
    r.innerHTML = "<style>section{position:fixed;right:24px;bottom:92px;z-index:2147483000;width:320px;max-width:calc(100vw - 32px);box-sizing:border-box;display:flex;flex-direction:column;gap:10px;padding:14px 16px;border-radius:12px;background:#FFF3E0;color:#5A3A00;font:13.5px/1.5 system-ui,sans-serif;box-shadow:0 10px 24px -10px rgba(20,30,80,.35)}b{color:#0B1020;font-size:14px}p{margin:0}.c,.f{display:flex;align-items:center;justify-content:space-between;gap:8px}.c{padding:8px 12px;border-radius:8px;background:#fff;color:#0B1020}.c b{font-size:20px;letter-spacing:.08em}.f span{font-size:12px}a{padding:6px 14px;border-radius:8px;background:#0B1020;color:#fff;font-size:14px;text-decoration:none}</style>";
    b.setAttribute("aria-label", c.title); e("b", c.title); e("p", c.body); k = e("div", "", 0); k.className = "c"; e("span", c.codeLabel, k); e("b", c.code.slice(0, 3) + " " + c.code.slice(3), k);
    k = e("div", "", 0); k.className = "f"; e("span", c.left, k); k = e("a", c.cta, k); k.href = c.url; k.target = "_blank"; k.rel = "noopener"; k.referrerPolicy = rp;
    r.append(b); (d.body || d.documentElement).append(h);
  }).catch(function () {});
  // 3초 안에 모듈이 안 오면(설치 안 함) 한 번만 알린다
  setTimeout(function () {
    var o = {};
    held.forEach(function (c) { var n = String(c[0]); n.indexOf(".") > 0 && (n = n.split(".")[0], o[n] || (o[n] = 1, console.warn("[quiry] Quiry." + n + " module is not installed: " + base + "/docs/" + n + "-install"))); });
  }, 3000);
})(window, document);
