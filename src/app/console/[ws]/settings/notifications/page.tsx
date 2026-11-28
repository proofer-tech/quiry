import { requireAccount } from "@/lib/console-auth";
import { readSettings } from "@/lib/notify/core";
import { OPERATOR_TYPES, ensureDefaultSubscriptions, listAdapters, mySubscriptions } from "@/lib/notify/subscriptions";
import PushSubscribeButton from "@/components/notify/PushSubscribeButton";
import {
  addWebhook, addWebhookSubscription, removeSubscription, removeWebhook, saveEmailSubscription, saveRules, sendTest,
  toggleAdapter, updateSubscriptionTypes, updateWebhookUrl,
} from "./actions";

export const dynamic = "force-dynamic";

const KIND = { email: "메일", web_push: "웹 푸시", webhook: "웹훅", sms: "문자" } as Record<string, string>;
const AUD = { operator: "운영자", contact: "고객" } as Record<string, string>;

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

  const row = { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 } as const;
  return (
    <>
      <header className="q-head">
        <div>
          <h1>알림</h1>
          <p className="q-desc">문의가 들어오거나 답장을 보내면 알림이 만들어집니다. 여기서는 그 알림을 어디로, 얼마나 자주 보낼지 정합니다.</p>
        </div>
      </header>
      {m && <p className="q-flash" role="status">{m}</p>}

      {canRules && (
        <form action={saveRules.bind(null, ws)} className="q-sec">
          <h2>기본값</h2>
          <label className="q-frow top"><span className="lbl">고객 알림 대기</span>
            <span className="q-field"><span style={row}><input className="q-input q-num" type="number" name="delaySec" defaultValue={s.contact.delaySec} min={0} style={{ width: 120 }} /><span className="q-muted">초</span></span><span className="q-field-desc">운영자가 답장한 뒤 이만큼 기다렸다가 묶어서 보냅니다</span></span>
          </label>
          <label className="q-frow top"><span className="lbl">고객 알림 간격</span>
            <span className="q-field"><span style={row}><input className="q-input q-num" type="number" name="minIntervalSec" defaultValue={s.contact.minIntervalSec} min={0} style={{ width: 120 }} /><span className="q-muted">초</span></span><span className="q-field-desc">한 대화에 이 간격 안에서는 다시 보내지 않고 다음 알림에 묶습니다</span></span>
          </label>
          <label className="q-frow top"><span className="lbl">보는 중 판단</span>
            <span className="q-field"><span style={row}><input className="q-input q-num" type="number" name="activeWindowSec" defaultValue={s.contact.activeWindowSec} min={15} style={{ width: 120 }} /><span className="q-muted">초</span></span><span className="q-field-desc">위젯이 열려 있고 이 안에 활동이 있으면 보내지 않습니다</span></span>
          </label>
          <label className="q-frow top"><span className="lbl">운영자 알림 묶음</span>
            <span className="q-field"><span style={row}><input className="q-input q-num" type="number" name="debounceSec" defaultValue={s.operator.debounceSec} min={0} style={{ width: 120 }} /><span className="q-muted">초</span></span><span className="q-field-desc">한 대화의 고객 메시지를 이만큼 모아 한 번에 알립니다</span></span>
          </label>
          <div className="q-frow"><span className="lbl">고객 알림 채널</span>
            <div className="q-frow-ctl" role="group" aria-label="고객 알림 채널">
              <label className="q-check"><input type="checkbox" name="ch:email" defaultChecked={s.contact.channels.includes("email")} /> 메일</label>
              <label className="q-check"><input type="checkbox" name="ch:sms" defaultChecked={s.contact.channels.includes("sms")} /> 문자 <span className="q-muted">준비 중, 켜도 보내지 않습니다</span></label>
            </div>
          </div>
          <div className="q-actions"><button className="q-btn">저장</button></div>
        </form>
      )}

      {canAdapters && (
        <section className="q-sec">
          <h2>채널</h2>
          <p className="q-desc">전달 방법입니다. 끄면 그 방법으로는 아무것도 나가지 않습니다.</p>
          <div className="q-table-wrap">
            <table className="q-table" style={{ minWidth: 640 }}>
              <thead><tr><th>이름</th><th>방법</th><th>대상</th><th>상태</th><th><span className="sr-only">동작</span></th></tr></thead>
              <tbody>
                {adapters.map((a) => (
                  <tr key={a.id}>
                    <td>{a.name}{a.kind === "webhook" && (
                      <details className="q-details" style={{ marginTop: 8 }}><summary style={{ fontWeight: 400, fontSize: 13.5 }}>주소와 서명 비밀값</summary>
                        <div className="q-details-body" style={{ gap: 8, paddingTop: 8 }}>
                          <form action={updateWebhookUrl.bind(null, ws, a.id)} style={row}>
                            <label className="sr-only" htmlFor={`wh-${a.id}`}>웹훅 주소</label>
                            <input id={`wh-${a.id}`} className="q-input sm" name="url" defaultValue={String(a.config.url ?? "")} style={{ flex: 1, minWidth: 200 }} /><button className="q-btn outline">바꾸기</button>
                          </form>
                          <code className="q-code">{String(a.config.secret ?? "")}</code>
                          <span className="q-field-desc">받는 쪽 검증: hex(HMAC-SHA256(비밀값, 본문)) 가 헤더 x-quiry-signature 와 같은지</span>
                        </div>
                      </details>
                    )}</td>
                    <td>{KIND[a.kind] ?? a.kind}{a.kind === "sms" && <span className="q-muted"> 준비 중</span>}</td>
                    <td>{AUD[a.audience]}</td>
                    <td>{a.enabled ? <span className="q-chip success dot">켜짐</span> : <span className="q-chip dot">꺼짐</span>}</td>
                    <td><div className="q-actions" style={{ justifyContent: "flex-end" }}>
                      <form action={toggleAdapter.bind(null, ws, a.id, !a.enabled)}><button className="q-btn outline">{a.enabled ? "끄기" : "켜기"}</button></form>
                      {a.kind === "webhook" && <form action={removeWebhook.bind(null, ws, a.id)}><button className="q-btn danger">떼기</button></form>}
                    </div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <form action={addWebhook.bind(null, ws)} style={row}>
            <label className="sr-only" htmlFor="wh-name">웹훅 이름</label>
            <input id="wh-name" className="q-input" name="name" placeholder="이름 (예: 슬랙 #문의)" style={{ flex: "1 1 180px" }} />
            <label className="sr-only" htmlFor="wh-url">웹훅 주소</label>
            <input id="wh-url" className="q-input" name="url" placeholder="https://hooks.slack.com/... 또는 임의 URL" required style={{ flex: "2 1 260px" }} />
            <button className="q-btn outline">웹훅 붙이기</button>
          </form>
        </section>
      )}

      {canSelf && (
        <section className="q-sec">
          <h2>내 알림</h2>
          <form action={saveEmailSubscription.bind(null, ws)} className="q-frow top">
            <span className="lbl">메일</span>
            <span className="q-field">
              <span style={row}>
                <label className="sr-only" htmlFor="my-email">알림 받을 이메일</label>
                <input id="my-email" className="q-input" name="email" type="email" defaultValue={String(emailSub?.target.email ?? ctx.account.email)} style={{ flex: "1 1 240px" }} />
                <label className="q-check"><input type="checkbox" name="enabled" defaultChecked={emailSub?.enabled ?? true} /> 받기</label>
              </span>
              <Types selected={emailSub?.notification_types ?? OPERATOR_TYPES.map((t) => t.key)} />
              <span><button className="q-btn">저장</button></span>
            </span>
          </form>

          <div className="q-frow top">
            <span className="lbl">웹 푸시</span>
            <span className="q-field">
              <PushSubscribeButton ws={ws} vapidPublicKey={process.env.VAPID_PUBLIC_KEY ?? null} />
              {pushSubs.map((p) => (
                <form key={p.id} action={updateSubscriptionTypes.bind(null, ws, p.id)} className="q-field" style={{ paddingTop: 8, borderTop: "var(--q-hair) solid var(--q-line)" }}>
                  <span style={row}><span className="q-muted">{String((p.target as { label?: string }).label ?? "브라우저").slice(0, 60)}</span><label className="q-check"><input type="checkbox" name="enabled" defaultChecked={p.enabled} /> 받기</label></span>
                  <Types selected={p.notification_types} />
                  <span className="q-actions"><button className="q-btn outline">저장</button><button className="q-btn danger" formAction={removeSubscription.bind(null, ws, p.id)}>지우기</button></span>
                </form>
              ))}
            </span>
          </div>

          <div className="q-frow top">
            <span className="lbl">웹훅</span>
            <span className="q-field">
              {hookSubs.map((h) => (
                <form key={h.id} action={updateSubscriptionTypes.bind(null, ws, h.id)} className="q-field">
                  <span style={row}><b>{byId.get(h.adapter_id)?.name}</b><label className="q-check"><input type="checkbox" name="enabled" defaultChecked={h.enabled} /> 받기</label></span>
                  <Types selected={h.notification_types} />
                  <span className="q-actions"><button className="q-btn outline">저장</button><button className="q-btn danger" formAction={removeSubscription.bind(null, ws, h.id)}>지우기</button></span>
                </form>
              ))}
              {webhooks.length > 0 ? (
                <form action={addWebhookSubscription.bind(null, ws)} className="q-field">
                  <label className="sr-only" htmlFor="sub-hook">웹훅</label>
                  <select id="sub-hook" className="q-input" name="adapter_id">{webhooks.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>
                  <Types selected={OPERATOR_TYPES.map((t) => t.key)} />
                  <span><button className="q-btn outline">구독 추가</button></span>
                </form>
              ) : <p className="q-muted">붙어 있는 웹훅이 없습니다.</p>}
            </span>
          </div>

          <form action={sendTest.bind(null, ws)} className="q-actions"><button className="q-btn outline">내 구독으로 시험 알림 보내기</button></form>
        </section>
      )}

      {!canRules && !canAdapters && !canSelf && <p className="q-muted">알림 설정 권한이 없습니다.</p>}
    </>
  );
}
