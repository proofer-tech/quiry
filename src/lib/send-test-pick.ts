// 시험 발송의 받을 멤버 목록(시안 NewsComposeTest): 누구를 보일지 정한다.
export const TEST_SHOW = 5;

// 검색어가 없을 때: 나, 고른 사람(고른 순서), 나머지 순서. 다섯 명까지만 보이되 고른 사람은 모두 보인다
export function testRows<T extends { id: string }>(members: T[], meId: string, picked: ReadonlySet<string>): T[] {
  const by = new Map(members.map((m) => [m.id, m]));
  const head = [...new Set([meId, ...picked])].flatMap((id) => by.get(id) ?? []);
  const rest = members.filter((m) => m.id !== meId && !picked.has(m.id));
  return [...head, ...rest.slice(0, Math.max(0, TEST_SHOW - head.length))];
}

export function findMembers<T extends { name: string | null; email: string }>(members: T[], q: string): T[] {
  const k = q.trim().normalize("NFC").toLowerCase();
  return members.filter((m) => `${m.name ?? ""}\n${m.email}`.normalize("NFC").toLowerCase().includes(k));
}
