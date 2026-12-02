// 보낸 때 이름이 비어 있는 운영자 답장(sender_view null)에 지금 고객에게 보이는 이름과 사진을 채운다. 한 번 돌리고 끝, 다시 돌려도 빈 행만 채운다.
// 채우기 전에도 sender_view 가 null 인 행은 화면이 지금 값으로 계산하므로 급하지 않다.
// 실행: npx -y tsx --conditions=react-server --env-file=.env.local scripts/backfill-sender-view.ts [--dry]
import { db, must } from "../src/lib/db";
import { senderViewOf } from "../src/lib/reply";

const dry = process.argv.includes("--dry");
const cache = new Map<string, Awaited<ReturnType<typeof senderViewOf>> | null>();
let done = 0, skipped = 0, last = "00000000-0000-0000-0000-000000000000";
for (;;) {
  // id 순으로 끊어 읽는다(채운 행은 다음 조회에서 빠진다)
  const rows = must(await db().from("messages").select("id,workspace_id,sender_account_id,conversation:conversations(widget_id)")
    .eq("sender_type", "operator").eq("kind", "message").eq("ai", false).is("sender_view", null).not("sender_account_id", "is", null).gt("id", last).order("id").limit(500)) as unknown as
    { id: string; workspace_id: string; sender_account_id: string; conversation: { widget_id: string | null } | null }[];
  if (!rows.length) break;
  for (const m of rows) {
    last = m.id;
    const k = `${m.workspace_id}|${m.conversation?.widget_id ?? ""}|${m.sender_account_id}`;
    if (!cache.has(k)) cache.set(k, await senderViewOf(m.workspace_id, m.conversation?.widget_id ?? null, m.sender_account_id).catch(() => null));
    const v = cache.get(k);
    if (!v) { skipped++; continue; }
    if (!dry) must(await db().from("messages").update({ sender_view: v }).eq("id", m.id).is("sender_view", null).select("id"));
    done++;
  }
}
console.log(`${dry ? "dry " : ""}채움 ${done}, 건너뜀 ${skipped}`);
