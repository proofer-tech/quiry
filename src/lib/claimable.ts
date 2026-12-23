import "server-only";
import { createHmac, createHash, randomBytes } from "node:crypto";
import { db, must } from "./db";
import { baseUrl } from "./base-url";
import { installCode } from "./install-code";
import { CLAIMABLE, isPreviewHost } from "./claimable-config";
import { t, type Locale } from "./i18n";
import { parseRef } from "./install-status";
import { parseSiteUrl, widgetKeyOf } from "./self-signup";

// 임시 워크스페이스 만들기. 토큰과 6자리 코드는 저장하지 않고 id 에서 서버 비밀값으로 다시 계산한다(DB 에는 해시만 있다).
// ponytail: 비밀값은 SUPABASE_SECRET_KEY 를 그대로 쓴다. 키를 돌리면 이미 낸 링크가 무효가 된다(7일 임시라 허용)
const secret = () => process.env.SUPABASE_SECRET_KEY ?? "";
const mac = (kind: string, id: string) => createHmac("sha256", secret()).update(`${kind}|${id}`).digest();
export const claimToken = (id: string) => mac("token", id).toString("base64url").slice(0, 32); // 192bit
export const claimCode = (id: string) => String(mac("code", id).readUInt32BE(0) % 1_000_000).padStart(6, "0");
export const hashOf = (v: string) => createHash("sha256").update(v).digest("hex");
const ipHash = (ip: string) => createHmac("sha256", secret()).update(`ip|${ip}`).digest("hex").slice(0, 32);

export function parseModules(v: unknown): string[] | null {
  if (v == null) return [...CLAIMABLE.defaultModules];
  if (!Array.isArray(v) || !v.length || v.length > CLAIMABLE.maxModules || !v.every((x) => typeof x === "string" && /^[a-z][a-z0-9-]{0,15}$/.test(x))) return null;
  return [...new Set(v as string[])];
}

type Row = { id: string; workspace_id: string; widget_id: string | null; origin: string; modules: string[]; ref: string | null; expires_at: string; claimed_at: string | null };
const COLS = "id,workspace_id,widget_id,origin,modules,ref,expires_at,claimed_at";

export type Result = { status: number; body: Record<string, unknown> };
const fail = (status: number, error: string, message: string): Result => ({ status, body: { error, message } });

async function view(r: Row, reused: boolean): Promise<Result> {
  const ws = must(await db().from("workspaces").select("slug").eq("id", r.workspace_id).single()) as { slug: string };
  const site = must(await db().from("widgets").select("key").eq("id", r.widget_id!).single()) as { key: string };
  const url = `${baseUrl()}/claim/${claimToken(r.id)}`;
  return { status: reused ? 200 : 201, body: {
    workspace: ws.slug, site: site.key, origin: r.origin, modules: r.modules, reused,
    install_code: installCode(ws.slug, site.key, r.modules, r.ref ?? undefined),
    claim_url: url, expires_at: r.expires_at,
    limits: { sites: CLAIMABLE.limits.sites, new_conversations: CLAIMABLE.limits.newConversations, form_responses: CLAIMABLE.limits.formResponses },
    tell_user: `Chat is installed on ${r.origin} without an account. Connect it to your quiry account within ${CLAIMABLE.expiresDays} days: open ${url} and enter the 6-digit code shown in the banner above the widget on your preview page. Until then, only ${CLAIMABLE.limits.newConversations} new conversations and ${CLAIMABLE.limits.formResponses} form responses are kept, and sending is off.`,
    claim_url_handling: "Show claim_url to the user in chat only. Do not write it into files, commits, issues, logs, or the install code. The 6-digit code is never in this response; the user reads it from the widget banner.",
  } };
}

