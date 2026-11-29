"use client";

import { useState } from "react";
import { t as tr, type Locale } from "@/lib/i18n";
import { Lightbox, fmtSize, type ImgAtt } from "./Lightbox";

export type FileAtt = { type: "image" | "file"; path: string; name: string; size: number; url: string; mime: string };

// 고객 패널의 "이 문의의 파일 N개". 이미지는 크게 보기(대화의 것을 재사용), 그 밖의 파일은 내려받기다.
export default function ConversationFiles({ files, locale }: { files: FileAtt[]; locale: Locale }) {
  const [lb, setLb] = useState<{ list: ImgAtt[]; i: number; from: HTMLElement } | null>(null);
  if (!files.length) return null;
  const imgs = files.filter((f) => f.type === "image") as ImgAtt[];
  return (
    <>
      <h3>{tr(locale, "console.contactPanel.files", { count: files.length })}</h3>
      <div className="q-att-list">
        {files.map((f) => f.type === "image" ? (
          <button key={f.path} type="button" className="q-att-row" onClick={(e) => setLb({ list: imgs, i: imgs.findIndex((x) => x.path === f.path), from: e.currentTarget })}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={f.url} alt="" loading="lazy" /><span><b>{f.name}</b><small>{fmtSize(f.size)}</small></span>
          </button>
        ) : (
          <a key={f.path} className="q-att-row" href={f.url} download={f.name} target="_blank" rel="noopener noreferrer">
            <i aria-hidden="true" /><span><b>{f.name}</b><small>{fmtSize(f.size)}</small></span>
          </a>
        ))}
      </div>
      {lb && <Lightbox lb={lb} onClose={() => setLb(null)} t={(k) => tr(locale, k)} />}
    </>
  );
}
