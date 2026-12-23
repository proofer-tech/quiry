// 개별팩 이름: 앱 글자 워드마크와 "Business" 를 한 줄로 그린다. 시안 SettingsPlanSingle 의 .svc-wm(높이 .72em, 기준선 -.03em, 오른쪽 간격 .3em)과 같다.
// 글자 경로 출처: send, form, link 는 src/components/FamilySection.tsx 의 *_LOGO 안 서비스 글자 path, chat 과 term 은 시안 SettingsPlanSingle(chat 은 랜딩 로고 글자, term 은 chat 의 t, 그리고 send 의 e, form 의 r, m 을 이어 붙임).
// 스크린 리더에는 svg 의 aria-label 과 뒤의 텍스트가 이어져 "chat Business" 로 읽힌다.
export type PackApp = "chat" | "send" | "form" | "term" | "link";

const S = { fill: "none", strokeWidth: 31, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const T = (x: number, d: string) => <path transform={`translate(${x} 0)`} d={d} />;

const GLYPH: Record<PackApp, { vb: string; color: string; body: React.ReactNode }> = {
  chat: { vb: "-16 40 506 240", color: "#344FE0", body: <path d="M108,170 A58,58 0 1 0 108,232 M150,84 V260 M150,188 C150,160 166,146 188,146 C208,146 218,160 218,182 V260 M372,142 V260 M372,201 A58,58 0 1 0 256,201 A58,58 0 1 0 372,201 M432,98 V228 C432,252 448,262 474,256 M404,146 H466" /> },
  send: { vb: "-12 40 574 240", color: "#C2410C", body: <path d="M88,160 C80,147 66,142 48,142 C24,142 10,156 10,172 C10,190 26,196 48,201 C72,206 90,214 90,232 C90,250 74,260 50,260 C30,260 14,254 4,240 M124,201 H240 A58,58 0 1 0 224,242 M290,260 V142 M290,196 C290,160 312,142 340,142 C368,142 390,160 390,196 V260 M546,60 V260 M546,201 A58,58 0 1 0 430,201 A58,58 0 1 0 546,201" /> },
  form: { vb: "-16 40 470 240", color: "#0E7581", body: <path d="M70,84 C62,60 26,58 26,96 V260 M0,152 H58 C80,152 92,158 100,170 M158,142 A58,58 0 1 0 158.1,142 M240,260 V190 C240,158 262,142 292,146 M318,260 V176 A30,30 0 0 1 378,176 V260 M378,176 A30,30 0 0 1 438,176 V260" /> },
  term: { vb: "-12 40 488 240", color: "#4D7C0F", body: <>{T(-400, "M432,98 V228 C432,252 448,262 474,256 M404,146 H466")}{T(-14, "M124,201 H240 A58,58 0 1 0 224,242")}{T(22, "M240,260 V190 C240,158 262,142 292,146 M318,260 V176 A30,30 0 0 1 378,176 V260 M378,176 A30,30 0 0 1 438,176 V260")}</> },
  link: { vb: "10 40 422 240", color: "#0A7BC4", body: <><path d="M26,60 V230 C26,256 44,262 60,254 M110,142 V260 M170,260 V142 M170,196 C170,160 192,142 220,142 C248,142 270,160 270,196 V260 M330,60 V260 M410,142 L334,214 M360,190 L416,260" /><circle cx="110" cy="92" r="19" fill="#0A7BC4" stroke="none" /></> },
};

// bare: "Business" 없이 워드마크만 1.3em 으로 그린다(시안 FamilyLanding 의 ? 팝오버 .tip-in .svc-wm)
export default function PackName({ app, className, bare }: { app: PackApp; className?: string; bare?: boolean }) {
  const g = GLYPH[app];
  return (
    <span className={className} data-pack={app}>
      <svg viewBox={g.vb} role="img" aria-label={app} stroke={g.color} {...S} style={bare ? { display: "block", height: "1.3em", width: "auto", margin: 0 } : { display: "inline-block", height: ".72em", width: "auto", verticalAlign: "-.03em", marginRight: ".3em" }}>{g.body}</svg>
      {!bare && "Business"}
    </span>
  );
}
