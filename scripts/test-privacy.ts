// 개인정보 권리 기능 시험: 고객 삭제, 계정 탈퇴, 내보내기, 자동 파기를 로컬 DB 에서 돌려 전후 행 수를 보인다.
// 준비: scripts/privacy-fixture.sql + supabase/migrations/20261129050000_privacy_rights.sql 을 로컬 Postgres 에 넣고 PostgREST 를 붙인다.
// 실행: SUPABASE_URL=http://127.0.0.1:54397 SUPABASE_SECRET_KEY=<service_role jwt> npx -y tsx --conditions=react-server scripts/test-privacy.ts
// 운영 DB 에는 절대 돌리지 않는다(URL 이 로컬이 아니면 중단).
import { db, must } from "../src/lib/db";
import { contactsCsv, deleteContactData, exportContacts, logDeletion, runPurge, withdrawAccount } from "../src/lib/privacy";

if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(process.env.SUPABASE_URL ?? "")) throw new Error("로컬 DB 에서만 돌린다");
let fail = 0;
const check = (name: string, ok: boolean, d?: unknown) => { if (!ok) fail++; console.log(ok ? "PASS" : "FAIL", name, d === undefined ? "" : JSON.stringify(d)); };
const TABLES = ["workspaces", "contacts", "contact_identities", "devices", "conversations", "messages", "events", "notifications", "deliveries", "verification_codes", "invitations", "subscriptions", "api_tokens", "memberships", "accounts"];
const count = async (t: string, f?: (q: any) => any) => { const q = db().from(t).select("*", { count: "exact", head: true }); const r = await (f ? f(q) : q); return r.count ?? 0; };
const snap = async () => Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t, await count(t)])));
const diff = (a: Record<string, number>, b: Record<string, number>) => Object.fromEntries(Object.keys(a).filter((k) => a[k] !== b[k]).map((k) => [k, `${a[k]} -> ${b[k]}`]));
const ins = async (t: string, row: Record<string, unknown> | Record<string, unknown>[]) => must(await db().from(t).insert(row).select("*")) as any[];
const days = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

async function seedWorkspace(slug: string, owner: string, member: string, extra: Partial<{ deleted_at: string | null }> = {}) {
  const [ws] = await ins("workspaces", { slug, name: slug, owner_account_id: owner, ...extra });
  await ins("memberships", [{ workspace_id: ws.id, account_id: owner, status: "active" }, { workspace_id: ws.id, account_id: member, status: "active" }]);
  const [adapter] = await ins("channel_adapters", { workspace_id: ws.id, kind: "web_push" });
  const mk = async (name: string, merged?: string) => {
    const [c] = await ins("contacts", { workspace_id: ws.id, name, merged_into: merged ?? null });
    await ins("contact_identities", { workspace_id: ws.id, contact_id: c.id, kind: "email", value: `${name}@example.com` });
    const [d] = await ins("devices", { workspace_id: ws.id, contact_id: c.id });
    await ins("verification_codes", { workspace_id: ws.id, device_id: d.id, kind: "email", value: `${name}@example.com`, code_hash: "x" });
    const [cv] = await ins("conversations", { workspace_id: ws.id, contact_id: c.id, assignee_account_id: member });
    const [ev] = await ins("events", { workspace_id: ws.id, type: "message.created", aggregate_type: "conversation", aggregate_id: cv.id, payload: {} });
    await ins("messages", [{ workspace_id: ws.id, conversation_id: cv.id, sender_type: "contact", body: "hi", event_id: ev.id }, { workspace_id: ws.id, conversation_id: cv.id, sender_type: "operator", sender_account_id: member, body: "re" }]);
    const [n] = await ins("notifications", { workspace_id: ws.id, conversation_id: cv.id, recipient_account_id: member });
    await ins("deliveries", { notification_id: n.id, adapter_id: adapter.id });
    return c;
  };
  const c1 = await mk(`${slug}-c1`); await mk(`${slug}-c1old`, c1.id); const c2 = await mk(`${slug}-c2`);
  return { ws, c1, c2, adapter };
}

const O = u(1), M = u(2);
await ins("accounts", [{ id: O, email: "o@example.com" }, { id: M, email: "m@example.com" }]);
const A = await seedWorkspace("t-a", O, M);
const B = await seedWorkspace("t-b", O, M, { deleted_at: days(31) }); // 30일 지남: 파기 대상
const C = await seedWorkspace("t-c", O, M, { deleted_at: days(1) }); // 예약만: 남아야 함
await ins("invitations", [{ workspace_id: A.ws.id, email: "x@e.com", expires_at: days(20) }, { workspace_id: A.ws.id, email: "y@e.com", expires_at: days(1) }]);
await ins("subscriptions", [
  { workspace_id: A.ws.id, account_id: M, adapter_id: A.adapter.id, enabled: false }, // 방금 꺼짐(disabled_at 없음)
  { workspace_id: A.ws.id, account_id: M, adapter_id: A.adapter.id, enabled: false },
  { workspace_id: A.ws.id, account_id: M, adapter_id: A.adapter.id, enabled: true },
]);
const subs = must(await db().from("subscriptions").select("id").eq("enabled", false)) as { id: string }[];
must(await db().from("subscriptions").update({ disabled_at: days(31) }).eq("id", subs[0].id).select("id")); // 30일 지난 꺼진 구독 1개만
must(await db().from("notifications").update({ created_at: days(100) }).eq("workspace_id", A.ws.id).select("id")); // 90일 지남
await ins("verification_codes", { workspace_id: A.ws.id, device_id: (must(await db().from("devices").select("id").eq("contact_id", A.c2.id).limit(1)) as any[])[0].id, kind: "email", value: "z", code_hash: "x", consumed_at: new Date().toISOString() });

