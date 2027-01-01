// quiry 자신의 약관 시행 판정 시험: 공개 API 가 실패하거나 응답하지 않아도 화면용 판정(termsOn, privacyOn)은 제한 시간 안에 끝나고,
// 문의함 안내와 약관 설정 화면이 읽는 legalNowForScreen 은 null 을 돌려주며,
// 기록용 판정(legalNow)은 실패를 초안(null)으로 바꾸지 않고 던진다. 깨지면 exit 1.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-legal-now.ts
import assert from "node:assert/strict";
import { createServer } from "node:http";

let status = 0; // 0 = 응답하지 않음
const srv = createServer((_q, res) => { if (status) res.writeHead(status).end("{}"); });
await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok));
const live = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
const { legalNow, legalNowForScreen, termsOn, privacyOn, TERMS_TIMEOUT_MS } = await import("../src/lib/legal-data-public");
const errors: unknown[] = [];
console.error = (...x: unknown[]) => { errors.push(x); };

for (const [name, url, code] of [["DNS 실패", "http://nonexistent.invalid", 0], ["500 응답", live, 500], ["응답 없음", live, 0]] as const) {
  process.env.PUBLIC_BASE_URL = url; status = code;
  const t0 = Date.now();
  assert.deepEqual(await Promise.all([termsOn(), privacyOn()]), [true, true], `${name}: 링크를 보인다`);
  assert.ok(Date.now() - t0 < 2 * TERMS_TIMEOUT_MS + 1000, `${name}: 제한 시간 안에 끝난다`);
  assert.equal(await legalNowForScreen(), null, `${name}: 화면용 읽기는 알 수 없음`);
  await assert.rejects(legalNow(), `${name}: 기록용 판정은 던진다`);
}
assert.ok(errors.length > 0, "실패는 로그에 남는다");
// 404 는 지금처럼 초안이다
process.env.PUBLIC_BASE_URL = live; status = 404;
assert.deepEqual(await Promise.all([termsOn(), privacyOn()]), [false, false]);
assert.deepEqual(await legalNow(), { terms: null, dpa: null, privacy: null });
assert.deepEqual(await legalNowForScreen(), { terms: null, dpa: null, privacy: null }); // 초안은 null(알 수 없음)과 다르다

srv.closeAllConnections(); srv.close();
console.log("ok");
