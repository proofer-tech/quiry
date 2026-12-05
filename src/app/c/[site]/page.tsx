import SiteScreen, { siteMetadata } from "./SiteScreen";

export async function generateMetadata({ params }: { params: Promise<{ site: string }> }) {
  return siteMetadata((await params).site);
}

export const dynamic = "force-dynamic";

export default async function SitePage({ params }: { params: Promise<{ site: string }> }) {
  return <SiteScreen site={(await params).site} />;
}
