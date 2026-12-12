import { permanentRedirect } from "next/navigation";

export default async function Old({ params }: { params: Promise<{ ws: string; site: string; id: string }> }) {
  const { ws, id } = await params;
  permanentRedirect(`/console/${ws}/settings/webhooks/${id}`);
}
