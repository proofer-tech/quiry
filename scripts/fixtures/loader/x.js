/* 테스트용 가짜 모듈: Quiry.x.hello 를 등록한다. 실제 모듈도 같은 모양으로 Quiry.module(이름, 버전, 구현)을 부른다 */
(function (w) {
  var Q = w.Quiry = w.Quiry || { q: [] }, impl = { hello: function (a) { (w.__hello = w.__hello || []).push(a); } };
  if (Q.module) return Q.module("x", "0.0.1", impl);
  (Q.m = Q.m || []).push(["x", "0.0.1", impl]);
  setTimeout(function () { w.Quiry.__q || console.warn("[quiry] 설치 코드가 먼저 필요해요. 설치 코드(w.js)를 붙인 뒤 모듈을 더하세요"); }, 3000);
})(window);
