"use client";

import { useEffect, useRef, useState } from "react";
import type { Attachment } from "@/lib/attachments";

export type ImgAtt = Extract<Attachment, { type: "image" }>;
export const fmtSize = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))}KB` : `${(n / 1024 / 1024).toFixed(1)}MB`);

// 이미지 크게 보기. ←, → 로 넘기고 Esc 로 닫으며, 닫으면 누른 이미지로 포커스를 돌린다.
export function Lightbox({ lb, onClose, t }: { lb: { list: ImgAtt[]; i: number; from: HTMLElement }; onClose: () => void; t: (k: string) => string }) {
  const [i, setI] = useState(lb.i);
  const box = useRef<HTMLDivElement>(null);
  const n = lb.list.length;
  const go = (d: number) => setI((x) => (x + d + n) % n);
  useEffect(() => { box.current?.focus(); }, []);
  const close = () => { onClose(); lb.from.focus(); };
  const a = lb.list[i];
  return (
    <div ref={box} className="q-lb" role="dialog" aria-modal="true" aria-label={a.name} tabIndex={-1}
      onKeyDown={(e) => { if (e.key === "Escape") close(); else if (e.key === "ArrowLeft") go(-1); else if (e.key === "ArrowRight") go(1); }}>
      <div className="q-lb-bar"><span>{a.name}{n > 1 && ` (${i + 1}/${n})`}</span><a className="q-lb-btn" href={a.url} download={a.name} target="_blank" rel="noopener noreferrer">{t("console.att.download")}</a><button type="button" className="q-lb-btn" onClick={close}>{t("console.att.close")}</button></div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={a.url} alt={a.name} />
      {n > 1 && <><button type="button" className="q-lb-nav prev" aria-label={t("console.att.prev")} onClick={() => go(-1)}>‹</button><button type="button" className="q-lb-nav next" aria-label={t("console.att.next")} onClick={() => go(1)}>›</button></>}
    </div>
  );
}