// 1. 고객 삭제(합쳐진 옛 고객 포함, 다른 고객은 그대로)
let s0 = await snap(); const r1 = await deleteContactData(A.ws.id, A.c1.id); await logDeletion("contact", A.ws.id, O, r1); let s1 = await snap();
console.log("1 고객 삭제 전후", diff(s0, s1), "지운 개수", r1);
check("고객 삭제: c1 과 합쳐진 옛 고객이 사라짐", (await count("contacts", (q) => q.eq("workspace_id", A.ws.id))) === 1);
const c2conv = (must(await db().from("conversations").select("id").eq("contact_id", A.c2.id)) as any[])[0].id;
check("고객 삭제: 다른 고객 c2 는 남음", (await count("contacts", (q) => q.eq("id", A.c2.id))) === 1 && (await count("messages", (q) => q.eq("conversation_id", c2conv))) === 2);
check("고객 삭제: contact.deleted 이벤트가 남고 c1 의 문의는 사라짐", (await count("events", (q) => q.eq("workspace_id", A.ws.id).eq("type", "contact.deleted"))) === 1 && (await count("conversations", (q) => q.eq("contact_id", A.c1.id))) === 0);

// 3. 내보내기
const ex = await exportContacts(A.ws.id); const csv = contactsCsv(ex);
check("내보내기: 남은 고객 1", ex.contacts.length === 1, { contacts: ex.contacts.length });
check("내보내기: CSV 머리 + 1행", csv.trim().split("\r\n").length === 2, csv);

// 7. 파기 작업
s0 = await snap(); const p = await runPurge(); s1 = await snap();
console.log("7 파기 전후", diff(s0, s1), "지운 개수", p.counts, "오류", p.errors);
check("파기: 꺼진 지 30일 지난 푸시 구독 1개만 삭제", (await count("subscriptions")) === 2, p.counts);
check("파기: 오류 없음", p.errors.length === 0, p.errors);
check("파기: 삭제 30일 지난 워크스페이스 B 만 사라짐", (await count("workspaces", (q) => q.eq("id", B.ws.id))) === 0 && (await count("workspaces", (q) => q.eq("id", C.ws.id))) === 1 && (await count("contacts", (q) => q.eq("workspace_id", B.ws.id))) === 0);
check("파기: 쓴 코드와 만료 코드 정리", (await count("verification_codes", (q) => q.not("consumed_at", "is", null))) === 0);
check("파기: 만료 20일 초대만 삭제", (await count("invitations", (q) => q.eq("workspace_id", A.ws.id))) === 1);
check("파기: 오래된 알림과 전달 기록 삭제", (await count("notifications", (q) => q.eq("workspace_id", A.ws.id))) === 0);
// 2. 계정 탈퇴: 소유자는 막힘, 구성원은 DB 정리(로컬엔 Auth 서버가 없어 마지막 auth 삭제만 실패하는 것이 정상)
const blocked = await withdrawAccount(O);
check("탈퇴: 소유자는 막힘", "blocked" in blocked, blocked);
s0 = await snap();
try { await withdrawAccount(M); } catch (e) { console.log("(예상) auth 서버 없음:", (e as Error).message.slice(0, 80)); }
s1 = await snap();
console.log("2 탈퇴 예약 전후", diff(s0, s1));
const mAcc = (must(await db().from("accounts").select("deleted_at").eq("id", M)) as any[])[0];
check("탈퇴 예약: 계정은 남고 deleted_at 이 찍힘, 멤버십은 withdrawn", !!mAcc?.deleted_at && (await count("memberships", (q) => q.eq("account_id", M).eq("status", "active"))) === 0 && (await count("memberships", (q) => q.eq("account_id", M).eq("status", "withdrawn"))) > 0);
// 소유 워크스페이스가 전부 삭제 예약이면 탈퇴를 막지 않는다
must(await db().from("workspaces").update({ deleted_at: days(1) }).eq("id", A.ws.id).select("id"));
check("탈퇴: 소유 워크스페이스가 전부 삭제 예약이면 안 막힘", !("blocked" in (await withdrawAccount(O).catch(() => ({ counts: {} })))));
// 31일 지난 예약 계정은 runPurge 가 지운다(로컬엔 Auth 서버가 없어 auth 삭제 오류는 errors 로 남는다)
must(await db().from("accounts").update({ deleted_at: days(31) }).eq("id", M).select("id"));
const pr = await runPurge();
console.log("파기 결과", JSON.stringify(pr));
check("파기: 31일 지난 탈퇴 계정이 지워지고 메시지 작성자는 null", (await count("accounts", (q) => q.eq("id", M))) === 0 && (await count("messages", (q) => q.eq("sender_type", "operator").is("sender_account_id", null))) >= 2);

const log = must(await db().from("deletion_log").select("kind,counts,actor_account_id")) as any[];
console.log("삭제 기록", JSON.stringify(log.map((l) => [l.kind, l.counts])));
check("삭제 기록: 고객, 탈퇴 전 단계 제외 워크스페이스, 파기", log.some((l) => l.kind === "contact") && log.some((l) => l.kind === "workspace") && log.some((l) => l.kind === "purge"));
console.log(fail ? `실패 ${fail}` : "전부 통과"); process.exit(fail ? 1 : 0);
