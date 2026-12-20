// 상단 바. 시안 header.hd 그대로다(워드마크 SVG: quiry 끈 + 주황 send 를 0.58배로).
export const HEADER_HTML = `
  <header class="hd">
    <div class="wrap">
      <a class="wm" href="#" aria-label="quiry 발송"><svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 20 990 370"><path d="M150,140 V200 A60,60 0 0 0 30,200 A60,60 0 0 0 150,200 V300 C150,340 192,340 192,310 C192,290 174,272 152,264 C182,256 210,210 222,142" fill="none" stroke="#344FE0" stroke-width="24" stroke-linecap="butt" stroke-linejoin="round"></path><circle cx="150" cy="140" r="12.0" fill="#344FE0"></circle><path d="M222,142 V228 A32,32 0 0 0 286,228 V142 V234 A26,26 0 0 0 338,234 V152 C338,128 312,112 312,88 C312,54 364,54 364,88 C364,112 338,128 338,152 V234 A26,26 0 0 0 390,234 V188 C390,154 416,138 442,146 C462,153 456,184 472,184 C484,184 488,162 490,142 V228 A32,32 0 0 0 554,228 V142 V326 C554,372 512,378 490,354" fill="none" stroke="#5B6172" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"></path><g transform="translate(646 284) scale(0.58) translate(0 -260)"><path d="M88,160 C80,147 66,142 48,142 C24,142 10,156 10,172 C10,190 26,196 48,201 C72,206 90,214 90,232 C90,250 74,260 50,260 C30,260 14,254 4,240 M124,201 H240 A58,58 0 1 0 224,242 M290,260 V142 M290,196 C290,160 312,142 340,142 C368,142 390,160 390,196 V260 M546,60 V260 M546,201 A58,58 0 1 0 430,201 A58,58 0 1 0 546,201" fill="none" stroke="#C2410C" stroke-width="31" stroke-linecap="round" stroke-linejoin="round"></path></g></svg></a>
      <nav aria-label="주요 메뉴">
        <a href="#how">고객에게 보내기</a>
        <a href="#ai">AI로 보내기</a>
        <a href="#ad">법적 요건</a>
        <a href="#domain">도메인 연결</a>
        <a href="#pricing">요금</a>
        <a href="#faq">자주 묻는 질문</a>
      </nav>
      <span class="sp"></span>
      <div class="acts">
        <a class="btn sm ghost" href="/login?next=%2Fconsole">로그인</a>
        <a class="btn sm" href="/login?next=%2Fconsole">무료로 시작하기</a>
      </div>
    </div>
  </header>

  <svg class="lead-thread" aria-hidden="true"><path></path></svg>
  <svg class="bow" viewBox="-52 -40 104 96" aria-hidden="true"><path d="M0 0 C-10 -22 -46 -26 -44 -4 C-42 14 -16 10 0 0"></path><path d="M0 0 C10 -22 46 -26 44 -4 C42 14 16 10 0 0"></path><path d="M-2 2 C-8 18 -18 34 -28 48"></path><path d="M2 2 C8 18 18 34 28 48"></path><circle cx="0" cy="0" r="6"></circle></svg>
`;
