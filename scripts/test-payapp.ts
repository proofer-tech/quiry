// 통보 검증과 결제 요청 플래그 시험. 실행: npx -y tsx scripts/test-payapp.ts
import { payappEnabled, requestPayment, verifyNotice } from "../src/lib/payapp";
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
const env = { PAYAPP_LINKKEY: "k", PAYAPP_LINKVAL: "v", PAYAPP_USERID: "u", PAYAPP_ENABLED: "1" };
ok(verifyNotice({ linkkey: "k", linkval: "v" }, env), "linkkey, linkval 이 맞으면 통과");
ok(!verifyNotice({ linkkey: "k", linkval: "x" }, env) && !verifyNotice({}, env), "틀리거나 없으면 거부");
ok(!verifyNotice({ linkkey: "", linkval: "" }, {}), "키 설정이 없으면 빈 값도 거부");
ok(!payappEnabled({ ...env, PAYAPP_ENABLED: undefined }) && !payappEnabled({ PAYAPP_ENABLED: "1" }), "플래그나 키가 없으면 꺼짐");
requestPayment({ ws: "w", kind: "pack", goodname: "g", price: 4900, phone: "0", feedbackUrl: "u" }, {}).then((r) => ok(!r.ok && r.error === "flag_off", "꺼져 있으면 요청하지 않는다"));
