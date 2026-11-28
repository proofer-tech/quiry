import { db } from "@/lib/db";

// 메일 안 사이트 파비콘용 공개 주소. widgets.favicon(data URL)을 이미지로 내보낸다.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response(null, { status: 404 });
  const { data } = await db().from("widgets").select("favicon").eq("id", id).maybeSingle();
  const m = String((data as { favicon?: string } | null)?.favicon ?? "").match(/^data:(image\/[a-z+.-]+);base64,(.+)$/);
  if (!m || m[1] === "image/svg+xml") return new Response(null, { status: 404 });
  return new Response(Buffer.from(m[2], "base64"), { headers: { "content-type": m[1], "cache-control": "public, max-age=86400" } });
}
