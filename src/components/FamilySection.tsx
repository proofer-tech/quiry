import "./family-section.css";

// quiry 패밀리 섹션. 랜딩 맨 끝에서 같이 쓰고 current 로 지금 보는 사이트를 받는다. 문구는 시안 그대로(한국어)
// 세 사이트 카드를 모든 랜딩에서 보인다(quiry, form 랜딩에서 link 로 가는 내부 링크)
const FORM_LOGO = `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 20 932 370"><path d="M150,140 V200 A60,60 0 0 0 30,200 A60,60 0 0 0 150,200 V300 C150,340 192,340 192,310 C192,290 174,272 152,264 C182,256 210,210 222,142" fill="none" stroke="#344FE0" stroke-width="24" stroke-linecap="butt" stroke-linejoin="round"/><circle cx="150" cy="140" r="12.0" fill="#344FE0"/><path d="M222,142 V228 A32,32 0 0 0 286,228 V142 V234 A26,26 0 0 0 338,234 V152 C338,128 312,112 312,88 C312,54 364,54 364,88 C364,112 338,128 338,152 V234 A26,26 0 0 0 390,234 V188 C390,154 416,138 442,146 C462,153 456,184 472,184 C484,184 488,162 490,142 V228 A32,32 0 0 0 554,228 V142 V326 C554,372 512,378 490,354" fill="none" stroke="#5B6172" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/><g transform="translate(646 284) scale(0.58) translate(0 -260)"><path d="M70,84 C62,60 26,58 26,96 V260 M0,152 H58 C80,152 92,158 100,170 M158,142 A58,58 0 1 0 158.1,142 M240,260 V190 C240,158 262,142 292,146 M318,260 V176 A30,30 0 0 1 378,176 V260 M378,176 A30,30 0 0 1 438,176 V260" fill="none" stroke="#0E7581" stroke-width="31" stroke-linecap="round" stroke-linejoin="round"/></g></svg>`;

const LINK_LOGO = `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 20 932 370"><path d="M150,140 V200 A60,60 0 0 0 30,200 A60,60 0 0 0 150,200 V300 C150,340 192,340 192,310 C192,290 174,272 152,264 C182,256 210,210 222,142" fill="none" stroke="#344FE0" stroke-width="24" stroke-linecap="butt" stroke-linejoin="round"/><circle cx="150" cy="140" r="12.0" fill="#344FE0"/><path d="M222,142 V228 A32,32 0 0 0 286,228 V142 V234 A26,26 0 0 0 338,234 V152 C338,128 312,112 312,88 C312,54 364,54 364,88 C364,112 338,128 338,152 V234 A26,26 0 0 0 390,234 V188 C390,154 416,138 442,146 C462,153 456,184 472,184 C484,184 488,162 490,142 V228 A32,32 0 0 0 554,228 V142 V326 C554,372 512,378 490,354" fill="none" stroke="#5B6172" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/><g transform="translate(646 284) scale(0.58) translate(0 -260)"><path d="M26,60 V230 C26,256 44,262 60,254 M110,142 V260 M170,260 V142 M170,196 C170,160 192,142 220,142 C248,142 270,160 270,196 V260 M330,60 V260 M410,142 L334,214 M360,190 L416,260" fill="none" stroke="#0A7BC4" stroke-width="31" stroke-linecap="round" stroke-linejoin="round"/><circle cx="110" cy="92" r="19" fill="#0A7BC4"/></g></svg>`;

const SEND_LOGO = `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 20 990 370"><path d="M150,140 V200 A60,60 0 0 0 30,200 A60,60 0 0 0 150,200 V300 C150,340 192,340 192,310 C192,290 174,272 152,264 C182,256 210,210 222,142" fill="none" stroke="#344FE0" stroke-width="24" stroke-linecap="butt" stroke-linejoin="round"></path><circle cx="150" cy="140" r="12.0" fill="#344FE0"></circle><path d="M222,142 V228 A32,32 0 0 0 286,228 V142 V234 A26,26 0 0 0 338,234 V152 C338,128 312,112 312,88 C312,54 364,54 364,88 C364,112 338,128 338,152 V234 A26,26 0 0 0 390,234 V188 C390,154 416,138 442,146 C462,153 456,184 472,184 C484,184 488,162 490,142 V228 A32,32 0 0 0 554,228 V142 V326 C554,372 512,378 490,354" fill="none" stroke="#5B6172" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"></path><g transform="translate(646 284) scale(0.58) translate(0 -260)"><path d="M88,160 C80,147 66,142 48,142 C24,142 10,156 10,172 C10,190 26,196 48,201 C72,206 90,214 90,232 C90,250 74,260 50,260 C30,260 14,254 4,240 M124,201 H240 A58,58 0 1 0 224,242 M290,260 V142 M290,196 C290,160 312,142 340,142 C368,142 390,160 390,196 V260 M546,60 V260 M546,201 A58,58 0 1 0 430,201 A58,58 0 1 0 546,201" fill="none" stroke="#C2410C" stroke-width="31" stroke-linecap="round" stroke-linejoin="round"></path></g></svg>`;

