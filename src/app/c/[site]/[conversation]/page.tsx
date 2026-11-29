import SiteScreen from "../SiteScreen";

export const dynamic = "force-dynamic";

export default async function ConversationPage({ params }: { params: Promise<{ site: string; conversation: string }> }) {
  const p = await params;
  return <SiteScreen site={p.site} conversation={p.conversation} />;
}
