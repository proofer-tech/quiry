import "server-only";
import { db, must, rpc } from "./db";

// 고객 병합 공용 함수(콘솔 merge 와 MCP merge_contacts 가 같이 쓴다). 범위 확인과 처리 기록은 부르는 쪽이 한다.
// 함수가 인증된 이메일을 옮길 때 상대의 미인증 같은 이메일과 부딪힌다(contact_identities_verified_uq). 그 방향이면 뒤집어 합친다.
// 같은 워크스페이스에 둘 다 없으면 null, 합쳤으면 { from, into }(뒤집힌 뒤의 방향)
export async function mergeContactsCore(wsId: string, accountId: string, from: string, into: string) {
  const both = must(await db().from("contacts").select("id").eq("workspace_id", wsId).is("locked_at", null).in("id", [from, into])) as unknown[]; // 잠긴 고객(Free 한도)은 없는 것으로 본다
  if (both.length !== 2) return null;
  const ids = must(await db().from("contact_identities").select("contact_id,kind,value,verified_at").in("contact_id", [from, into])) as { contact_id: string; kind: string; value: string; verified_at: string | null }[];
  const clash = ids.some((a) => a.contact_id === from && a.verified_at && ids.some((o) => o.contact_id === into && !o.verified_at && o.kind === a.kind && o.value === a.value));
  const [src, dst] = clash ? [into, from] : [from, into];
  await rpc("cmd_merge_contacts", { p_account: accountId, p_from: src, p_into: dst });
  return { from: src, into: dst };
}
