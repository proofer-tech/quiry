import { consentEvidence } from "@/lib/consent-evidence";
import "server-only";
import { createHash } from "node:crypto";
import { db, must, rpc } from "./db";
import { originAllowed } from "./favicon";
import { attributeClicks } from "./link-attrib";
import { normIdentity } from "./identity";
import { verifyIdentityHash } from "./widget";
import { classify, kstToday, TEXT_COLS, type PubText } from "./term-public";

// 코어 수집 API: POST /api/widget/collect (sendBeacon, JSON, 항상 204). 코어(core.js)가 chat iframe 없이 서버로 직접 보낸다.
// 본문 { ws, w?, v, t, ... }
//   ws: 워크스페이스 slug(data-workspace). w: 사이트 key(data-widget, 없으면 이 워크스페이스의 첫 사이트)
//   v: 코어가 localStorage 에 만든 익명 키(16~64자 영숫자 _ -). 서버는 해시만 저장한다
//   t: "identify" | "attrib" | "visit"
//     identify: user { id, email?, name?, hash }. hash = hex(HMAC-SHA256(identity_secret, id)), 위젯 boot 와 같은 서명이 있어야 한다
//     attrib:   qlk "처음,마지막" | [처음, 마지막] | { f, l }  (link-attrib 의 parseQlk 와 같다)
//     consent:  item(항목 키: template_key, 별칭 marketing, 또는 id), on(true 동의, false 철회), s("api"|"embed", 기본 api), user { id, hash }?. cmd_consent 로만 기록한다
//               user 가 서명되면 그 회원 고객에 s 로, 없으면 source "visitor"(익명 방문자 동의)로 기록한다. 둘 다 meta.signed 를 남기고, 틀린 서명은 기록하지 않는다
//     batch:    (본문 없음) vq, qlk 만 싣는다. vq: [[url, referrer, ms], ...] 최대 50, qlk: "처음,마지막". identify 와 consent 에도 같은 필드가 실려 올 수 있다
//     visit:    url(http/https), referrer?, at?(ms, 지금에서 ±1일만, 아니면 서버 시각)
// Origin(없으면 Referer)이 사이트의 허용 도메인과 맞을 때만 쓴다. 같은 키는 1분에 30건까지(서버 인스턴스별).
// 방문 기록은 contact_visits 에 저장만 한다(고객 상세 보드에 자리가 없다).
type Body = Record<string, unknown>;
export type CollectCtx = { wsId: string; secret: string; allowed: string[] };
export type CollectDeps = {
  visitor(key: string): Promise<{ deviceId: string; contactId: string } | null>;
  identify(deviceId: string, user: { id: string; email: string | null; name: string | null }): Promise<string>;
  attribute(contactId: string, qlk: unknown): Promise<unknown>;
  visit(contactId: string, row: { url: string; referrer: string | null; at: string }): Promise<void>;
  consent(contactId: string, item: string, on: boolean, source: "api" | "embed" | "visitor", meta: { signed: boolean }): Promise<boolean>;
};

const KEY = /^[A-Za-z0-9_-]{16,64}$/;
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : null);

// ponytail: 인스턴스 메모리 속도 제한이라 인스턴스 수만큼 느슨하다. 남용이 보이면 DB 카운터로
const hits = new Map<string, number[]>();
export function allow(k: string, now = Date.now()) {
  const l = (hits.get(k) ?? []).filter((x) => now - x < 60_000);
  if (l.length >= 30) { hits.set(k, l); return false; }
  l.push(now); hits.set(k, l);
  if (hits.size > 5000) for (const [kk, v] of hits) if (!v.some((x) => now - x < 60_000)) hits.delete(kk);
  return true;
}

const httpUrl = (s: string | null) => { try { return s && /^https?:$/.test(new URL(s).protocol) ? s : null; } catch { return null; } };

