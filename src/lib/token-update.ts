// api_token.updated 이벤트 본문. 콘솔과 MCP 가 같은 형식으로 남긴다: 바뀐 항목 이름(changed)과 그 항목의 이전 값, 이후 값.
type Fields = { name: string; permission_keys: string[] };
export function tokenUpdatePayload(cur: Fields, next: Fields) {
  const before: Partial<Fields> = {}, after: Partial<Fields> = {};
  if (cur.name !== next.name) { before.name = cur.name; after.name = next.name; }
  if (cur.permission_keys.length !== next.permission_keys.length || cur.permission_keys.some((k) => !next.permission_keys.includes(k))) { before.permission_keys = cur.permission_keys; after.permission_keys = next.permission_keys; }
  return { changed: Object.keys(after), before, after };
}
