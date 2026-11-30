import type { Metadata } from "next";
import { DEFAULT_BASE_URL } from "./base-url";

// 공개 페이지의 공유 미리보기(og, twitter). 이미지는 public/og.png 이고 metadataBase 로 절대 주소가 된다.
export const OG_IMAGE = { url: "/og.png", width: 1280, height: 640 };
export function shareMeta(L: "ko" | "en", title: string, description: string, url: string): Pick<Metadata, "openGraph" | "twitter"> {
  return {
    openGraph: { type: "website", title, description, url, siteName: "quiry", locale: L === "en" ? "en_US" : "ko_KR", images: [OG_IMAGE] },
    twitter: { card: "summary_large_image", title, description, images: [OG_IMAGE.url] },
  };
}
export const META_BASE = new URL(DEFAULT_BASE_URL);
