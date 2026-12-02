import type { NextConfig } from "next";

// 위젯 iframe(/w/...)을 띄워도 되는 사이트. 워크스페이스가 프루퍼 하나라 정적 목록으로 둔다.
// 위젯별 allowed_origins 는 설정 화면에서 관리하고, 새 도메인은 여기에도 더한다.
const FRAME_ANCESTORS = [
  "'self'",
  "https://proofer.tech",
  "https://*.proofer.tech",
  "https://hravengers.co.kr",
  "https://*.hravengers.co.kr",
  "https://pofol.works",
  "https://*.pofol.works",
  "https://convoke.space",
  "https://*.convoke.space",
  "https://*.vercel.app",
  "http://localhost:*",
  "http://127.0.0.1:*",
].join(" ");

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
    return ["/login", "/auth/:path*", "/console/:path*"].map((source) => ({ source, has, destination: `https://quiry.me${source}`, permanent: true }))
      .concat([{ source: "/", has, destination: "https://quiry.me/", permanent: true }]);
  },
  // 매뉴얼 장의 마크다운 원문(/docs/<장>.md, /en/docs/<장>.md)
  async rewrites() {
    return [{ source: "/docs/:slug.md", destination: "/manual-md/ko/:slug" }, { source: "/en/docs/:slug.md", destination: "/manual-md/en/:slug" }];
  },
  async headers() {
    return [
      { source: "/w/:path*", headers: [{ key: "Content-Security-Policy", value: `frame-ancestors ${FRAME_ANCESTORS}` }] },
      {
        source: "/w.js",
        headers: [
          { key: "Cache-Control", value: "public, max-age=600, s-maxage=3600, stale-while-revalidate=86400" },
          { key: "Access-Control-Allow-Origin", value: "*" },
        ],
      },
      { source: "/api/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex" }] },
      {
        source: "/console/:path*",
        headers: [{ key: "X-Frame-Options", value: "DENY" }, { key: "X-Robots-Tag", value: "noindex" }],
      },
    ];
  },
};

export default config;
