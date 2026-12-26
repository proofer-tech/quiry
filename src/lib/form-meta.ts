import "server-only";
import type { Metadata } from "next";
import { currentUser, requireAccount } from "@/lib/console-auth";
import { formSites } from "@/lib/forms-data";
import { db, must } from "@/lib/db";
import { t } from "@/lib/i18n";

// form 콘솔 탭 제목. 로그인 전, 멤버 아님, 없는 대상이면 제목을 정하지 않는다(화면 본체가 이동이나 404 를 낸다).
// 브랜드 접미사 ' - quiry 설문' 은 [ws]/layout.tsx 의 title.template 이 붙인다.
type Kind = "forms" | "site" | "archive" | "install";
export async function formConsoleTitle(ws: string, kind: Kind, siteKey?: string): Promise<Metadata> {
  if (!(await currentUser())) return {};
  const ctx = await requireAccount(ws, undefined, { allowLocked: true }).catch(() => null);
  if (!ctx) return {};
  if (kind === "forms") return { title: t(ctx.locale, "form.title.forms") };
  const site = (await formSites(ctx)).find((s) => s.key === siteKey);
  if (!site) return {};
  const key = kind === "site" ? "site" : kind;
  return { title: t(ctx.locale, `form.title.${key}`, { name: site.name }) };
}

// 설문 탭 제목: 편집은 설문 제목만, 응답과 설정은 '응답: 제목' 틀
export async function formTitle(ws: string, id: string, kind?: "responses" | "settings"): Promise<Metadata> {
  if (!(await currentUser()) || !/^[0-9a-f-]{36}$/i.test(id)) return {};
  const ctx = await requireAccount(ws, undefined, { allowLocked: true }).catch(() => null);
  if (!ctx) return {};
  const f = must(await db().from("forms").select("title").eq("id", id).eq("workspace_id", ctx.workspace.id).maybeSingle()) as { title: string } | null;
  if (!f) return {};
  return { title: kind ? t(ctx.locale, `form.title.${kind}`, { title: f.title }) : f.title };
}
