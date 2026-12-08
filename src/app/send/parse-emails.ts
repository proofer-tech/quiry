// 파일(CSV, 텍스트)과 붙여 넣은 글에서 받는 사람 주소를 뽑는다. 화면과 시험이 같이 쓴다.
const EMAIL = /[^\s@<>,;\x22\x27]+@[^\s@<>,;\x22\x27]+\.[^\s@<>,;\x22\x27]+/;

// 한 줄에 주소 하나, 같은 줄의 다른 칸은 이름으로 본다
export function parseEmails(text: string): { email: string; name?: string }[] {
  const out: { email: string; name?: string }[] = [];
  for (const line of text.split(/\r?\n/)) {
    const cells = line.split(/[,\t;]/).map((c) => c.trim().replace(/^"|"$/g, ""));
    const at = cells.findIndex((c) => EMAIL.test(c) && c === (c.match(EMAIL)?.[0] ?? ""));
    if (at < 0) {
      const m = line.match(EMAIL);
      if (m) out.push({ email: m[0].toLowerCase() });
      continue;
    }
    const name = cells.find((c, i) => i !== at && c && !EMAIL.test(c));
    out.push({ email: cells[at].toLowerCase(), name });
  }
  return out;
}

