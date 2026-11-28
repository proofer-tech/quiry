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
