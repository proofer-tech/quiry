// 동의 문구 버전 이름(순수 함수, 시험 대상). 결정 D22: 시행일 기준 YYYYMMDD-N, 같은 시행일에 또 배포하면 N 이 하나씩 커진다.
const ymd = (effectiveOn: string) => effectiveOn.replaceAll("-", "");

export const versionName = (effectiveOn: string, seq: number) => `${ymd(effectiveOn)}-${seq}`;

// 같은 시행일로 이미 배포한 버전 이름들을 보고 다음 순번을 정한다. 시행일이 다르면 항상 1.
export function nextVersion(effectiveOn: string, existing: string[]): { seq: number; version: string } {
  const p = `${ymd(effectiveOn)}-`;
  const seq = existing.reduce((m, v) => (v.startsWith(p) && /^\d+$/.test(v.slice(p.length)) ? Math.max(m, Number(v.slice(p.length))) : m), 0) + 1;
  return { seq, version: versionName(effectiveOn, seq) };
}
