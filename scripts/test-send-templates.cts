// 발송 템플릿 규칙 시험(db 를 메모리 가짜로). 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-send-templates.cts
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
type Row = Record<string, any>;
const T: Record<string, Row[]> = {
  send_templates: [
    { id: "s2", workspace_id: null, system: true, system_key: "consent_reconfirm", channel: "mail", name: "재확인 안내", created_at: "1" },
    { id: "s3", workspace_id: null, system: true, system_key: "inquiry_reply", channel: "mail", name: "문의 답변 알림", created_at: "1" },
    { id: "s1", workspace_id: null, system: true, system_key: "consent_result", channel: "mail", name: "처리 결과 통지", created_at: "1" },
    { id: "o1", workspace_id: "w", system: false, system_key: null, channel: "mail", name: "내 것", created_at: "2" },
    { id: "x1", workspace_id: "other", system: false, system_key: null, channel: "mail", name: "남의 것", created_at: "2" },
  ],
};
let seq = 0;
function q(table: string) {
  let op = "select", patch: any; const f: [string, any][] = []; const inn: [string, any[]][] = [];
  const run = () => {
    const rows = T[table].filter((r) => f.every(([k, v]) => r[k] === v) && inn.every(([k, v]) => v.includes(r[k])));
    if (op === "insert") { const a = (Array.isArray(patch) ? patch : [patch]).map((p: Row) => ({ id: "n" + ++seq, ...p })); T[table].push(...a); return a; }
    if (op === "update") { rows.forEach((r) => Object.assign(r, patch)); return rows; }
    if (op === "delete") { T[table] = T[table].filter((r) => !rows.includes(r)); return rows; }
    return rows;
  };
  const b: any = { select: () => b, order: () => b, insert: (v: any) => { op = "insert"; patch = v; return b; }, update: (v: Row) => { op = "update"; patch = v; return b; }, delete: () => { op = "delete"; return b; },
    eq: (k: string, v: any) => { f.push([k, v]); return b; }, in: (k: string, v: any[]) => { inn.push([k, v]); return b; },
    maybeSingle: () => Promise.resolve({ data: run()[0] ?? null, error: null }), then: (a: any, c: any) => Promise.resolve({ data: run(), error: null }).then(a, c) };
  return b;
}
const dbPath = require.resolve("../src/lib/db"); require("../src/lib/db");
require.cache[dbPath]!.exports = { db: () => ({ from: q }), must: (r: any) => r.data };
const { createTemplate, updateTemplate, deleteTemplate, listTemplates } = require("../src/lib/send-templates");
const code = async (p: Promise<unknown>) => { try { await p; return "none"; } catch (e) { return (e as Error).message; } };
(async () => {
  const l = await listTemplates("w");
  ok(l.slice(0, 3).map((r: Row) => r.system_key).join() === "consent_result,consent_reconfirm,inquiry_reply" && l.length === 4, "시스템 3종이 항상 앞이고 남의 워크스페이스 것은 안 보인다");
  ok(await code(updateTemplate("w", "s1", { channel: "mail", name: "x" })) === "send_system_locked", "시스템 수정은 SendError");
  ok(await code(deleteTemplate("w", "s1")) === "send_system_locked", "시스템 삭제는 SendError");
  ok(await code(updateTemplate("w", "x1", { channel: "mail", name: "x" })) === "send_not_found", "남의 워크스페이스 행은 not_found");
  ok(await code(createTemplate("w", { channel: "mail", name: " " })) === "send_invalid", "이름이 비면 invalid");
  const dirty: any = { channel: "mail", name: "안내", subject: "{파일.회사|기본값} 님", audience: { all: true }, scheduled_at: "2027-01-01", recipients: ["a@b.c"], file: { rows: [1] },
    blocks: [{ type: "p", runs: [{ text: "안녕 {file:회사:토스} {파일.이름}", values: ["토스"], rows: [1] }], audience: { all: true } }] };
  const c = await createTemplate("w", dirty);
  const keys = Object.keys(T.send_templates.find((r) => r.id === c.id)!);
  ok(!["audience", "scheduled_at", "recipients", "file"].some((k) => keys.includes(k)), "받는 사람, 보낼 때, 파일은 저장 안 된다");
  ok(c.subject === "{파일.회사} 님" && c.blocks[0].runs[0].text === "안녕 {file.회사} {파일.이름}" && !("values" in c.blocks[0].runs[0]), "파일 열 치환자는 이름만 남고 쓴 언어는 그대로다");
  ok(!("audience" in c.blocks[0]), "블록의 받는 사람 값도 버려진다");
  const u = await updateTemplate("w", c.id, { channel: "sms", name: "문자", body: "{file:열|x} 안녕", subject: "무시" });
  ok(u.channel === "sms" && u.body === "{file.열} 안녕" && u.subject === "" && u.blocks.length === 0, "문자는 본문만 남고 update 가 된다");
  await deleteTemplate("w", c.id); ok(!T.send_templates.some((r) => r.id === c.id), "일반 템플릿 delete");
})();
