import { notFound, redirect } from "next/navigation";
import { currentUser, requireAccount } from "@/lib/console-auth";
import { canSite } from "@/lib/site-scope";
import { db, must } from "@/lib/db";
import FormEditor, { type EditQuestion } from "./FormEditor";

export const dynamic = "force-dynamic";

// 설문 편집 질문 탭(시안 FormEdit). 레이아웃이 레일과 멤버 확인을 맡는다.
export default async function Page({ params }: { params: Promise<{ ws: string; id: string }> }) {
  const { ws, id } = await params;
  if (!(await currentUser())) redirect(`/login?next=${encodeURIComponent(`/${ws}/f/${id}`)}`);
  const ctx = await requireAccount(ws, undefined, { allowLocked: true });
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const f = must(await db().from("forms").select("id,title,status,submit_by,widget_id").eq("id", id).eq("workspace_id", ctx.workspace.id).maybeSingle()) as
    { id: string; title: string; status: string; submit_by: string; widget_id: string } | null;
  if (!f) notFound();
  const questions = must(await db().from("form_questions").select("key,kind,label,required,placeholder,help_text,hidden,reply_contact,options").eq("form_id", f.id).order("position")) as
    Omit<EditQuestion, "cid">[];
  const manage = (await canSite(ctx, "site.manage", f.widget_id)) && !ctx.workspace.locked_at && f.status !== "locked" && f.status !== "archived";
  return <FormEditor ws={ctx.workspace.slug} locale={ctx.locale} formId={f.id} title={f.title} isOpen={f.status === "open" && f.submit_by !== "private"} manage={manage} initial={questions} />;
}
