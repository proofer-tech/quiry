import { NextResponse } from "next/server";
import { assertCan, currentUser, requireAccount } from "@/lib/console-auth";
import { authGuard } from "@/lib/auth-user";
import { db } from "@/lib/db";
import { servicesOn } from "@/lib/services-on";
import { randomId } from "@/lib/link-data";

export const dynamic = "force-dynamic";
const TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };
const MAX = 5 * 1024 * 1024;

// 메일 본문 이미지 올리기: send.write 권한이 있는 멤버가 센드를 켠 워크스페이스에만. 메일에 들어가므로 공개 주소를 돌려준다.
async function POST_(req: Request) {
  if (!(await currentUser())) return NextResponse.json({ error: "auth" }, { status: 401 });
  const form = await req.formData().catch(() => null);
  const ws = String(form?.get("ws") ?? ""), file = form?.get("file");
  if (!ws || !(file instanceof File)) return NextResponse.json({ error: "input" }, { status: 400 });
  const ctx = await requireAccount(ws, undefined, { allowLocked: true });
  try { assertCan(ctx, "send.write"); } catch { return NextResponse.json({ error: "forbidden" }, { status: 403 }); }
  if (ctx.workspace.locked_at || !servicesOn(ctx.workspace.settings).send) return NextResponse.json({ error: "disabled" }, { status: 403 });
  const ext = TYPES[file.type];
  if (!ext) return NextResponse.json({ error: "type" }, { status: 415 });
  if (file.size > MAX) return NextResponse.json({ error: "size" }, { status: 413 });
  const path = `${ctx.workspace.id}/send/${randomId(16)}.${ext}`;
  const up = await db().storage.from("branding").upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type, upsert: false });
  if (up.error) return NextResponse.json({ error: "upload" }, { status: 502 });
  return NextResponse.json({ url: db().storage.from("branding").getPublicUrl(path).data.publicUrl });
}

// 인증 서버 오류는 401 이 아닌 503
export const POST = authGuard(POST_);
