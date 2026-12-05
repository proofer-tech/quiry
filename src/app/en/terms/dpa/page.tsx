import LegalPage, { legalMetadata } from "@/components/legal/LegalPage";

export const dynamic = "force-dynamic";
export const generateMetadata = () => legalMetadata("dpa", "en");
export default function Page() { return <LegalPage doc="dpa" L="en" />; }
