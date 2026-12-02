import "server-only";
import { z } from "zod";
import { db, must } from "../db";
import { accountSiteIds, Forbidden } from "../site-scope";
import { siteOp } from "../site-ops";
import { NOTIFY_SHAPE } from "./workspace-settings";
import { effectiveSite, SECTION_COLS, THEME_SECTION_KEYS } from "../site-view";
import { contactFields } from "../contact-fields";
import { auditMcp, canSiteMcp, denied, json, mcpCtx, notFound, requireKey, T, tokOf, type Srv, type Tok } from "./guard";

// 사이트 관리 도구. 검증, 사이트 범위 판정, 캐시 비우기, widget.* 이벤트는 콘솔과 같은 siteOp(site-ops.ts)를 그대로 부른다.
// 도구에서는 키를 먼저 확인해 토큰이 쥐지 않은 키는 DB 를 부르기 전에 거부한다.
const fail = (text: string) => ({ isError: true, content: [{ type: "text" as const, text }] });

async function run(t: Tok, key: string, op: string, body: Record<string, unknown>) {
  const no = requireKey(t, key);
  if (no) return no;
  let r;
  try { r = await siteOp(await mcpCtx(t), op, body); } catch (e) { if (e instanceof Forbidden) return denied(e.key); throw e; }
  if (!r) return fail("unsupported");
  if (r.status === 404) return notFound();
  return r.status === 200 ? { r, res: json(r.body) } : fail(JSON.stringify(r.body));
}
// 값이 있는 인자만 본문에 싣는다(null 은 "비움"이라 그대로 싣는다)
const only = (a: Record<string, unknown>) => Object.fromEntries(Object.entries(a).filter(([, v]) => v !== undefined));
// 연락처 받기: 칸마다 필수 여부(저장 값). 알림을 켠 채널의 칸은 조회 결과의 contact_fields 에서 실제 필수로 올라간다
const CONTACT_REQ = z.object({ name: z.boolean().optional(), email: z.boolean().optional(), phone: z.boolean().optional() });
const SITE = { site_id: z.string().uuid() };

