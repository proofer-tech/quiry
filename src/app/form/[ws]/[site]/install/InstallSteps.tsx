"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Icon from "@/components/console/Icon";

// 복사 버튼이 있는 코드 상자(시안 .codew)
export function Code({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); } catch { /* 복사 권한이 없으면 그대로 둔다 */ } };
  return <div className="qi-codew"><code className="qi-code">{text}</code><button type="button" className="qf-btn outline xs" onClick={copy}>{done ? "복사했어요" : "복사"}</button></div>;
}

// 2단계 설문 모듈 붙이기: 머리줄(상태 칩, 다시 확인), 넣는 방법 탭
export function ModuleStep({ ai, code, seen, chip, no, now }: { ai: string; code: string; seen: boolean; chip: string; no: string; now: boolean }) {
  const [tab, setTab] = useState<"ai" | "code">("ai");
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <li className={`qi-step ${seen ? "done" : now ? "now" : ""}`}>
      <span className="qi-no" aria-label={seen ? "끝남" : undefined}>{seen ? <Icon name="checkForm" /> : no}</span>
      <div className="qi-bd">
        <div className="qi-hd"><h2>설문 모듈 붙이기</h2><span className={`qf-chip ${seen ? "ok" : "memo"}`}>{chip}</span>
          {/* 다시 확인: 서버에서 지금 상태를 다시 읽는다 */}
          <button type="button" className="qf-btn outline xs qi-end" disabled={pending} onClick={() => start(() => router.refresh())}><Icon name="refresh" />{pending ? "확인하는 중" : "다시 확인"}</button></div>
        <p className="qf-sub">설치 코드 바로 아래에 한 줄을 더해요. 모든 페이지에 한 번만 넣고, 넣은 뒤 사이트를 한 번 열면 확인돼요.</p>
        <div className="qi-seg" role="tablist" aria-label="넣는 방법">
          <button type="button" role="tab" aria-selected={tab === "ai"} onClick={() => setTab("ai")}>AI에게 부탁</button>
          <button type="button" role="tab" aria-selected={tab === "code"} onClick={() => setTab("code")}>코드로 넣기</button>
        </div>
        <Code text={tab === "ai" ? ai : code} />
      </div>
    </li>
  );
}
