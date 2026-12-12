import { permanentRedirect } from "next/navigation";
import { leadBaseUrl } from "@/lib/base-url";

export default async function OldContactFields({ params }: { params: Promise<{ ws: string }> }) {
  permanentRedirect(`${leadBaseUrl()}/${(await params).ws}/fields`);
}
