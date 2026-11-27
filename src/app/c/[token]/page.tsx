import ChatClient from "@/app/embed/ChatClient";

export const dynamic = "force-dynamic";

// 답장 메일의 "대화 이어가기" 링크. 위젯 없이 같은 대화를 이어 간다.
export default async function Continue({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <div style={{ maxWidth: 560, margin: "0 auto", borderLeft: "1px solid var(--line)", borderRight: "1px solid var(--line)" }}>
      <ChatClient mode="link" conv={token} />
    </div>
  );
}
