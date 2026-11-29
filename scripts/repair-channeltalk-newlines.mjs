// 이관된 채널톡 마지막 메시지(:last)의 줄바꿈을 같은 대화의 :transcript 에서 되살린다. --apply 가 없으면 건수만 센다.
import { createClient } from "@supabase/supabase-js";
import { restoreLines } from "./channeltalk-lines.mjs";
const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const { data, error } = await sb.from("messages").select("id,source_id,conversation_id,body").eq("source", "channeltalk");
if (error) throw error;
const pane = new Map(data.filter((m) => m.source_id.endsWith(":transcript")).map((m) => [m.conversation_id, m.body]));
let fixed = 0, already = 0, miss = 0;
for (const m of data.filter((m) => m.source_id.endsWith(":last"))) {
  const b = m.body.includes("\n") ? m.body.replace(/\n\s*\n+/g, "\n") : restoreLines(m.body, pane.get(m.conversation_id));
  if (m.body.includes("\n") && b === m.body) { already++; continue; }
  if (!b || b === m.body) { miss++; continue; }
  fixed++;
  if (process.argv.includes("--apply")) {
    console.log("OLD", m.id, JSON.stringify(m.body));
    const u = await sb.from("messages").update({ body: b }).eq("id", m.id);
    if (u.error) throw u.error;
  }
}
console.log({ total: data.length, last: fixed + already + miss, fixed, already, miss });