export async function runCollect(d: CollectDeps, c: CollectCtx, origin: string | null, j: Body, now = Date.now()): Promise<boolean> {
  if (!origin || !originAllowed(origin, c.allowed)) return false;
  const kv = j.v ?? j.a; // 코어는 a 로 보낸다
  const key = typeof kv === "string" && KEY.test(kv) ? kv : null;
  if (!key || !allow(`${c.wsId}:${key}`, now)) return false;
  const t = j.t;
  if (t !== "identify" && t !== "attrib" && t !== "visit" && t !== "consent" && t !== "batch") return false;
  if (t === "visit" && !httpUrl(str(j.url, 500))) return false;
  const vis = await d.visitor(key);
  if (!vis) return false;
  let contactId = vis.contactId;
  // 코어가 담아 둔 방문(vq: [url, referrer, ms] 최대 50)과 링크 유입(qlk)은 행동 요청(batch, identify, consent)에 실려 온다. 먼저 이 방문자 고객에 붙인다
  if (Array.isArray(j.vq)) {
    for (const r of j.vq.slice(-50)) {
      const url = Array.isArray(r) ? httpUrl(str(r[0], 500)) : null;
      if (!url) continue;
      const at = Number((r as unknown[])[2]);
      await d.visit(contactId, { url, referrer: httpUrl(str((r as unknown[])[1], 500)), at: new Date(Number.isFinite(at) && Math.abs(at - now) <= 86_400_000 ? at : now).toISOString() });
    }
  }
  if (j.qlk && t !== "attrib") await d.attribute(contactId, j.qlk);
  if (t === "batch") return true;
  if (t === "identify") {
    const u = j.user as { id?: unknown; email?: unknown; name?: unknown; hash?: unknown } | undefined;
    if (!u || typeof u.id !== "string" || !u.id || typeof u.hash !== "string" || !verifyIdentityHash(c.secret, u.id, u.hash)) return false;
    const email = typeof u.email === "string" ? normIdentity("email", u.email)?.value ?? null : null;
    contactId = await d.identify(vis.deviceId, { id: u.id.slice(0, 200), email, name: str(u.name, 100) });
  } else if (t === "consent") {
    const item = str(j.item, 80);
    if (!item || typeof j.on !== "boolean") return false;
    // 서명된 회원(user.id + hash)이면 그 회원 고객에 정식 source 로, 서명이 없으면 익명 방문자 동의("visitor")로 구분해 기록한다. 틀린 서명은 기록하지 않는다
    const u = j.user as { id?: unknown; hash?: unknown } | undefined;
    if (u === undefined || u === null) return d.consent(contactId, item, j.on, "visitor", { signed: false });
    if (typeof u.id !== "string" || !u.id || typeof u.hash !== "string" || !verifyIdentityHash(c.secret, u.id, u.hash)) return false;
    contactId = await d.identify(vis.deviceId, { id: u.id.slice(0, 200), email: null, name: null });
    return d.consent(contactId, item, j.on, j.s === "embed" ? "embed" : "api", { signed: true });
  } else if (t === "attrib") {
    await d.attribute(contactId, j.qlk);
  } else {
    const at = Number(j.at);
    const ms = Number.isFinite(at) && Math.abs(at - now) <= 86_400_000 ? at : now;
    await d.visit(contactId, { url: httpUrl(str(j.url, 500))!, referrer: httpUrl(str(j.referrer, 500)), at: new Date(ms).toISOString() });
  }
  return true;
}

// 위젯이 첫 메시지 때 로그인하면 코어 키(a)를 위젯 로그인 사용자에 묶는다. 이 키가 처음이면 이 뒤의 코어 수집(방문, 유입, 동의)이 위젯 고객으로 모인다.
// 이미 다른 사용자에 묶여 있으면(예전 코어, identify 로 먼저 만들어진 경우) 그대로 둔다
// ponytail: 그 경우 위젯 고객과 코어 방문자 고객은 둘로 남는다. 콘솔 병합(cmd_merge_contacts)은 운영자 계정이 필요해 여기서 부르지 않는다
export async function bindCoreKey(wsId: string, key: unknown, authUserId: string): Promise<void> {
  if (typeof key !== "string" || !KEY.test(key)) return;
  must(await db().from("collect_visitors").upsert({ workspace_id: wsId, key_hash: createHash("sha256").update(key).digest("hex"), auth_user_id: authUserId }, { onConflict: "workspace_id,key_hash", ignoreDuplicates: true }));
}

