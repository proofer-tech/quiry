import type { Metadata } from "next";
import SiteFooter from "@/components/SiteFooter";
import { JsonLd } from "@/components/JsonLd";
import { OG_IMAGE_FORM, shareMeta } from "@/lib/seo";
import { SEED, BUSINESS_PRICE_WON } from "@/lib/plan-table";
import MotionBand from "./MotionBand";
import "../../channeltalk/channeltalk.css";
import "./tally.css";

// form.quiry.me/tally: 시안 design/snapshot/boards/TallyMigrate.dc.html. 구조와 CSS 는 /channeltalk 을 재사용하고 색만 청록이다.
const URL = "https://form.quiry.me/tally";
const TITLE = "Tally, 구글폼 대안으로 설문 옮기기 - quiry 설문";
const DESC = "Tally, 구글폼 대안이에요. 쓰던 설문은 다시 만들고, 지난 응답은 고객과 함께 가져와요. 응답이 온 자리에서 바로 답장해요. 설문 하나는 무료예요.";
export const metadata: Metadata = {
  title: { absolute: TITLE }, description: DESC,
  alternates: { canonical: URL },
  robots: { index: true, follow: true },
  ...shareMeta("ko", TITLE, DESC, URL, OG_IMAGE_FORM),
};

const stk = (animal: string, bg: string, r: number, style?: React.CSSProperties) => (
  <span className="stk" style={{ "--bg": `var(--c-${bg})`, "--r": `${r}deg`, ...style } as React.CSSProperties}><img src={`/avatars/${animal}.webp`} alt="" /></span>
);
const orn = (cord: React.ReactNode, sticker: React.ReactNode) => <div className="orn" aria-hidden="true"><svg className="cord" viewBox="0 0 260 150" aria-hidden="true">{cord}</svg>{sticker}</div>;

const START = "https://quiry.me/login", MANUAL = "https://quiry.me/docs/form-responses";
const MOMENTS = [
  ["알림 메일로만 오던 응답", "응답마다 quiry 받은 문의에 대화로 열려요. 누가 냈는지 시트를 뒤지지 않아도 돼요."],
  ["메일로 따로 쓰던 답장", "응답 바로 아래에서 답장하면 고객이 남긴 이메일로 알림이 가고, 고객은 같은 대화로 돌아와요."],
  ["줄마다 따로 쌓이던 사람", "같은 이메일로 남긴 지난 응답과 문의가 같은 고객에 모여요. 지난달 견적을 물었던 사람인지 바로 알아요."],
  ["회원에게 또 묻던 이메일", "사이트가 아는 값은 미리 채워 두고, 설문은 보던 페이지 위에 띄워요."],
] as const;
// 요금은 plan-table 값을 읽는다
const won = (n: number) => n.toLocaleString("ko-KR");
const FAQ = [
  ["지난 응답은 버려야 하나요?", "아니요. 응답 탭의 응답 가져오기로 원래 제출 시각 그대로 들어와요. 응답한 사람은 quiry 고객에 이어지고, 잘못 가져오면 24시간 안에 되돌릴 수 있어요."],
  ["내려받은 파일을 그대로 올리면 되나요?", "quiry 설문 템플릿에 열을 맞춰 붙여 넣어 주세요. 쓰던 AI를 MCP로 연결했다면 열 맞추기까지 맡겨도 돼요."],
  ["문의 위젯 없이 설문만 써도 되나요?", "네. 단독 주소와 QR은 위젯 없이도 돼요. 사이트 위에 팝업으로 띄울 때만 설치 코드가 필요해요."],
  ["요금은 어떻게 되나요?", `설문 1개는 무료예요. 더 필요하면 form Business(월 ${won(SEED.appPacks.form.price_won)}원)로 설문 개수 제한 없이 써요. 여러 앱을 함께 쓰면 모든 앱이 들어 있는 Business+(월 ${won(BUSINESS_PRICE_WON)}원)도 있어요.`],
] as const;
const MAP = [
  ["질문", "설문 질문", "질문 템플릿이나 쓰던 AI로 다시 만들어요"],
  ["지난 응답", "응답 탭", "원래 제출 시각 그대로, 24시간 안에 되돌릴 수 있어요"],
  ["응답한 사람의 이메일", "고객", "같은 이메일이면 지난 응답과 문의가 같은 고객에 모여요"],
  ["설문 링크", "단독 주소, 사이트 팝업", "링크 자리에 quiry 설문 주소를 넣어요"],
] as const;
const WM = <svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 20 932 370"><path d="M150,140 V200 A60,60 0 0 0 30,200 A60,60 0 0 0 150,200 V300 C150,340 192,340 192,310 C192,290 174,272 152,264 C182,256 210,210 222,142" fill="none" stroke="#344FE0" strokeWidth="24" strokeLinecap="butt" strokeLinejoin="round" /><circle cx="150" cy="140" r="12" fill="#344FE0" /><path d="M222,142 V228 A32,32 0 0 0 286,228 V142 V234 A26,26 0 0 0 338,234 V152 C338,128 312,112 312,88 C312,54 364,54 364,88 C364,112 338,128 338,152 V234 A26,26 0 0 0 390,234 V188 C390,154 416,138 442,146 C462,153 456,184 472,184 C484,184 488,162 490,142 V228 A32,32 0 0 0 554,228 V142 V326 C554,372 512,378 490,354" fill="none" stroke="#5B6172" strokeWidth="24" strokeLinecap="round" strokeLinejoin="round" /><g transform="translate(646 284) scale(0.58) translate(0 -260)"><path d="M70,84 C62,60 26,58 26,96 V260 M0,152 H58 C80,152 92,158 100,170 M158,142 A58,58 0 1 0 158.1,142 M240,260 V190 C240,158 262,142 292,146 M318,260 V176 A30,30 0 0 1 378,176 V260 M378,176 A30,30 0 0 1 438,176 V260" fill="none" stroke="#0E7581" strokeWidth="31" strokeLinecap="round" strokeLinejoin="round" /></g></svg>;

