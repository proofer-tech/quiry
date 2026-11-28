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
  "https://*.vercel.app",
  "http://localhost:*",
  "http://127.0.0.1:*",
].join(" ");

const config: NextConfig = {
  allowedDevOrigins: ["127.0.0.1"],
  // 테마 편집기의 로고 업로드(서버 액션) 본문 한도
  experimental: { serverActions: { bodySizeLimit: "2mb" } },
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
      {
        source: "/console/:path*",
        headers: [{ key: "X-Frame-Options", value: "DENY" }, { key: "X-Robots-Tag", value: "noindex" }],
      },
    ];
  },
};

export default config;
