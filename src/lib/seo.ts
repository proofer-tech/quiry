import type { Metadata } from "next";
import { DEFAULT_BASE_URL } from "./base-url";
import { titleBrand } from "./host-brand";

// 공개 페이지의 공유 미리보기(og, twitter). 이미지는 public/og.png 이고 metadataBase 로 절대 주소가 된다.
// LinkedIn 등은 이미지를 주소로 캐시하므로 og.png 를 바꾸면 v 값을 올린다.
export const OG_IMAGE = { url: "/og.png?v=20261201", width: 1280, height: 640 };
// form.quiry.me 공개 페이지(랜딩, tally)용. public/og-form.png 를 바꾸면 v 값을 올린다.
export const OG_IMAGE_FORM = { url: "/og-form.png?v=20261204", width: 1280, height: 640 };
export function shareMeta(L: "ko" | "en", title: string, description: string, url: string, image = OG_IMAGE): Pick<Metadata, "openGraph" | "twitter"> {
  // 이미지는 그 페이지와 같은 호스트의 것으로 절대 주소를 만든다(metadataBase 는 quiry.me 라 chat 페이지가 엉뚱한 호스트를 가리키지 않게)
  const abs = { ...image, url: new URL(image.url, url).href };
  const page = new URL(url);
  return {
    openGraph: { type: "website", title, description, url, siteName: titleBrand(page.host, L, page.pathname), locale: L === "en" ? "en_US" : "ko_KR", images: [abs] },
    twitter: { card: "summary_large_image", title, description, images: [abs.url] },
  };
}
export const META_BASE = new URL(DEFAULT_BASE_URL);
