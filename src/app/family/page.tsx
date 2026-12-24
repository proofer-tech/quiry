import FamilyPortal, { portalMetadata } from "./Portal";

export const dynamic = "force-dynamic";
export const generateMetadata = portalMetadata;

export default function Page() {
  return <FamilyPortal home="/family" />;
}