const GO = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>;

const SITES = [
  { id: "quiry", href: "https://quiry.me/", dm: "quiry.me", fa: "#344FE0", fs: "#EEF2FF", desc: "사이트에 문의 위젯을 달아요. 창을 닫고 떠난 고객에게도 답장이 메일과 문자로 따라가요." },
  { id: "form", href: "https://form.quiry.me/", dm: "form.quiry.me", fa: "#0E7581", fs: "#E8F6F7", desc: "보던 페이지 위에 설문을 띄워요. 답변 하나하나가 받은 문의의 대화로 들어와요." },
  { id: "link", href: "https://link.quiry.me/", dm: "link.quiry.me", fa: "#0A7BC4", fs: "#E6F4FC", desc: "URL 단축 링크와 QR로 들어온 방문자를 고객 기록까지 이어요." },
  { id: "send", href: "https://send.quiry.me/", dm: "send.quiry.me", fa: "#C2410C", fs: "#FFF1E8", desc: "고객 기록에서 받는 사람을 골라 메일을 보내요. 답장은 받은 문의로 들어와요." },
] as const;

// 영어판(link /en): 문구는 docs/link-landing-en.md 의 quiry family 절
const EN = {
  quiry: "Add an inquiry widget to your site. Replies reach customers by email and text even after they close the window.",
  form: "Show a survey over the page your visitor is on. Each answer opens a conversation in your inbox.",
  link: "Connect visitors from short links and QR codes to the customer record.",
  send: "Pick recipients from your customer records and send email. Replies come into your inbox.",
};

export default function FamilySection({ current, L = "ko" }: { current: "quiry" | "form" | "link" | "send"; L?: "ko" | "en" }) {
  const en = L === "en";
  return (
    <section className="fam" aria-labelledby="fam-t">
      <div className="fwrap">
        <div className="fhd"><div><span className="kick">{en ? "quiry family" : "quiry 패밀리"}</span><h2 id="fam-t">{en ? "One account for all of it" : "한 계정으로 같이 써요"}</h2></div><p>{en ? "Workspaces, sites, and customers are shared. There is nothing to sign up for separately and nothing to move over." : "워크스페이스와 사이트, 고객을 함께 써요. 따로 가입하거나 옮겨 담을 게 없어요."}</p></div>
        <div className="cards">
          {SITES.map((s) => {
            const here = s.id === current;
            const body = (
              <>
                <span className="ft2">
                  {s.id === "quiry"
                    ? <img className="flogo" src="/brand/quiry-wordmark.svg" alt="quiry" />
                    : <span className="flogo" role="img" aria-label={s.id === "send" ? (en ? "quiry send" : "quiry 발송") : s.id === "link" ? (en ? "quiry link" : "quiry 링크") : (en ? "quiry form" : "quiry 폼")} dangerouslySetInnerHTML={{ __html: s.id === "send" ? SEND_LOGO : s.id === "link" ? LINK_LOGO : FORM_LOGO }} />}
                  <p>{en ? EN[s.id] : s.id === "form" && current !== "quiry" ? "보던 페이지 위에 설문을 띄워요. 답변마다 받은 문의에 대화가 열려요." : s.desc}</p>
                  {here ? <span className="here">{en ? "You are here" : "지금 보고 있어요"}</span> : <span className="go">{en ? "Explore" : "둘러보기"}{GO}</span>}
                </span>
                <span className="fdm">{s.dm}</span>
              </>
            );
            const st = { "--fa": s.fa, "--fs": s.fs } as React.CSSProperties;
            return here
              ? <div key={s.id} className="fc2" style={st}>{body}</div>
              : <a key={s.id} className="fc2" href={s.href} style={st}>{body}</a>;
          })}
        </div>
      </div>
    </section>
  );
}
