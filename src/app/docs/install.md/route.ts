import { readManual } from "@/lib/manual";

// AI 가 읽는 설치 문서 원문. 매뉴얼 install 장과 같은 원고를 마크다운 그대로 내보낸다.
export const GET = () => new Response(readManual("install", "ko"), { headers: { "content-type": "text/markdown; charset=utf-8", "cache-control": "public, max-age=300" } });
