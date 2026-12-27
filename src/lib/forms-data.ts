import "server-only";
import { db, must, rpc, readIn } from "./db";
import { contactFields } from "./contact-fields";
import type { ConsoleCtx } from "./console-auth";
import { accountSiteIds } from "./site-scope";
import { siteIconOf } from "./console-data";
import { isFormOpen } from "./form-submit";
import { IMPORT_UNDO_MS } from "./import-store";
import { t, type Locale } from "./i18n";

// quiry 설문 목록 화면 데이터. 설문은 사이트(widgets)에 속하고, 기본 설문(위젯 연락처 받기)은 DB 에 없이 위젯 설정에서 만든다.
// ponytail: 사이트의 설문을 모두 읽어 메모리에서 검색, 정렬, 쪽 나누기를 한다. 설문이 수천 개가 되면 DB 쪽으로 옮긴다.

const READ_KEYS = ["form.read", "form.manage"]; // 설문 목록을 볼 수 있는 키(form.manage 는 목록 보기를 포함한다)

export type FormSite = { id: string; key: string; name: string; domain: string | null; icon: string | null; contact_required: unknown; notify_contact: unknown };
export type FormItem = {
  id: string; title: string; status: "open" | "closed" | "locked" | "archived"; created_at: string;
  archived_at: string | null; archived_by_name: string | null; done_message: string; n: number; last_at: string | null; questions: number; first_label: string | null;
};

// 이 계정이 볼 수 있는 사이트들(이름 순서는 만든 순서)
export async function formSites(ctx: ConsoleCtx): Promise<FormSite[]> {
  const ids = await accountSiteIds(ctx, READ_KEYS);
  if (!ids.length) return [];
  const rows = must(await db().from("widgets").select("id,key,name,display_name,favicon,favicon_url,favicon_origin,allowed_origins,contact_required,notify_contact").eq("workspace_id", ctx.workspace.id).in("id", ids).order("created_at")) as
    { id: string; key: string; name: string | null; display_name: string | null; favicon: string | null; favicon_url: string | null; favicon_origin: string | null; allowed_origins: string[] | null; contact_required: unknown; notify_contact: unknown }[];
  return rows.map((w) => ({ id: w.id, key: w.key, name: w.display_name || w.name || w.key, domain: hostOf(w.favicon_origin ?? w.allowed_origins?.[0] ?? null), icon: siteIconOf(w), contact_required: w.contact_required, notify_contact: w.notify_contact }));
}
function hostOf(u: string | null) { try { return u ? new URL(u).host : null; } catch { return u; } }

// 기본 설문의 질문: 위젯 연락처 받기 설정(이름, 이메일, 휴대폰, 필수 여부)에서 만든다
export function defaultQuestions(site: FormSite, L: Locale = "ko") {
  const ch = (site.notify_contact as { channels?: string[] } | null)?.channels;
  const f = contactFields(site.contact_required, ch);
  return (["name", "email", "phone"] as const).map((k) => ({ key: k, label: t(L, `form.res.q.${k}`), required: f[k].required }));
}

export async function loadSiteForms(ctx: ConsoleCtx, site: FormSite): Promise<FormItem[]> {
  const forms = must(await db().from("forms").select("id,title,status,submit_by,created_at,archived_at,archived_by,done_message").eq("workspace_id", ctx.workspace.id).eq("widget_id", site.id)) as
    { id: string; title: string; status: FormItem["status"]; submit_by: string; created_at: string; archived_at: string | null; archived_by: string | null; done_message: string }[];
  if (!forms.length) return [];
  const ids = forms.map((f) => f.id);
  const stats = await rpc<{ form_id: string; n: number; last_at: string | null }[]>("form_response_stats", { p_widget: site.id });
  const st = new Map(stats.map((s) => [s.form_id, s]));
  const qs = await readIn<{ form_id: string; label: string }>(ids, (p) => db().from("form_questions").select("form_id,label,position").in("form_id", p).order("position"), ["id"]);
  const qn = new Map<string, { n: number; first: string | null }>();
  for (const q of qs) { const c = qn.get(q.form_id) ?? { n: 0, first: null }; c.n++; c.first ??= q.label; qn.set(q.form_id, c); }
  const by = [...new Set(forms.map((f) => f.archived_by).filter(Boolean))] as string[];
  const names = new Map<string, string>();
  if (by.length) for (const a of must(await db().from("accounts").select("id,name,email").in("id", by)) as { id: string; name: string | null; email: string }[]) names.set(a.id, a.name || a.email);
  return forms.map((f) => ({
    id: f.id, title: f.title, status: isFormOpen(f) || f.status !== "open" ? f.status : "closed", created_at: f.created_at, archived_at: f.archived_at, archived_by_name: f.archived_by ? names.get(f.archived_by) ?? null : null, done_message: f.done_message,
    n: Number(st.get(f.id)?.n ?? 0), last_at: st.get(f.id)?.last_at ?? null, questions: qn.get(f.id)?.n ?? 0, first_label: qn.get(f.id)?.first ?? null,
  }));
}

export type ListQuery = { q: string; status: string; sort: string; page: number; per: number };
export const PER_OPTIONS = [20, 50, 100];
export const SORTS = { list: ["recent", "created", "name", "count"], archive: ["archived", "name", "count"] };

