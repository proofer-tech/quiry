import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";

// PayApp 결제(REST v2). 키(PAYAPP_USERID, PAYAPP_LINKKEY, PAYAPP_LINKVAL, PAYAPP_REQUESTKEY, PAYAPP_BILLKEY_SECRET)와 PAYAPP_ENABLED=1 이 모두 있을 때만 요청이 나간다.
// linkkey, linkval, requestkey, hash, encBill 원값은 로그와 오류 메시지에 싣지 않는다(오류는 코드 문자열만 돌려준다).
type Env = Record<string, string | undefined>;
export const PAYAPP_URL = "https://api.payapp.kr/oapi/v2";

export const payappEnabled = (env: Env = process.env) =>
  env.PAYAPP_ENABLED === "1" && !!env.PAYAPP_USERID && !!env.PAYAPP_LINKKEY && !!env.PAYAPP_LINKVAL && !!env.PAYAPP_REQUESTKEY && !!env.PAYAPP_BILLKEY_SECRET;

// 1단계(크레딧 일회 결제)는 PAYAPP_ENABLED 와 CREDIT_PAY_ENABLED 만 켠다. 등록 카드 결제(카드 등록 시작, 자동 충전, 수동 충전, Business+ 첫 결제와 매달 결제)는 BUSINESS_PAY_ENABLED=1 도 있어야 한다.
// 통보 수신, 취소 통보 회수, 해지와 카드 삭제는 이 플래그와 무관하다.
// BUSINESS_PAY_ENABLED=1 이면 모든 워크스페이스에 열린다. 아니면 BUSINESS_PAY_WORKSPACES(쉼표로 구분한 워크스페이스 id)에 ws 가 있을 때만 열린다. 값은 서버에서만 읽는다.
// 목록은 uuid 형식만 남긴다(`none` 같은 자리표시 값과 오타는 버린다). 그러면 `none` 만 있는 목록은 빈 목록과 같다.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const idList = (v?: string) => (v ?? "").split(",").map((x) => x.trim().toLowerCase()).filter((x) => UUID.test(x));
export const businessPayList = (env: Env = process.env) => idList(env.BUSINESS_PAY_WORKSPACES);
export const businessPayAll = (env: Env = process.env) => payappEnabled(env) && env.BUSINESS_PAY_ENABLED === "1";
export const businessPayEnabled = (env: Env = process.env, ws?: string) =>
  payappEnabled(env) && (env.BUSINESS_PAY_ENABLED === "1" || (!!ws && businessPayList(env).includes(ws.trim().toLowerCase())));

// 개별팩 결제는 PAYAPP_ENABLED 가 켜져 있고, PACK_PAY_ENABLED=1 이면 모든 워크스페이스에, 아니면 PACK_PAY_WORKSPACES 에 ws 가 있을 때만 열린다. 기본은 꺼짐이고 운영 값은 사람이 정한다.
export const packPayList = (env: Env = process.env) => idList(env.PACK_PAY_WORKSPACES);
export const packPayAll = (env: Env = process.env) => payappEnabled(env) && env.PACK_PAY_ENABLED === "1";
export const packPayEnabled = (env: Env = process.env, ws?: string) =>
  payappEnabled(env) && (env.PACK_PAY_ENABLED === "1" || (!!ws && packPayList(env).includes(ws.trim().toLowerCase())));

const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

// 통보 검증: userid, linkkey, linkval 과 hash = sha256(userid + responsedate + requestkey)가 모두 같아야 한다. 키가 설정돼 있지 않으면 어떤 통보도 통과시키지 않는다.
export function verifyNotice(p: Record<string, string>, env: Env = process.env): boolean {
  if (!env.PAYAPP_USERID || !env.PAYAPP_LINKKEY || !env.PAYAPP_LINKVAL || !env.PAYAPP_REQUESTKEY) return false;
  const a = same(p.userid ?? "", env.PAYAPP_USERID);
  const b = same(p.linkkey ?? "", env.PAYAPP_LINKKEY);
  const c = same(p.linkval ?? "", env.PAYAPP_LINKVAL);
  const d = !!p.responsedate && same((p.hash ?? "").toLowerCase(), sha256(env.PAYAPP_USERID + p.responsedate + env.PAYAPP_REQUESTKEY));
  return a && b && c && d;
}

