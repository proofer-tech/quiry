// quiry.me 와 form.quiry.me 가 로그인 쿠키를 함께 쓰도록 운영 도메인에서만 상위 도메인으로 건다.
// ponytail: localhost 는 호스트별로 따로 로그인한다(브라우저가 localhost 상위 도메인 쿠키를 믿을 수 없다). 도메인이 늘면 목록으로 바꾼다.
export function cookieDomain(host: string | null | undefined): string | undefined {
  const h = (host ?? "").split(":")[0].toLowerCase();
  return h === "quiry.me" || h.endsWith(".quiry.me") ? ".quiry.me" : undefined;
}
