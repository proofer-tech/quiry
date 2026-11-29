import { getPublicOrigin, metadataCorsOptionsRequestHandler } from "mcp-handler";

export const dynamic = "force-dynamic";

// RFC 8414. 인가(authorization_endpoint)와 토큰 발급(token_endpoint)은 MCP OAuth 2/2 에서 구현한다.
export function GET(req: Request) {
  const o = getPublicOrigin(req);
  return Response.json({
    issuer: o,
    authorization_endpoint: `${o}/api/oauth/authorize`,
    token_endpoint: `${o}/api/oauth/token`,
    registration_endpoint: `${o}/api/oauth/register`,
    client_id_metadata_document_supported: true,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none", "client_secret_post", "client_secret_basic"],
  }, { headers: { "Access-Control-Allow-Origin": "*" } });
}
export const OPTIONS = metadataCorsOptionsRequestHandler();
