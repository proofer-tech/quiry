import { db } from "@/lib/db";
import { toMailPng } from "@/lib/favicon";

// 메일 안 사이트 파비콘용 공개 주소. widgets.favicon_png(32px PNG data URL)을 이미지로 내보낸다.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response(null, { status: 404 });
  const size = new URL(req.url).searchParams.get("s") === "96" ? 96 : 32; // 고지 메일 머리글은 96(고해상도 화면에서 32 로 그린다)
  const { data } = await db().from("widgets").select("favicon_png,favicon,favicon_url").eq("id", id).maybeSingle();
  const row = data as { favicon_png?: string | null; favicon?: string | null; favicon_url?: string | null } | null;
  // 직접 올린 파일이 있으면 그것을 메일용 PNG 로 바꿔 내보낸다. 실패하면 읽어 온 파비콘으로 넘어간다.
  let own: string | null = null;
  if (row?.favicon_url) {
    try {
      const r = await fetch(row.favicon_url, { signal: AbortSignal.timeout(5000) });
      const ct = (r.headers.get("content-type") ?? "").split(";")[0].trim();
      const buf = Buffer.from(await r.arrayBuffer());
      if (r.ok && buf.length <= 300 * 1024) own = await toMailPng(`data:${ct};base64,${buf.toString("base64")}`, size);
    } catch { /* 읽어 온 파비콘으로 */ }
  }
  // 메일용 PNG 가 없는 사이트는 저장된 원본 파비콘을 내보낸다(고객 앱 문의함 아이콘이 깨지지 않게).
  const m = String(own || row?.favicon_png || row?.favicon || "").match(/^data:(image\/[a-z+.-]+);base64,(.+)$/);
  if (!m) return new Response(null, { status: 404 });
  return new Response(Buffer.from(m[2], "base64"), { headers: { "content-type": m[1], "cache-control": "public, max-age=3600" } });
}
