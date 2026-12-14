// 마이그레이션 파일 이름의 버전 접두사(앞 14자리)가 겹치면 Supabase CLI가 충돌하므로 실패시킨다
import { readdirSync } from "node:fs";
const dir = process.argv[2] ?? new URL("../supabase/migrations/", import.meta.url).pathname;
const seen = new Map();
for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql"))) {
  const v = f.slice(0, 14);
  seen.set(v, [...(seen.get(v) ?? []), f]);
}
const dup = [...seen].filter(([, fs]) => fs.length > 1);
if (dup.length) { for (const [v, fs] of dup) console.error(`버전 ${v} 중복: ${fs.join(", ")}`); process.exit(1); }
console.log("migration versions unique");
