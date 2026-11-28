import { requireAccount } from "@/lib/console-auth";
import { readSettings } from "@/lib/notify/core";
import { OPERATOR_TYPES, ensureDefaultSubscriptions, listAdapters, mySubscriptions } from "@/lib/notify/subscriptions";
import PushSubscribeButton from "@/components/notify/PushSubscribeButton";
import {
  addWebhook, addWebhookSubscription, removeSubscription, removeWebhook, saveEmailSubscription, saveRules, sendTest,
  toggleAdapter, updateSubscriptionTypes, updateWebhookUrl,
} from "./actions";

export const dynamic = "force-dynamic";

const KIND = { email: "이메일", web_push: "브라우저", webhook: "다른 서비스(웹훅)", sms: "문자" } as Record<string, string>;
const AUD = { operator: "멤버", contact: "고객" } as Record<string, string>;
const WHEN = { operator: "새 문의, 고객 메시지", contact: "멤버 답장" } as Record<string, string>;

function Types({ selected, prefix = "type" }: { selected: string[]; prefix?: string }) {
  return (
    <span className="q-frow-ctl" role="group" aria-label="받을 알림">
      {OPERATOR_TYPES.map((t) => (
        <label key={t.key} className="q-check"><input type="checkbox" name={`${prefix}:${t.key}`} defaultChecked={selected.includes(t.key)} /> {t.label}</label>
      ))}
    </span>
  );
}

