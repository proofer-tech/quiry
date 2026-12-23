import { siteLimitReached } from "./claimable-limits";
import "server-only";
import { assertCanSite, Forbidden } from "./site-scope";
import type { ConsoleCtx } from "./console-auth";
import { db, rpc } from "./db";
import { randomBytes } from "node:crypto";
import { parseFaq } from "./widget-faq";
import * as S from "./site-settings";
import { parseRequired } from "./contact-fields";
import { purgeWidgetConfig } from "./widget";
import { sanitizeTheme } from "./settings/theme-validate";
import { t } from "./i18n";
import { endOverridePatch, isSection, startOverridePatch, SECTION_COLS, THEME_SECTION_KEYS, WS_DEFAULT_COLS, type SiteRow } from "./site-view";

// 사이트(widgets) 설정 저장 op. route.ts 의 콘솔 op 가 이 함수로 넘긴다. 이 파일의 모든 op 는
//   1) 워크스페이스 범위: 모든 update/delete 가 workspace_id = ctx.workspace.id 를 함께 건다
//   2) 사이트 범위: assertCanSite(ctx, 키, 사이트 id) 가 먼저 통과해야 한다
// 를 둘 다 확인한다. 권한 판정이 먼저라 범위 밖 사이트는 존재 여부와 상관없이 403 이고, 다른 워크스페이스의 사이트 id 는 update 가 0행이라 404 다.
export type SiteResult = { status: number; body: unknown };
const ok = (extra: Record<string, unknown> = {}): SiteResult => ({ status: 200, body: { ok: true, ...extra } });
const err = (status: number, error: string, extra: Record<string, unknown> = {}): SiteResult => ({ status, body: { error, ...extra } });
const uuid = (v: unknown) => (typeof v === "string" && /^[0-9a-f-]{36}$/.test(v) ? v : null);

const SITE_KEY = "site.manage", NOTIFY_KEY = "notification.rule.manage";
const SPECS: Record<string, { perm: string; spec: S.Spec; cols?: Record<string, string> }> = {
  // 사이트 > 기본: 파비콘과 이름, 위젯 언어, 운영 시간, 처리방침 주소
  "site-basic": { perm: SITE_KEY, spec: { name: S.displayName, favicon_url: S.httpUrl, widget_locale: S.oneOf("ko", "en", "auto"), business_hours: S.parseHours, privacy_url: S.httpUrl }, cols: { name: "display_name" } },
  // 사이트 > 기본: 응대 표시
  "site-agent": { perm: SITE_KEY, spec: { agent_source: S.oneOf("site", "workspace"), agent_display: S.oneOf("company", "company_name", "name"), agent_avatar: S.oneOf("logo", "member") } },
  // 사이트 > 새 대화: 소개 카드(FAQ 는 widget-faq)
  "site-intro": { perm: SITE_KEY, spec: { intro_title: S.text(S.INTRO_TITLE_MAX), intro_body: S.text(S.INTRO_BODY_MAX) } },
  // 사이트 > 새 대화: 연락처 받기(이름, 이메일, 휴대폰 필수 여부)
  "site-contact": { perm: SITE_KEY, spec: { contact_required: parseRequired } },
  // 사이트 > 알림: 시간 기본값, 고객에게 보내는 방법, 알림 메일
  "site-notify": { perm: NOTIFY_KEY, spec: { notify_operator: S.parseOperatorNotify, notify_contact: S.parseContactNotify, mail_from_name: S.mailFromName, mail_reply_to: S.mailReplyTo } },
  // 사이트 > 기본: quiry 앱 문의함에 표시(끄면 앱 문의함과 서비스 서랍에서만 빠진다)
  "site-app": { perm: SITE_KEY, spec: { show_in_app: S.bool } },
  // 사이트 > 설치: 허용 도메인
  "site-origins": { perm: SITE_KEY, spec: { allowed_origins: S.parseOrigins } },
};

