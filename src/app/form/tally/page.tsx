import type { Metadata } from "next";
import SiteFooter from "@/components/SiteFooter";
import { JsonLd } from "@/components/JsonLd";
import { shareMeta } from "@/lib/seo";
import "../../channeltalk/channeltalk.css";
import "./tally.css";

// form.quiry.me/tally: 시안 design/snapshot/boards/TallyMigrate.dc.html. 구조와 CSS 는 /channeltalk 을 재사용하고 색만 청록이다.
const URL = "https://form.quiry.me/tally";
const TITLE = "Tally에서 quiry 폼으로 옮기기 - quiry 폼";
const DESC = "Tally 설문과 응답을 quiry 폼으로 옮겨 오세요. 질문은 AI에게 맡기고, 응답은 템플릿으로 가져와요. 설문 하나는 무료예요.";
export const metadata: Metadata = {
  title: TITLE, description: DESC,
  alternates: { canonical: URL },
  robots: { index: true, follow: true },
  ...shareMeta("ko", TITLE, DESC, URL),
};

const stk = (animal: string, bg: string, r: number, style?: React.CSSProperties) => (
  <span className="stk" style={{ "--bg": `var(--c-${bg})`, "--r": `${r}deg`, ...style } as React.CSSProperties}><img src={`/avatars/${animal}.webp`} alt="" /></span>
);
const orn = (cord: React.ReactNode, sticker: React.ReactNode) => <div className="orn" aria-hidden="true"><svg className="cord" viewBox="0 0 260 150" aria-hidden="true">{cord}</svg>{sticker}</div>;

