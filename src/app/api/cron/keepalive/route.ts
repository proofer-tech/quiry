import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

// Supabase 무료 프로젝트가 활동이 없어 일시정지되지 않도록 하루 한 번 가볍게 읽는다(Vercel Cron).
export async function GET(req: Request) {
  if (req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const r = await db().from("sites").select("key", { count: "exact", head: true });
  return NextResponse.json({ ok: !r.error, sites: r.count ?? 0, at: new Date().toISOString() });
}
