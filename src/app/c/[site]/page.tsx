import SiteScreen from "./SiteScreen";

export const dynamic = "force-dynamic";

export default async function SitePage({ params }: { params: Promise<{ site: string }> }) {
  return <SiteScreen site={(await params).site} />;
}
