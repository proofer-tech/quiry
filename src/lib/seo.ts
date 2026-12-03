import type { Metadata } from "next";
import { DEFAULT_BASE_URL } from "./base-url";

// 공개 페이지의 공유 미리보기(og, twitter). 이미지는 public/og.png 이고 metadataBase 로 절대 주소가 된다.
// LinkedIn 등은 이미지를 주소로 캐시하므로 og.png 를 바꾸면 v 값을 올린다.
export const OG_IMAGE = { url: "/og.png?v=20261201", width: 1280, height: 640 };
// form.quiry.me 공개 페이지(랜딩, tally)용. public/og-form.png 를 바꾸면 v 값을 올린다.
export const OG_IMAGE_FORM = { url: "/og-form.png?v=20261204", width: 1280, height: 640 };
export function shareMeta(L: "ko" | "en", title: string, description: string, url: string, image = OG_IMAGE): Pick<Metadata, "openGraph" | "twitter"> {
  return {
    openGraph: { type: "website", title, description, url, siteName: "quiry", locale: L === "en" ? "en_US" : "ko_KR", images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
  };
}
export const META_BASE = new URL(DEFAULT_BASE_URL);
