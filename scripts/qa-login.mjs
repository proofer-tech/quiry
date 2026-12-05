// 로컬 QA DB(scripts/qa-local.sh up) 전용: 시험 계정을 만들고 proofer 워크스페이스 소유자로 둔 뒤, 브라우저로 열면 로그인되는 주소를 낸다.
// 사용: node scripts/qa-login.mjs [host] [next]   예) node scripts/qa-login.mjs http://link.localhost:3031 /proofer/links
// 메일을 보내지 않는다(관리 API 의 generateLink 로 토큰만 받는다). 운영 키로는 돌지 않게 로컬 주소만 받는다.
import { execSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";

const env = Object.fromEntries(execSync("supabase status -o env", { cwd: process.env.QA_DIR ?? "/tmp/quiry-qa" }).toString().split("\n")
  .map((l) => l.match(/^(\w+)="(.*)"$/)).filter(Boolean).map((m) => [m[1], m[2]]));
if (!/^http:\/\/127\.0\.0\.1:/.test(env.API_URL)) throw new Error("local only");
const sb = createClient(env.API_URL, env.SECRET_KEY ?? env.SERVICE_ROLE_KEY, { auth: { persistSession: false } });
// 이미 소유자가 있으면 그 계정으로 들어간다(다른 워커와 같은 로컬 DB 를 쓰므로 소유자를 바꾸지 않는다)
const { data: ws } = await sb.from("workspaces").select("id,owner_account_id").eq("slug", "proofer").single();
const owner = ws.owner_account_id ? (await sb.from("accounts").select("email").eq("id", ws.owner_account_id).single()).data : null;
const email = process.env.QA_EMAIL ?? owner?.email ?? "qa@quiry.local";
const host = process.argv[2] ?? "http://localhost:3031", next = process.argv[3] ?? "/console";
const { data: link, error } = await sb.auth.admin.generateLink({ type: "magiclink", email });
if (error) throw error;
const uid = link.user.id;
if (!owner) {
  await sb.from("accounts").upsert({ id: uid, email, name: "QA" }, { onConflict: "id", ignoreDuplicates: true });
  await sb.from("workspaces").update({ owner_account_id: uid }).eq("id", ws.id).is("owner_account_id", null);
  await sb.from("memberships").upsert({ workspace_id: ws.id, account_id: uid, status: "active" }, { onConflict: "workspace_id,account_id" });
}
console.log(`${host}/auth/callback?token_hash=${link.properties.hashed_token}&type=magiclink&next=${encodeURIComponent(next)}`);