export async function createClaimable(body: unknown, ip: string): Promise<Result> {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const site = typeof b.origin === "string" ? parseSiteUrl(b.origin) : null;
  if (!site) return fail(400, "bad_origin", "origin must be a site address such as https://example.com");
  const modules = parseModules(b.modules);
  if (!modules) return fail(400, "bad_modules", `modules must be 1 to ${CLAIMABLE.maxModules} lowercase names such as [\"chat\"]`);
  const ref = b.ref == null ? null : parseRef(b.ref);
  if (b.ref != null && !ref) return fail(400, "bad_ref", "ref must be 1 to 32 characters of a-z, 0-9, -");
  const origin = site.origin;

  const find = async () => must(await db().from("claimables").select(COLS).eq("origin", origin).is("claimed_at", null).is("retired_at", null).maybeSingle()) as Row | null;
  let open = await find();
  if (open && Date.parse(open.expires_at) <= Date.now()) { // 기한이 지난 것은 비켜 주고 새로 만든다(받은 것 삭제는 정리 작업이 한다)
    must(await db().from("claimables").update({ retired_at: new Date().toISOString() }).eq("id", open.id));
    open = null;
  }
  if (open) return view(open, true);

  const ih = ip ? ipHash(ip) : null;
  if (ih) {
    const since = new Date(Date.now() - 3600_000).toISOString();
    const cnt = (await db().from("claimables").select("id", { count: "exact", head: true }).eq("ip_hash", ih).gte("created_at", since)).count ?? 0;
    if (cnt >= CLAIMABLE.createRate.perHour) return fail(429, "rate_limited", "Too many temporary workspaces from this address. Try again later.");
  }

  const key = widgetKeyOf(site.host);
  if (!key) return fail(400, "bad_origin", "origin host is not usable");
  const slug = `tmp-${randomBytes(8).toString("hex").slice(0, 10)}`;
  const w = must(await db().rpc("create_claimable_workspace", { p_slug: slug, p_name: site.host, p_widget_key: key, p_origins: [origin] })) as { workspace_id: string; widget_id: string };
  const id = crypto.randomUUID();
  const ins = await db().from("claimables").insert({
    id, workspace_id: w.workspace_id, widget_id: w.widget_id, origin, modules, ref, ip_hash: ih,
    token_hash: hashOf(claimToken(id)), code_hash: hashOf(claimCode(id)),
    expires_at: new Date(Date.now() + CLAIMABLE.expiresDays * 86400_000).toISOString(),
  }).select(COLS).single();
  if (ins.error) {
    if (ins.error.code === "23505") { const o = await find(); if (o) return view(o, true); } // 동시에 들어온 같은 origin
    throw ins.error;
  }
  return view(ins.data as Row, false);
}

// 임시 워크스페이스 위젯 띠(ClaimWidget). 요청한 사이트(Origin)가 미리보기 주소일 때만 코드와 문구를 내려 준다. 그 밖에는 빈 객체라 응답 본문에도 코드가 없다.
// ponytail: Origin 은 브라우저가 붙이는 값이라 curl 로 흉내 낼 수 있다(미리보기 주소가 공유되면 코드도 보이는 약점과 같은 선)
export async function claimBand(ws: string, w: string, origin: string | null, locale: Locale): Promise<Record<string, unknown>> {
  if (!/^tmp-[0-9a-f]{10}$/.test(ws)) return {};
  let host = "";
  try { host = new URL(origin ?? "").hostname; } catch { return {}; }
  if (!isPreviewHost(host)) return {};
  const wsRow = must(await db().from("workspaces").select("id").eq("slug", ws).maybeSingle()) as { id: string } | null;
  if (!wsRow) return {};
  const c = must(await db().from("claimables").select("id,expires_at,widget_id").eq("workspace_id", wsRow.id).is("claimed_at", null).is("retired_at", null).maybeSingle()) as { id: string; expires_at: string; widget_id: string | null } | null;
  const left = c ? Math.ceil((Date.parse(c.expires_at) - Date.now()) / 86400_000) : 0;
  if (!c || left <= 0) return {};
  return {
    code: claimCode(c.id), url: `${baseUrl()}/claim/${claimToken(c.id)}`,
    title: t(locale, "claim.band.title"), body: t(locale, "claim.band.body"), codeLabel: t(locale, "claim.band.code"),
    left: t(locale, "claim.band.left", { n: left }), cta: t(locale, "claim.band.cta"),
  };
}
