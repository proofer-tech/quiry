import { z } from "zod";
import { db, must } from "@/lib/db";
import { Forbidden, assertCan, requireAccount } from "@/lib/console-auth";
import { OPERATOR_TYPES } from "@/lib/notify/subscriptions";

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

async function pushAdapterId(wsId: string) {
  const r = must(await db().from("channel_adapters").select("id").eq("workspace_id", wsId).eq("kind", "web_push").eq("audience", "operator").limit(1)) as { id: string }[];
  return r[0]?.id ?? null;
}

// 운영자 본인의 웹 푸시 구독 저장
export async function POST(req: Request, { params }: { params: Promise<{ ws: string }> }) {
  try {
    const { ws } = await params;
    const ctx = await requireAccount(ws);
    assertCan(ctx, "notification.subscribe.self");
    const parsed = Sub.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return Response.json({ error: "invalid_subscription" }, { status: 400 });
    const adapterId = await pushAdapterId(ctx.workspace.id);
    if (!adapterId) return Response.json({ error: "web_push_adapter_missing" }, { status: 400 });
    const endpoint = parsed.data.subscription.endpoint;
    const mine = must(await db().from("subscriptions").select("id,target").eq("workspace_id", ctx.workspace.id)
      .eq("account_id", ctx.account.id).eq("adapter_id", adapterId)) as { id: string; target: { subscription?: { endpoint?: string } } }[];
    const hit = mine.find((s) => s.target?.subscription?.endpoint === endpoint);
    const target = { subscription: parsed.data.subscription, label: parsed.data.label ?? null };
    if (hit) await db().from("subscriptions").update({ target, enabled: true }).eq("id", hit.id);
    else await db().from("subscriptions").insert({
      workspace_id: ctx.workspace.id, adapter_id: adapterId, account_id: ctx.account.id, target,
      notification_types: OPERATOR_TYPES.map((t) => t.key),
    });
    return Response.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ ws: string }> }) {
  try {
    const { ws } = await params;
    const ctx = await requireAccount(ws);
    assertCan(ctx, "notification.subscribe.self");
    const b = (await req.json().catch(() => ({}))) as { endpoint?: string };
    const adapterId = await pushAdapterId(ctx.workspace.id);
    const mine = must(await db().from("subscriptions").select("id,target").eq("workspace_id", ctx.workspace.id)
      .eq("account_id", ctx.account.id).eq("adapter_id", adapterId ?? "")) as { id: string; target: { subscription?: { endpoint?: string } } }[];
    for (const s of mine.filter((s) => s.target?.subscription?.endpoint === b.endpoint)) {
      await db().from("subscriptions").delete().eq("id", s.id);
    }
    return Response.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
