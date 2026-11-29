"use client";
import type { Attachment } from "@/lib/attachments";

// link 첨부 카드. 말풍선 안에 들어가고 카드 전체가 새 탭 링크다. 스타일은 접두어별(q-/qw-) css 에 있다
// 이미지나 파비콘이 없거나 불러오지 못하면 그 요소만 숨긴다
const hide = (e: { currentTarget: HTMLElement }) => { e.currentTarget.style.display = "none"; };
export function LinkCard({ l, p }: { l: Extract<Attachment, { type: "link" }>; p: "q" | "qw" }) {
  let host = l.url; try { host = new URL(l.url).hostname; } catch { /* 원문 그대로 */ }
  /* eslint-disable @next/next/no-img-element */
  return (
    <a className={`${p}-lcard`} href={l.url} target="_blank" rel="noopener noreferrer nofollow">
      {l.image && <img className={`${p}-lcard-img`} src={l.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={hide} />}
      <span className={`${p}-lcard-text`}>
        <b>{l.title || host}</b>
        {l.description && <span className={`${p}-lcard-desc`}>{l.description}</span>}
        <small>{l.favicon && <img src={l.favicon} alt="" loading="lazy" referrerPolicy="no-referrer" onError={hide} />}<span>{l.site || host}</span></small>
      </span>
    </a>
  );
}
