// 연락처 정규화. 이메일은 소문자, 휴대폰은 E.164(+82...)
export function normEmail(v: string): string | null {
  const s = v.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) && s.length <= 200 ? s : null;
}

export function normPhone(v: string): string | null {
  const raw = v.replace(/[^\d+]/g, "");
  let p = raw;
  if (p.startsWith("+")) p = "+" + p.slice(1).replace(/\D/g, "");
  else if (p.startsWith("0")) p = "+82" + p.slice(1);
  else if (p.startsWith("82")) p = "+" + p;
  else return null;
  return /^\+\d{9,15}$/.test(p) ? p : null;
}

export function normIdentity(kind: string, value: string): { kind: "email" | "phone"; value: string } | null {
  if (kind === "email") { const v = normEmail(value); return v ? { kind, value: v } : null; }
  if (kind === "phone") { const v = normPhone(value); return v ? { kind, value: v } : null; }
  return null;
}

// 운영자 화면에서 개인정보 권한이 없을 때
export function maskIdentity(kind: string, value: string) {
  if (kind === "email") {
    const [u, d] = value.split("@");
    return `${u.slice(0, 2)}${"*".repeat(Math.max(1, u.length - 2))}@${d}`;
  }
  return value.length > 6 ? `${value.slice(0, value.length - 6)}****${value.slice(-2)}` : "****";
}

// ---- 콘솔 화면 표시용 휴대폰 형식. 저장, API, MCP, 웹훅은 E.164 그대로 둔다 ----
// 국내 지역번호 길이: 02 는 2자리, 050x 는 4자리, 나머지는 3자리
const areaLen = (d: string) => (d.startsWith("02") ? 2 : /^050\d/.test(d) ? 4 : 3);
// 국가번호 1자리(+1, +7), 2자리(대부분), 3자리(나머지)
const CC2 = /^(20|27|3[0-469]|4[0134-9]|5[1-8]|6[0-6]|8[1246]|9[0-58])/;
const ccLen = (d: string) => (/^[17]/.test(d) ? 1 : CC2.test(d) ? 2 : 3);

// 010-1234-5678(국내) 또는 +1 415 555 0123(해외). 모양이 낯설면 받은 값 그대로
// ponytail: 국가번호 길이는 표 근사값이다. 틀리는 나라가 나오면 libphonenumber 로 바꾼다
export function fmtPhone(v: string): string {
  if (!/^\+\d{8,15}$/.test(v)) return v;
  if (v.startsWith("+82")) {
    const d = `0${v.slice(3)}`, a = areaLen(d), rest = d.slice(a);
    return rest.length >= 7 && rest.length <= 8 ? `${d.slice(0, a)}-${rest.slice(0, -4)}-${rest.slice(-4)}` : v;
  }
  const d = v.slice(1), c = ccLen(d), n = d.slice(c);
  return `+${d.slice(0, c)} ${n.length > 7 ? `${n.slice(0, -7)} ` : ""}${n.slice(-7, -4)} ${n.slice(-4)}`;
}

// 편집 칸에서 치는 동안 국내 번호에 하이픈을 넣는다. +로 시작하면 해외 번호로 보고 손대지 않는다
export function fmtPhoneInput(v: string): string {
  if (v.trim().startsWith("+")) return v;
  const d0 = v.replace(/\D/g, "");
  if (!d0.startsWith("0")) return d0;
  const d = d0.slice(0, d0.startsWith("02") ? 10 : 11), a = areaLen(d), rest = d.slice(a);
  if (d.length <= a || !rest) return d;
  const mid = rest.length >= 7 ? rest.slice(0, -4) : rest.slice(0, 4), tail = rest.slice(mid.length);
  return [d.slice(0, a), mid, tail].filter(Boolean).join("-");
}

// 연락처 표시 문자열. 권한이 없으면 가린다(위젯의 010-****-5678 과 같은 규칙)
export function displayIdentity(kind: string, value: string, pii: boolean): string {
  if (kind !== "phone") return pii ? value : maskIdentity(kind, value);
  const f = fmtPhone(value);
  return pii ? f : /^\d{2,4}-\d{3,4}-\d{4}$/.test(f) ? f.replace(/-\d{3,4}-/, "-****-") : maskIdentity(kind, value);
}

// 검색어가 번호처럼 생겼으면 E.164 에 걸리는 숫자열을 돌려준다(010-1234-5678, 01012345678, 1234-5678)
export function phoneNeedle(q: string): string | null {
  if (!/^[\d\s+()-]+$/.test(q.trim())) return null;
  const d = q.replace(/\D/g, "");
  return d.length >= 3 ? (q.trim().startsWith("+") ? d : d.replace(/^0/, "")) : null;
}

// 저장된 연락처 값이 검색어에 걸리는지
export function identityMatches(kind: string, value: string, q: string): boolean {
  if (value.toLowerCase().includes(q)) return true;
  const pn = kind === "phone" ? phoneNeedle(q) : null;
  return !!pn && value.replace(/\D/g, "").includes(pn);
}
