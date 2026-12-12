import { permanentRedirect } from "next/navigation";
import { leadUrl } from "@/lib/base-url";

export default async function OldContact({ params }: { params: Promise<{ ws: string; id: string }> }) {
  const { ws, id } = await params;
  permanentRedirect(leadUrl(ws, `/${encodeURIComponent(id)}`));
}
