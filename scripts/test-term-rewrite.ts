// term 호스트 다시 쓰기: 콘솔 항목 상세(/console/<ws>/i/<id>)가 공개 약관 규칙에 먹히지 않는지. 깨지면 exit 1.
import assert from "node:assert/strict";
import config from "../next.config";
import ptr from "next/dist/compiled/path-to-regexp";
const { match } = ptr as unknown as { match: (s: string) => (p: string) => { params: Record<string, string> } | false };
(async () => {
  const rw = (await config.rewrites!()) as { beforeFiles: { source: string; destination: string; has?: { value: string }[] }[] };
  const rules = rw.beforeFiles.filter((r) => r.has?.[0]?.value.startsWith("term"));
  const dest = (p: string) => { for (const r of rules) { const m = match(r.source)(p); if (m) return r.destination.replace(/:(\w+)\*?/g, (_, k) => m.params[k] ?? ""); } return null; };
  assert.equal(dest("/console/proofer/i/530e92bb-2b0a-4b63-8c8e-5e6ef3403d20"), "/term/proofer/i/530e92bb-2b0a-4b63-8c8e-5e6ef3403d20");
  assert.equal(dest("/proofer/privacy"), "/term/p/proofer/privacy/");
  // 영어 랜딩. 한 마디라 공개 약관 규칙과 겹치지 않는다
  assert.equal(dest("/en"), "/term/en");
  assert.equal(dest("/proofer/terms"), "/term/p/proofer/terms");
  // 문의 위젯(iframe, 모듈)은 이 호스트에서도 그대로 열린다
  for (const p of ["/w/proofer/quiry", "/m/chat.js", "/m/term.js", "/core.js"]) assert.equal(dest(p), null, p);
  // w, m 으로 시작하는 워크스페이스의 공개 약관은 그대로 열린다
  assert.equal(dest("/withcto/privacy"), "/term/p/withcto/privacy/");
  assert.equal(dest("/m-shop/terms"), "/term/p/m-shop/terms");
  console.log("ok");
})();