export default function TallyPage() {
  const row = [["otter", "sky", -6], ["fox", "orange", 5], ["rabbit", "pink", -4], ["penguin", "teal", 7], ["panda", "yellow", -7]] as const;
  return (
    <div className="ct ty" lang="ko">
      <JsonLd data={{ "@context": "https://schema.org", "@graph": [
        { "@type": "WebPage", name: TITLE, description: DESC, url: URL, inLanguage: "ko" },
        { "@type": "BreadcrumbList", itemListElement: [
          { "@type": "ListItem", position: 1, name: "quiry 설문", item: "https://form.quiry.me" },
          { "@type": "ListItem", position: 2, name: TITLE, item: URL },
        ] },
        { "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
      ] }} />
      <MotionBand />
      <header className="hd">
        <div className="wrap">
          <a className="wml" href="/" aria-label="quiry 설문">{WM}</a>
          <nav aria-label="이 페이지"><a href="#move">옮기는 순서</a><a href="#what">옮기는 범위</a><a href="#better">더 좋은 점</a><a href="#faq">자주 묻는 질문</a></nav>
          <span className="sp" />
          <a className="btn sm ghost" href={MANUAL}>매뉴얼</a>
          <a className="btn sm" href={START}>무료로 시작하기</a>
        </div>
      </header>

      <section className="hero" aria-labelledby="mg-t">
        <svg className="cord" viewBox="0 0 1440 700" preserveAspectRatio="none" aria-hidden="true"><path d="M172 206 C140 270 96 300 120 352 C134 388 170 396 190 402" /><path d="M1268 168 C1330 230 1344 300 1290 344 C1262 368 1252 402 1262 424" /><circle cx="190" cy="402" r="7" /><circle cx="1262" cy="424" r="7" /></svg>
        <div className="deco" aria-hidden="true">
          {stk("fox", "orange", -6, { left: 120, top: 150, width: 104 })}
          {stk("penguin", "teal", 6, { right: 140, top: 120, width: 88 })}
          {stk("otter", "sky", -4, { right: 300, top: 600, width: 64 })}
          <p className="bub me" style={{ left: 84, top: 402 }}><span className="who">김서연 · 오후 1:52</span>견적 요청 설문에 답했어요</p>
          <p className="bub team" style={{ right: 72, top: 424 }}><span className="who">이지원 · 오후 1:55</span>보내 주신 내용으로 견적 드릴게요.</p>
        </div>
        <div className="wrap">
          <span className="eyebrow"><span className="from">Tally</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>quiry 설문으로 옮기기</span>
          <h1 id="mg-t"><img className="tlogo" src="/brands/from-tool.png" alt="" />Tally 설문 응답,<br /><span className="hl">콰이어리가 옮겨 드려요<svg className="ul" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><path d="M0 6 C18 2 34 9 52 5 S84 2 100 5" /></svg><span className="knot" aria-hidden="true" /></span></h1>
          <p className="lead">보이던 그대로 설문과 함께 지난 응답을 고객 데이터와 함께 가져와요.</p>
          <div className="cta"><a className="btn" href={START}>지금 옮기기</a><a className="btn line" href="#better">뭐가 더 좋은지 보기</a></div>
        </div>
      </section>

      <section className="sec alt" id="move" aria-labelledby="move-t">
        <div className="wrap">
          {orn(<><path d="M222 44 C250 90 210 128 160 118 C110 108 96 70 40 84" /><circle cx="40" cy="84" r="6" /></>, stk("panda", "yellow", 6, { left: 176, top: 6 }))}
          <div className="sh"><span className="k">옮기는 순서</span><h2 id="move-t">세 단계로 옮겨요</h2></div>
          <div className="steps s3"><svg className="cord" viewBox="0 0 1000 60" preserveAspectRatio="none" aria-hidden="true"><path d="M0 30 C120 0 200 60 333 30 S540 0 667 30 S880 60 1000 30" /></svg>
            <div className="step"><span className="n num">1</span><h3>설문 다시 만들기</h3><p>질문 템플릿으로 한 번에 가져와도 되고, 쓰던 AI에게 맡겨도 돼요.</p><p className="say">&quot;쓰던 설문을 quiry 설문으로 만들어 줘&quot;</p><span className="who" style={{ "--bg": "var(--c-yellow)" } as React.CSSProperties}><b>우리 팀</b></span></div>
            <div className="step"><span className="n num">2</span><h3>지난 응답 가져오기</h3><p>쓰던 도구에서 내려받은 응답을 quiry 설문 템플릿에 붙여 올려요. 응답한 사람은 quiry 고객이 되고, 알림은 가지 않아요.</p><span className="who" style={{ "--bg": "var(--c-yellow)" } as React.CSSProperties}><b>우리 팀</b></span></div>
            <div className="step"><span className="n num">3</span><h3>링크 바꾸기</h3><p>쓰던 설문 링크 자리에 quiry 설문 주소를 넣어요. 사이트 팝업은 <code>Quiry.form.open</code>으로 열어요.</p><span className="who" style={{ "--bg": "var(--c-yellow)" } as React.CSSProperties}><b>우리 팀</b></span></div>
          </div>
          <div className="got2" role="img" aria-label="가져오기를 마친 모습"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg><span>응답 128개를 가져왔어요. 새 고객 41명</span><small>24시간 안에 되돌릴 수 있어요</small></div>
        </div>
      </section>

      <section className="sec" id="what" aria-labelledby="what-t">
        <div className="wrap">
          {orn(<><path d="M210 70 C170 40 120 60 120 96 C120 130 70 140 30 120" /><circle cx="30" cy="120" r="6" /></>, stk("rabbit", "pink", 4, { left: 180, top: 30 }))}
          <div className="sh"><span className="k">옮기는 범위</span><h2 id="what-t">무엇이 옮겨 오나요</h2></div>
          <table className="map">
            <thead><tr><th scope="col">쓰던 설문</th><th scope="col">quiry 설문</th><th scope="col">메모</th></tr></thead>
            <tbody>
              {MAP.map(([a, b, c]) => <tr key={a}><td>{a}</td><td>{b}</td><td>{c}</td></tr>)}
              <tr className="no"><td>조건 분기, 결제, 서명</td><td>옮기지 않음</td><td>아직 없는 기능이에요</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="moments" id="better" aria-labelledby="better-t">
        <svg className="cord bow" viewBox="-60 -10 120 90" aria-hidden="true"><path d="M0 0 C-10 -22 -46 -26 -44 -4 C-42 14 -16 10 0 0" transform="translate(0 30)" /><path d="M0 0 C10 -22 46 -26 44 -4 C42 14 16 10 0 0" transform="translate(0 30)" /><path d="M-2 32 C-8 48 -18 62 -28 76" /><path d="M2 32 C8 48 18 62 28 76" /><circle cx="0" cy="30" r="6" /></svg>
        {stk("panda", "yellow", -10, { right: 56, top: 40 })}
        {stk("deer", "lime", 8, { right: 196, bottom: 72, width: 96 })}
        <div className="wrap">
          <span className="kick" id="better-t">그런데, 더 좋은 것도 있어요</span>
          <ul>{MOMENTS.map(([b, n]) => <li key={b}><span className="big">{b}</span><span className="note">{n}</span></li>)}</ul>
          <p className="fin">이제 한곳에서 끝나요</p>
          <p className="honest2">조건 분기, 결제, 서명 같은 복잡한 설문 기능은 아직 없어요. 견적, 상담, 도입 문의 설문부터 옮겨 보세요.</p>
        </div>
      </section>

      <section className="sec faq" id="faq" aria-labelledby="faq-t">
        <div className="wrap grid">
          <div><h2 id="faq-t">자주 묻는 질문</h2>{orn(<><path d="M40 36 C20 80 60 120 110 110 S190 70 200 120" /><circle cx="200" cy="120" r="6" /></>, stk("seal", "sky", -6, { left: 4, top: 0 }))}</div>
          <div>{FAQ.map(([q, a], i) => <details key={q} open={i === 0}><summary>{q}</summary><p>{a}</p></details>)}</div>
        </div>
      </section>

      <section className="end" aria-labelledby="end-t">
        <div className="row" aria-hidden="true">{row.map(([a, bg, r]) => <span key={a} className="stk" style={{ "--bg": `var(--c-${bg})`, "--r": `${r}deg` } as React.CSSProperties}><img src={`/avatars/${a}.webp`} alt="" /></span>)}</div>
        <div className="wrap">
          <h2 id="end-t">다음 응답부터는<br />그 자리에서 답장하세요</h2>
          <p>쓰던 설문 하나부터 옮겨 보세요.</p>
          <div className="cta"><a className="btn" href={START}>지금 옮기기</a><a className="btn line" href={MANUAL}>옮기는 방법 보기</a></div>
        </div>
      </section>

      <SiteFooter L="ko" maxw={1200} />
    </div>
  );
}
