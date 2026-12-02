// 연락처 카드 칸(이름, 이메일, 휴대폰)의 필수 여부. 서버와 브라우저가 함께 쓰므로 server-only 를 붙이지 않는다.
// 저장 값은 필수 여부만이고, 실제 필수 = 저장 값 OR 고객 알림 채널 켜짐(이메일 = email, 휴대폰 = sms)이다.
export type FieldKey = "name" | "email" | "phone";
export type Fields = Record<FieldKey, boolean>;
export type FieldState = { required: boolean; locked: boolean }; // locked: 알림이 켜져 있어 필수로 잠김
export type ContactFields = Record<FieldKey, FieldState>;
export const FIELD_KEYS: FieldKey[] = ["name", "email", "phone"];
export const DEFAULT_REQUIRED: Fields = { name: true, email: false, phone: false };

export function parseRequired(v: unknown): Fields | undefined {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>;
  if (!Object.keys(o).every((k) => (FIELD_KEYS as string[]).includes(k) && typeof o[k] === "boolean")) return undefined;
  return { ...DEFAULT_REQUIRED, ...(o as Partial<Fields>) };
}

export function contactFields(saved: unknown, channels: string[] | undefined): ContactFields {
  const s = parseRequired(saved) ?? DEFAULT_REQUIRED, ch = channels ?? ["email"];
  const lock = { name: false, email: ch.includes("email"), phone: ch.includes("sms") };
  return Object.fromEntries(FIELD_KEYS.map((k) => [k, { required: s[k] || lock[k], locked: lock[k] }])) as ContactFields;
}

// 칸 값 검증. 돌려주는 값은 틀린 칸의 오류(empty: 필수인데 비움, invalid: 형식, none: 필수가 없을 때 모두 비움)
export type FieldErrors = Partial<Record<FieldKey, "empty" | "invalid">> & { none?: true };
export function checkFields(f: ContactFields, v: Record<FieldKey, string>, valid: (k: "email" | "phone", s: string) => boolean, hidden: FieldKey[] = []): FieldErrors {
  const e: FieldErrors = {};
  const keys = FIELD_KEYS.filter((k) => !hidden.includes(k));
  for (const k of keys) {
    const s = v[k].trim();
    if (!s) { if (f[k].required) e[k] = "empty"; }
    else if (k !== "name" && !valid(k, s)) e[k] = "invalid";
  }
  if (!Object.keys(e).length && keys.every((k) => !f[k].required) && keys.every((k) => !v[k].trim())) e.none = true;
  return e;
}
