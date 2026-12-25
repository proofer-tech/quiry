import type { PayRow } from "@/lib/pay-history";
import { db, must, rpc } from "./db";
import { billDelete, decryptBill, payappEnabled, businessPayEnabled } from "./payapp";
import { packByCode, AUTO_CHARGE_CONSENT_VERSION } from "./credit-pricing";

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
// Business+ 나 개별팩을 쓰는 채로 지워도 plan, 개별팩, 다음 결제일은 그대로다. 카드가 없는 Business+ 의 유예는 DB 가 맡고, 자동 충전은 카드가 없는 동안 건너뛴다(설정은 그대로). 해지 예약은 하지 않는다.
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
export async function billingStatus(a: Pick<Actor, "isOwner" | "workspaceId">, limit = 5) {
  if (!a.isOwner) return forbidden;
  const q = (cols: string) => db().from("workspaces").select(cols).eq("id", a.workspaceId).maybeSingle();
  let w = await q("plan,billing_state,plan_renews_at,plan_grace_until,plan_cancel_at,auto_charge_pack,auto_charge_paused_at");
  if (w.error) w = await q("plan,billing_state,plan_renews_at,plan_grace_until,plan_cancel_at");
  if (w.error) w = await q("plan,billing_state,plan_renews_at,plan_grace_until");
  const ws = must(w) as unknown as { auto_charge_pack?: string | null; auto_charge_paused_at?: string | null; plan: string; billing_state: string | null; plan_renews_at: string | null; plan_grace_until: string | null; plan_cancel_at?: string | null } | null;
  if (!ws) return { ok: false as const, error: "not_found" };
  const payQ = (cols: string) => db().from("payments").select(cols).eq("workspace_id", a.workspaceId).order("created_at", { ascending: false }).limit(limit);
  const [card, pays0] = await Promise.all([
    db().from("workspace_billing_cards").select("card_name,card_mask,registered_at").eq("workspace_id", a.workspaceId).maybeSingle(),
    payQ("kind,amount,status,paid_at,created_at,pack_items"),
  ]);
  const pays = pays0.error ? await payQ("kind,amount,status,paid_at,created_at") : pays0; // pack_items 열이 없는 DB 는 팩 이름 없이 읽는다
  const c = card.error ? null : (card.data as { card_name: string | null; card_mask: string | null; registered_at: string } | null);
  // 자동 충전을 켜 둔 채 카드가 없으면 정기 작업이 건너뛴다. 화면이 "카드 없음으로 멈춤"을 보여 줄 수 있게 따로 알린다.
  const auto_charge_waiting_card = !!ws.auto_charge_pack && !ws.auto_charge_paused_at && !c;
  return {
    ok: true as const,
    auto_charge_waiting_card,
    plan: ws.plan, billing_state: ws.billing_state, next_payment_at: ws.plan_renews_at, grace_until: ws.plan_grace_until,
    cancel_scheduled: !!ws.plan_cancel_at, cancel_effective_at: ws.plan_cancel_at ?? null,
    card: c ? { registered: true, card_name: c.card_name, card_mask: c.card_mask, registered_at: c.registered_at } : { registered: false },
    recent_payments: (pays.error ? [] : pays.data) as unknown as PayRow[],
  };
}

// 자동 충전 켜기와 끄기. 소유자만, BUSINESS_PAY_ENABLED 와 PAYAPP_ENABLED 가 켜져 있을 때만 열린다. 묶음 코드는 요금표에 있는 것만 받고 기준 10%, 월 3회 상한은 DB 가 정한다.
// 동의 판은 서버가 정한다(화면이 보낸 문자열을 믿지 않는다). 켜진 다음 첫 청구는 정기 작업이 한다.
export async function enableAutoCharge(a: Actor, pack: string, consent: boolean, env: Record<string, string | undefined> = process.env, call: Rpc = rpc): Promise<R<{ result: "enabled" }>> {
  if (!a.isOwner) return forbidden;
  if (!businessPayEnabled(env, a.workspaceId)) return { ok: false, error: "flag_off" };
  if (!consent) return { ok: false, error: "consent_required" };
  if (!packByCode(pack)) return { ok: false, error: "unknown_pack" };
  const r = await call<string>("auto_charge_enable", { p_ws: a.workspaceId, p_account: a.accountId, p_pack: pack, p_consent_version: AUTO_CHARGE_CONSENT_VERSION });
  return r === "enabled" ? { ok: true, result: "enabled" } : { ok: false, error: r };
}

export async function disableAutoCharge(a: Actor, env: Record<string, string | undefined> = process.env, call: Rpc = rpc): Promise<R<{ result: "disabled" }>> {
  if (!a.isOwner) return forbidden;
  if (!businessPayEnabled(env, a.workspaceId)) return { ok: false, error: "flag_off" };
  await call("auto_charge_disable", { p_ws: a.workspaceId, p_account: a.accountId });
  return { ok: true, result: "disabled" };
}