const START = "https://quiry.me/login", MANUAL = "https://quiry.me/docs/forms";
const DIFF = [
  ["답변이 대화로", "응답한 고객과 바로 이야기해요", "응답이 들어오면 quiry 받은 문의에 대화가 열려요. 답장은 메일과 문자로 고객을 따라가요."],
  ["설치", "사이트에 그대로 띄워요", "quiry 설치 코드 하나로 문의 위젯과 설문을 함께 써요. 모달, 전체 레이어, 단독 주소 중에 골라요."],
  ["API · MCP", "설문 만들기도 AI에 맡겨요", "쓰던 AI에 MCP로 연결하면 설문을 만들고, 응답을 가져오고, 답장까지 해요."],
  ["데이터와 약관", "응답은 고객사 것이에요", "응답과 고객은 언제든 CSV로 내려받을 수 있어요. 학습, 광고, 판매에 쓰지 않아요."],
] as const;
const STEPS = [
  ["설문 다시 만들기", "AI에게 'Tally 설문을 quiry 폼으로 만들어 줘'라고 하거나 편집 화면에서 질문을 만들어요.", "blue", "우리 팀 · AI"],
  ["Tally 응답 내려받기", "Tally 설문의 Submissions에서 CSV로 내려받아요.", "yellow", "우리 팀"],
  ["템플릿에 옮겨 가져오기", "응답 탭의 '가져오기'에서 이 설문 템플릿을 받아 열을 맞춰 붙여 넣고 올려요. AI에 맡겨도 돼요.", "green", "우리 팀 · AI"],
  ["주소 바꾸고 닫기", "사이트의 Tally 링크와 팝업을 quiry 폼으로 바꾸고 Tally 설문을 닫아요.", "yellow", "우리 팀"],
] as const;
const CALLS = [
  [<><code>tally.so/r/w4xYz</code> 링크</>, <code>form.quiry.me/f/f_8k2m</code>, "단독 주소, QR 코드도 그대로"],
  [<code>Tally.openPopup(id)</code>, <code>Quiry.form.open(id, {"{ mode: 'modal' }"})</code>, <>전체 레이어는 <code>mode: 'layer'</code></>],
  [<><code>hiddenFields</code>, 주소의 <code>?utm=</code></>, <code>values: {"{ utm }"}</code>, "숨긴 질문에 넣어요"],
  [<code>onSubmit</code>, <code>onSubmit</code>, "제출 뒤 내 코드 실행"],
  ["본문에 넣는 embed", "레이어나 단독 주소로", "본문 안 embed 는 아직 없어요"],
] as const;
const WHAT = [
  ["짧은 글, 긴 글, 이메일, 전화", "같은 유형", ""],
  ["객관식, 드롭다운, 체크박스", "하나 고르기, 여러 개 고르기", "드롭다운은 '목록으로 보이기'"],
  ["숫자, 날짜, 별점, 척도", "짧은 글", "값은 글자로 남아요"],
  ["숨은 필드", "숨긴 질문", "사이트가 채워 넘겨요"],
  ["응답", "응답", "'가져옴' 표시, 원래 제출 시각. 대화는 열지 않아요"],
  ["응답자 이메일, 전화", "quiry 고객", "같은 연락처의 고객이 있으면 이어요"],
  ["조건 분기, 계산, 결제, 서명, 파일 올리기", "옮기지 않음", "내려받은 원본 파일에 남아요"],
] as const;
const FAQ = [
  ["Tally에서 받은 CSV를 그대로 올려도 되나요?", "아니요. quiry 폼 템플릿 열에 맞춰 옮겨 붙여 주세요. 머리글은 질문 이름이나 키 둘 다 돼요. 쓰던 AI에 맡기면 MCP로 열을 맞춰 넣어요."],
  ["응답이 많으면요?", "한 번에 5,000줄, 10MB까지 올릴 수 있어요. 더 많으면 나눠 올려 주세요. 같은 고객의 응답은 한 고객에 이어져요."],
  ["가져온 응답에도 답장할 수 있나요?", "네. 응답 표에서 '대화 열기'를 누르면 그 고객과 대화가 열려요. 가져올 때는 대화를 열지 않아요."],
  ["고객에게 알림이 가나요?", "아니요. 가져오는 동안 고객과 멤버 모두에게 알림, 웹훅, 메일을 보내지 않아요."],
  ["잘못 가져왔어요", "가져온 뒤 24시간 안에는 응답 탭에서 되돌릴 수 있어요. 새로 만든 고객도 함께 지워요."],
  ["요금은 어떻게 되나요?", "설문 하나는 무료로 써요. 더 필요하면 요금 안내를 봐 주세요."],
] as const;
const mapHead = <thead><tr><th scope="col">Tally</th><th scope="col">quiry 폼</th><th scope="col">메모</th></tr></thead>;
const WM = <svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 20 932 370"><path d="M150,140 V200 A60,60 0 0 0 30,200 A60,60 0 0 0 150,200 V300 C150,340 192,340 192,310 C192,290 174,272 152,264 C182,256 210,210 222,142" fill="none" stroke="#344FE0" strokeWidth="24" strokeLinecap="butt" strokeLinejoin="round" /><circle cx="150" cy="140" r="12" fill="#344FE0" /><path d="M222,142 V228 A32,32 0 0 0 286,228 V142 V234 A26,26 0 0 0 338,234 V152 C338,128 312,112 312,88 C312,54 364,54 364,88 C364,112 338,128 338,152 V234 A26,26 0 0 0 390,234 V188 C390,154 416,138 442,146 C462,153 456,184 472,184 C484,184 488,162 490,142 V228 A32,32 0 0 0 554,228 V142 V326 C554,372 512,378 490,354" fill="none" stroke="#5B6172" strokeWidth="24" strokeLinecap="round" strokeLinejoin="round" /><g transform="translate(646 284) scale(0.58) translate(0 -260)"><path d="M70,84 C62,60 26,58 26,96 V260 M0,152 H58 C80,152 92,158 100,170 M158,142 A58,58 0 1 0 158.1,142 M240,260 V190 C240,158 262,142 292,146 M318,260 V176 A30,30 0 0 1 378,176 V260 M378,176 A30,30 0 0 1 438,176 V260" fill="none" stroke="#0E7581" strokeWidth="31" strokeLinecap="round" strokeLinejoin="round" /></g></svg>;
const GLYPH = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>;

