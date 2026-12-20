// Business 전용 표시의 단일 모양(시안 .plan): 흰 바탕, 회색 1px 선, 작은 자물쇠, 둥근 알약. 스타일은 console.css 의 .q-partner.
export default function PartnerBadge({ className, label = "Business", href, title }: { className?: string; label?: string; href?: string; title?: string }) {
  const Tag = href ? "a" : "span", cn = className ? `q-partner ${className}` : "q-partner";
  return (
    <Tag className={cn} {...(href ? { href, title } : {})}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
      {label}
    </Tag>
  );
}
