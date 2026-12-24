import { NextResponse, type NextRequest } from "next/server";
import { waitUntil } from "@vercel/functions";
import { loadWidget } from "@/lib/widget";
import { recordClick } from "@/lib/link-click";
import { LINK_HOST, docsRedirect, profileRedirect } from "@/lib/base-url";
import { legacyDecision } from "@/lib/legacy-routes";
import { recordAccess, wsIdOfSlug } from "@/lib/access-log";
import { carryToRequest, carryToResponse, refreshSession, sessionSub } from "@/lib/proxy-session";

const HASH = /^\/([A-Za-z0-9]{6,12})$/;
// 짧은 주소와 겹치면 안 되는 한 단어 경로(로그인, 정적 파일 등)
const RESERVED = new Set(["login", "console", "brands", "landing", "avatars", "favicon", "robots", "sitemap"]);

// link.quiry.me/<hash>: 클릭을 기록하고 이동시킨다(시안 LinkFlow). Business 가 그 링크의 이동 화면을 껐으면 화면 없이 302 이고 기록은 응답 뒤(waitUntil)에 쓴다.
// 그 밖(기본, Free)은 3초 이동 화면(/link/go/<hash>)으로, 없거나 멈추거나 지운 링크는 404 화면(/link/gone)으로 다시 쓴다.
async function shortLink(req: NextRequest, hash: string) {
  const host = (req.headers.get("host") ?? "").split(":")[0].toLowerCase();
  const r = await recordClick(hash, req.headers, req.nextUrl.searchParams, host, (p) => waitUntil(p));
  const h = new Headers(req.headers);
  h.set("x-link-hash", hash);
  // 짧은 주소 응답은 모두 색인에서 뺀다(robots.txt 로는 막지 않는다: 막으면 크롤러가 noindex 를 못 읽는다)
  if (r.kind === "gone") {
    const g = NextResponse.rewrite(new URL("/link/gone", req.url), { request: { headers: h } });
    g.headers.set("X-Robots-Tag", "noindex");
    return g;
  }
  if (r.direct) {
    const res = NextResponse.redirect(r.url, 302);
    res.headers.set("Cache-Control", "no-store");
    res.headers.set("X-Robots-Tag", "noindex");
    res.headers.set("Referrer-Policy", "no-referrer-when-downgrade");
    return res;
  }
  const to = new URL(`/link/go/${hash}`, req.url);
  if (r.clickId) to.searchParams.set("c", r.clickId);
  for (const [k, v] of req.nextUrl.searchParams) if (k !== "c") to.searchParams.append(k, v);
  const res = NextResponse.rewrite(to, { request: { headers: h } });
  res.headers.set("Cache-Control", "no-store");
  res.headers.set("X-Robots-Tag", "noindex");
  return res;
}

// 깨진 퍼센트 인코딩(%E0%A4%A 등)이 동적 세그먼트에 들어가면 Next 가 기본 400 화면을 낸다.
// 디코딩이 실패하는 주소는 없는 주소로 다시 써서 시안 404 화면(not-found.tsx)을 보인다.
export async function proxy(req: NextRequest) {
  // 콘솔 로그인 세션은 요청마다 여기서 한 번만 갱신하고, 바뀐 쿠키를 모든 응답(redirect, rewrite 포함)과 이어지는 서버 렌더에 싣는다
  const carry = await refreshSession(req);
  const res = carryToResponse(await route(req, carry), carry);
  logPage(req, res.status);
  return res;
}

// 접속 기록: 콘솔, 로그인, 위젯(/w) 과 고객 앱(/c) 화면 요청. 응답 뒤(waitUntil)에 쓴다. 미리 읽기(prefetch)는 사람의 접속이 아니라 뺀다.
// API 는 proxy 를 거치지 않으므로 각 라우트가 logged() 로 직접 쓴다. ponytail: 콘솔 워크스페이스는 slug 로 한 번 조회(프로세스 캐시)
const PAGE = /^\/(login|auth\/enter|console|w|c)(\/|$)/;
function logPage(req: NextRequest, status: number) {
  const path = req.nextUrl.pathname;
  const m = PAGE.exec(path);
  if (!m || req.headers.get("next-router-prefetch") || req.headers.get("purpose") === "prefetch") return;
  const console_ = m[1] !== "w" && m[1] !== "c";
  const slug = m[1] === "console" || m[1] === "w" ? path.split("/")[2] : "";
  waitUntil((async () => {
    const workspaceId = slug && slug !== "forbidden" ? await wsIdOfSlug(decodeURIComponent(slug)).catch(() => null) : null;
    await recordAccess(req, console_ ? "console" : "widget", { status, accountId: console_ ? sessionSub.get(req) ?? null : null, workspaceId });
  })());
}

async function route(req: NextRequest, carry: Awaited<ReturnType<typeof refreshSession>>) {
  try {
    decodeURIComponent(req.nextUrl.pathname);
  } catch {
    return NextResponse.rewrite(new URL("/_404-bad-encoding", req.url));
  }
  // 레거시 표: quiry.me 로 들어온 옛 문의 주소를 chat, lead 로 301 하고 줄마다 센다(옮기지 않는 설치 경로는 세기만)
  const leg = await legacyDecision((req.headers.get("host") ?? "").toLowerCase(), req.method, req.nextUrl.pathname, req.nextUrl.search, (p) => waitUntil(p));
  if (leg?.to) return NextResponse.redirect(leg.to, 301);
  // 내 정보는 언제나 quiry.me 의 패밀리 설정에서 연다(chat 에서 열거나 ?app=family 가 없으면 보낸다). 읽기 요청만
  const pr = req.method === "GET" || req.method === "HEAD" ? profileRedirect((req.headers.get("host") ?? "").toLowerCase(), req.nextUrl.pathname, req.nextUrl.search) : null;
  if (pr) return NextResponse.redirect(new URL(pr, req.url), 308);
  // 매뉴얼은 quiry.me 에서 연다(chat 에서 열면 보낸다). 읽기 요청만
  const dr = req.method === "GET" || req.method === "HEAD" ? docsRedirect((req.headers.get("host") ?? "").toLowerCase(), req.nextUrl.pathname, req.nextUrl.search) : null;
  if (dr) return NextResponse.redirect(dr, 308);
  const hm = req.nextUrl.pathname.match(HASH);
  if (hm && !RESERVED.has(hm[1]) && LINK_HOST.test(req.headers.get("host") ?? "")) return shortLink(req, hm[1]);
  // /en 아래는 html lang 을 en 으로 내기 위해 루트 레이아웃에 알린다
  const h = new Headers(req.headers);
  if (req.nextUrl.pathname === "/en" || req.nextUrl.pathname.startsWith("/en/")) h.set("x-path-locale", "en");
  else h.delete("x-path-locale");
  carryToRequest(h, carry);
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
// 한 단어 경로(/:hash)는 link.quiry.me 짧은 주소 때문에 넣는다. 다른 호스트에서는 아무것도 하지 않고 지나간다
export const config = { matcher: ["/login", "/auth/enter", "/c/:path*", "/w/:path*", "/console/:path*", "/en", "/en/:path*", "/channeltalk", "/docs/:path*", "/w.js", "/core.js", "/m.js", "/m/:path*", "/:hash([A-Za-z0-9]{6,12})"] };
