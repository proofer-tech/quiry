// quiry link 워드마크(시안 LinkGo, LinkGone 머리). quiry 파랑 + 회색 + link 하늘
export default function LinkWordmark() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 20 932 370">
      <path d="M150,140 V200 A60,60 0 0 0 30,200 A60,60 0 0 0 150,200 V300 C150,340 192,340 192,310 C192,290 174,272 152,264 C182,256 210,210 222,142" fill="none" stroke="var(--q-primary)" strokeWidth="24" strokeLinecap="butt" strokeLinejoin="round" />
      <circle cx="150" cy="140" r="12.0" fill="var(--q-primary)" />
      <path d="M222,142 V228 A32,32 0 0 0 286,228 V142 V234 A26,26 0 0 0 338,234 V152 C338,128 312,112 312,88 C312,54 364,54 364,88 C364,112 338,128 338,152 V234 A26,26 0 0 0 390,234 V188 C390,154 416,138 442,146 C462,153 456,184 472,184 C484,184 488,162 490,142 V228 A32,32 0 0 0 554,228 V142 V326 C554,372 512,378 490,354" fill="none" stroke="var(--q-ink-sub)" strokeWidth="24" strokeLinecap="round" strokeLinejoin="round" />
      <g transform="translate(646 284) scale(0.58) translate(0 -260)">
        <path d="M26,60 V230 C26,256 44,262 60,254 M110,142 V260 M170,260 V142 M170,196 C170,160 192,142 220,142 C248,142 270,160 270,196 V260 M330,60 V260 M410,142 L334,214 M360,190 L416,260" fill="none" stroke="var(--q-link)" strokeWidth="31" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="110" cy="92" r="19" fill="var(--q-link)" />
      </g>
    </svg>
  );
}

// 파비콘을 못 받은 사이트의 회색 지구 아이콘
export const GLOBE = "data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20viewBox='0%200%2024%2024'%20fill='none'%20stroke='%238A90A2'%20stroke-width='1.8'%3E%3Ccircle%20cx='12'%20cy='12'%20r='9'/%3E%3Cpath%20d='M3%2012h18M12%203c2.5%202.7%203.8%205.7%203.8%209s-1.3%206.3-3.8%209c-2.5-2.7-3.8-5.7-3.8-9S9.5%205.7%2012%203z'/%3E%3C/svg%3E";
