import { NextResponse, type NextRequest } from "next/server";
import { loadWidget } from "@/lib/widget";

// 깨진 퍼센트 인코딩(%E0%A4%A 등)이 동적 세그먼트에 들어가면 Next 가 기본 400 화면을 낸다.
// 디코딩이 실패하는 주소는 없는 주소로 다시 써서 시안 404 화면(not-found.tsx)을 보인다.
export async function proxy(req: NextRequest) {
  try {
    decodeURIComponent(req.nextUrl.pathname);
  } catch {
    return NextResponse.rewrite(new URL("/_404-bad-encoding", req.url));
  }
  // /en 아래는 html lang 을 en 으로 내기 위해 루트 레이아웃에 알린다
  const h = new Headers(req.headers);
  if (req.nextUrl.pathname === "/en" || req.nextUrl.pathname.startsWith("/en/")) h.set("x-path-locale", "en");
  else h.delete("x-path-locale");
  const res = NextResponse.next({ request: { headers: h } });
  // 위젯 iframe 을 띄울 수 있는 페이지: 그 사이트의 허용 도메인. 비워 두면 어디서든(헤더 없음), 사이트를 못 찾거나 조회가 실패하면 self 만.
  // ponytail: 조회는 loadWidget 의 60초 메모리 캐시를 쓴다. 허용 도메인 변경이 다른 인스턴스에는 최대 60초 늦게 닿는다
  const m = req.nextUrl.pathname.match(/^\/w\/([^/]+)\/([^/]+)/);
  if (m) {
    let allowed: string[] | null = [];
    try { allowed = (await loadWidget(decodeURIComponent(m[1]), decodeURIComponent(m[2]))).widget.allowed_origins ?? []; } catch { allowed = null; }
    if (allowed === null || allowed.length) {
      const list = (allowed ?? []).filter((o) => /^[^\s;,']+$/.test(o));
      res.headers.set("Content-Security-Policy", `frame-ancestors 'self' ${list.join(" ")} ${allowed?.length ? "http://localhost:* https://localhost:* http://127.0.0.1:* https://127.0.0.1:*" : ""}`.trim());
    }
  }
  return res;
}

// ponytail: 동적 세그먼트가 있는 접두어만 검사한다. 새 동적 경로가 생기면 여기에 더한다
export const config = { matcher: ["/c/:path*", "/w/:path*", "/console/:path*", "/en", "/en/:path*"] };
