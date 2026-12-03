import { notFound, redirect } from "next/navigation";
import { currentUser, requireAccount } from "@/lib/console-auth";
import { canSite } from "@/lib/site-scope";
import type { Access } from "./FormShare";
import type { AvatarStackItem } from "@/components/AvatarStack";
import { db, must } from "@/lib/db";
import { memberAvatars } from "@/lib/avatar";
import { formInstall } from "@/lib/install-status";
import FormEditor, { type EditQuestion } from "./FormEditor";

export const dynamic = "force-dynamic";

// 설문 편집 질문 탭(시안 FormEdit). 레이아웃이 레일과 멤버 확인을 맡는다.
export default async function Page({ params }: { params: Promise<{ ws: string; id: string }> }) {
  const { ws, id } = await params;
  if (!(await currentUser())) redirect(`/login?next=${encodeURIComponent(`/${ws}/f/${id}`)}`);
  const ctx = await requireAccount(ws, undefined, { allowLocked: true });
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const f = must(await db().from("forms").select("id,title,description,status,submit_by,widget_id").eq("id", id).eq("workspace_id", ctx.workspace.id).maybeSingle()) as
    { id: string; title: string; description: string | null; status: string; submit_by: string; widget_id: string } | null;
  if (!f) notFound();
  if (!(await canSite(ctx, "form.read", f.widget_id)) && !(await canSite(ctx, "form.manage", f.widget_id))) notFound();
  const questions = must(await db().from("form_questions").select("key,kind,label,required,placeholder,help_text,hidden,reply_contact,options,max_length,display,max_choices,allow_other").eq("form_id", f.id).order("position")) as
    Omit<EditQuestion, "cid">[];
  const manage = (await canSite(ctx, "form.manage", f.widget_id)) && !ctx.workspace.locked_at && f.status !== "locked" && f.status !== "archived";
  // 편집할 수 있는 사람 = 워크스페이스의 활성 멤버(공유 창 아바타 묶음). 아바타를 고르지 않은 계정은 묶음에서만 빠지고 인원수에는 센다
  const ms = must(await db().from("memberships").select("account_id").eq("workspace_id", ctx.workspace.id).eq("status", "active")) as { account_id: string }[];
  const accs = ms.length ? must(await db().from("accounts").select("id,avatar_animal,avatar_color").in("id", ms.map((m) => m.account_id))) as { id: string; avatar_animal: string | null; avatar_color: string | null }[] : [];
  const items = memberAvatars(accs);
  return <FormEditor ws={ctx.workspace.slug} locale={ctx.locale} formId={f.id} title={f.title} description={f.description ?? ""} statusOpen={f.status === "open"} access={f.submit_by as Access} wsName={ctx.workspace.name} members={{ items, count: ms.length }} manage={manage} install={await formInstall(ctx, f.widget_id)} initial={questions} />;
}
