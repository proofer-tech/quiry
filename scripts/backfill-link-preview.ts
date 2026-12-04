// 이관된 메시지에 첫 링크의 link 첨부를 채운다. 링크가 없으면 건드리지 않고, link 가 이미 있으면 favicon 이 없을 때(--refetch-favicon 이면 있어도) 다시 받아 그 자리를 바꾸고, 없으면 기존 attachments 뒤에 더한다.
// 실행: npx -y tsx --conditions=react-server --env-file=.env.local scripts/backfill-link-preview.ts [고객 이름 일부] [--dry] [--refetch-favicon]
import { db } from "../src/lib/db";
import { fetchLink, firstUrl } from "../src/lib/og";
import type { Attachment } from "../src/lib/attachments";

const dry = process.argv.includes("--dry"), refetch = process.argv.includes("--refetch-favicon");
const who = process.argv.slice(2).find((x) => !x.startsWith("--"));
let ids: string[] | null = null;
if (who) {
  const cs = await db().from("contacts").select("id").ilike("name", `%${who}%`);
  const cv = await db().from("conversations").select("id").in("contact_id", (cs.data ?? []).map((c) => c.id));
  ids = (cv.data ?? []).map((c) => c.id);
}
let q = db().from("messages").select("id,body,attachments").neq("kind", "note").like("body", "%http%");
if (ids) q = q.in("conversation_id", ids);
let n = 0;
for (const m of ((await q).data ?? []) as { id: string; body: string; attachments: Attachment[] }[]) {
  const u = firstUrl(m.body);
  const old = m.attachments.find((a) => a.type === "link");
  if (!u || (old && "favicon" in old && !refetch)) continue;
  const l = await fetchLink(u, 8000);
  console.log(m.id.slice(0, 8), u, l ? `카드 ${l.title ?? ""}` : "건너뜀");
  // --refetch-favicon: 이미 있는 카드는 favicon 만 바꾼다(나머지 필드는 그대로)
  const next = refetch && old && l ? { ...old, ...(l.favicon ? { favicon: l.favicon } : {}) } as Attachment : l;
  if (old && "favicon" in old && next && (next as { favicon?: string }).favicon === (old as { favicon?: string }).favicon) { console.log("  파비콘 같음"); continue; }
  if (refetch && old) console.log("  파비콘", (old as { favicon?: string }).favicon, "->", (next as { favicon?: string } | null)?.favicon);
  if (!next || dry) continue;
  const r = await db().from("messages").update({ attachments: old ? m.attachments.map((a) => (a === old ? next : a)) : [...m.attachments, next] }).eq("id", m.id);
  if (r.error) throw r.error;
  n++;
}
console.log("채운 메시지", n);
