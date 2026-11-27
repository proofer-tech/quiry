import type { NextConfig } from "next";

// 위젯 iframe 을 띄워도 되는 사이트. sites 테이블의 origins 와 맞춘다.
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
].join(" ");

const config: NextConfig = {
  async headers() {
    return [
      {
        source: "/embed",
        headers: [{ key: "Content-Security-Policy", value: `frame-ancestors ${FRAME_ANCESTORS}` }],
      },
      {
        source: "/widget.js",
        headers: [
          { key: "Cache-Control", value: "public, max-age=300, s-maxage=300" },
          { key: "Access-Control-Allow-Origin", value: "*" },
        ],
      },
      {
        source: "/admin/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Robots-Tag", value: "noindex" },
        ],
      },
    ];
  },
};

export default config;
