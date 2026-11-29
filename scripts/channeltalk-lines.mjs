// 채널톡 list_card 는 줄바꿈이 공백으로 접혀 있다. 화면 원문(pane_text)에서 같은 글자열을 찾아 줄바꿈을 되살린다.
// 못 찾으면 null. ponytail: 공백만 무시하는 정확 일치. 카드가 ...로 잘린 경우는 접두 일치로 처리하지 않는다.
export function restoreLines(flat, pane) {
  if (!flat || !pane) return null;
  const strip = (s) => { let t = "", map = []; for (let i = 0; i < s.length; i++) if (!/\s/.test(s[i])) { t += s[i]; map.push(i); } return { t, map }; };
  const f = strip(flat), p = strip(pane);
  if (!f.t) return null;
  const at = p.t.lastIndexOf(f.t);
  if (at < 0) return null;
  // 화면 원문은 문단 간격이 빈 줄이라 pre-wrap 말풍선에서 두 줄 간격이 된다. 연속 개행은 한 개로 줄인다.
  return pane.slice(p.map[at], p.map[at + f.t.length - 1] + 1).replace(/\n\s*\n+/g, "\n");
}
