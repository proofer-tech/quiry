// 고객 계정의 순수 규칙(DB 없음). 서버 모듈 customer.ts 와 시험 scripts/test-customer.ts 가 같이 쓴다.
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

export const CODE_TTL_MS = 10 * 60 * 1000;
export const CODE_MAX_ATTEMPTS = 5;
export const CODES_PER_HOUR = 5;
export const SESSION_DAYS = 30;
export const COOKIE = "q_cs";
// 쿠키는 /c/ 화면과 API 두 경로에만 실린다(콘솔 같은 다른 경로에는 가지 않는다)
export const COOKIE_PATHS = ["/c", "/api/c"] as const;

export const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");
export const newToken = () => randomBytes(32).toString("base64url");
export const hashToken = (tok: string) => createHash("sha256").update(tok).digest("hex");
// 6자리 코드는 salt 없는 해시면 유출 시 바로 역산되므로 서버 비밀값이 필요하다
export function hashCode(code: string, secret: string) {
  if (!secret) throw new Error("link_secret_missing");
  return createHmac("sha256", secret).update(`customer:${code}`).digest("hex");
}

export type CodeRow = { code_hash: string; attempts: number; expires_at: string; consumed_at: string | null };
// 코드 판정: 없음, 만료, 사용됨은 code_expired, 5회 초과는 too_many_attempts, 틀리면 code_mismatch, 맞으면 ok
export function judgeCode(row: CodeRow | null, input: string, secret: string, now = Date.now()): "ok" | "code_expired" | "too_many_attempts" | "code_mismatch" {
  if (!row || row.consumed_at || Date.parse(row.expires_at) <= now) return "code_expired";
  if (row.attempts >= CODE_MAX_ATTEMPTS) return "too_many_attempts";
  const a = Buffer.from(row.code_hash), b = Buffer.from(hashCode(input.trim(), secret));
  return a.length === b.length && timingSafeEqual(a, b) ? "ok" : "code_mismatch";
}

export function sessionCookies(token: string, secure: boolean, days = SESSION_DAYS): string[] {
  const age = days * 86400;
  return COOKIE_PATHS.map((p) => `${COOKIE}=${token}; Path=${p}; Max-Age=${age}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`);
}
export const clearCookies = (secure: boolean) => sessionCookies("", secure, 0);

export function readCookie(header: string | null, name = COOKIE): string | null {
  for (const part of (header ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim() || null;
  }
  return null;
}

// 합칠 연락처 고르기: 이 기기 방문자의 연락처 중 연락처 이메일이 로그인 이메일과 같은 것만
export function pickMergeable(deviceContactIds: string[], identities: { contact_id: string; kind: string; value: string }[], email: string): string[] {
  const mine = new Set(deviceContactIds);
  const want = email.trim().toLowerCase();
  return [...new Set(identities.filter((i) => i.kind === "email" && i.value.toLowerCase() === want && mine.has(i.contact_id)).map((i) => i.contact_id))];
}

// ---- 문의함(/c/) 순수 규칙 ----
export type CustomerSessionLike = { id: string; accountId: string };
export type InboxConv = { id: string; workspace_id: string; widget_id: string; status: string; last_message_at: string; last_message_preview: string | null; last_message_sender: string | null; contact_unread_count: number };
export type InboxSite = { id: string; workspace_id: string; key: string; page_slug: string | null; name: string; display_name: string | null; favicon_url: string | null; show_in_app: boolean; business_hours: Hours | null };
export type Hours = { tz: string; days: number[]; start: string; end: string };

// 표시를 끈 사이트와 주소(page_slug)가 없는 사이트의 문의는 빼고(링크가 깨지지 않게)(사이트 정보가 없는 문의도 뺀다) 최근순으로 모은다. site 로 거르고, view=unread 면 새 답변만 준다
export function buildInbox(convs: InboxConv[], sites: InboxSite[], o: { site?: string | null; view?: string | null } = {}) {
  const shown = new Map(sites.filter((s) => s.show_in_app && s.page_slug).map((s) => [s.id, s]));
  return convs
    .filter((c) => shown.has(c.widget_id) && (!o.site || c.widget_id === o.site) && (o.view !== "unread" || c.contact_unread_count > 0))
    .sort((a, b) => Date.parse(b.last_message_at) - Date.parse(a.last_message_at))
    .map((c) => { const w = shown.get(c.widget_id)!; return { ...c, site_name: w.display_name || w.name, site_slug: w.page_slug!, favicon_url: w.favicon_url }; });
}

// 운영 중 여부: 사이트 운영 시간(요일, 시작과 끝, 시간대) 안이면 true
export function isOpenNow(h: Hours | null, now = Date.now()): boolean {
  if (!h) return false;
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: h.tz, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now).map((x) => [x.type, x.value]));
    const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday);
    const hm = `${p.hour}:${p.minute}`;
    return h.days.includes(day) && hm >= h.start && hm < h.end;
  } catch { return false; }
}

