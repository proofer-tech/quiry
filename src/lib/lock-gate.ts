// 잠긴 워크스페이스에 이 경로가 막히는가. 연락처 1,000명 초과 잠금은 locked_at 에 합쳐 둔다(콘솔의 쓰기 경로가 한 값으로 막힌다).
export function lockBlocks(ws: { locked_at?: string | null; contact_locked_at?: string | null }, opts: { allowLocked?: boolean; allowOverLimit?: boolean }) {
  const over = !!ws.contact_locked_at && !ws.locked_at;
  if (over) ws.locked_at = ws.contact_locked_at;
  return !!ws.locked_at && !(over ? opts.allowOverLimit : opts.allowLocked);
}
