import SiteScreen, { siteMetadata } from "../SiteScreen";

export async function generateMetadata({ params }: { params: Promise<{ site: string }> }) {
  return siteMetadata((await params).site);
}

export const dynamic = "force-dynamic";

export default async function ConversationPage({ params, searchParams }: { params: Promise<{ site: string; conversation: string }>; searchParams: Promise<{ quiry_key?: string }> }) {
  const p = await params;
  return <SiteScreen site={p.site} conversation={p.conversation} linkKey={(await searchParams).quiry_key} />;
}