// 서비스 서랍: 사이트별로 진행 중(open, snoozed)과 종료(closed) 묶음, 새 답변 수, 운영 중 여부. 표시를 끈 사이트는 없다
export function buildDrawer(convs: InboxConv[], sites: InboxSite[], now = Date.now()) {
  const list = buildInbox(convs, sites);
  return sites.filter((s) => s.show_in_app && s.page_slug && list.some((c) => c.widget_id === s.id)).map((s) => {
    const mine = list.filter((c) => c.widget_id === s.id);
    return {
      site_id: s.id, workspace_id: s.workspace_id, slug: s.page_slug!, name: s.display_name || s.name, favicon_url: s.favicon_url,
      open_now: isOpenNow(s.business_hours, now),
      unread: mine.reduce((n, c) => n + (c.contact_unread_count > 0 ? c.contact_unread_count : 0), 0),
      active: mine.filter((c) => c.status !== "closed").length, closed: mine.filter((c) => c.status === "closed").length,
    };
  });
}

// "어디에 문의할까요?" 시트의 최근/예전 기준: 그 서비스에 마지막으로 문의한 시각이 이 일수 이내면 최근
export const RECENT_INQUIRY_DAYS = 30;
// 문의한 적 있는 서비스를 마지막 문의 시각(대화 생성과 고객 메시지 중 늦은 쪽) 최근순으로. lastByConv 는 대화별 마지막 고객 메시지 시각
export function buildNewSheet(convs: InboxConv[], sites: InboxSite[], createdByConv: Map<string, string>, lastByConv: Map<string, string>, now = Date.now()) {
  const shown = new Map(sites.filter((s) => s.show_in_app && s.page_slug).map((s) => [s.id, s]));
  const last = new Map<string, number>();
  for (const c of convs) {
    if (!shown.has(c.widget_id)) continue;
    const at = Math.max(Date.parse(createdByConv.get(c.id) ?? "") || 0, Date.parse(lastByConv.get(c.id) ?? "") || 0);
    if (at > (last.get(c.widget_id) ?? 0)) last.set(c.widget_id, at);
  }
  return [...last].sort((a, b) => b[1] - a[1]).map(([id, at]) => {
    const w = shown.get(id)!;
    return { site_id: id, slug: w.page_slug!, name: w.display_name || w.name, favicon_url: w.favicon_url, open_now: isOpenNow(w.business_hours, now), recent: now - at <= RECENT_INQUIRY_DAYS * 86400_000 };
  });
}

// 답장 푸시 내용. 누르면 그 문의 화면(/c/:사이트/:문의)이 열린다. tag 가 문의 id 라 같은 문의 알림은 한 줄로 갱신된다
export function replyPush(site: { page_slug: string; name: string; display_name: string | null }, convId: string, body: string) {
  return { title: site.display_name || site.name, body: body.slice(0, 300), url: `/c/${site.page_slug}/${convId}`, tag: convId };
}

// ---- 위젯 방문자 -> /c/ 일회용 이어받기 코드 ----
export const HANDOFF_TTL_MS = 10 * 60 * 1000;
// 헷갈리는 글자(0 O 1 I L)를 뺀 32자
const HANDOFF_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const newHandoffCode = () => Array.from({ length: 8 }, () => HANDOFF_ALPHABET[randomInt(0, HANDOFF_ALPHABET.length)]).join("");
export function hashHandoff(code: string, secret: string) {
  if (!secret) throw new Error("link_secret_missing");
  return createHmac("sha256", secret).update(`handoff:${code.trim().toUpperCase()}`).digest("hex");
}
export type HandoffRow = { workspace_id: string; contact_id: string; expires_at: string };
// 저장소가 해시로 한 번만 꺼내 준다(꺼내는 순간 폐기). 없음, 재사용, 만료, 다른 워크스페이스는 모두 handoff_invalid
export type HandoffStore = { take(hash: string): Promise<HandoffRow | null> };
export async function exchangeHandoff(store: HandoffStore, code: string, secret: string, ws: string | null, now = Date.now()): Promise<HandoffRow> {
  if (!/^[2-9A-Za-z]{8}$/.test(code.trim())) throw new Error("handoff_invalid");
  const row = await store.take(hashHandoff(code, secret));
  if (!row || Date.parse(row.expires_at) <= now || (ws && ws !== row.workspace_id)) throw new Error("handoff_invalid");
  return row;
}
