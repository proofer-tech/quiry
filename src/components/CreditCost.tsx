// 시안 CmpCreditCost: 크레딧이 빠지는 기능 옆에 붙는 동전과 숫자. 단가는 서버가 credit_rates 에서 읽어 n 으로 넘긴다(숫자를 직접 적지 않는다).
// tone: default(밝은 바탕), dark(어두운 버튼 위), none(빠지지 않음). n 이 0 이면 none 으로 그린다. size: sm(버튼 옆, 목록), md(표, 카드).
export default function CreditCost({ n, per = "", tone = "default", size = "sm", locale = "ko" }: { n: number | null | undefined; per?: string; tone?: "default" | "dark" | "none"; size?: "sm" | "md"; locale?: "ko" | "en" }) {
  if (n == null) return null;
  const t = n === 0 ? "none" : tone, ko = locale === "ko";
  const label = t === "none" ? (ko ? "크레딧이 빠지지 않아요" : "No credits used") : `${per ? per + " " : ""}${n.toLocaleString()} ${ko ? "크레딧" : "credits"}`;
  return (
    <span className="ccc" data-tone={t} data-size={size} role="img" aria-label={label} title={label}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M14.8 9.2a4 4 0 1 0 0 5.6" /></svg>
      {t === "none" ? (ko ? "무료" : "Free") : n.toLocaleString()}
      {per && t !== "none" && <span className="ccc-u">{per}</span>}
    </span>
  );
}
