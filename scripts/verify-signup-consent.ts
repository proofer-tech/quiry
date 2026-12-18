// 가입 동의가 공개 경로로 사이트 quiry 에 남는지 실제 DB 에서 확인한다(개발용). 사용: tsx scripts/verify-signup-consent.ts <계정 id>
import { recordSignupConsent } from "../src/lib/legal-data";
import { db } from "../src/lib/db";
import { QUIRY_LEGAL_ITEMS } from "../src/lib/legal";
const id = process.argv[2] ?? crypto.randomUUID();
const before = await db().from("terms_acceptances").select("*", { count: "exact", head: true }).eq("account_id", id);
await recordSignupConsent(id);
const after = await db().from("terms_acceptances").select("*", { count: "exact", head: true }).eq("account_id", id);
const c = await db().from("contacts").select("id,external_id,workspace_id").eq("external_id", id);
const k = await db().from("consents").select("item_id,status,text_id,updated_at").eq("contact_id", c.data?.[0]?.id ?? "");
console.log(JSON.stringify({ id, terms_acceptances: [before.count, after.count], contact: c.data, consents: k.data, items: QUIRY_LEGAL_ITEMS }, null, 1));
