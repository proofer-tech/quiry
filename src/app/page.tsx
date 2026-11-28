export default function Home() {
  return (
    <main style={{ maxWidth: 560, margin: "0 auto", padding: "80px 20px", fontFamily: "LINESeedKR, -apple-system, sans-serif" }}>
      <img src="/brand/quiry-wordmark.svg" alt="quiry" width={140} height={50} style={{ width: 140, height: "auto", display: "block" }} />
      <p style={{ color: "#5B6172", marginTop: 20 }}>프루퍼 사이트의 문의 채팅 서비스입니다. 운영자는 <a href="/console">콘솔</a>로 들어가세요.</p>
    </main>
  );
}
