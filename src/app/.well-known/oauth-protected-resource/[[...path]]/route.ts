import { generateProtectedResourceMetadata, getPublicOrigin, metadataCorsOptionsRequestHandler } from "mcp-handler";

export const dynamic = "force-dynamic";

// RFC 9728. 접미사 없는 주소와 /api/mcp 접미사 주소 모두 MCP 엔드포인트를 보호 자원으로 알린다.
// 인증 서버는 같은 출처의 /.well-known/oauth-authorization-server 다.
export function GET(req: Request) {
  const origin = getPublicOrigin(req);
  return Response.json(generateProtectedResourceMetadata({ authServerUrls: [origin], resourceUrl: `${origin}/api/mcp` }), { headers: { "Access-Control-Allow-Origin": "*" } });
}
export const OPTIONS = metadataCorsOptionsRequestHandler();
