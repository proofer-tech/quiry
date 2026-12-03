"use client";
import { useState } from "react";
import Icon from "@/components/console/Icon";

// 설문 모듈을 아직 못 본 사이트에 보이는 안내. 닫으면 사이트별 쿠키에 남겨 서버가 다음부터 그리지 않는다.
// ponytail: 쿠키 기억은 브라우저 단위. 계정 단위로 기억하려면 설정 테이블에 저장
export default function ModuleNudge({ siteKey, title, body, go, close }: { siteKey: string; title: string; body: string; go: string; close: string }) {
  const [on, setOn] = useState(true);
  if (!on) return null;
  return (
    <div className="qf-nudge" role="status">
      <span className="qf-nic" aria-hidden="true"><Icon name="package" /></span>
      <span className="qf-nt"><b>{title}</b><small>{body}</small></span>
      <a className="qf-btn xs" href="https://quiry.me/docs/form-install" target="_blank" rel="noopener">{go}</a>
      <button type="button" className="qf-x" aria-label={close} onClick={() => { document.cookie = `qf-nudge-${siteKey}=1; path=/; max-age=31536000; samesite=lax`; setOn(false); }}><Icon name="x" /></button>
    </div>
  );
}