export const noticeVar1 = (ws: string, kind: "pack" | "business" | "card") => `${ws}:${kind}`;
// 개별팩 결제 통보 표식. 결제 행 id 까지 실어 통보가 같은 행을 찾는다(payapp_process 의 apppack 분기).
export const packNoticeVar1 = (ws: string, paymentId: string) => `${ws}:apppack:${paymentId}`;

// yyyymmddhhiiss(서버 시각, PayApp 은 ±15분 허용. 한국 표준시 기준으로 맞춘다)
export const payappDate = (d = new Date()) => new Date(d.getTime() + 9 * 3600e3).toISOString().replace(/\D/g, "").slice(0, 14);

// unknown: 요청은 나갔을 수 있는데 PayApp 이 state=0 으로 거절했다고 확인하지 못한 경우(네트워크 오류, 응답 본문 이상). 결제가 됐는지 모른다.
type Fail = { ok: false; error: string; unknown?: boolean };
// 응답은 URL 인코딩된 쿼리 문자열이다. state=1 이 성공이고 실패 때는 PayApp 이 돌려준 errorMessage 만 쓴다.
async function call(params: Record<string, string>, env: Env, f: typeof fetch): Promise<Fail | { ok: true; q: URLSearchParams }> {
  let text: string;
  try { text = await (await f(PAYAPP_URL, { method: "POST", body: new URLSearchParams(params) })).text(); } catch { return { ok: false, error: "payapp_network", unknown: true }; }
  const q = new URLSearchParams(text);
  if (q.get("state") !== "1") {
    const secrets = [env.PAYAPP_LINKKEY, env.PAYAPP_LINKVAL, env.PAYAPP_REQUESTKEY, params.encBill, params.hash].filter(Boolean) as string[];
    let m = q.get("errorMessage") || (q.get("errno") ? `payapp_${q.get("errno")}` : "payapp_error");
    for (const s of secrets) m = m.split(s).join("***");
    return { ok: false, error: m, unknown: q.get("state") !== "0" };
  }
  return { ok: true, q };
}

const signed = (env: Env, cmd: string) => {
  const requestdate = payappDate();
  return { cmd, userid: env.PAYAPP_USERID!, linkkey: env.PAYAPP_LINKKEY!, requestdate, hash: sha256(env.PAYAPP_USERID! + requestdate + env.PAYAPP_REQUESTKEY!) };
};

// 결제 요청(결제창 방식). 플래그가 꺼져 있으면 요청하지 않고 flag_off 를 돌려준다.
export async function requestPayment(a: { ws: string; kind: "pack" | "business"; goodname: string; price: number; phone: string; feedbackUrl: string; returnUrl?: string }, env: Env = process.env, f: typeof fetch = fetch): Promise<Fail | { ok: true; payurl: string; mul_no: string }> {
  if (!payappEnabled(env)) return { ok: false, error: "flag_off" };
  if (!a.phone) return { ok: false, error: "recvphone_required" };
  const p: Record<string, string> = { cmd: "payrequest", userid: env.PAYAPP_USERID!, goodname: a.goodname, price: String(a.price), recvphone: a.phone, var1: noticeVar1(a.ws, a.kind), feedbackurl: a.feedbackUrl, smsuse: "n", checkretry: "y" };
  if (a.returnUrl) p.returnurl = a.returnUrl;
  const r = await call(p, env, f);
  if (!r.ok) return r;
  return { ok: true, payurl: r.q.get("payurl") ?? "", mul_no: r.q.get("mul_no") ?? "" };
}