export default function TallyPage() {
  const row = [["otter", "sky", -6], ["fox", "orange", 5], ["rabbit", "pink", -4], ["penguin", "blue", 7], ["panda", "yellow", -7]] as const;
  return (
    <div className="ct ty" lang="ko">
      <JsonLd data={{ "@context": "https://schema.org", "@graph": [
        { "@type": "WebPage", name: TITLE, description: DESC, url: URL, inLanguage: "ko" },
        { "@type": "BreadcrumbList", itemListElement: [
          { "@type": "ListItem", position: 1, name: "quiry 폼", item: "https://form.quiry.me" },
          { "@type": "ListItem", position: 2, name: TITLE, item: URL },
        ] },
        { "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
      ] }} />
      <header className="hd">
        <div className="wrap">
          <a className="wml" href="/" aria-label="quiry 폼">{WM}</a>
          <nav aria-label="이 페이지">
            <a href="#steps">옮기는 순서</a><a href="#code">코드 바꾸기</a><a href="#what">옮기는 범위</a><a href="#faq">자주 묻는 질문</a>
          </nav>
          <span className="sp" />
          <a className="btn sm ghost" href={MANUAL}>매뉴얼</a>
          <a className="btn sm" href={START}>무료로 시작하기</a>
        </div>
      </header>

      <section className="hero" aria-labelledby="mg-t">
        <div className="deco" aria-hidden="true">
          {stk("fox", "orange", -6, { left: 120, top: 150, width: 104 })}
          {stk("penguin", "blue", 6, { right: 140, top: 120, width: 88 })}
          {stk("otter", "sky", -4, { right: 300, top: 330, width: 64 })}
          <p className="bub me" style={{ left: 84, top: 402 }}><span className="who">김서연 · 오전 10:12</span>Tally로 남긴 견적 요청, 확인하셨어요?</p>
          <p className="bub team" style={{ right: 72, top: 424 }}><span className="who">이지원 · 오전 10:15</span>네, 남겨 주신 답변 보면서 바로 연락드릴게요.</p>
        </div>
        <div className="wrap">
          <span className="eyebrow"><span className="from">Tally</span>quiry 폼으로 옮기기</span>
          <h1 id="mg-t">Tally 설문과 응답,<br /><span className="hl">그대로 옮겨 와요<span className="knot" aria-hidden="true" /></span></h1>
          <p className="lead">질문은 AI에게 맡기고, 응답은 템플릿으로 가져와요.</p>
          <div className="cta"><a className="btn" href={START}>무료로 시작하기</a><a className="btn line" href="#steps">옮기는 순서 보기</a></div>
        </div>
      </section>

      <section className="sec alt diff" id="diff" aria-labelledby="diff-t">
        <div className="wrap">
          {orn(<><path d="M14 118 C64 146 104 92 146 100 C174 105 186 86 194 66" /><g transform="translate(200 58) scale(.85)"><path d="M0 0 C-10 -22 -46 -26 -44 -4 C-42 14 -16 10 0 0" /><path d="M0 0 C10 -22 46 -26 44 -4 C42 14 16 10 0 0" /><path d="M2 2 C8 18 18 34 28 48" /><circle cx="0" cy="0" r="6" /></g></>, null)}
          <div className="sh"><span className="k">quiry 폼 소개</span><h2 id="diff-t">설문으로 받고<br />대화로 이어요</h2></div>
          <div className="grid">
            {([["panda", "yellow", -5], ["otter", "sky", 4], ["seal", "green", 6], ["rabbit", "pink", -4]] as const).map(([a, bg, r], i) => (
              <div className="it" key={a}>{stk(a, bg, r)}<div><span className="big">{DIFF[i][0]}</span><h3>{DIFF[i][1]}</h3><p>{DIFF[i][2]}</p></div></div>
            ))}
          </div>
        </div>
      </section>

      <section className="sec alt" id="steps" aria-labelledby="steps-t">
        <div className="wrap">
          {orn(<><path d="M222 44 C250 90 210 128 160 118 C110 108 96 70 40 84" /><circle cx="40" cy="84" r="6" /></>, stk("panda", "yellow", 6, { left: 176, top: 6 }))}
          <div className="sh"><span className="k">옮기는 순서</span><h2 id="steps-t">네 단계로 옮겨요</h2></div>
          <div className="steps"><svg className="cord" viewBox="0 0 1000 60" preserveAspectRatio="none" aria-hidden="true"><path d="M0 30 C120 0 200 60 333 30 S540 0 667 30 S880 60 1000 30" /></svg>
            {STEPS.map(([t, p, bg, w], i) => (
              <div className="step" key={t}><span className="n num">{i + 1}</span><h3>{t}</h3><p>{p}</p><span className="who" style={{ "--bg": `var(--c-${bg})` } as React.CSSProperties}><b>{w}</b></span></div>
            ))}
          </div>
        </div>
      </section>

      <section className="sec" id="code" aria-labelledby="code-t">
        <div className="wrap">
          {orn(<><path d="M40 40 C30 90 80 130 140 110 S220 80 230 130" /><circle cx="230" cy="130" r="6" /></>, stk("deer", "green", -5, { left: 8, top: 4 }))}
          <div className="sh"><span className="k">코드 바꾸기</span><h2 id="code-t">Tally 팝업 자리에<br />quiry 폼을 띄워요</h2></div>
          <div className="swap">
            <div className="code" role="group" aria-label="지울 Tally 코드"><span className="cap">지울 코드</span>
              <span className="ln d">&lt;script src=<span className="s">&quot;…/embed.js&quot;</span>&gt;&lt;/script&gt;</span>
              {["Tally.openPopup('w4xYz', {", "  hiddenFields: { utm },", "  onSubmit: (p) => track(p),", "});"].map((l) => <span key={l} className="ln d">{l}</span>)}<span className="ln"> </span></div>
            <span className="arr" aria-hidden="true">{GLYPH}</span>
            <div className="code" role="group" aria-label="넣을 quiry 코드"><span className="cap">넣을 코드</span>
              <span className="ln">&lt;script src=<span className="s">&quot;https://quiry.me/w.js&quot;</span></span>
              <span className="ln">  data-workspace=<span className="s">&quot;my-team&quot;</span></span>
              <span className="ln">  data-widget=<span className="s">&quot;my-site&quot;</span> async&gt;&lt;/script&gt;</span>
              <span className="ln">Quiry.form.open(<span className="s">&apos;f_8k2m&apos;</span>, {"{"}</span>
              <span className="ln">  mode: <span className="s">&apos;modal&apos;</span>, values: {"{ utm }"},</span>
              <span className="ln">  onSubmit: (r) =&gt; track(r),</span>
              <span className="ln">{"});"}</span>
            </div>
          </div>
          <table className="map">{mapHead}<tbody>{CALLS.map((c, i) => <tr key={i}><td>{c[0]}</td><td>{c[1]}</td><td>{c[2]}</td></tr>)}</tbody></table>
        </div>
      </section>

      <section className="sec alt" id="what" aria-labelledby="what-t">
        <div className="wrap">
          {orn(<><path d="M210 70 C170 40 120 60 120 96 C120 130 70 140 30 120" /><circle cx="30" cy="120" r="6" /></>, stk("rabbit", "pink", 4, { left: 180, top: 30 }))}
          <div className="sh"><span className="k">옮기는 범위</span><h2 id="what-t">옮기는 것과<br />남는 것</h2></div>
          <table className="map">{mapHead}<tbody>{WHAT.map((r, i) => <tr key={i} className={i === 6 ? "no" : undefined}><td>{r[0]}</td><td>{r[1]}</td><td>{r[2]}</td></tr>)}</tbody></table>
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
          <h2 id="end-t">Tally 설문 하나부터<br />옮겨 보세요</h2>
          <p>설문 하나는 무료로 옮겨 써요.<br />옮기다 막히면 언제든 물어봐 주세요.</p>
          <div className="cta"><a className="btn" href={START}>무료로 시작하기</a><a className="btn line" href={MANUAL}>매뉴얼 보기</a></div>
        </div>
      </section>

      <SiteFooter L="ko" links={[{ href: "/tally", label: "Tally에서 옮기기" }]} maxw={1200} />
    </div>
  );
}
