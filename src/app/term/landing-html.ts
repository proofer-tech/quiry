// term 랜딩 본문: 섹션별 파일(landing/*.ts)을 시안 순서대로 이어 붙인다. 패밀리 구역과 바닥은 공용 컴포넌트가 그린다.
import { HEADER_HTML } from "./landing/header";
import { HERO_HTML } from "./landing/hero";
import { HOW_HTML } from "./landing/how";
import { MOMENTS_HTML } from "./landing/moments";
import { AI_HTML } from "./landing/ai";
import { PRICE_FAQ_HTML } from "./landing/price-faq";

export const TERM_LANDING_HTML = [HEADER_HTML, HERO_HTML, HOW_HTML, MOMENTS_HTML, AI_HTML, PRICE_FAQ_HTML].join("\n");
