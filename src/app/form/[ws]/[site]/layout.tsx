import { SiteMark } from "@/components/console/SiteMark";

// 사이트 화면(목록, 보관함, 설치)에 들어오면 마지막으로 본 사이트를 쿠키에 남긴다
export default async function Layout({ children, params }: { children: React.ReactNode; params: Promise<{ ws: string; site: string }> }) {
  const { ws, site } = await params;
  return <>{children}<SiteMark ws={ws} site={site} /></>;
}