export function parseQuery(sp: Record<string, string | string[] | undefined>, kind: "list" | "archive"): ListQuery {
  const one = (k: string) => { const v = sp[k]; return (Array.isArray(v) ? v[0] : v) ?? ""; };
  const per = Number(one("per"));
  const sort = one("sort");
  return {
    q: one("q").trim().slice(0, 100), status: ["open", "closed", "locked"].includes(one("status")) ? one("status") : "",
    sort: SORTS[kind].includes(sort) ? sort : SORTS[kind][0], page: Math.max(1, Math.floor(Number(one("page"))) || 1), per: PER_OPTIONS.includes(per) ? per : 20,
  };
}

// 설문 한도. DB 트리거(forms_limit_check)와 같은 수: 워크스페이스 전체 설문을 보관한 것까지 센다. limit 이 null 이면 무제한
export async function formQuota(ws: string): Promise<{ limit: number | null; used: number; blocked: boolean }> {
  const limit = await rpc<number | null>("plan_value", { p_ws: ws, p_key: "form_limit" });
  const r = await db().from("forms").select("id", { count: "exact", head: true }).eq("workspace_id", ws);
  if (r.error) throw new Error(r.error.message);
  const used = r.count ?? 0;
  return { limit, used, blocked: limit !== null && used >= limit };
}

// 목록의 가져온 설문 표시. forms 는 loadSiteForms 의 결과 전체(보관 포함)를 넘긴다.
// fresh: 가져온 지 24시간 안이고 응답이 없는 설문 id. undo: 가장 최근 가져오기를 되돌릴 수 있으면 그것, 아니면 null(판정은 DB 의 미리 보기)
export async function formImports(ctx: ConsoleCtx, forms: Pick<FormItem, "id" | "n">[]): Promise<{ fresh: string[]; undo: { import_id: string; form_id: string } | null }> {
  const n = new Map(forms.map((f) => [f.id, f.n]));
  const rows = (must(await db().from("imports").select("id,form_id").eq("workspace_id", ctx.workspace.id).eq("kind", "form").eq("status", "applied")
    .gt("applied_at", new Date(Date.now() - IMPORT_UNDO_MS).toISOString()).order("applied_at", { ascending: false })) as { id: string; form_id: string | null }[])
    .filter((r): r is { id: string; form_id: string } => !!r.form_id && n.has(r.form_id));
  let undo: { import_id: string; form_id: string } | null = null;
  if (rows[0]) {
    try {
      await rpc("cmd_import_undo_preview", { p_account: ctx.account.id, p_import: rows[0].id });
      undo = { import_id: rows[0].id, form_id: rows[0].form_id };
    } catch (e) {
      if (!/^(import_|form_not_found|forbidden:)/.test((e as Error).message)) throw e;
    }
  }
  return { fresh: rows.filter((r) => n.get(r.form_id) === 0).map((r) => r.form_id), undo };
}

// 검색, 상태, 정렬을 적용하고 쪽으로 자른다
export function applyQuery(items: FormItem[], q: ListQuery) {
  const needle = q.q.toLowerCase();
  let r = items.filter((f) => (!needle || f.title.toLowerCase().includes(needle)) && (!q.status || f.status === q.status));
  const time = (s: string | null) => (s ? Date.parse(s) : 0);
  const cmp: Record<string, (a: FormItem, b: FormItem) => number> = {
    recent: (a, b) => time(b.last_at ?? b.created_at) - time(a.last_at ?? a.created_at),
    created: (a, b) => time(b.created_at) - time(a.created_at),
    archived: (a, b) => time(b.archived_at) - time(a.archived_at),
    name: (a, b) => a.title.localeCompare(b.title, "ko"),
    count: (a, b) => b.n - a.n,
  };
  r = [...r].sort(cmp[q.sort]);
  const total = r.length, pages = Math.max(1, Math.ceil(total / q.per)), page = Math.min(q.page, pages);
  return { total, pages, page, rows: r.slice((page - 1) * q.per, page * q.per) };
}

// 오늘 오후 2:20, 어제(withTime 이면 어제 오후 6:41), 11월 18일(작년이면 연도 포함). 시각은 한국 시간
export function whenKo(iso: string, now = new Date(), withTime = false, L: Locale = "ko") {
  const kst = (d: Date) => new Date(d.getTime() + 9 * 3_600_000);
  const d = kst(new Date(iso)), n = kst(now);
  const day = (x: Date) => Math.floor(x.getTime() / 86_400_000);
  const at = () => { const h = d.getUTCHours(); return t(L, "form.res.when.time", { ampm: t(L, h < 12 ? "form.res.when.am" : "form.res.when.pm"), h: h % 12 || 12, min: String(d.getUTCMinutes()).padStart(2, "0") }); };
  if (day(d) === day(n)) return t(L, "form.res.when.today", { time: at() });
  if (day(d) === day(n) - 1) return withTime ? t(L, "form.res.when.yesterdayAt", { time: at() }) : t(L, "form.res.when.yesterday");
  const m = L === "en" ? new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" }).format(d) : d.getUTCMonth() + 1;
  return t(L, d.getUTCFullYear() === n.getUTCFullYear() ? "form.res.when.date" : "form.res.when.dateY", { y: d.getUTCFullYear(), m, d: d.getUTCDate() });
}
