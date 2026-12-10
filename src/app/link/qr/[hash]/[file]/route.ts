import { NextResponse } from "next/server";
import { db, must } from "@/lib/db";
import { linkByHash } from "@/lib/link-data";
import { centerLogo, qrPng, qrSvg, qrText } from "@/lib/link-qr";
import { shortUrl } from "@/lib/base-url";

export const dynamic = "force-dynamic";

// 공개 QR 그림: link.quiry.me/<hash>/qr.png, /qr.svg (next.config 의 link 호스트 다시 쓰기). 로그인 없이 열려 슬라이드, 노션, 메일에 그대로 붙인다.
// hash 를 아는 사람만 열 수 있고 이미 공개된 짧은 주소를 그리는 것뿐이다. 멈춘 링크, 지운 링크, 없는 hash 는 404.
// 이 주소는 클릭으로 세지 않는다(recordClick 을 부르지 않는다). 스캔은 QR 안의 ?q=1 짧은 주소가 센다.
// Cache-Control: 1시간(max-age=3600). 링크의 qr_logo 나 워크스페이스 로고를 바꿔도 이 시간 안에는 이전 그림이 남을 수 있다.
export async function GET(_req: Request, { params }: { params: Promise<{ hash: string; file: string }> }) {
  const { hash, file } = await params;
  const png = file === "qr.png";
  if (!png && file !== "qr.svg") return new NextResponse(null, { status: 404 });
  const link = await linkByHash(hash);
  if (!link || link.deleted_at || link.status !== "active") return new NextResponse(null, { status: 404 });
  const ws = must(await db().from("workspaces").select("theme").eq("id", link.workspace_id).maybeSingle()) as { theme: { logo?: { light?: string | null } } | null } | null;
  const logo = await centerLogo(link.qr_logo, ws?.theme?.logo?.light);
  const text = qrText(shortUrl(link.hash));
  const body = png ? new Uint8Array(await qrPng(text, logo, 1024)) : qrSvg(text, logo);
  return new NextResponse(body, { headers: { "Content-Type": png ? "image/png" : "image/svg+xml", "Cache-Control": "public, max-age=3600", "X-Robots-Tag": "noindex" } });
}
