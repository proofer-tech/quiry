// 제목 앞 안 읽은 수 접두: 기존 접두를 떼고 n>0 이면 '(n) ' 을 붙인다. 화면 제목은 그대로 둔다
export const withUnread = (title: string, n: number) => {
  const base = title.replace(/^\(\d+\) /, "");
  return n > 0 ? `(${n}) ${base}` : base;
};
