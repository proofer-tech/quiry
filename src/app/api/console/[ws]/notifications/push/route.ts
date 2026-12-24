import { z } from "zod";
import { removeMyPush, saveMyPush } from "@/lib/account-self";
import { Forbidden, assertCan, requireAccount } from "@/lib/console-auth";
import { authGuard } from "@/lib/auth-user";

export const dynamic = "force-dynamic";

const Sub = z.object({
  subscription: z.object({ endpoint: z.string().url(), keys: z.object({ p256dh: z.string(), auth: z.string() }) }).passthrough(),
  label: z.string().max(200).optional(),
});

function fail(e: unknown) {
  if (e instanceof Forbidden) return Response.json({ error: e.message }, { status: 403 });
  console.error(e);
  return Response.json({ error: "server_error" }, { status: 500 });
}

// 운영자 본인의 웹 푸시 구독 저장
async function POST_(req: Request, { params }: { params: Promise<{ ws: string }> }) {
  try {
    const { ws } = await params;
    const ctx = await requireAccount(ws);
    assertCan(ctx, "notification.subscribe.self");
    const parsed = Sub.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return Response.json({ error: "invalid_subscription" }, { status: 400 });
    if (await saveMyPush(ctx.workspace.id, ctx.account.id, parsed.data.subscription, parsed.data.label ?? null)) return Response.json({ error: "web_push_adapter_missing" }, { status: 400 });
    return Response.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}

async function DELETE_(req: Request, { params }: { params: Promise<{ ws: string }> }) {
  try {
    const { ws } = await params;
    const ctx = await requireAccount(ws);
    assertCan(ctx, "notification.subscribe.self");
    const b = (await req.json().catch(() => ({}))) as { endpoint?: string };
    await removeMyPush(ctx.workspace.id, ctx.account.id, b.endpoint);
    return Response.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}

// 인증 서버 오류는 401 이 아닌 503
export const POST = authGuard(POST_);
export const DELETE = authGuard(DELETE_);
