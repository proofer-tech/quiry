import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { db, must } from "@/lib/db";
import { enableSes } from "@/lib/ses-tenant";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// 운영 입구: 워크스페이스의 SES tenant 를 다시 만든다(enableSes 는 이미 있으면 같은 결과로 수렴). 발송은 항상 SES 라 발송사 선택은 없다.
// 인증은 cron 과 같은 CRON_SECRET. 본문 { workspace: id 또는 slug, provider?: "ses" }.
export async function POST(req: Request) {
  const got = Buffer.from(req.headers.get("authorization") ?? ""), want = Buffer.from(`Bearer ${process.env.CRON_SECRET ?? ""}`);
  if (!process.env.CRON_SECRET || got.length !== want.length || !timingSafeEqual(got, want)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const body = (await req.json().catch(() => null)) as { workspace?: unknown; provider?: unknown } | null;
  const ws = typeof body?.workspace === "string" ? body.workspace.trim() : "";
  const provider = body?.provider;
  if (!ws || ws.length > 100 || (provider !== undefined && provider !== "ses")) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  const rows = must(await db().from("workspaces").select("id, slug").eq(UUID.test(ws) ? "id" : "slug", ws).limit(1)) as { id: string; slug: string }[];
  if (!rows[0]) return NextResponse.json({ error: "workspace_not_found" }, { status: 404 });
  const { id, slug } = rows[0];
  try {
    return NextResponse.json({ ok: true, workspace: id, slug, provider: "ses", tenant: await enableSes(id) });
  } catch (e) {
    console.error("[ops-send-provider]", e);
    return NextResponse.json({ ok: false, error: String((e as Error).message ?? e) }, { status: 500 });
  }
}
