import { permanentRedirect } from "next/navigation";

export default async function OldContactFields({ params }: { params: Promise<{ ws: string }> }) {
  permanentRedirect(`/console/${(await params).ws}/settings/app/lead/fields?app=lead`);
}
