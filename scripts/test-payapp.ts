// PayApp v2 시험: 통보 hash 검증, 플래그 꺼짐(fetch 호출 없음), 가짜 응답으로 요청 인자 확인, 비밀값 비노출. 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-payapp.ts
import { createHash } from "node:crypto";
import { requestCardRegistration } from "../src/lib/payapp-card";
import { billDelete, billPay, billRequest, payappEnabled, payappDate, decryptBill, encryptBill, requestPayment, sanitizeNotice, verifyNotice } from "../src/lib/payapp";
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const env = { PAYAPP_LINKKEY: "KEYSECRET", PAYAPP_LINKVAL: "VALSECRET", PAYAPP_USERID: "u", PAYAPP_REQUESTKEY: "RQSECRET", PAYAPP_BILLKEY_SECRET: "BK", PAYAPP_ENABLED: "1", BUSINESS_PAY_ENABLED: "1" };
const rd = "20261225120000";
const good = { userid: "u", linkkey: "KEYSECRET", linkval: "VALSECRET", responsedate: rd, hash: sha("u" + rd + "RQSECRET") };
ok(verifyNotice(good, env) && verifyNotice({ ...good, hash: good.hash.toUpperCase() }, env), "userid, linkkey, linkval, hash 가 맞으면 통과");
ok(!verifyNotice({ ...good, hash: sha("x") }, env) && !verifyNotice({ ...good, responsedate: "20261225120001" }, env), "hash 가 틀리거나 일시가 바뀌면 거부");
ok(!verifyNotice({ ...good, userid: "z" }, env) && !verifyNotice({ ...good, linkval: "x" }, env) && !verifyNotice({}, env), "다른 값이나 빈 통보는 거부");
ok(!verifyNotice({ linkkey: "", linkval: "", hash: "", responsedate: "" }, {}), "키 설정이 없으면 빈 값도 거부");
ok(!verifyNotice(good, { ...env, PAYAPP_REQUESTKEY: undefined }), "requestkey 가 없으면 거부");
ok(!payappEnabled({ ...env, PAYAPP_ENABLED: undefined }) && !payappEnabled({ PAYAPP_ENABLED: "1" }) && !payappEnabled({ ...env, PAYAPP_REQUESTKEY: undefined }), "플래그나 키(requestkey 포함)가 없으면 꺼짐");
ok(/^\d{14}$/.test(payappDate()), "requestdate 는 14자리");

