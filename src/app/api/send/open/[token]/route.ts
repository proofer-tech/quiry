import { trackOpen } from "@/lib/send-data";

export const dynamic = "force-dynamic";

// 메일 열림 기록: 본문 맨 끝 1x1 그림. 받는 사람 토큰이 곧 권한이고, 무엇이 와도 같은 투명 GIF 를 돌려준다(토큰 유무를 알려 주지 않는다).
const GIF = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  try { await trackOpen((await params).token); } catch (e) { console.error("[send-open]", (e as Error).message); }
  return new Response(GIF, { headers: { "Content-Type": "image/gif", "Cache-Control": "no-store, no-cache, must-revalidate, private", "Content-Length": String(GIF.length) } });
}
