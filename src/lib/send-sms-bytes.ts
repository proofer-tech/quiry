// 문자 바이트 계산(순수). 치환 뒤 결과 기준으로 사람별 EUC-KR 바이트를 세고 90바이트 이하는 SMS, 초과는 LMS 로 가른다. 결정 D17.
// ponytail: ASCII 1바이트, 그 밖은 모두 2바이트로 센다(한글 완성형과 한자, 기호가 EUC-KR 2바이트). EUC-KR 에 없는 이모지는 실제 발송 제공자 규칙에 맞춰 따로 다룬다.
import { fillVars, type Vars } from "./send-vars";

export const SMS_MAX_BYTES = 90;

export function smsBytes(s: string): number {
  let n = 0;
  for (const ch of s.normalize("NFC")) n += ch.charCodeAt(0) < 0x80 ? 1 : 2;
  return n;
}

export type SmsPlan = {
  perPerson: { index: number; bytes: number; kind: "sms" | "lms" }[]; // 제외된 사람은 빠진다
  maxBytes: number; // 가장 긴 받는 사람 기준
  sms: number;
  lms: number;
  excluded: number; // 값도 기본값도 없는 치환자 때문에 제외된 사람 수
};
// template 은 문자 본문 템플릿(치환자 포함), people 은 받는 사람 목록
export function planSms(template: string, people: Vars[], nameFallback: string): SmsPlan {
  const perPerson: SmsPlan["perPerson"] = [];
  let excluded = 0;
  people.forEach((p, index) => {
    const f = fillVars(template, p, nameFallback);
    if (f.missing.length) { excluded++; return; }
    const bytes = smsBytes(f.text);
    perPerson.push({ index, bytes, kind: bytes <= SMS_MAX_BYTES ? "sms" : "lms" });
  });
  const lms = perPerson.filter((x) => x.kind === "lms").length;
  return { perPerson, maxBytes: Math.max(0, ...perPerson.map((x) => x.bytes)), sms: perPerson.length - lms, lms, excluded };
}
