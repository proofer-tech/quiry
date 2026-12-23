// 운영자 전용: 연결을 되돌린다(사이트와 그 사이트로 받은 것을 임시 워크스페이스로 돌리고 연결 전 상태로).
// 실행: DIRA_ENV 등으로 SUPABASE_URL, SUPABASE_SECRET_KEY 를 준 뒤 npx tsx --conditions=react-server scripts/claim-undo.ts <claimable id>
import { claimUndo } from "../src/lib/claimable";

const id = process.argv[2];
if (!id || !/^[0-9a-f-]{36}$/.test(id)) { console.error("usage: claim-undo.ts <claimable id>"); process.exit(1); }
console.log(JSON.stringify(await claimUndo(id, process.env.USER ?? "operator")));
