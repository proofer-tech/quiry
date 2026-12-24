import { db, must, rpc } from "./db";
import { billDelete, decryptBill, payappEnabled } from "./payapp";

// Business 해지 예약과 취소, 카드 삭제, 결제 상태 조회. 서버 액션과 MCP 도구가 같이 쓴다. 호출하는 쪽이 소유자 여부(isOwner)를 정하고, 여기서 한 번 더 막는다.
// 해지는 다음 결제일(plan_renews_at)부터 결제하지 않고 그날 free 로 내린다(정기 작업의 business_cancel_expire). 해지와 취소는 DB 안에서만 일하고 PayApp 을 부르지 않는다.
export type Actor = { isOwner: boolean; workspaceId: string; accountId: string };
type R<T = object> = ({ ok: false; error: string } | ({ ok: true } & T));
type Rpc = typeof rpc;

const forbidden = { ok: false as const, error: "forbidden" };

export async function scheduleCancel(a: Actor, call: Rpc = rpc): Promise<R<{ result: "scheduled" | "already" }>> {
  if (!a.isOwner) return forbidden;
  const r = await call<string>("business_cancel_schedule", { p_ws: a.workspaceId, p_actor: a.accountId });
  return r === "scheduled" || r === "already" ? { ok: true, result: r } : { ok: false, error: r };
}

export async function undoCancel(a: Actor, call: Rpc = rpc): Promise<R<{ result: "undone" }>> {
  if (!a.isOwner) return forbidden;
  const r = await call<string>("business_cancel_undo", { p_ws: a.workspaceId, p_actor: a.accountId });
  return r === "undone" ? { ok: true, result: "undone" } : { ok: false, error: "no_cancel_scheduled" };
}

// 카드 삭제: PayApp billDelete 가 성공한 뒤에만 표에서 지운다(실패하면 카드를 남겨 다시 시도할 수 있다). 플래그가 꺼져 있으면 외부 호출 없이 flag_off.
// Business 가 살아 있는 채로 지우면 다음 결제는 카드가 없어 실패 경로(7일 유예 -> free)를 탄다. 해지 예약은 하지 않는다.
export async function deleteCard(a: Actor, env: Record<string, string | undefined> = process.env, f: typeof fetch = fetch, call: Rpc = rpc, readEnc?: (ws: string) => Promise<string | null>): Promise<R<{ result: "deleted" }>> {
  if (!a.isOwner) return forbidden;
  if (!payappEnabled(env)) return { ok: false, error: "flag_off" };
  const read = readEnc ?? (async (ws) => (must(await db().from("workspace_billing_cards").select("enc_bill").eq("workspace_id", ws).maybeSingle()) as { enc_bill: string } | null)?.enc_bill ?? null);
  const enc = await read(a.workspaceId);
  if (!enc) return { ok: false, error: "no_card" };
  let plain: string;
  try { plain = decryptBill(enc, env); } catch { return { ok: false, error: "card_unreadable" }; }
  const d = await billDelete({ encBill: plain }, env, f);
  if (!d.ok) return { ok: false, error: d.error };
  await call("billing_card_delete", { p_ws: a.workspaceId, p_actor: a.accountId });
  return { ok: true, result: "deleted" };
}

// 결제 상태. encBill 같은 카드 키는 읽지도 않는다(카드사와 가린 번호만). 마이그레이션 전 운영에서는 해지 컬럼이 없어 예약 없음으로 읽는다.
export async function billingStatus(a: Pick<Actor, "isOwner" | "workspaceId">) {
  if (!a.isOwner) return forbidden;
  const q = (cols: string) => db().from("workspaces").select(cols).eq("id", a.workspaceId).maybeSingle();
  let w = await q("plan,billing_state,plan_renews_at,plan_grace_until,plan_cancel_at");
  if (w.error) w = await q("plan,billing_state,plan_renews_at,plan_grace_until");
  const ws = must(w) as unknown as { plan: string; billing_state: string | null; plan_renews_at: string | null; plan_grace_until: string | null; plan_cancel_at?: string | null } | null;
  if (!ws) return { ok: false as const, error: "not_found" };
  const [card, pays] = await Promise.all([
    db().from("workspace_billing_cards").select("card_name,card_mask,registered_at").eq("workspace_id", a.workspaceId).maybeSingle(),
    db().from("payments").select("kind,amount,status,paid_at,created_at").eq("workspace_id", a.workspaceId).order("created_at", { ascending: false }).limit(5),
  ]);
  const c = card.error ? null : (card.data as { card_name: string | null; card_mask: string | null; registered_at: string } | null);
  return {
    ok: true as const,
    plan: ws.plan, billing_state: ws.billing_state, next_payment_at: ws.plan_renews_at, grace_until: ws.plan_grace_until,
    cancel_scheduled: !!ws.plan_cancel_at, cancel_effective_at: ws.plan_cancel_at ?? null,
    card: c ? { registered: true, card_name: c.card_name, card_mask: c.card_mask, registered_at: c.registered_at } : { registered: false },
    recent_payments: pays.error ? [] : pays.data,
  };
}
