// 탈퇴 예약 계정을 30일 안에 되돌리는 운영 스크립트(화면 없음).
// 실행: SUPABASE_URL=... SUPABASE_SECRET_KEY=... npx -y tsx --conditions=react-server scripts/restore-account.ts <email>
// deleted_at 비우기, 멤버십 되살리기, 로그인 차단 해제. 끊긴 API 토큰은 되살리지 않는다(다시 발급).
import { db, must } from "../src/lib/db";
import { restoreAccount } from "../src/lib/privacy";

const email = (process.argv[2] ?? "").trim().toLowerCase();
if (!email) throw new Error("사용법: restore-account.ts <email>");
const a = must(await db().from("accounts").select("id,deleted_at").eq("email", email).maybeSingle()) as { id: string; deleted_at: string | null } | null;
if (!a) throw new Error(`계정 없음: ${email}`);
if (!a.deleted_at) throw new Error("탈퇴 예약 상태가 아니에요");
await restoreAccount(a.id);
console.log(`복구 완료: ${email} (${a.id})`);
