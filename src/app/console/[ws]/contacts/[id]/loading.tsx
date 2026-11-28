import { ContactDetailSkeleton } from "@/components/console/Skeleton";

export default async function Loading({ params }: { params: Promise<{ ws: string }> }) {
  return <ContactDetailSkeleton ws={(await params).ws} />;
}