// /c/ 아래 고정 경로와 겹치지 않는 주소. 빈 문자열은 "주소는 그대로", 형식이 틀리면 null
const RESERVED_SLUGS = new Set(["services", "me", "verify", "new", "last", "sw", "api", "manifest", "offline"]);
export const pageSlug = (v: unknown): string | null => {
  const x = typeof v === "string" ? v.trim().toLowerCase() : "";
  if (!x) return "";
  return /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(x) && !RESERVED_SLUGS.has(x) ? x : null;
};

async function patchSite(ctx: ConsoleCtx, id: string, patch: Record<string, unknown>, fields: string[], extra: Record<string, unknown> = {}): Promise<SiteResult> {
  const w = await db().from("widgets").update(patch).eq("id", id).eq("workspace_id", ctx.workspace.id).select("id,key").maybeSingle();
  if (w.error) throw w.error;
  if (!w.data) return err(404, "not_found");
  await purgeWidgetConfig(ctx.workspace.slug, w.data.key);
  await rpc("emit_event", { p_ws: ctx.workspace.id, p_type: "widget.updated", p_agg_type: "widget", p_agg_id: id,
    p_actor: { type: "operator", id: ctx.account.id }, p_payload: { widget_id: id, fields, visibility: "internal", ...extra } });
  return ok();
}

// 사이트 값을 쓰는 op 의 컬럼이 묶인 섹션. 그 섹션이 overrides 에 없으면(워크스페이스를 따르면) 쓰지 않고 409 로 거절한다(콘솔은 그 폼을 잠가 두므로 같은 경험이다).
// 이름, 파비콘, 허용 도메인 같이 섹션에 묶이지 않은 값은 따르는 것과 상관없이 쓴다. site-theme 은 따르는 섹션을 조용히 버리는 동작을 유지한다(디자인 폼이 모든 섹션을 한꺼번에 보내기 때문이다)
const COL_SECTION: Record<string, string> = {};
for (const [sec, cols] of Object.entries(SECTION_COLS)) for (const c of cols) COL_SECTION[c] = sec;
async function followsWorkspace(ctx: ConsoleCtx, id: string, cols: string[]): Promise<SiteResult | null> {
  const secs = [...new Set(cols.map((c) => COL_SECTION[c]).filter(Boolean))];
  if (!secs.length) return null;
  const r = await db().from("widgets").select("overrides").eq("id", id).eq("workspace_id", ctx.workspace.id).maybeSingle();
  if (r.error) throw r.error;
  if (!r.data) return err(404, "not_found");
  const own = (r.data.overrides as string[] | null) ?? [];
  const sec = secs.find((x) => !own.includes(x));
  return sec ? err(409, "section_follows_workspace", { section: sec, message: t(ctx.locale, "settings.site.followsWorkspace") }) : null;
}

