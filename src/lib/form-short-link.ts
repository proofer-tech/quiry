import "server-only";
import type { ConsoleCtx } from "./console-auth";
import { canSite } from "./site-scope";
import { db, must } from "./db";
import { formBaseUrl, linkBaseUrl } from "./base-url";
import { formShortLink, readLinkCards } from "./link-data";
import { qrText } from "./link-qr";
import { servicesOn } from "./services-on";

// 설문 공유 창의 짧은 링크(시안 FormShareLink, 메모 n-link). 공유 창을 열 때만 부른다(설문 화면을 볼 때마다 만들지 않는다).
// form.manage 가 있으면 없을 때 만들고, form.read 만 있으면 있는 링크만 읽는다. 문의 페이지(quiry.me/c)에는 쓰지 않는다.
export type FormShortLink = { id: string; short: string; qr: string; name: string; clicks: number; href: string };

export async function formShortLinkOp(ctx: ConsoleCtx, formId: string): Promise<{ status: number; body: unknown }> {
  // 링크 서비스를 끄면 짧은 링크를 만들지도 보이지도 않는다(원래 주소와 QR 만). 이미 만든 링크 기록은 지우지 않는다
  if (!servicesOn(ctx.workspace.settings).link) return { status: 200, body: { link: null } };
  const f = must(await db().from("forms").select("id,title,widget_id,status").eq("id", formId).eq("workspace_id", ctx.workspace.id).maybeSingle()) as
    { id: string; title: string; widget_id: string; status: string } | null;
  if (!f) return { status: 404, body: { error: "not_found" } };
  const manage = !ctx.workspace.locked_at && (await canSite(ctx, "form.manage", f.widget_id));
  if (!manage && !(await canSite(ctx, "form.read", f.widget_id))) return { status: 403, body: { error: "forbidden:form.read" } };
  let id: string | null;
  if (manage && f.status !== "locked" && f.status !== "archived") {
    id = (await formShortLink(ctx.workspace.id, { type: "operator", id: ctx.account.id }, { id: f.id, title: f.title, url: `${formBaseUrl()}/f/${f.id}` })).id;
  } else {
    const r = must(await db().from("links").select("id").eq("workspace_id", ctx.workspace.id).eq("form_id", f.id).is("deleted_at", null).maybeSingle()) as { id: string } | null;
    id = r?.id ?? null;
  }
  const card = id ? (await readLinkCards(ctx.workspace.id, [id])).get(id) : undefined;
  if (!card || card.deleted) return { status: 200, body: { link: null } };
  const link: FormShortLink = { id: card.id, short: card.short, qr: qrText(card.short), name: card.name, clicks: card.clicks, href: `${linkBaseUrl()}/console/${ctx.workspace.slug}/links/${card.id}` };
  return { status: 200, body: { link } };
}