// 운영 연결: 익명 키 해시 -> 방문자 사용자 -> ensure_device(기존 위젯 경로와 같은 고객)
export function dbDeps(wsId: string, ua: string, siteId?: string): CollectDeps {
  const hash = (k: string) => createHash("sha256").update(k).digest("hex");
  return {
    async visitor(key) {
      const kh = hash(key);
      const find = async () => (must(await db().from("collect_visitors").select("auth_user_id").eq("workspace_id", wsId).eq("key_hash", kh).maybeSingle()) as { auth_user_id: string } | null)?.auth_user_id;
      let uid = await find();
      if (!uid) {
        // 새 방문자는 워크스페이스당 1분에 60명까지(키를 바꿔 가며 사용자를 만드는 남용을 막는다)
        const since = new Date(Date.now() - 60_000).toISOString();
        const recent = await db().from("collect_visitors").select("key_hash", { count: "exact", head: true }).eq("workspace_id", wsId).gte("created_at", since);
        if ((recent.count ?? 0) >= 60) return null;
        // ponytail: 이메일 없는 사용자를 admin API 로 만든다. 같은 키가 동시에 오면 사용자가 하나 더 남을 수 있다(무해, 쓰이지 않는다)
        const u = await db().auth.admin.createUser({ email: `collect-${crypto.randomUUID()}@collect.invalid`, email_confirm: true });
        if (u.error || !u.data.user) throw new Error("collect_user");
        must(await db().from("collect_visitors").upsert({ workspace_id: wsId, key_hash: kh, auth_user_id: u.data.user.id }, { onConflict: "workspace_id,key_hash", ignoreDuplicates: true }));
        uid = await find();
        if (!uid) return null;
      }
      const r = await rpc<{ device_id: string; contact_id: string }>("ensure_device", { p_ws: wsId, p_auth_user: uid, p_user_agent: ua });
      // 자동 정리로 지운 임시 고객의 기기가 다시 오면 되살린다. 정리 조건의 24시간을 다시 채우도록 created_at 도 지금으로 옮긴다(기록이 없는 임시 고객뿐이라 잃는 것이 없다)
      must(await db().from("contacts").update({ deleted_at: null, created_at: new Date().toISOString() }).eq("id", r.contact_id).eq("draft", true).not("deleted_at", "is", null));
      return { deviceId: r.device_id, contactId: r.contact_id };
    },
    async identify(deviceId, u) {
      const r = await rpc<{ contact_id: string }>("cmd_contact_identify_external", { p_device: deviceId, p_external_id: u.id, p_email: u.email, p_name: u.name });
      return r.contact_id;
    },
    attribute: (contactId, qlk) => attributeClicks(wsId, contactId, qlk, "identify", { source: "collect" }),
    async consent(contactId, item, on, source, meta) {
      const it = await consentItemByKey(wsId, item, siteId);
      if (!it) return false;
      const txt = await shownText(it.id);
      await rpc("cmd_consent", { p_ws: wsId, p_actor: null, p_action: on ? "grant" : "withdraw", p_args: { contact_id: contactId, item_id: it.id, text_id: txt?.id ?? null, source, meta: { ...meta, ...(await consentEvidence()) } } });
      return true;
    },
    async visit(contactId, row) { must(await db().from("contact_visits").insert({ workspace_id: wsId, contact_id: contactId, ...row })); },
  };
}

// 동의를 기록하고 화면에 보여 줄 문구 버전 하나(기록과 화면이 같은 규칙): 기준일(기본 오늘의 한국 날짜)에 시행 중인 버전, 없으면 가장 빠른 시행 예정 버전.
// 공개 약관 페이지의 classify().shown 과 같다. 배포한 문구가 없으면 null
export async function shownText(itemId: string, today: string = kstToday(new Date())): Promise<PubText | null> {
  const texts = must(await db().from("consent_texts").select(TEXT_COLS).eq("item_id", itemId).not("published_at", "is", null)) as PubText[];
  return classify(texts, today).shown;
}

// 동의 항목 찾기: id, template_key, 별칭 marketing(= marketing_email). 이 워크스페이스 안에서만, siteId(widgets.id)를 주면 그 사이트 항목만
// template_key 는 사이트마다 같은 값이 있으므로 사이트 경로(폼, 위젯)는 siteId 를 꼭 준다
export async function consentItemByKey(wsId: string, key: string, siteId?: string): Promise<{ id: string; name: string; template_key: string | null } | null> {
  const k = key === "marketing" ? "marketing_email" : key;
  const col = /^[0-9a-f-]{36}$/i.test(k) ? "id" : "template_key";
  let q = db().from("consent_items").select("id,name,template_key").eq("workspace_id", wsId).eq(col, k);
  if (siteId) q = q.eq("widget_id", siteId);
  return must(await q.maybeSingle()) as { id: string; name: string; template_key: string | null } | null;
}
