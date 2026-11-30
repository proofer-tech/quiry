// schema.org JSON-LD 한 덩어리를 script 로 낸다. "<" 를 이스케이프해서 script 를 닫는 문자열을 막는다.
export function JsonLd({ data }: { data: object }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}
