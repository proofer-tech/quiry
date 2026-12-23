import "server-only";
import { loadPlanTable } from "./plan-load";
import { createHash } from "node:crypto";
import { db, must, rpc } from "./db";
import { linkByHash, newClickId, type LinkRow } from "./link-data";
import { skipScreenOf } from "./brand";
import { buildTarget, pickTracking } from "./link-utm";

// 짧은 링크 클릭 한 건을 기록하고 이동할 주소를 만든다(proxy.ts 가 link.quiry.me/<hash> 에서 부른다).
// IP 원문은 저장하지 않는다. 방문자는 (날짜, IP, 브라우저)의 해시로 하루 단위로만 센다.

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|kakaotalk-scrap|whatsapp|telegrambot|discordbot|slackbot|linkedinbot|twitterbot|headless|lighthouse|curl|wget|python-requests|go-http-client|slack-img|kakaotalk-scrap|yeti|daumoa|skypeuripreview|microsoft office|mattermost|pinterest|iframely|vkshare|zalo|okhttp|node-fetch|axios|java\/|libwww|httpclient|ia_archiver|bytespider|google-|linkpreview|unfurl|pingdom|statuscake/i;
// 미리보기 크롤러와 봇은 클릭으로 세지 않는다(남용 상한). UA 가 비어 있어도 사람의 브라우저가 아니다
export const isBotUa = (ua: string) => !ua.trim() || BOT.test(ua);

export function parseUa(ua: string) {
  const bot = isBotUa(ua);
  const tablet = /iPad|Tablet|SM-T|Tab\b/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua));
  const mobile = !tablet && /Mobi|iPhone|iPod|Android/i.test(ua);
  const os = /iPhone|iPod/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /CrOS/.test(ua) ? "ChromeOS"
    : /Mac OS X|Macintosh/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : null;
  const browser = /KAKAOTALK|Instagram|FBAN|FBAV|FB_IAB|Line\/|NAVER\(inapp|LinkedInApp|DaumApps|everytimeApp|; wv\)/i.test(ua) ? "in-app"
    : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Whale\//.test(ua) ? "Whale" : /Edg(A|iOS)?\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera"
    : /Firefox|FxiOS/.test(ua) ? "Firefox" : /Chrome|CriOS/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : null;
  return { device: bot ? "bot" : tablet ? "tablet" : mobile ? "mobile" : "desktop", os, browser } as const;
}

const salt = () => process.env.LINK_VISITOR_SALT ?? process.env.SUPABASE_SECRET_KEY ?? "quiry-link";
// 같은 IP 같은 링크 10분 중복을 DB 가 가리는 키. IP 원문은 저장하지 않고 UA 는 섞지 않는다(브라우저를 바꿔도 같은 IP 다)
export function ipKey(ip: string, day = new Date().toISOString().slice(0, 10)) { return createHash("sha256").update(`${salt()}|ip|${day}|${ip}`).digest("base64url").slice(0, 22); }
export const ipKeyOf = (h: Headers): string | null => { const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || ""; return ip ? ipKey(ip) : null; };
export function visitorHash(ip: string, ua: string, day = new Date().toISOString().slice(0, 10)) {
  return createHash("sha256").update(`${salt()}|${day}|${ip}|${ua}`).digest("base64url").slice(0, 22);
}

function refDomain(ref: string | null, self: string) {
  if (!ref) return null;
  try {
    const h = new URL(ref).hostname.toLowerCase();
    const d = h.replace(/^www\./, ""); // 보드처럼 www 는 빼고 남긴다(같은 사이트가 둘로 갈리지 않게)
    return d && h !== self ? d.slice(0, 200) : null;
  } catch { return null; }
}

const dec = (s: string | null) => { if (!s) return null; try { return decodeURIComponent(s).slice(0, 80); } catch { return s.slice(0, 80); } };

export type ClickResult =
  | { kind: "gone"; reason: "missing" | "deleted" | "paused" }
  | { kind: "go"; link: LinkRow; url: string; clickId: string | null; direct: boolean };

// headers: 요청 헤더, search: 짧은 주소 뒤에 붙은 쿼리(q=1 이면 QR 스캔, 방문자가 붙인 UTM 이나 광고 클릭 ID 도 남긴다)
// direct 는 이동 화면을 끌 수 있는 플랜이고 그 링크가 화면을 껐고 크레딧이 남아 있는 경우다(바로 302). 기본은 화면을 보여 준다.
// defer 가 있으면 direct(바로 302)의 기록은 응답 뒤에 쓴다(시안 LinkFlow: 이동을 늦추지 않음). Free 는 화면을 그리기 전에 쓴다
export async function recordClick(hash: string, headers: Headers, search: URLSearchParams, host: string, defer?: (p: Promise<unknown>) => void): Promise<ClickResult> {
  const link = await linkByHash(hash);
  if (!link) return { kind: "gone", reason: "missing" };
  if (link.deleted_at) return { kind: "gone", reason: "deleted" };
  if (link.status !== "active") return { kind: "gone", reason: "paused" };
  await loadPlanTable();
  const ws = must(await db().from("workspaces").select("plan,plan_override,workspace_app_packs(pack)").eq("id", link.workspace_id).maybeSingle()) as { plan: string; plan_override: unknown } | null;
  // 잔액이 0 이면 Free 처럼 3초 화면으로 보내고 그 클릭은 차감하지 않는다(이동은 막지 않는다). 한도 없는 플랜은 null 이라 늘 열려 있다.
  const direct = skipScreenOf(ws, link) && ((await rpc<number | null>("credit_available", { p_ws: link.workspace_id }).catch(() => null)) ?? 1) > 0; // 판정 실패는 이동을 늦추지 않고 연다
  const ua = headers.get("user-agent") ?? "";
  const u = parseUa(ua);
  // 링크의 키·값 위에 방문자 주소에 붙어 온 추적 값(광고 클릭 ID 등)을 더해 남긴다. q 는 QR 표시라 도착 주소로 넘기지 않는다
  const extra = [...search.entries()].filter(([k]) => k !== "q" && k !== "qlk");
  const { utm, clickIds } = pickTracking([...link.params, ...extra]);
  let clickId: string | null = null;
  if (u.device !== "bot") {
    clickId = newClickId();
    const ip = (headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || headers.get("x-real-ip") || "";
    const id = clickId;
    const write = rpc("cmd_link_click", {
      p_link: link.id, p_id: id, p_row: {
        utm, click_ids: clickIds, referrer_domain: refDomain(headers.get("referer"), host), device: u.device, os: u.os, browser: u.browser,
        country: headers.get("x-vercel-ip-country"), region: dec(headers.get("x-vercel-ip-city")), qr: search.get("q") === "1", visitor: visitorHash(ip, ua), ip_key: ip ? ipKey(ip) : null, direct,
      },
    }).then(() => true, (e) => { console.error("link click", link.id, (e as Error).message); return false; });
    if (direct && defer) defer(write);
    else if (!(await write)) clickId = null;
  }
  const url = buildTarget(link.target_url, [...link.params, ...extra.filter(([k]) => !link.params.some((p) => p[0] === k))], clickId);
  return { kind: "go", link, url, clickId, direct };
}
