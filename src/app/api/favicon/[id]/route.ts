import { db } from "@/lib/db";

// 메일 안 사이트 파비콘용 공개 주소. widgets.favicon_png(32px PNG data URL)을 이미지로 내보낸다.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response(null, { status: 404 });
  const { data } = await db().from("widgets").select("favicon_png,favicon").eq("id", id).maybeSingle();
  const row = data as { favicon_png?: string | null; favicon?: string | null } | null;
  // 메일용 PNG 가 없는 사이트는 저장된 원본 파비콘을 내보낸다(고객 앱 문의함 아이콘이 깨지지 않게).
  const m = String(row?.favicon_png || row?.favicon || "").match(/^data:(image\/[a-z+.-]+);base64,(.+)$/);
  if (!m) return new Response(null, { status: 404 });
  return new Response(Buffer.from(m[2], "base64"), { headers: { "content-type": m[1], "cache-control": "public, max-age=86400" } });
}
