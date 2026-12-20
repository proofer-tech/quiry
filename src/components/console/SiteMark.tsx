"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

// 폼 콘솔에서 마지막으로 본 사이트 key 를 쿠키(qf_site_<ws>)에 남긴다. /<ws> 서버 redirect 와 레일 링크가 읽는다.
export const siteCookie = (ws: string) => `qf_site_${ws}`;

export function SiteMark({ ws, site }: { ws: string; site: string }) {
  useEffect(() => { document.cookie = `${siteCookie(ws)}=${encodeURIComponent(site)}; path=/; max-age=31536000; samesite=lax`; }, [ws, site]);
  return null;
}

// 레일의 설문 링크 주소: 주소에 사이트 key 가 있으면 그 사이트, 기본 설문은 ?site=, 설문 화면은 쿠키(설문 레이아웃이 남김), 없으면 /<ws>
export function useSurveysHref(ws: string): string {
  const path = usePathname();
  const q = useSearchParams();
  const [saved, setSaved] = useState<string | null>(null);
  useEffect(() => {
    const m = document.cookie.split("; ").find((c) => c.startsWith(siteCookie(ws) + "="));
    setSaved(m ? decodeURIComponent(m.slice(siteCookie(ws).length + 1)) : null);
  }, [ws, path]);
  const seg = path.replace(/^\/form(?=\/)/, "").replace(/^\/console(?=\/)/, "").split("/").filter(Boolean); // form.quiry.me 는 /form 과 /console 을 떼고 쓴다
  const base = `/console/${ws}`;
  let key: string | null = null;
  if (seg[0] === ws && seg[1] && seg[1] !== "f") key = seg[1];
  else if (seg[1] === "f" && seg[2] === "default") key = q.get("site") ?? saved;
  else if (seg[1] === "f") key = saved;
  else key = saved;
  return key ? `${base}/${encodeURIComponent(key)}` : base;
}

export function SurveysLink({ ws, ...rest }: { ws: string } & Omit<React.ComponentProps<typeof Link>, "href">) {
  return <Link href={useSurveysHref(ws)} {...rest} />;
}
