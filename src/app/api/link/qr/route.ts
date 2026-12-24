import { NextResponse, type NextRequest } from "next/server";
import { assertCan, currentUser, requireAccount } from "@/lib/console-auth";
import { authGuard } from "@/lib/auth-user";
import { getLink } from "@/lib/link-data";
import { centerLogo, qrPng, qrSvg, qrText } from "@/lib/link-qr";
import { shortUrl } from "@/lib/base-url";

export const dynamic = "force-dynamic";

// 링크 QR 그림(콘솔 QR 팝오버, PNG·SVG 받기). GET ?ws=<slug>&id=<linkId>&fmt=png|svg&v=workspace|none&dl=1
// 링크 보기 권한(link.read)이 있는 멤버만, 그 워크스페이스의 링크만 그린다. 가운데는 링크의 qr_logo(워크스페이스 로고 또는 없음)
async function GET_(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const ws = sp.get("ws") ?? "", id = sp.get("id") ?? "";
  if (!ws || !/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse(null, { status: 400 });
  if (!(await currentUser())) return new NextResponse(null, { status: 401 });
  const ctx = await requireAccount(ws, undefined, { allowLocked: true });
  try { assertCan(ctx, "link.read"); } catch { return new NextResponse(null, { status: 403 }); }
  const link = await getLink(ctx.workspace.id, id);
  if (!link) return new NextResponse(null, { status: 404 });
  const theme = ctx.workspace.theme as { logo?: { light?: string | null } } | null;
  // v: 팝오버가 고른 가운데. 저장(updateLinkAction)보다 그림 요청이 먼저 오므로 저장값보다 앞선다
  const v = sp.get("v");
  const logo = await centerLogo(v === "none" || v === "workspace" ? v : link.qr_logo, theme?.logo?.light);
  const text = qrText(shortUrl(link.hash));
  const png = sp.get("fmt") === "png";
  // view=1: 팝오버 미리보기(칸 안에 꽉 차게 여백 없이). 받기와 복사는 인쇄용 여백(4칸)을 둔다
  const body = png ? new Uint8Array(await qrPng(text, logo, 1024)) : qrSvg(text, logo, sp.get("view") === "1" ? { margin: 0 } : {});
  const headers: Record<string, string> = { "Content-Type": png ? "image/png" : "image/svg+xml", "Cache-Control": "private, no-store" };
  if (sp.get("dl") === "1") headers["Content-Disposition"] = `attachment; filename="quiry-link-${link.hash}.${png ? "png" : "svg"}"`;
  return new NextResponse(body, { headers });
}

// 인증 서버 오류는 401 이 아닌 503
export const GET = authGuard(GET_);
