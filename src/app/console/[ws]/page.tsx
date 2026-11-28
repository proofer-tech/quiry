import { redirect } from "next/navigation";

export default async function WsHome({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  redirect(`/console/${ws}/inbox`);
}
