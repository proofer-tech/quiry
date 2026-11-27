import ChatClient from "./ChatClient";

export const dynamic = "force-dynamic";

export default async function Embed({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  const { site } = await searchParams;
  return <ChatClient mode="widget" site={site ?? null} />;
}
