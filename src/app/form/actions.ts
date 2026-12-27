"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { currentUser, requireAccount } from "@/lib/console-auth";
import { assertCanSite } from "@/lib/site-scope";
import { db, must } from "@/lib/db";
import { formSites } from "@/lib/forms-data";
import { formEvent } from "@/lib/form-ops";
import { t } from "@/lib/i18n";

// 설문 쓰기. 로그인과 워크스페이스 멤버, 설문 관리 권한(form.manage)은 서버가 다시 확인한다(화면에서 막는 것은 안내일 뿐이다).
async function siteCtx(ws: string, siteKey: string) {
  if (!(await currentUser())) redirect("/login");
  const ctx = await requireAccount(ws, undefined, { allowLocked: true });
  const site = (await formSites(ctx)).find((s) => s.key === siteKey);
  if (!site) redirect(`/console/${ws}`);
  await assertCanSite(ctx, "form.manage", site.id);
  return { ctx, site };
}

// 새 설문: 질문 없는 비공개 설문을 만들고 편집 화면으로 보낸다. Free 한도는 DB 트리거(form_limit)가 거절한다
export async function createForm(ws: string, siteKey: string) {
  const { ctx, site } = await siteCtx(ws, siteKey);
  const r = await db().from("forms").insert({ workspace_id: ctx.workspace.id, widget_id: site.id, title: t(ctx.locale, "form.new.title"), status: "closed" }).select("id").single();
  if (r.error) redirect(`/console/${ws}/${siteKey}?error=${/form_limit/.test(r.error.message) ? "limit" : "fail"}`);
  await formEvent(ctx, "form.created", r.data.id);
  redirect(`/console/${ws}/f/${r.data.id}`);
}

// 보관: 목록에서 숨기고 응답을 받지 않는다. 한도에는 그대로 센다
export async function archiveForm(ws: string, siteKey: string, id: string) {
  const { ctx, site } = await siteCtx(ws, siteKey);
  must(await db().from("forms").update({ status: "archived", archived_at: new Date().toISOString(), archived_by: ctx.account.id })
    .eq("id", id).eq("workspace_id", ctx.workspace.id).eq("widget_id", site.id).neq("status", "archived").select("id"));
  await formEvent(ctx, "form.status_changed", id, { status: "archived" });
  revalidatePath(`/console/${ws}/${siteKey}`);
}

// 꺼내기: 비공개로 돌아온다(공개는 편집 화면에서 한다). 보관한 설문도 한도에 세므로 Free 한도를 넘지 않는다
export async function unarchiveForm(ws: string, siteKey: string, id: string) {
  const { ctx, site } = await siteCtx(ws, siteKey);
  must(await db().from("forms").update({ status: "closed", archived_at: null, archived_by: null })
    .eq("id", id).eq("workspace_id", ctx.workspace.id).eq("widget_id", site.id).eq("status", "archived").select("id"));
  await formEvent(ctx, "form.status_changed", id, { status: "closed" });
  revalidatePath(`/console/${ws}/${siteKey}`);
}

// 단독 주소 맨 위 줄의 공개하기: 열림과 누구나로 바꾼다. 보관함과 한도로 잠긴 설문은 못 바꾼다(막히면 false)
export async function publishForm(ws: string, id: string) {
  if (!(await currentUser())) redirect("/login");
  const ctx = await requireAccount(ws, undefined, { allowLocked: true });
  const f = must(await db().from("forms").select("id,widget_id,status").eq("id", id).eq("workspace_id", ctx.workspace.id).maybeSingle()) as { id: string; widget_id: string; status: string } | null;
  if (!f) return false;
  await assertCanSite(ctx, "form.manage", f.widget_id);
  if (f.status === "locked" || f.status === "archived") return false;
  const r = await db().from("forms").update({ status: "open", submit_by: "anyone" }).eq("id", f.id).eq("workspace_id", ctx.workspace.id);
  if (r.error) return false; // 무료 한도(form_limit)도 여기서 거절된다
  await formEvent(ctx, "form.status_changed", f.id, { status: "open" });
  return true;
}
