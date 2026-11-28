// 저장된 widgets.favicon 을 메일용 favicon_png 로 한 번 변환한다.
// 실행: npx -y tsx --conditions=react-server --env-file=.env.local scripts/backfill-favicon-png.ts
import { db } from "../src/lib/db";
import { toMailPng } from "../src/lib/favicon";

const { data } = await db().from("widgets").select("id,name,favicon").not("favicon", "is", null).is("favicon_png", null);
for (const w of (data ?? []) as { id: string; name: string; favicon: string }[]) {
  const png = await toMailPng(w.favicon);
  if (png) await db().from("widgets").update({ favicon_png: png }).eq("id", w.id);
  console.log(w.name, w.favicon.slice(5, 20), png ? "ok" : "비움");
}
