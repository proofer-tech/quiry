"use client";
import { useSearchParams } from "next/navigation";
import "@/styles/q-base.css";
import "../../form.css";

// 서버가 설문을 읽는 동안의 무대. 시안 design/snapshot/boards/FormLoading.dc.html 값을 옮겼다(loader 는 순수 JS 라 코드는 따로 둔다).
// 지연 표시 0.3초, 8초 뒤 문구 교체와 다시 시도는 CSS 로만 처리한다. embed 로 열리면 바깥 loader 가 무대를 맡으므로 그리지 않는다.
// ponytail: 한번 보이면 최소 0.6초 규칙은 Next 의 loading 경계가 언마운트 시점을 쥐고 있어 지키지 못한다
export default function Loading() {
  if (useSearchParams().get("embed")) return null;
  return (
    <div className="fl-root" aria-busy="true">
      <div className="fl-card">
        <div className="fl-bg" aria-hidden="true"><i className="s1" /><i className="s2" /><i className="s3" /><i className="s4" /><i className="s5" /><i className="s6" /></div>
        <div className="fl-stage" aria-hidden="true">
          <svg className="fl-cord" viewBox="0 0 240 120"><path d="M8 92 C40 96 52 60 36 50 C22 42 14 66 34 72 C70 84 96 40 120 56 C142 70 120 96 108 84 C96 72 140 50 170 64 C190 74 196 68 212 62" /><circle cx="212" cy="62" r="6" /></svg>
          <span className="fl-stk a"><img src="/avatars/fox.webp" alt="" /></span>
          <span className="fl-stk b"><img src="/avatars/otter.webp" alt="" /></span>
          <span className="fl-stk c"><img src="/avatars/panda.webp" alt="" /></span>
        </div>
        <div className="fl-msg" role="status">
          <p className="fl-wait">설문을 불러오고 있어요</p>
          <p className="fl-slow">조금 오래 걸리고 있어요</p>
          <a className="fl-retry" href="">다시 시도</a>
        </div>
        <div className="fl-brand"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="#0E7581" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2.5" /><path d="M8 8h8M8 12h8M8 16h4" /></svg><span><b>quiry</b> 폼</span></div>
      </div>
    </div>
  );
}
