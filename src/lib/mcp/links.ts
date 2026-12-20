import "server-only";
import { z } from "zod";
import { db, must } from "../db";
import { shortUrl } from "../base-url";
import { clicksOf, createLink, deleteLink, getLink, LinkInputError, LinkPlanError, listLinks, updateLink, type LinkActor } from "../link-data";
import { centerLogo, qrPng, qrSvg, qrText } from "../link-qr";
import { err, json, notFound, T, tokOf, requireKey, requireAnyKey, type Srv, type Tok } from "./guard";

// quiry link 도구(콘솔 link.quiry.me 와 같은 기능): 목록, 만들기, 고치기, 지우기, 클릭 조회, QR 받기.
// 쓰기는 link.manage, 읽기는 link.read 또는 link.manage. 범위는 토큰의 워크스페이스(link-data 가 workspace_id 로 묶는다).
const READ = ["link.read", "link.manage"];
const PAIRS = z.array(z.tuple([z.string(), z.string()])).max(30);
const actor = (t: Tok): LinkActor => ({ type: "token", id: t.tokenId, via: "mcp" });
const out = (l: { id: string; hash: string; name: string; target_url: string; params: [string, string][]; qr_logo: string; status: string; skip_screen: boolean; form_id: string | null; site_name: string | null; created_at: string; updated_at: string }) => ({
  id: l.id, short_url: shortUrl(l.hash), qr_url: `${shortUrl(l.hash)}/qr.png`, name: l.name, target_url: l.target_url, params: l.params, qr_logo: l.qr_logo, status: l.status, skip_screen: l.skip_screen,
  from_form: l.form_id, site_name: l.site_name, created_at: l.created_at, updated_at: l.updated_at,
});
// 이동 화면 끄기는 콘솔처럼 Business 만 된다. 기계가 읽을 코드와 사람 문구를 같이 돌려준다
const inputErr = (e: unknown) =>
  e instanceof LinkInputError ? err(JSON.stringify({ error: `invalid_${e.code}`, rows: e.errors }))
  : e instanceof LinkPlanError ? err(JSON.stringify({ error: "skip_screen_partner_only", message: T("mcp.error.skipScreenPartnerOnly") }))
  : null;

/* eslint-disable @typescript-eslint/no-explicit-any */
export function registerLinks(server: Srv) {
  const reg = (name: string, shape: z.ZodRawShape, cb: (a: any, ctx: unknown) => unknown) =>
    server.registerTool(name, { title: T(`mcp.${name}.title`), description: T(`mcp.${name}.description`), inputSchema: z.object(shape) } as never, cb as never);

  reg("list_links", { query: z.string().max(200).optional(), period_days: z.enum(["7", "30", "90", "all"]).optional() }, async (a: { query?: string; period_days?: "7" | "30" | "90" | "all" }, ctx: unknown) => {
    const t = tokOf(ctx);
    const no = requireAnyKey(t, READ);
    if (no) return no;
    const rows = await listLinks(t.workspaceId, { q: a.query, period: a.period_days ?? "30" });
    return json(rows.map((r) => ({ ...out(r), clicks: r.clicks, visitors: r.visitors, contacts: r.contacts })));
  });

  reg("create_link", { name: z.string().min(1).max(200), target_url: z.string().max(2000), params: PAIRS, qr_logo: z.enum(["workspace", "none"]).optional(), skip_screen: z.boolean().optional() },
    async (a: { name: string; target_url: string; params: [string, string][]; qr_logo?: "workspace" | "none"; skip_screen?: boolean }, ctx: unknown) => {
      const t = tokOf(ctx);
      const no = requireKey(t, "link.manage");
      if (no) return no;
      try { return json(out(await createLink(t.workspaceId, actor(t), a))); } catch (e) { const r = inputErr(e); if (r) return r; throw e; }
    });

  reg("update_link", { link_id: z.string().uuid(), name: z.string().min(1).max(200).optional(), target_url: z.string().max(2000).optional(), params: PAIRS.optional(), qr_logo: z.enum(["workspace", "none"]).optional(), status: z.enum(["active", "paused"]).optional(), skip_screen: z.boolean().optional() },
    async (a: { link_id: string; name?: string; target_url?: string; params?: [string, string][]; qr_logo?: "workspace" | "none"; status?: "active" | "paused"; skip_screen?: boolean }, ctx: unknown) => {
      const t = tokOf(ctx);
      const no = requireKey(t, "link.manage");
      if (no) return no;
      if (!(await getLink(t.workspaceId, a.link_id))) return notFound(T("mcp.link.notFound"));
      const { link_id, ...patch } = a;
      try { return json(out((await updateLink(t.workspaceId, actor(t), link_id, patch))!)); } catch (e) { const r = inputErr(e); if (r) return r; throw e; }
    });

  reg("delete_link", { link_id: z.string().uuid() }, async (a: { link_id: string }, ctx: unknown) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "link.manage");
    if (no) return no;
    if (!(await getLink(t.workspaceId, a.link_id))) return notFound(T("mcp.link.notFound"));
    await deleteLink(t.workspaceId, actor(t), a.link_id);
    return json({ ok: true });
  });

  reg("list_link_clicks", { link_id: z.string().uuid(), since: z.string().datetime({ offset: true }).optional(), limit: z.number().int().min(1).max(1000).optional() },
    async (a: { link_id: string; since?: string; limit?: number }, ctx: unknown) => {
      const t = tokOf(ctx);
      const no = requireAnyKey(t, READ);
      if (no) return no;
      if (!(await getLink(t.workspaceId, a.link_id, true))) return notFound(T("mcp.link.notFound"));
      return json(await clicksOf(t.workspaceId, a.link_id, { since: a.since, limit: a.limit }));
    });

  reg("get_link_qr", { link_id: z.string().uuid(), format: z.enum(["png", "svg"]).optional(), size: z.number().int().min(128).max(2048).optional() },
    async (a: { link_id: string; format?: "png" | "svg"; size?: number }, ctx: unknown) => {
      const t = tokOf(ctx);
      const no = requireAnyKey(t, READ);
      if (no) return no;
      const l = await getLink(t.workspaceId, a.link_id);
      if (!l) return notFound(T("mcp.link.notFound"));
      const ws = must(await db().from("workspaces").select("theme").eq("id", t.workspaceId).single()) as { theme: { logo?: { light?: string | null } } | null };
      const logo = await centerLogo(l.qr_logo, ws.theme?.logo?.light);
      const text = qrText(shortUrl(l.hash));
      const qr_url = `${shortUrl(l.hash)}/qr.${a.format === "svg" ? "svg" : "png"}`;
      if (a.format === "svg") {
        const c: { type: "text"; text: string }[] = [{ type: "text", text: qrSvg(text, logo) }, { type: "text", text: `qr_url: ${qr_url}` }];
        if (logo) c.push({ type: "text", text: T("mcp.get_link_qr.svgNote") });
        return { content: c };
      }
      const png = await qrPng(text, logo, a.size ?? 1024);
      return { content: [{ type: "image" as const, data: png.toString("base64"), mimeType: "image/png" }, { type: "text" as const, text: `${text}\nqr_url: ${qr_url}` }] };
    });
}
