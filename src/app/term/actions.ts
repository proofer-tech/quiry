"use server";
import { revalidatePath } from "next/cache";
import { assertCan, currentUser, requireAccount } from "@/lib/console-auth";
import { cmdConsent } from "@/lib/consent-items";

// 약관과 동의 쓰기. 로그인, 멤버, 권한(send.write)은 서버가 다시 확인하고, 저장은 cmd_consent 로만 한다.
// ponytail: 약관 전용 권한 키가 없어 발송 권한을 빌린다. 키가 생기면 여기와 화면의 can 을 함께 바꾼다
async function guard(ws: string) {
  if (!(await currentUser())) return null;
  const ctx = await requireAccount(ws);
  try { assertCan(ctx, "send.write"); } catch { return null; }
  return ctx.workspace.locked_at ? null : ctx;
}

export type TermResult = { ok: true } | { ok: false; error: "forbidden" | "invalid" | "fail" };

// 기본 템플릿 4개로 만들기: 없는 것만 만든다
export async function seedItemsAction(ws: string): Promise<TermResult> {
  const ctx = await guard(ws);
  if (!ctx) return { ok: false, error: "forbidden" };
  try { await cmdConsent(ctx.workspace.id, ctx.account.id, "item_seed", {}); } catch { return { ok: false, error: "fail" }; }
  revalidatePath(`/${ws}`);
  return { ok: true };
}

// 직접 만들기: 이름만으로 항목을 만든다
export async function createItemAction(ws: string, name: string): Promise<TermResult> {
  const ctx = await guard(ws);
  if (!ctx) return { ok: false, error: "forbidden" };
  const n = typeof name === "string" ? name.trim().slice(0, 80) : "";
  if (!n) return { ok: false, error: "invalid" };
  try { await cmdConsent(ctx.workspace.id, ctx.account.id, "item_create", { name: n }); } catch { return { ok: false, error: "fail" }; }
  revalidatePath(`/${ws}`);
  return { ok: true };
}
