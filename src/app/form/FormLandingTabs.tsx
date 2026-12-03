"use client";

import { useEffect } from "react";
import { copyText } from "@/hooks/useCopy";

// 랜딩 '넣는 방법' 탭과 코드 복사. 움직임(입장 연출 등)은 P2 티켓이 이 파일에 더한다.
export default function FormLandingTabs() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".fl");
    if (!root) return;
    const onClick = (e: MouseEvent) => {
      const el = e.target as HTMLElement;
      const tab = el.closest<HTMLElement>('.ctabs [role="tab"]');
      if (tab) {
        root.querySelectorAll<HTMLElement>('.ctabs [role="tab"]').forEach((x) => {
          const sel = x === tab;
          x.setAttribute("aria-selected", String(sel));
          x.tabIndex = sel ? 0 : -1;
          const pnl = root.querySelector<HTMLElement>("#" + x.getAttribute("aria-controls"));
          if (pnl) pnl.hidden = !sel;
        });
        return;
      }
      const copy = el.closest<HTMLElement>(".code .copy");
      if (copy) {
        const text = Array.from(copy.closest(".code")!.querySelectorAll(".ln")).map((l) => l.textContent).join("\n");
        void copyText(text);
        copy.textContent = "복사됨";
        copy.classList.add("done");
        setTimeout(() => { copy.textContent = "복사"; copy.classList.remove("done"); }, 1600);
      }
    };
    root.addEventListener("click", onClick);
    return () => root.removeEventListener("click", onClick);
  }, []);
  return null;
}
