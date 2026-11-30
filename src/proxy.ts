import { NextResponse, type NextRequest } from "next/server";

// 깨진 퍼센트 인코딩(%E0%A4%A 등)이 동적 세그먼트에 들어가면 Next 가 기본 400 화면을 낸다.
// 디코딩이 실패하는 주소는 없는 주소로 다시 써서 시안 404 화면(not-found.tsx)을 보인다.
export function proxy(req: NextRequest) {
  try {
    decodeURIComponent(req.nextUrl.pathname);
  } catch {
    return NextResponse.rewrite(new URL("/_404-bad-encoding", req.url));
  }
  // /en 아래는 html lang 을 en 으로 내기 위해 루트 레이아웃에 알린다
  const h = new Headers(req.headers);
  if (req.nextUrl.pathname === "/en" || req.nextUrl.pathname.startsWith("/en/")) h.set("x-path-locale", "en");
  else h.delete("x-path-locale");
  return NextResponse.next({ request: { headers: h } });
}

// ponytail: 동적 세그먼트가 있는 접두어만 검사한다. 새 동적 경로가 생기면 여기에 더한다
export const config = { matcher: ["/c/:path*", "/w/:path*", "/console/:path*", "/en", "/en/:path*"] };
