// send 랜딩 본문: 섹션별 파일(landing/*.ts)을 시안 순서대로 이어 붙인다. 패밀리 섹션과 바닥은 공용 컴포넌트가 그린다.
// 섹션을 채우는 티켓은 해당 landing/ 파일만 고치면 된다.
import { HEADER_HTML } from "./landing/header";
import { HERO_HTML } from "./landing/hero";
import { HOW_HTML } from "./landing/how";
import { MCP_HTML } from "./landing/mcp";
import { LAW_DOMAIN_HTML } from "./landing/law-domain";
import { PRICE_FAQ_HTML } from "./landing/price-faq";

export const SEND_LANDING_HTML = [HEADER_HTML, HERO_HTML, HOW_HTML, MCP_HTML, LAW_DOMAIN_HTML, PRICE_FAQ_HTML].join("\n");
