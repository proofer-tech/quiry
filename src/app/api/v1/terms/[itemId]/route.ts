import { loadLegalTexts } from "@/lib/legal-data";
import { pickEdition, type Edition } from "@/lib/legal-edition";
import { kstToday } from "@/lib/term-public";
import { logged } from "@/lib/access-log";

export const dynamic = "force-dynamic";

// 공개 약관 판 조회(인증 없음). GET /api/v1/terms/<항목 id>
// -> { item_id, current: Ver|null, upcoming: Ver[], previous: Ver[] }   Ver = { text_id, version, effective_on, posted_on }
// 배포한 버전만 나오고 본문과 deploy_note 는 싣지 않는다(읽는 열은 TEXT_COLS + posted_on). 브라우저에서도 부를 수 있게 CORS 를 연다.
// ponytail: 요청마다 쿼리 1회. 트래픽이 늘면 짧은 TTL 캐시
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const H = { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=60" };
const ver = (e: Edition) => ({ text_id: e.text.id, version: e.text.version, effective_on: e.effective, posted_on: e.date });

async function GET_(_req: Request, ctx: { params: Promise<{ itemId: string }> }) {
  const { itemId } = await ctx.params;
  if (!UUID.test(itemId)) return Response.json({ error: "bad_request", message: "itemId must be a uuid." }, { status: 400, headers: H });
  const list = pickEdition(await loadLegalTexts(itemId.toLowerCase()), kstToday(new Date())).list;
  if (!list.length) return Response.json({ error: "not_found", message: "No published version for this item." }, { status: 404, headers: H });
  const of = (s: Edition["state"]) => list.filter((e) => e.state === s).map(ver);
  return Response.json({ item_id: itemId.toLowerCase(), current: of("current")[0] ?? null, upcoming: of("upcoming"), previous: of("past") }, { headers: H });
}

export const GET = logged("api", GET_);