import { redirect } from "next/navigation";

export default async function Old({ params }: { params: Promise<{ ws: string; id: string }> }) {
  const { ws, id } = await params;
  redirect(`/console/${ws}/settings/webhooks/${id}`);
}
