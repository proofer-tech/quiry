"use client";
import { useState } from "react";
import { MdBlock } from "@/lib/term-md";

// 버전 표 한 행. 원문 보기를 누르면 행 아래에 그 버전 본문을 공개 약관과 같은 MdBlock 으로 펼친다.
export default function VersionRow({ body, T, children }: { body: string; T: { view: string; hide: string }; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (<>
    <tr>{children}<td className="td-r"><button type="button" className="sd-btn ghost xs" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? T.hide : T.view}</button></td></tr>
    {open && <tr><td colSpan={7}><div className="td-md">{body.trim() ? <MdBlock text={body} /> : null}</div></td></tr>}
  </>);
}