// 알림 설정. 알림은 이벤트가 만들고, 여기서는 어디로 어떻게 받을지만 정한다
export default async function NotificationSettings({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ m?: string }> }) {
  const { ws } = await params;
  const { m } = await searchParams;
  const ctx = await requireAccount(ws, `/console/${ws}/settings/notifications`);
  const canRules = ctx.can("notification.rule.manage");
  const canAdapters = ctx.can("notification.adapter.manage");
  const canSelf = ctx.can("notification.subscribe.self");
  if (canSelf) await ensureDefaultSubscriptions(ctx.workspace.id, ctx.account);

  const [adapters, subs] = await Promise.all([listAdapters(ctx.workspace.id), mySubscriptions(ctx.workspace.id, ctx.account.id)]);
  const s = readSettings(ctx.workspace.settings);
  const byId = new Map(adapters.map((a) => [a.id, a]));
  const emailAdapter = adapters.find((a) => a.kind === "email" && a.audience === "operator");
  const emailSub = subs.find((x) => x.adapter_id === emailAdapter?.id);
  const pushSubs = subs.filter((x) => byId.get(x.adapter_id)?.kind === "web_push");
  const hookSubs = subs.filter((x) => byId.get(x.adapter_id)?.kind === "webhook");
  const webhooks = adapters.filter((a) => a.kind === "webhook");

  // 고객 알림은 채널이 켜져 있고 위의 "고객에게 보내는 방법"에도 그 방법이 있어야 나간다(notify/contact.ts)
  const sends = (a: { kind: string; audience: string; enabled: boolean }) =>
    a.enabled && (a.audience !== "contact" || s.contact.channels.includes(a.kind as "email" | "sms"));

  const row = { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 } as const;
  return (
    <>
      <header className="q-head">
        <div>
          <h1>알림</h1>
        </div>
      </header>
      {m && <p className="q-flash" role="status">{m}</p>}

      {canRules && (
        <form action={saveRules.bind(null, ws)} className="q-sec">
          <h2>기본값</h2>
          <div className="q-grid2">
            <label className="q-frow"><span className="lbl">답장 후 고객 알림 대기</span>
              <span className="q-frow-ctl"><input className="q-input q-num" type="number" name="delaySec" defaultValue={s.contact.delaySec} min={0} style={{ width: 120, textAlign: "right" }} /><span className="q-muted">초</span></span>
            </label>
            <label className="q-frow"><span className="lbl">고객 알림 최소 간격</span>
              <span className="q-frow-ctl"><input className="q-input q-num" type="number" name="minIntervalSec" defaultValue={s.contact.minIntervalSec} min={0} style={{ width: 120, textAlign: "right" }} /><span className="q-muted">초</span></span>
            </label>
            <label className="q-frow"><span className="lbl">보는 중 판단 시간</span>
              <span className="q-frow-ctl"><input className="q-input q-num" type="number" name="activeWindowSec" defaultValue={s.contact.activeWindowSec} min={15} style={{ width: 120, textAlign: "right" }} /><span className="q-muted">초</span></span>
            </label>
            <label className="q-frow"><span className="lbl">멤버 알림 묶음 시간</span>
              <span className="q-frow-ctl"><input className="q-input q-num" type="number" name="debounceSec" defaultValue={s.operator.debounceSec} min={0} style={{ width: 120, textAlign: "right" }} /><span className="q-muted">초</span></span>
            </label>
          </div>
          <div className="q-frow wide"><span className="lbl">고객에게 보내는 방법</span>
            <div className="q-frow-ctl" role="group" aria-label="고객에게 보내는 방법">
              <label className="q-check"><input type="checkbox" name="ch:email" defaultChecked={s.contact.channels.includes("email")} /> 이메일</label>
              <label className="q-check"><input type="checkbox" name="ch:sms" disabled /> 문자</label>
              <span className="q-chip memo">준비 중</span>
            </div>
          </div>
          <div className="q-actions"><button className="q-btn">저장</button></div>
        </form>
      )}

      {canAdapters && (
        <section className="q-sec">
          <h2>보내는 알림</h2>
          <div className="q-table-wrap">
            <table className="q-table" style={{ minWidth: 760 }}>
              <thead><tr><th>이름</th><th>보내는 때</th><th>받는 사람</th><th>방법</th><th>상태</th><th><span className="sr-only">동작</span></th></tr></thead>
              <tbody>
                {adapters.map((a) => (
                  <tr key={a.id}>
                    <td><b>{a.name}</b>{a.kind === "webhook" && (
                      <details className="q-details" style={{ marginTop: 8 }}><summary style={{ fontWeight: 400, fontSize: 13.5 }}>주소와 서명 비밀값</summary>
                        <div className="q-details-body" style={{ gap: 8, paddingTop: 8 }}>
                          <form action={updateWebhookUrl.bind(null, ws, a.id)} style={row}>
                            <label className="sr-only" htmlFor={`wh-${a.id}`}>웹훅 주소</label>
                            <input id={`wh-${a.id}`} className="q-input sm" name="url" defaultValue={String(a.config.url ?? "")} style={{ flex: 1, minWidth: 200 }} /><button className="q-btn outline xs">바꾸기</button>
                          </form>
                          <code className="q-code">{String(a.config.secret ?? "")}</code>
                          <span className="q-field-desc">x-quiry-signature 헤더: hex(HMAC-SHA256(비밀값, 본문))</span>
                        </div>
                      </details>
                    )}</td>
                    <td>{WHEN[a.audience]}</td>
                    <td>{AUD[a.audience]}</td>
                    <td>{KIND[a.kind] ?? a.kind}{a.kind === "sms" && <> <span className="q-chip memo">준비 중</span></>}</td>
                    <td>{sends(a) ? <span className="q-chip success dot">켜짐</span> : <span className="q-chip dot">꺼짐</span>}</td>
                    <td><div className="q-actions" style={{ justifyContent: "flex-end" }}>
                      <form action={toggleAdapter.bind(null, ws, a.id, !a.enabled)}><button className="q-btn outline xs">{a.enabled ? "끄기" : "켜기"}</button></form>
                      {a.kind === "webhook" && <form action={removeWebhook.bind(null, ws, a.id)}><button className="q-btn danger xs">삭제</button></form>}
                    </div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <form action={addWebhook.bind(null, ws)} style={row}>
            <label className="sr-only" htmlFor="wh-name">웹훅 이름</label>
            <input id="wh-name" className="q-input" name="name" placeholder="웹훅 이름" style={{ flex: "0 1 313px" }} />
            <label className="sr-only" htmlFor="wh-url">웹훅 주소</label>
            <input id="wh-url" className="q-input" name="url" placeholder="웹훅 주소" required style={{ flex: "2 1 260px" }} />
            <button className="q-btn outline">웹훅 추가</button>
          </form>
        </section>
      )}

      {canSelf && (
        <section className="q-sec">
          <div className="q-sech">
            <h2>내 알림</h2>
            <PushSubscribeButton ws={ws} vapidPublicKey={process.env.VAPID_PUBLIC_KEY ?? null} />
          </div>
          <div className="q-mlist">
            <form action={saveEmailSubscription.bind(null, ws)} className="q-mrow">
              <b>이메일 알림</b>
              <span className="q-frow-ctl">
                <label className="sr-only" htmlFor="my-email">알림 받을 이메일</label>
                <input id="my-email" className="q-input sm" name="email" type="email" defaultValue={String(emailSub?.target.email ?? ctx.account.email)} style={{ width: 220 }} />
                <label className="q-check"><input type="checkbox" name="enabled" defaultChecked={emailSub?.enabled ?? true} /> 받기</label>
                <span className="q-vsep" />
                <Types selected={emailSub?.notification_types ?? OPERATOR_TYPES.map((t) => t.key)} />
              </span>
              <span className="q-actions"><button className="q-btn xs">저장</button></span>
            </form>
            {pushSubs.map((p) => (
              <form key={p.id} action={updateSubscriptionTypes.bind(null, ws, p.id)} className="q-mrow">
                <span className="q-mname"><b>브라우저 알림</b><span className="q-muted">{String((p.target as { label?: string }).label ?? "브라우저").slice(0, 60)}</span></span>
                <span className="q-frow-ctl">
                  <label className="q-check"><input type="checkbox" name="enabled" defaultChecked={p.enabled} /> 받기</label>
                  <span className="q-vsep" />
                  <Types selected={p.notification_types} />
                </span>
                <span className="q-actions"><button className="q-btn outline xs">저장</button><button className="q-btn danger xs" formAction={removeSubscription.bind(null, ws, p.id)}>삭제</button></span>
              </form>
            ))}
            {hookSubs.map((h) => (
              <form key={h.id} action={updateSubscriptionTypes.bind(null, ws, h.id)} className="q-mrow">
                <span className="q-mname"><b>웹훅</b><span className="q-muted">{byId.get(h.adapter_id)?.name}</span></span>
                <span className="q-frow-ctl">
                  <label className="q-check"><input type="checkbox" name="enabled" defaultChecked={h.enabled} /> 받기</label>
                  <span className="q-vsep" />
                  <Types selected={h.notification_types} />
                </span>
                <span className="q-actions"><button className="q-btn outline xs">저장</button><button className="q-btn danger xs" formAction={removeSubscription.bind(null, ws, h.id)}>삭제</button></span>
              </form>
            ))}
            {webhooks.length > 0 && (
              <form action={addWebhookSubscription.bind(null, ws)} className="q-mrow">
                <b>웹훅 받기</b>
                <span className="q-frow-ctl">
                  <label className="sr-only" htmlFor="sub-hook">웹훅</label>
                  <select id="sub-hook" className="q-input sm" name="adapter_id" style={{ width: 220 }}>{webhooks.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>
                  <span className="q-vsep" />
                  <Types selected={OPERATOR_TYPES.map((t) => t.key)} />
                </span>
                <span className="q-actions"><button className="q-btn outline xs">추가</button></span>
              </form>
            )}
          </div>
          <form action={sendTest.bind(null, ws)} className="q-actions"><button className="q-btn outline">시험 알림 보내기</button></form>
        </section>
      )}

      {!canRules && !canAdapters && !canSelf && <p className="q-muted">볼 권한이 없어요. 관리자에게 권한 그룹을 요청해 주세요.</p>}
    </>
  );
}
