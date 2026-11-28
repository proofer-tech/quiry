import { ContactsBodySkeleton } from "@/components/console/Skeleton";

export default function Loading() {
  return (
    <div className="q-card q-shell q-crm">
      <aside className="q-fside" aria-hidden="true" />
      <section className="q-res" aria-label="고객 목록"><header className="q-res-head"><h1>고객</h1></header><ContactsBodySkeleton /></section>
    </div>
  );
}