// 카드 등록 요청: 구매자에게 줄 등록 페이지 주소(payurl)를 돌려준다. 등록 결과(encBill)는 feedbackurl 통보로 온다.
export async function billRequest(a: { buyerName: string; buyerPhone: string; buyerId?: string; feedbackUrl: string; returnUrl?: string; var1?: string; var2?: string }, env: Env = process.env, f: typeof fetch = fetch): Promise<Fail | { ok: true; payurl: string }> {
  if (!payappEnabled(env)) return { ok: false, error: "flag_off" };
  if (!a.buyerPhone) return { ok: false, error: "recvphone_required" };
  const p: Record<string, string> = { cmd: "billRequest", userid: env.PAYAPP_USERID!, buyerName: a.buyerName, buyerPhone: a.buyerPhone, feedbackurl: a.feedbackUrl, smsuse: "n" };
  if (a.buyerId) p.buyerId = a.buyerId;
  if (a.returnUrl) p.returnurl = a.returnUrl;
  if (a.var1) p.var1 = a.var1;
  if (a.var2) p.var2 = a.var2;
  const r = await call(p, env, f);
  if (!r.ok) return r;
  return { ok: true, payurl: r.q.get("payurl") ?? "" };
}

// 등록한 카드로 결제. 응답의 mul_no 와 영수증 주소(CSTURL)를 돌려준다.
export async function billPay(a: { encBill: string; goodname: string; price: number; phone: string; feedbackUrl?: string; var1?: string; var2?: string }, env: Env = process.env, f: typeof fetch = fetch): Promise<Fail | { ok: true; mul_no: string; receiptUrl: string; price: string }> {
  if (!payappEnabled(env)) return { ok: false, error: "flag_off" };
  if (!a.phone) return { ok: false, error: "recvphone_required" };
  const p: Record<string, string> = { ...signed(env, "billPay"), encBill: a.encBill, goodname: a.goodname, price: String(a.price), recvphone: a.phone, checkretry: "y" };
  if (a.feedbackUrl) p.feedbackurl = a.feedbackUrl;
  if (a.var1) p.var1 = a.var1;
  if (a.var2) p.var2 = a.var2;
  const r = await call(p, env, f);
  if (!r.ok) return r;
  return { ok: true, mul_no: r.q.get("mul_no") ?? "", receiptUrl: r.q.get("CSTURL") ?? "", price: r.q.get("price") ?? "" };
}

// 등록한 카드 삭제
export async function billDelete(a: { encBill: string }, env: Env = process.env, f: typeof fetch = fetch): Promise<Fail | { ok: true }> {
  if (!payappEnabled(env)) return { ok: false, error: "flag_off" };
  const r = await call({ ...signed(env, "billDelete"), encBill: a.encBill }, env, f);
  return r.ok ? { ok: true } : r;
}

// 등록 카드 키(encBill) 암호화: AES-256-GCM. 키는 PAYAPP_BILLKEY_SECRET 의 sha256. 형식 v1.<iv>.<tag>.<암호문>(base64url). 평문은 DB, 이벤트, 로그에 남기지 않는다.
const billKey = (env: Env) => { if (!env.PAYAPP_BILLKEY_SECRET) throw new Error("billkey_secret_missing"); return createHash("sha256").update(env.PAYAPP_BILLKEY_SECRET).digest(); };
export function encryptBill(plain: string, env: Env = process.env): string {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", billKey(env), iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), ct.toString("base64url")].join(".");
}
export function decryptBill(enc: string, env: Env = process.env): string {
  const [v, iv, tag, ct] = enc.split(".");
  if (v !== "v1" || !iv || !tag || !ct) throw new Error("billkey_format");
  const d = createDecipheriv("aes-256-gcm", billKey(env), Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(ct, "base64url")), d.final()]).toString("utf8");
}

// 통보 원문에서 비밀값을 뺀다: encBill 은 암호문(encBillCt)으로 바꾸고 linkkey, linkval, hash 는 지운다. 키가 없으면 encBill 도 저장하지 않는다.
export function sanitizeNotice(p: Record<string, string>, env: Env = process.env): Record<string, string> {
  const { encBill, linkkey: _k, linkval: _v, hash: _h, ...rest } = p;
  void _k; void _v; void _h;
  if (!encBill) return rest;
  try { return { ...rest, encBillCt: encryptBill(encBill, env) }; } catch { return rest; }
}
