import FormListView from "../../../FormListView";
export const dynamic = "force-dynamic";
export default function Page(p: { params: Promise<{ ws: string; site: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <FormListView {...p} kind="archive" />;
}