export function registerSites(server: Srv) {
  server.registerTool("list_sites", {
    title: T("mcp.listSites.title"), description: T("mcp.listSites.description"), inputSchema: z.object({}),
  }, async (_a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "site.settings.read");
    if (no) return no;
    const ids = await accountSiteIds(await mcpCtx(t), ["site.settings.read"]);
    if (!ids.length) return json([]);
    const rows = must(await db().from("widgets").select("*").eq("workspace_id", t.workspaceId).in("id", ids).order("created_at")) as Record<string, unknown>[];
    const ws = must(await db().from("workspaces").select("contact_required,notify_contact,defaults_seeded_at").eq("id", t.workspaceId).single());
    // 실제 필수(알림 켜짐 반영): 합친 사이트 값으로 계산한다
    return json(rows.map(({ identity_secret: _s, ...w }) => {
      const e = effectiveSite(ws as never, w as never) as unknown as { contact_required: unknown; notify_contact: { channels?: string[] } | null };
      return { ...w, contact_fields: contactFields(e.contact_required, e.notify_contact?.channels) };
    })); // 로그인 연결 비밀 키는 재발급 응답에서만 보인다
  });

  // [도구, 콘솔 op, 권한 키, 인자 스키마]. 인자 이름은 콘솔 요청 본문 필드와 같다
  const simple: [string, string, string, z.ZodRawShape][] = [
    ["update_site_info", "site-basic", "site.manage", { ...SITE, name: z.string().nullable().optional(), favicon_url: z.string().nullable().optional(), widget_locale: z.enum(["ko", "en", "auto"]).optional(), business_hours: z.object({ tz: z.string(), days: z.array(z.number().int()), start: z.string(), end: z.string() }).optional(), privacy_url: z.string().nullable().optional() }],
    ["set_site_agent_display", "site-agent", "site.manage", { ...SITE, agent_source: z.enum(["site", "workspace"]).optional(), agent_display: z.enum(["company", "company_name", "name"]).optional(), agent_avatar: z.enum(["logo", "member"]).optional() }],
    ["set_site_intro", "site-intro", "site.manage", { ...SITE, intro_title: z.string().nullable().optional(), intro_body: z.string().nullable().optional() }],
    ["set_site_contact_fields", "site-contact", "site.manage", { ...SITE, contact_required: CONTACT_REQ }],
    ["set_site_faq", "widget-faq", "site.manage", { ...SITE, faq: z.array(z.object({ q: z.string(), a: z.string() })) }],
    ["set_site_app_visibility", "site-app", "site.manage", { ...SITE, show_in_app: z.boolean() }],
    ["set_site_origins", "site-origins", "site.manage", { ...SITE, allowed_origins: z.array(z.string()) }],
    ["set_site_page", "site-page", "site.manage", { ...SITE, page_slug: z.string().optional(), app_listed: z.boolean() }],
    ["set_site_theme", "site-theme", "site.design", { ...SITE, theme: z.record(z.string(), z.unknown()) }],
    ["set_site_notify", "site-notify", "notification.rule.manage", { ...SITE, ...NOTIFY_SHAPE }],
    // 워크스페이스 새 대화 기본값: 따르는 사이트에 바로 반영된다(콘솔 설정 > 새 대화와 같은 op, 권한 workspace.settings)
    ["set_workspace_intro", "ws-intro", "workspace.settings", { intro_title: z.string().nullable().optional(), intro_body: z.string().nullable().optional() }],
    ["set_workspace_contact_fields", "ws-contact", "workspace.settings", { contact_required: CONTACT_REQ }],
    ["set_workspace_faq", "ws-faq", "workspace.settings", { faq: z.array(z.object({ q: z.string(), a: z.string() })) }],
  ];
  for (const [name, op, key, shape] of simple) {
    server.registerTool(name, {
      title: T(`mcp.${name}.title`), description: T(`mcp.${name}.description`), inputSchema: z.object(shape),
    }, async (a, ctx) => {
      const out = await run(tokOf(ctx), key, op, only(a as Record<string, unknown>));
      return "res" in out ? out.res : out;
    });
  }

  // 사이트가 워크스페이스 기본을 따를지 따로 둘지(콘솔 사이트 화면의 setOwn 과 같은 섹션 단위). 색과 런처는 디자인 권한, 나머지(알림 섹션 포함)는 siteOp 와 같게 사이트 관리 권한
  const SECTIONS = [...Object.keys(SECTION_COLS), ...Object.keys(THEME_SECTION_KEYS)] as [string, ...string[]];
  server.registerTool("set_site_override", {
    title: T("mcp.set_site_override.title"), description: T("mcp.set_site_override.description"),
    inputSchema: z.object({ ...SITE, section: z.enum(SECTIONS), own: z.boolean() }),
  }, async (a, ctx) => {
    const key = a.section === "color" || a.section === "launcher" ? "site.design" : "site.manage";
    const out = await run(tokOf(ctx), key, "site-override", a);
    return "res" in out ? out.res : out;
  });

  server.registerTool("add_site", {
    title: T("mcp.addSite.title"), description: T("mcp.addSite.description"),
    inputSchema: z.object({ key: z.string(), name: z.string(), allowed_origins: z.array(z.string()).default([]) }),
  }, async (a, ctx) => {
    const out = await run(tokOf(ctx), "site.manage", "site-add", a);
    return "res" in out ? out.res : out;
  });

  server.registerTool("delete_site", {
    title: T("mcp.deleteSite.title"), description: T("mcp.deleteSite.description"),
    inputSchema: z.object({ ...SITE, confirm_slug: z.string() }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "site.manage");
    if (no) return no;
    // 범위 확인이 먼저다: 범위 밖 사이트의 key 는 드러내지 않는다
    if (!(await canSiteMcp(t, "site.manage", a.site_id))) return denied("site.manage");
    const w = must(await db().from("widgets").select("key").eq("id", a.site_id).eq("workspace_id", t.workspaceId).maybeSingle()) as { key: string } | null;
    if (!w) return notFound();
    if (a.confirm_slug !== w.key) return fail(T("mcp.deleteSite.confirmMismatch"));
    const out = await run(t, "site.manage", "site-delete", { site_id: a.site_id });
    return "res" in out ? out.res : out;
  });

  server.registerTool("rotate_site_identity_secret", {
    title: T("mcp.rotateIdentitySecret.title"), description: T("mcp.rotateIdentitySecret.description"),
    inputSchema: z.object(SITE),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const out = await run(t, "site.manage", "site-identity-rotate", { site_id: a.site_id });
    if (!("res" in out)) return out;
    // 새 비밀 키는 이 응답에서만 보여 준다
    const w = must(await db().from("widgets").select("identity_secret").eq("id", a.site_id).eq("workspace_id", t.workspaceId).maybeSingle()) as { identity_secret: string } | null;
    await auditMcp(t, "widget.secret_rotated", "widget", a.site_id, { widget_id: a.site_id });
    return json({ ok: true, identity_secret: w?.identity_secret ?? null });
  });
}
