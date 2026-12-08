import { formConsoleTitle } from "@/lib/form-meta";
import FormListView from "../../../FormListView";
export async function generateMetadata({ params }: { params: Promise<{ ws: string; site: string }> }) {
  const p = await params;
  return formConsoleTitle(p.ws, "archive", p.site);
}

export const dynamic = "force-dynamic";
export default function Page(p: { params: Promise<{ ws: string; site: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <FormListView {...p} kind="archive" />;
}
