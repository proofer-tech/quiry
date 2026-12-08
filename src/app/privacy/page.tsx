import LegalPage, { legalMetadata } from "@/components/legal/LegalPage";

export const dynamic = "force-dynamic";
export const generateMetadata = () => legalMetadata("privacy", "ko");
export default async function Page({ searchParams }: { searchParams: Promise<{ v?: string }> }) { return <LegalPage doc="privacy" v={(await searchParams).v} />; }
