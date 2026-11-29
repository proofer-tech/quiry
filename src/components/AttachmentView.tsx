"use client";
import { useEffect, useState } from "react";
import type { Attachment } from "@/lib/attachments";

type Img = Extract<Attachment, { type: "image" }>;
type File_ = Extract<Attachment, { type: "file" }>;
export type Sign = (path: string) => Promise<string>;
type Labels = { photo: string; photoOf: string };

// 받은 첨부 그림: image 는 말풍선 밖에 그림으로(2장 이상이면 두 칸 격자), file 은 말풍선 안에 이름과 "PDF 1.2MB". 주소는 열 때 서명 주소로 받는다.
// 위젯과 /c/ 가 같은 컴포넌트를 쓴다. 스타일은 widget.css 의 .qw-att-* 이다.
function useUrls(atts: (Img | File_)[], sign: Sign) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const key = atts.map((a) => a.path).join("|");
  useEffect(() => {
    let off = false;
    for (const a of atts) sign(a.path).then((u) => { if (!off) setUrls((s) => ({ ...s, [a.path]: u })); }).catch(() => {});
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key 가 목록을 대표한다
  }, [key]);
  return urls;
}

export const attKind = (a: File_) => (a.name.split(".").length > 1 ? a.name.split(".").pop()!.slice(0, 5).toUpperCase() : "FILE");
export const attSize = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))}KB` : `${(n / 1024 / 1024).toFixed(1)}MB`);

export const imagesOf = (atts?: Attachment[] | null) => (atts ?? []).filter((a): a is Img => a.type === "image");
export const filesOf = (atts?: Attachment[] | null) => (atts ?? []).filter((a): a is File_ => a.type === "file");

export function AttachmentImages({ atts, sign, mine, labels }: { atts: Img[]; sign: Sign; mine: boolean; labels: Labels }) {
  const urls = useUrls(atts, sign);
  if (!atts.length) return null;
  /* eslint-disable @next/next/no-img-element */
  return (
    <div className={`qw-att-imgs${atts.length > 1 ? " grid" : ""}`}>
      {atts.map((a) => {
        const u = urls[a.path];
        const alt = a.name || (mine ? labels.photoOf : labels.photo);
        return u
          ? <a key={a.path} href={u} target="_blank" rel="noopener noreferrer"><img className="qw-att-img" src={u} alt={alt} loading="lazy" /></a>
          : <span key={a.path} className="qw-att-img ph" role="img" aria-label={alt} />;
      })}
    </div>
  );
}

export function AttachmentFiles({ atts, sign }: { atts: File_[]; sign: Sign }) {
  const urls = useUrls(atts, sign);
  return (
    <>
      {atts.map((a) => (
        <a key={a.path} className="qw-att-file" href={urls[a.path]} target="_blank" rel="noopener noreferrer" download={a.name} aria-disabled={!urls[a.path]}>
          <span className="qw-att-name">{a.name}</span>
          <small>{attKind(a)} {attSize(a.size)}</small>
        </a>
      ))}
    </>
  );
}
