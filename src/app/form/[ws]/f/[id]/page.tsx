import { formTitle } from "@/lib/form-meta";
import { notFound, redirect } from "next/navigation";
import { isFormOpen, formAccess } from "@/lib/form-submit";
import { currentUser, requireAccount } from "@/lib/console-auth";
import { canSite } from "@/lib/site-scope";
import type { Access } from "./FormShare";
import type { AvatarStackItem } from "@/components/AvatarStack";
import { db, must } from "@/lib/db";
import { memberAvatars } from "@/lib/avatar";
import { formInstall } from "@/lib/install-status";
import { hasFeature } from "@/lib/plan-table";
import { defaultQuestions, formSites } from "@/lib/forms-data";
import { t } from "@/lib/i18n";
import { responseCount } from "@/lib/form-responses";
import { servicesOn } from "@/lib/services-on";
import { listItems, termSites } from "@/lib/consent-items";
import { termBaseUrl } from "@/lib/base-url";
import FormEditor, { type EditQuestion, type ConsentEnv } from "./FormEditor";

export async function generateMetadata({ params }: { params: Promise<{ ws: string; id: string }> }) {
  const p = await params;
  return formTitle(p.ws, p.id);
}

export const dynamic = "force-dynamic";

// 설문 편집 질문 탭(시안 FormEdit). 레이아웃이 레일과 멤버 확인을 맡는다.
export default async function Page({ params, searchParams }: { params: Promise<{ ws: string; id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ws, id } = await params;
  if (!(await currentUser())) redirect(`/login?next=${encodeURIComponent(`/console/${ws}/f/${id}`)}`);
  const ctx = await requireAccount(ws, undefined, { allowLocked: true });
  if (id === "default") return DefaultQuestions(ctx, (await searchParams).site);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const f = must(await db().from("forms").select("id,title,description,status,submit_by,widget_id").eq("id", id).eq("workspace_id", ctx.workspace.id).maybeSingle()) as
    { id: string; title: string; description: string | null; status: string; submit_by: string; widget_id: string } | null;
  if (!f) notFound();
  if (!(await canSite(ctx, "form.read", f.widget_id)) && !(await canSite(ctx, "form.manage", f.widget_id))) notFound();
  const questions = must(await db().from("form_questions").select("key,kind,label,required,placeholder,help_text,hidden,options,max_length,display,max_choices,allow_other,consent").eq("form_id", f.id).order("position")) as
    Omit<EditQuestion, "cid">[];
  const manage = (await canSite(ctx, "form.manage", f.widget_id)) && !ctx.workspace.locked_at && f.status !== "locked" && f.status !== "archived";
  // 편집할 수 있는 사람 = 워크스페이스의 활성 멤버(공유 창 아바타 묶음). 아바타를 고르지 않은 계정은 묶음에서만 빠지고 인원수에는 센다
  const ms = must(await db().from("memberships").select("account_id").eq("workspace_id", ctx.workspace.id).eq("status", "active")) as { account_id: string }[];
  const accs = ms.length ? must(await db().from("accounts").select("id,avatar_animal,avatar_color").in("id", ms.map((m) => m.account_id))) as { id: string; avatar_animal: string | null; avatar_color: string | null }[] : [];
  const items = memberAvatars(accs);
  const responses = (await canSite(ctx, "form.response.read", f.widget_id)) ? await responseCount(f.id) : null; // 응답 보기 권한이 있을 때만 탭 숫자
  // 약관과 동의가 꺼져 있으면 질문 추가 목록에서 숨긴다(이미 붙인 질문은 그대로 보인다). 항목은 배포한 문구가 있는 것만 고를 수 있다
  const on = servicesOn(ctx.workspace.settings).term;
  const consent: ConsentEnv = { on, manageHref: `${termBaseUrl()}/console/${ctx.workspace.slug}`, items: [], sites: [] };
  if (on || questions.some((q) => q.kind === "consent")) {
    consent.items = (await listItems(ctx.workspace.id, f.widget_id)).map((i) => ({ id: i.id, name: i.name, template_key: i.template_key, published: i.version !== null, version: i.version }));
    consent.sites = (await termSites(ctx.workspace.id)).map((x) => ({ id: x.id, name: x.name }));
  }
  return <FormEditor consent={consent} ws={ctx.workspace.slug} locale={ctx.locale} formId={f.id} title={f.title} description={f.description ?? ""} statusOpen={isFormOpen(f)} access={formAccess(f) as Access} wsName={ctx.workspace.name} members={{ items, count: ms.length }} manage={manage} install={await formInstall(ctx, f.widget_id)} partner={hasFeature(ctx.workspace, "form_embed")} initial={questions} responses={responses} />;
}

// 기본 설문(위젯 연락처 받기): DB 행 없이 사이트 설정에서 만든 이름, 이메일, 휴대폰 세 칸을 읽기 전용으로 보여 준다(저장하지 않음).
async function DefaultQuestions(ctx: Awaited<ReturnType<typeof requireAccount>>, siteKey: string | string[] | undefined) {
  const sites = await formSites(ctx);
  const site = sites.find((s) => s.key === siteKey) ?? sites[0];
  if (!site) notFound();
  const kind = { name: "name", email: "email", phone: "phone" } as const;
  const initial: Omit<EditQuestion, "cid">[] = defaultQuestions(site).map((q) => ({ key: q.key, kind: kind[q.key as keyof typeof kind], label: q.label, required: q.required, placeholder: null, help_text: null, hidden: false, options: [], max_length: null, display: "buttons", max_choices: null, allow_other: false, consent: null }));
  return <FormEditor ws={ctx.workspace.slug} locale={ctx.locale} formId="default" title={t(ctx.locale, "form.settings.defaultTitle")} description="" statusOpen access="anyone" wsName={ctx.workspace.name} members={{ items: [], count: 0 }} manage={false} isDefault install={await formInstall(ctx, site.id)} partner={hasFeature(ctx.workspace, "form_embed")} initial={initial} />;
}
