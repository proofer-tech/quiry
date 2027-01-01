import type { NextConfig } from "next";
type Redirect = Awaited<ReturnType<NonNullable<NextConfig["redirects"]>>>[number];

const config: NextConfig = {
  allowedDevOrigins: ["127.0.0.1"],
  // 로고와 내 사진 업로드(서버 액션) 본문 한도. 사진은 2MB 까지라 폼 여유를 둔다.
  experimental: { serverActions: { bodySizeLimit: "3mb" } },
  // 메일용 아바타 PNG 합성이 읽는 기본 그림을 함수 번들에 넣는다
  outputFileTracingIncludes: {
    "/api/avatar/[id]": ["./public/avatars/**"],
    // 약관 본문(마크다운)을 런타임에 읽는 페이지
    "/terms": ["./src/legal/**"], "/terms/dpa": ["./src/legal/**"], "/privacy": ["./src/legal/**"], "/console/[ws]/settings/legal": ["./src/legal/**"],
    // 매뉴얼 원고(마크다운)를 런타임에 읽는 페이지
    "/docs/[[...slug]]": ["./src/manual/**"], "/manual-md/[locale]/[slug]": ["./src/manual/**"], "/en/docs/[[...slug]]": ["./src/manual/**"],
  },
  // 옛 주소(quiry.vercel.app)로 들어온 콘솔과 로그인만 quiry.me 로 보낸다.
  // 고객 사이트에 심어 둔 /w.js, /w/*, /api/* 와 메일에 나간 링크(/api/*)는 그대로 열린다.
  async redirects() {
    const has = [{ type: "host" as const, value: "quiry.vercel.app" }];
    // lead.quiry.me 첫 화면은 워크스페이스 고르기(콘솔 입구, 같은 호스트의 /console)로 보낸다
    const leadHas = [{ type: "host" as const, value: "lead\\.(quiry\\.me|localhost)" }];
    const leadRoot = { source: "/", has: leadHas, destination: "/console", permanent: false };
    // 옛 /<ws>... 주소(북마크, 옛 메일 링크)는 /console/<ws>... 로 임시 이동(302). 영구(301)로 하면 브라우저가 기억한다
    const kskip = "(?!(?:_next|api|login|auth|console|brand|brands|fonts|landing|avatars|c|lead|family)(?:/|$))[^/.]+";
    const leadOld: Redirect[] = [
      { source: `/:ws(${kskip})`, destination: "/console/:ws" },
      { source: `/:ws(${kskip})/contacts/:id`, destination: "/console/:ws/contacts/:id" },
      { source: `/:ws(${kskip})/contacts/:id/consent.csv`, destination: "/console/:ws/contacts/:id/consent.csv" },
      { source: `/:ws(${kskip})/:page(fields|import)`, destination: "/console/:ws/:page" },
    ].map((r) => ({ ...r, has: leadHas, permanent: false }));
    // form.quiry.me(로컬은 form.localhost)의 /docs 와 그 하위는 본 사이트의 폼 설치 장으로 영구 이동(308)
    const formHas = [{ type: "host" as const, value: "form\\.(quiry\\.me|localhost)" }];
    const formDocs = ["/docs", "/docs/:path*"].map((source) => ({ source, has: formHas, destination: "https://quiry.me/docs/form-install", permanent: true }));
    const old = ["/login", "/auth/:path*", "/console/:path*"].map((source) => ({ source, has, destination: `https://quiry.me${source}`, permanent: true }));
    return [...old, { source: "/", has, destination: "https://quiry.me/", permanent: true }, ...formDocs, ...leadOld, leadRoot] as Redirect[];
  },
  // 매뉴얼 장의 마크다운 원문(/docs/<장>.md, /en/docs/<장>.md)
  async rewrites() {
    // form.quiry.me(로컬은 form.localhost): 같은 앱의 /form 아래 화면으로 다시 쓴다. 정적 파일, api, 로그인은 그대로 둔다.
    const has = [{ type: "host" as const, value: "form\\.(quiry\\.me|localhost)" }];
    const skip = "(?!(?:_next|api|login|auth|console|brand|brands|fonts|landing|avatars|c|form)(?:/|$))[^/.]+";
    // 콘솔은 /console/<ws>/... 아래다. 서브도메인 루트의 옛 콘솔 경로(/<ws>...)는 더 이상 이동시키지 않는다.
    const form = [
      { source: "/", destination: "/form" },
      { source: "/en", destination: "/form/en" },
      { source: "/tally", destination: "/form/tally" },
      { source: "/f/:id", destination: "/form/f/:id" },
      { source: "/console/:ws/f/:id", destination: "/form/:ws/f/:id" },
      { source: "/console/:ws/f/:id/:tab(responses|settings)", destination: "/form/:ws/f/:id/:tab" },
      { source: "/console/:ws/f/:id/responses/csv", destination: "/form/:ws/f/:id/responses/csv" },
      { source: "/console/:ws/:site/archive", destination: "/form/:ws/:site/archive" },
      { source: "/console/:ws/:site/install", destination: "/form/:ws/:site/install" },
      { source: "/console/:ws/:site", destination: "/form/:ws/:site" },
      { source: "/console/:ws", destination: "/form/:ws" },
    ].map((r) => ({ ...r, has }));
    // link.quiry.me(로컬은 link.localhost): 랜딩과 콘솔은 /link 아래로 다시 쓴다. 짧은 주소(/<hash>)는 proxy.ts 가 클릭을 기록하고 이동시킨다.
    const linkHas = [{ type: "host" as const, value: "link\\.(quiry\\.me|localhost)" }];
    const lskip = "(?!(?:_next|api|login|auth|console|brand|brands|fonts|landing|avatars|c|link)(?:/|$))[^/.]+";
    // send.quiry.me(로컬은 send.localhost): 센드 콘솔과 받는 사람 화면(수신 거부)은 /send 아래로 다시 쓴다.
    const sendHas = [{ type: "host" as const, value: "send\\.(quiry\\.me|localhost)" }];
    const sskip = "(?!(?:_next|api|login|auth|console|brand|brands|fonts|landing|avatars|c|send|u)(?:/|$))[^/.]+";
    const send = [
      { source: "/", destination: "/send" },
      { source: "/en", destination: "/send/en" },
      { source: "/u/:token", destination: "/send/u/:token" },
      // 콘솔은 /console/<ws> 아래로 묶는다(/console 자체는 공용 워크스페이스 입구가 그대로 연다)
      { source: "/console/:ws", destination: "/send/:ws" },
      { source: "/console/:ws/:page(templates|sms)", destination: "/send/:ws/:page" },
      { source: "/console/:ws/s/:id", destination: "/send/:ws/s/:id" },
      { source: "/console/:ws/s/:id/archive", destination: "/send/:ws/s/:id/archive" },
    ].map((r) => ({ ...r, has: sendHas }));
    // term.quiry.me(로컬은 term.localhost): 약관과 동의 콘솔은 /term 아래로 다시 쓴다.
    const termHas = [{ type: "host" as const, value: "term\\.(quiry\\.me|localhost)" }];
    // w(위젯 iframe)와 m(모듈 파일)을 빼지 않으면 두 마디 경로가 공개 약관 규칙에 잡혀 이 호스트에서 문의 위젯이 404 가 된다
    const tskip = "(?!(?:_next|api|login|auth|console|brand|brands|fonts|landing|avatars|c|w|m|term)(?:/|$))[^/.]+";
    const term = [
      { source: "/", destination: "/term" },
      { source: "/en", destination: "/term/en" },
      // 콘솔은 /console/<ws> 아래로 묶는다(/console 자체는 공용 워크스페이스 입구가 그대로 연다)
      { source: "/console/:ws", destination: "/term/:ws" },
      { source: "/console/:ws/i/:id", destination: "/term/:ws/i/:id" },
      // 공개 약관 목록(로그인 없음). 항목 키는 template_key 4종과 uuid 뿐이라 terms 와 겹치지 않는다
      { source: `/:ws(${tskip})/terms`, destination: "/term/p/:ws/terms" },
      // 공개 약관(로그인 없음): /<ws>/<항목>[/<버전>]
      { source: `/:ws(${tskip})/:item/:ver*`, destination: "/term/p/:ws/:item/:ver*" },
    ].map((r) => ({ ...r, has: termHas }));
    // lead.quiry.me(로컬은 lead.localhost): 고객 목록, 상세, 필드와 태그, 가져오기와 내보내기는 /lead 아래로 다시 쓴다.
    const leadHas = [{ type: "host" as const, value: "lead\\.(quiry\\.me|localhost)" }];
    const lead = [
      { source: "/console/:ws", destination: "/lead/:ws" },
      { source: "/console/:ws/contacts/:id", destination: "/lead/:ws/contacts/:id" },
      { source: "/console/:ws/contacts/:id/consent.csv", destination: "/lead/:ws/contacts/:id/consent.csv" },
      { source: "/console/:ws/:page(fields|import)", destination: "/lead/:ws/:page" },
    ].map((r) => ({ ...r, has: leadHas }));
    const link = [
      { source: "/", destination: "/link" },
      { source: "/en", destination: "/link/en" },
      { source: "/:hash([A-Za-z0-9]{6,12})/:file(qr\\.png|qr\\.svg)", destination: "/link/qr/:hash/:file" },
      { source: "/console/:ws/links", destination: "/link/:ws/links" },
      { source: "/console/:ws/links/:id", destination: "/link/:ws/links/:id" },
    ].map((r) => ({ ...r, has: linkHas }));
    return {
      beforeFiles: [...form, ...link, ...send, ...term, ...lead],
      afterFiles: [{ source: "/docs/:slug.md", destination: "/manual-md/ko/:slug" }, { source: "/en/docs/:slug.md", destination: "/manual-md/en/:slug" }],
      fallback: [],
    };
  },
  async headers() {
    return [
      ...["/w.js", "/core.js", "/m.js", "/m/:name.js"].map((source) => ({
        source,
        headers: [
          { key: "Cache-Control", value: "public, max-age=600, s-maxage=3600, stale-while-revalidate=86400" },
          { key: "Access-Control-Allow-Origin", value: "*" },
        ],
      })),
      { source: "/api/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex" }] },
      // MCP OAuth 동의 화면: 다른 사이트가 iframe 으로 띄워 허용 버튼을 누르게 하는 클릭재킹 방지
      {
        source: "/api/oauth/authorize",
        headers: [{ key: "X-Frame-Options", value: "DENY" }, { key: "Content-Security-Policy", value: "frame-ancestors 'none'" }, { key: "Cache-Control", value: "no-store" }],
      },
      {
        source: "/console/:path*",
        headers: [{ key: "X-Frame-Options", value: "DENY" }, { key: "X-Robots-Tag", value: "noindex" }],
      },
    ];
  },
};

export default config;
