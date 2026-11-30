// 공식 내보내기 어댑터 검증: 합성 fixture(스펙-v1 12절 구조 가정)로 파싱 수, 판별, zip 비밀번호, 재입력 중복 없음을 본다.
// 실행: node scripts/test-channeltalk-official.mjs
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { looksOfficial, parseOfficial, readZip } from "./channeltalk-official.mjs";
import { writeAll } from "./channeltalk-write.mjs";

const fx = {
  users: [{ id: "u1", email: "A@x.com", name: "가", mobileNumber: "010" }, { id: "u2", name: "나" }],
  userChats: [
    { id: "c1", userId: "u1", state: "closed", openedAt: 1760000000000, closedAt: 1760003600000, page: "https://a.com/p" },
    { id: "c2", userId: "u3", openedAt: "2026-10-22T01:00:00Z" },
  ],
  messages: [
    { id: "m2", chatId: "c1", personType: "manager", plainText: "답장", createdAt: 1760000100000 },
    { id: "m1", chatId: "c1", personType: "user", plainText: "문의", createdAt: 1760000000500 },
    { id: "m3", chatId: "c1", personType: "bot", plainText: "  ", createdAt: 1760000200000 },
    { id: "m4", chatId: "c2", personType: "user", plainText: "안녕", createdAt: "2026-10-22T01:00:05Z" },
  ],
};
assert(looksOfficial(fx));
assert(!looksOfficial({ chats: [{ channeltalk_id: "x" }] }));
const b = parseOfficial(fx);
assert.equal(b.convs.length, 2); assert.equal(b.msgs.length, 3); assert.equal(b.people.size, 3);
assert.equal(b.convs[0].last_message_sender, "operator");
assert.equal(b.msgs[0].body, "문의"); // 시간순

// 메모리 가짜 DB: upsert(ignoreDuplicates)와 select().eq().eq().in() 만 흉내 낸다
const tables = {};
const sb = { from: (t) => ({
  upsert(rows, { onConflict }) {
    const cols = onConflict.split(","); const m = (tables[t] ??= new Map());
    for (const r of rows) { const k = cols.map((c) => r[c]).join("|"); if (!m.has(k)) m.set(k, { id: `${t}${m.size}`, ...r }); }
    return { error: null };
  },
  select: () => { const f = {}; const q = { eq: (k, v) => ((f[k] = v), q), in: (k, vs) => ({ data: [...(tables[t] ?? new Map()).values()].filter((r) => vs.includes(r[k]) && r.workspace_id === f.workspace_id && r.source === f.source), error: null }) }; return q; },
}) };
const ws = { id: "w" }, wd = { id: "d" };
const n1 = await writeAll(sb, ws, wd, parseOfficial(fx));
const sizes = () => Object.fromEntries(Object.entries(tables).map(([k, v]) => [k, v.size]));
const s1 = sizes();
await writeAll(sb, ws, wd, parseOfficial(fx));
assert.deepEqual(sizes(), s1);
assert.deepEqual([n1.convs, n1.msgs, n1.contacts], [b.convs.length, b.msgs.length, b.people.size]);
assert.equal(s1.messages, b.msgs.length);

// zip(비밀번호): 맞는 비밀번호만 열린다
const d = mkdtempSync(join(tmpdir(), "ctz-"));
writeFileSync(join(d, "export.json"), JSON.stringify(fx));
spawnSync("zip", ["-q", "-j", "-P", "pw-test", join(d, "e.zip"), join(d, "export.json")]);
assert.equal(JSON.parse(readZip(join(d, "e.zip"), "pw-test")).userChats.length, 2);
assert.throws(() => readZip(join(d, "e.zip"), "wrong"), (e) => !e.message.includes("wrong") && !e.message.includes("pw-test"));
console.log("ok", s1);
