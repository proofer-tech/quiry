// Realtime 서비스를 한 번 깨워 realtime 스키마 마이그레이션이 돌게 한다(개발용)
import { createClient } from "@supabase/supabase-js";
const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY);
const ch = sb.channel("ping", { config: { private: false } });
ch.subscribe((s) => {
  console.log("status", s);
  if (s === "SUBSCRIBED" || s === "CHANNEL_ERROR" || s === "TIMED_OUT") { sb.removeAllChannels(); process.exit(0); }
});
setTimeout(() => { console.log("timeout"); process.exit(0); }, 15000);
