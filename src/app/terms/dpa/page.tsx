import LegalPage, { legalMetadata } from "@/components/legal/LegalPage";

export const dynamic = "force-dynamic";
export const generateMetadata = () => legalMetadata("dpa", "ko");
export default async function Page({ searchParams }: { searchParams: Promise<{ v?: string }> }) { return <LegalPage doc="dpa" v={(await searchParams).v} />; }