// 이 op 가 아니면 null(route 가 다음 case 로 진행)
export async function siteOp(ctx: ConsoleCtx, op: string, b: Record<string, unknown>): Promise<SiteResult | null> {
  const id = uuid(b.site_id) ?? uuid(b.widget_id); // 옛 widget-faq 호출은 widget_id 로 온다

  // 워크스페이스 기본값(새 대화): 따르는 사이트에 바로 반영되고 따로 둔 사이트는 그대로다. 권한은 워크스페이스 설정 화면과 같다
  if (op === "ws-intro" || op === "ws-faq" || op === "ws-contact") {
    if (!ctx.can("workspace.settings")) throw new Forbidden("workspace.settings");
    const built = op === "ws-faq"
      ? (() => { const faq = parseFaq(b.faq); return faq ? { patch: { faq } } : { bad: "faq" }; })()
      : op === "ws-contact" ? S.buildPatch(b, { contact_required: parseRequired })
      : S.buildPatch(b, { intro_title: S.text(S.INTRO_TITLE_MAX), intro_body: S.text(S.INTRO_BODY_MAX) });
    if ("bad" in built) return err(400, "bad_request");
    const r = await db().from("workspaces").update(built.patch).eq("id", ctx.workspace.id).select("id").maybeSingle();
    if (r.error) throw r.error;
    if (!r.data) return err(404, "not_found");
    await purgeWidgetConfig(ctx.workspace.slug);
    await rpc("emit_event", { p_ws: ctx.workspace.id, p_type: "workspace.settings_updated", p_agg_type: "workspace", p_agg_id: ctx.workspace.id,
      p_actor: { type: "operator", id: ctx.account.id }, p_payload: { keys: Object.keys(built.patch), visibility: "internal" } });
    return ok(op === "ws-faq" ? { faq: built.patch.faq } : {});
  }

  if (op === "site-add") {
    await assertCanSite(ctx, SITE_KEY, null); // 특정 사이트가 없으니 모든 사이트 범위 그룹만
    const key = S.siteKey(b.key), name = S.displayName(b.name), origins = S.parseOrigins(b.allowed_origins ?? "");
    if (!key || !name || !origins) return err(400, "bad_request");
    if (await siteLimitReached(ctx.workspace)) return err(403, "claimable_limit"); // 연결 전 임시 워크스페이스는 사이트 1개
    const r = await db().from("widgets").insert({ workspace_id: ctx.workspace.id, key, name, display_name: name, allowed_origins: origins }).select("id").single();
    if (r.error) return err(r.error.code === "23505" ? 409 : 500, r.error.code === "23505" ? "duplicate_key" : "server_error");
    if (pageSlug(key)) await rpc("set_page_slug", { p_ws: ctx.workspace.id, p_widget: r.data.id, p_slug: key }).catch(() => null); // 겹치면 비워 두고 설치 탭에서 정한다
    await rpc("emit_event", { p_ws: ctx.workspace.id, p_type: "widget.created", p_agg_type: "widget", p_agg_id: r.data.id,
      p_actor: { type: "operator", id: ctx.account.id }, p_payload: { widget_id: r.data.id, key, name, visibility: "internal" } });
    return ok({ id: r.data.id, key });
  }

  const spec = SPECS[op];
  if (!spec && !["widget-faq", "site-page", "site-delete", "site-identity-rotate", "site-theme", "site-override"].includes(op)) return null;
  if (!id) return err(400, "bad_request");
  // 색과 런처 섹션은 디자인 권한, 나머지 섹션은 사이트 관리 권한
  const sec = op === "site-override" ? b.section : null;
  if (op === "site-override" && (!isSection(sec) || typeof b.own !== "boolean")) return err(400, "bad_request");
  const perm = op === "site-theme" || sec === "color" || sec === "launcher" ? "site.design" : spec?.perm ?? SITE_KEY;
  await assertCanSite(ctx, perm, id);

  if (op === "site-override" && isSection(sec)) {
    // 같게 -> 따로: 워크스페이스 값을 사이트 값으로 복사하고 overrides 에 넣는다(전에 따로 둔 적이 있으면 그때 값을 다시 쓴다).
    // 따로 -> 같게: overrides 에서만 뺀다. 사이트 값은 지우지 않는다
    // ponytail: 읽고 쓰는 사이에 다른 저장이 끼면 overrides 가 되돌아간다. 거의 일어나지 않아 잠그지 않는다(사이트 값은 남는다)
    const w = await db().from("widgets").select("id,overrides,overrides_seen,theme_override,agent_source,agent_display,agent_avatar,widget_locale,business_hours,privacy_url,intro_title,intro_body,contact_required,faq,notify_operator,notify_contact,mail_from_name,mail_reply_to")
      .eq("id", id).eq("workspace_id", ctx.workspace.id).maybeSingle();
    if (w.error) throw w.error;
    if (!w.data) return err(404, "not_found");
    const site = w.data as unknown as SiteRow;
    if (!b.own) return patchSite(ctx, id, endOverridePatch(site, sec), ["overrides"]);
    const wsr = await db().from("workspaces").select(WS_DEFAULT_COLS).eq("id", ctx.workspace.id).single();
    if (wsr.error) throw wsr.error;
    const start = startOverridePatch(wsr.data as never, site, sec);
    return start ? patchSite(ctx, id, start.patch, Object.keys(start.patch), { section: sec, own: true, source: start.source }) : ok();
  }

  if (op === "site-theme") {
    // 사이트 > 디자인: 색, 모서리, 서체, 런처만 사이트에 저장한다. 이름과 로고(파비콘)는 기본 탭 값을 쓰므로 버린다
    const { theme, errors } = sanitizeTheme(b.theme, ctx.locale);
    if (errors.length) return err(400, "bad_request", { errors });
    const { name: _n, greeting: _g, logo: _l, ...sent } = theme;
    // 같게인 섹션의 사이트 값은 그대로 둔다(다시 따로로 오면 보이는 값). 따로인 섹션만 보낸 값으로 바꾼다
    const cur = await db().from("widgets").select("overrides,theme_override").eq("id", id).eq("workspace_id", ctx.workspace.id).maybeSingle();
    if (cur.error) throw cur.error;
    if (!cur.data) return err(404, "not_found");
    const own = new Set((cur.data.overrides as string[] | null) ?? []);
    const override: Record<string, unknown> = { ...((cur.data.theme_override as Record<string, unknown> | null) ?? {}) };
    for (const [sec, keys] of Object.entries(THEME_SECTION_KEYS)) {
      if (!own.has(sec)) continue;
      for (const k of keys) { const v = (sent as Record<string, unknown>)[k]; if (v === undefined) delete override[k]; else override[k] = v; }
    }
    return patchSite(ctx, id, { theme_override: override }, ["theme_override"]);
  }
  if (op === "widget-faq") {
    const faq = parseFaq(b.faq);
    if (!faq) return err(400, "bad_request");
    const no = await followsWorkspace(ctx, id, ["faq"]);
    if (no) return no;
    const r = await patchSite(ctx, id, { faq }, ["faq"]);
    return r.status === 200 ? ok({ faq }) : r;
  }
  if (op === "site-page") {
    // 문의 페이지: 주소(전체에서 유일, 예전 주소는 별칭으로 남음)와 quiry 앱 문의함 표시
    const slug = pageSlug(b.page_slug), listed = b.app_listed;
    if (slug === null || typeof listed !== "boolean") return err(400, "bad_request");
    if (slug) {
      const r = await rpc<string>("set_page_slug", { p_ws: ctx.workspace.id, p_widget: id, p_slug: slug });
      if (r === "taken") return err(409, "slug_taken");
      if (r !== "ok") return err(404, "not_found");
    }
    return patchSite(ctx, id, { app_listed: listed }, slug ? ["page_slug", "app_listed"] : ["app_listed"]);
  }
  if (op === "site-identity-rotate") return patchSite(ctx, id, { identity_secret: randomBytes(32).toString("hex") }, ["identity_secret"]);
  if (op === "site-delete") {
    // 마지막 사이트와 문의가 쌓인 사이트는 지우지 않는다(되돌릴 수 없고 문의 기록이 사라진다)
    const sites = await db().from("widgets").select("id").eq("workspace_id", ctx.workspace.id);
    if (sites.error) throw sites.error;
    if (!(sites.data ?? []).some((s) => s.id === id)) return err(404, "not_found");
    if ((sites.data ?? []).length < 2) return err(409, "last_site");
    const c = await db().from("conversations").select("id", { count: "exact", head: true }).eq("workspace_id", ctx.workspace.id).eq("widget_id", id);
    if (c.error) throw c.error;
    if ((c.count ?? 0) > 0) return err(409, "has_conversations");
    const d = await db().from("widgets").delete().eq("id", id).eq("workspace_id", ctx.workspace.id).select("id").maybeSingle();
    if (d.error) throw d.error;
    if (!d.data) return err(404, "not_found");
    await rpc("emit_event", { p_ws: ctx.workspace.id, p_type: "widget.deleted", p_agg_type: "widget", p_agg_id: id,
      p_actor: { type: "operator", id: ctx.account.id }, p_payload: { widget_id: id, visibility: "internal" } });
    return ok();
  }

  const built = S.buildPatch(b, spec.spec, spec.cols);
  if ("bad" in built) return err(400, "bad_request", { field: built.bad });
  if (!Object.keys(built.patch).length) return err(400, "bad_request");
  const no = await followsWorkspace(ctx, id, Object.keys(built.patch));
  if (no) return no;
  return patchSite(ctx, id, built.patch, Object.keys(built.patch));
}