let calls: { url: string; p: URLSearchParams }[] = [];
const fake = (body: string) => (async (url: any, init: any) => { calls.push({ url: String(url), p: new URLSearchParams(init.body) }); return new Response(body); }) as typeof fetch;
(async () => {
  const off = { ...env, PAYAPP_ENABLED: undefined };
  const rs = [
    await requestPayment({ ws: "w", kind: "pack", goodname: "g", price: 4900, phone: "010", feedbackUrl: "u" }, off, fake("state=1")),
    await billRequest({ buyerName: "n", buyerPhone: "010", feedbackUrl: "u" }, off, fake("state=1")),
    await billPay({ encBill: "e", goodname: "g", price: 4900, phone: "010" }, off, fake("state=1")),
    await billDelete({ encBill: "e" }, off, fake("state=1")),
  ];
  ok(rs.every((r) => !r.ok && r.error === "flag_off") && calls.length === 0, "꺼져 있으면 어떤 함수도 fetch 를 부르지 않는다");

  await billPay({ encBill: "ENC", goodname: "g", price: 4900, phone: "010", var1: "w:pack" }, env, fake("state=1&errorMessage=&errno=00000&CSTURL=https%3A%2F%2Fr&price=4900&mul_no=77"));
  const c = calls[0];
  ok(c.url === "https://api.payapp.kr/oapi/v2" && c.p.get("cmd") === "billPay", "v2 주소로 billPay");
  ok(/^\d{14}$/.test(c.p.get("requestdate")!) && c.p.get("hash") === sha("u" + c.p.get("requestdate") + "RQSECRET"), "requestdate 와 hash = sha256(userid+requestdate+requestkey)");
  ok(c.p.get("recvphone") === "010" && c.p.get("checkretry") === "y" && c.p.get("encBill") === "ENC" && c.p.get("linkkey") === "KEYSECRET", "recvphone, checkretry=y, encBill, linkkey");
  const pay = await billPay({ encBill: "ENC", goodname: "g", price: 4900, phone: "010" }, env, fake("state=1&CSTURL=https%3A%2F%2Fr&price=4900&mul_no=77"));
  ok(pay.ok && pay.mul_no === "77" && pay.receiptUrl === "https://r", "billPay 응답 해석");
  await billDelete({ encBill: "ENC" }, env, fake("state=1"));
  const d = calls[calls.length - 1].p;
  ok(d.get("cmd") === "billDelete" && d.get("hash") === sha("u" + d.get("requestdate") + "RQSECRET") && d.get("encBill") === "ENC", "billDelete 서명");
  const br = await billRequest({ buyerName: "n", buyerPhone: "010", feedbackUrl: "https://f", var1: "w:card" }, env, fake("state=1&payurl=https%3A%2F%2Fwww.payapp.kr%2FBILL%2FA1"));
  const b = calls[calls.length - 1].p;
  ok(br.ok && br.payurl === "https://www.payapp.kr/BILL/A1" && b.get("cmd") === "billRequest" && b.get("buyerPhone") === "010" && b.get("feedbackurl") === "https://f" && !b.has("hash"), "billRequest 인자와 payurl");
  await requestPayment({ ws: "w", kind: "pack", goodname: "g", price: 4900, phone: "010", feedbackUrl: "u" }, env, fake("state=1&payurl=p&mul_no=1"));
  const pr = calls[calls.length - 1];
  ok(pr.url.endsWith("/oapi/v2") && pr.p.get("checkretry") === "y" && pr.p.get("recvphone") === "010", "payrequest 도 v2 주소와 checkretry");

  const n = calls.length;
  const e1 = await billPay({ encBill: "ENC", goodname: "g", price: 4900, phone: "" }, env, fake("state=1"));
  const e2 = await requestPayment({ ws: "w", kind: "pack", goodname: "g", price: 4900, phone: "", feedbackUrl: "u" }, env, fake("state=1"));
  ok(!e1.ok && e1.error === "recvphone_required" && !e2.ok && calls.length === n, "recvphone 이 비면 요청하지 않고 오류");
  const leak = await billPay({ encBill: "ENC", goodname: "g", price: 4900, phone: "010" }, env, fake("state=0&errorMessage=bad+KEYSECRET+ENC+RQSECRET"));
  ok(!leak.ok && !/KEYSECRET|ENC|RQSECRET|VALSECRET/.test(leak.error), "오류 메시지에 비밀값이 없다");
  const net = await billDelete({ encBill: "ENC" }, env, (async () => { throw new Error("connect KEYSECRET"); }) as typeof fetch);
  ok(!net.ok && net.error === "payapp_network", "네트워크 오류는 코드만");

  // 카드 등록: 소유자만, 결제창 주소 반환
  const nb = calls.length;
  const no = await requestCardRegistration({ isOwner: false, workspaceId: "w1" }, { buyerName: "kim", buyerPhone: "010-1111-2222" }, env, fake("state=1&payurl=x"));
  ok(!no.ok && no.error === "forbidden" && calls.length === nb, "소유자가 아니면 거절하고 요청하지 않는다");
  const yes = await requestCardRegistration({ isOwner: true, workspaceId: "w1" }, { buyerName: "kim", buyerPhone: "010-1111-2222" }, env, fake("state=1&payurl=https%3A%2F%2Fwww.payapp.kr%2FBILL%2FZ"));
  const cp = calls[calls.length - 1].p;
  ok(yes.ok && yes.payurl.endsWith("/BILL/Z") && cp.get("cmd") === "billRequest" && cp.get("var1") === "w1:card" && cp.get("buyerPhone") === "01011112222" && cp.get("feedbackurl")!.endsWith("/api/payapp/notify"), "소유자는 billRequest 로 결제창 주소를 받는다");
  const bad = await requestCardRegistration({ isOwner: true, workspaceId: "w1" }, { buyerName: "", buyerPhone: "1" }, env, fake("state=1"));
  ok(!bad.ok && bad.error === "invalid_buyer", "구매자 정보가 비면 거절");
  ok(!(await requestCardRegistration({ isOwner: true, workspaceId: "w1" }, { buyerName: "k", buyerPhone: "01011112222" }, { ...env, PAYAPP_BILLKEY_SECRET: undefined }, fake("state=1"))).ok, "암호화 키가 없으면 꺼짐");
  // 암호화와 원문 가림
  const ct = encryptBill("ENCBILL1", env);
  ok(!ct.includes("ENCBILL1") && decryptBill(ct, env) === "ENCBILL1" && encryptBill("ENCBILL1", env) !== ct, "AES-GCM 암호화와 복호화(매번 다른 iv)");
  let tampered = false; try { decryptBill(ct.slice(0, -2) + "AA", env); } catch { tampered = true; }
  ok(tampered, "변조하면 복호화가 실패");
  const s = sanitizeNotice({ encBill: "ENCBILL1", linkkey: "KEYSECRET", linkval: "VALSECRET", hash: "h", billNo: "7", var1: "w:card" }, env);
  ok(!JSON.stringify(s).match(/ENCBILL1|KEYSECRET|VALSECRET/) && !("hash" in s) && decryptBill(s.encBillCt, env) === "ENCBILL1" && s.billNo === "7", "저장용 원문에 평문 비밀이 없다");
  ok(!("encBillCt" in sanitizeNotice({ encBill: "E" }, {})) , "키가 없으면 encBill 을 저장하지 않는다");
})();
