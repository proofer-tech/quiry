import type { Attachment } from "@/lib/attachments";

// link 첨부 카드. 카드 전체가 새 탭 링크다. 스타일은 접두어별(q-/qw-) css 에 있다
export function LinkCard({ l, p }: { l: Extract<Attachment, { type: "link" }>; p: "q" | "qw" }) {
  let host = l.url; try { host = new URL(l.url).hostname; } catch { /* 원문 그대로 */ }
  return (
    <a className={`${p}-lcard`} href={l.url} target="_blank" rel="noopener noreferrer nofollow">
      {l.image && /* eslint-disable-next-line @next/next/no-img-element */ <img src={l.image} alt="" loading="lazy" referrerPolicy="no-referrer" />}
      <span className={`${p}-lcard-text`}><b>{l.title || host}</b>{l.description && <span>{l.description}</span>}<small>{l.site || host}</small></span>
    </a>
  );
}
