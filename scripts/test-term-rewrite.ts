// term 호스트 다시 쓰기: 콘솔 항목 상세(/<ws>/i/<id>)가 공개 약관 규칙에 먹히지 않는지. 깨지면 exit 1.
import assert from "node:assert/strict";
import config from "../next.config";
import ptr from "next/dist/compiled/path-to-regexp";
const { match } = ptr as unknown as { match: (s: string) => (p: string) => { params: Record<string, string> } | false };
(async () => {
  const rw = (await config.rewrites!()) as { beforeFiles: { source: string; destination: string; has?: { value: string }[] }[] };
  const rules = rw.beforeFiles.filter((r) => r.has?.[0]?.value.startsWith("term"));
  const dest = (p: string) => { for (const r of rules) { const m = match(r.source)(p); if (m) return r.destination.replace(/:(\w+)\*?/g, (_, k) => m.params[k] ?? ""); } return null; };
  assert.equal(dest("/proofer/i/530e92bb-2b0a-4b63-8c8e-5e6ef3403d20"), "/term/proofer/i/530e92bb-2b0a-4b63-8c8e-5e6ef3403d20");
  assert.equal(dest("/proofer/privacy"), "/term/p/proofer/privacy/");
  console.log("ok");
})();
