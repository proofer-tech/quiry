// 지급 실패 알림 문구(5b3b82d0): 운영자에게는 결제번호, 워크스페이스, 금액, 내부 오류. 비밀값과 전화번호는 없고, 고객 문구에는 내부 오류가 없다. 실행: npx -y tsx scripts/test-payapp-alert.ts
import { alertKey, customerAlert, operatorAlert } from "../src/lib/payapp-alert";
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
const raw = { var1: "w:pack", price: "24200", recvphone: "01012345678", buyerPhone: "01099998888", linkkey: "LK", linkval: "LV", hash: "HH", encBill: "EB" };
const n = { id: 7, mul_no: "M77", error: "insert or update on table credit_buckets violates foreign key", raw };
const op = operatorAlert(n, "고객사");
const text = JSON.stringify(op);
ok(text.includes("M77") && text.includes("고객사") && text.includes("24,200원") && text.includes("violates foreign key"), "운영자 알림: 결제번호, 워크스페이스 이름, 금액, 내부 오류");
ok(!/LK|LV|HH|EB|01012345678|01099998888/.test(text), "비밀값과 전화번호는 싣지 않는다");
ok(operatorAlert({ ...n, raw: {} , mul_no: null }, null).lines.join().includes("찾지 못함") && operatorAlert({ ...n, raw: null, mul_no: null }, null).title.includes("통보 7"), "var1 이 없고 워크스페이스를 못 찾아도 만들어진다");
const cu = JSON.stringify(customerAlert());
ok(!cu.includes("violates") && !cu.includes("credit_buckets") && cu.includes("크레딧 반영을 확인하고 있어요") && cu.includes("문의"), "고객 문구에는 내부 오류가 없고 문의 방법이 있다");
const en = JSON.stringify(customerAlert("en"));
ok(!/[가-힣]/.test(en) && en.includes("checking your credits"), "en 고객 알림은 영어");
ok(alertKey(n) === alertKey({ ...n, id: 99 }) && alertKey({ ...n, mul_no: null }) === "payapp:7", "같은 결제의 재전송은 같은 키(한 번만), mul_no 가 없으면 통보 번호");
console.log("ok");
