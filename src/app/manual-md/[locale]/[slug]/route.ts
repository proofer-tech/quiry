import { MANUAL_SLUGS, readManual } from "@/lib/manual";

// AI 가 읽는 매뉴얼 원문. /docs/<장>.md, /en/docs/<장>.md 는 next.config 의 rewrites 로 여기에 닿는다.
type P = { params: Promise<{ locale: string; slug: string }> };
export const GET = async (_: Request, { params }: P) => {
  const { locale, slug } = await params;
  if ((locale !== "ko" && locale !== "en") || !MANUAL_SLUGS.includes(slug)) return new Response("not found", { status: 404 });
  return new Response(readManual(slug, locale), { headers: { "content-type": "text/markdown; charset=utf-8", "cache-control": "public, max-age=300" } });
};
