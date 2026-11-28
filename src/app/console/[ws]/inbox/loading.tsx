import { InboxSkeleton } from "@/components/console/Skeleton";

export default function Loading() {
  return <InboxSkeleton filters={["내 담당", "전체", "담당자 없음", "안 읽음"]} />;
}
