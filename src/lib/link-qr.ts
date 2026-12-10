import "server-only";
import QRCode from "qrcode";
import sharp from "sharp";

// quiry link QR(PNG, SVG). 담는 주소는 짧은 주소 뒤에 q=1(QR 로 들어온 클릭 표시).
// 가운데는 워크스페이스 로고 또는 없음. 워크스페이스 로고가 비어 있으면 quiry 로고(시안 메모 n-link, 2026-12-05).
// 로고가 모듈을 가려도 읽히도록 오류 정정 H(30%)로 만들고, 로고 자리는 모듈을 비운다.

const INK = "#0B1020"; // QR 은 인쇄물이라 테마와 상관없이 검정에 가까운 잉크 하나
const QUIRY_SYMBOL = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-14.6 97.2 269.4 269.4"><path d="M150,140 V200 A60,60 0 0 0 30,200 A60,60 0 0 0 150,200 V300 C150,340 192,340 192,310 C192,290 174,272 152,264 C174,258 192,244 202,222" fill="none" stroke="#344FE0" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

// 로고 image 한 장: 흰 둥근 바탕(QR 가운데 hole+pad 칸 전체)을 구워 넣는다. image 가 빠져도 QR 모듈은 온전하다.
// ponytail: 안쪽 여백 비율을 고정(10%). hole 은 버전마다 7~9 칸이라 실제 여백이 0.9~1.2 칸 사이로 조금 달라진다.
const BAKE = 256, INSET = Math.round(BAKE * 0.1);
async function bake(buf: Buffer, density?: number) {
  const inner = BAKE - INSET * 2;
  const logo = await sharp(buf, { density, limitInputPixels: 4096 * 4096 }).resize(inner, inner, { fit: "contain", background: { r: 255, g: 255, b: 255, alpha: 0 } }).png().toBuffer();
  const bg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${BAKE}" height="${BAKE}"><rect width="${BAKE}" height="${BAKE}" rx="${Math.round(BAKE * 0.19)}" fill="#FFFFFF"/></svg>`);
  const png = await sharp(bg).composite([{ input: logo, left: INSET, top: INSET }]).png().toBuffer();
  return `data:image/png;base64,${png.toString("base64")}`;
}
let quiryLogo: Promise<string> | null = null;
const quiryLogoData = () => (quiryLogo ??= bake(Buffer.from(QUIRY_SYMBOL), 600));

export const qrText = (short: string) => `${short}?q=1`;

// 워크스페이스 로고를 data URL 로(PNG 래스터화에 외부 주소를 쓸 수 없어서). 우리 저장소(SUPABASE_URL) 주소만 받는다
const logoCache = new Map<string, { at: number; v: string | null }>();
export async function logoData(url: string | null | undefined): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith("data:image/")) return url; // 이미 구운 image 로 간주
  const base = process.env.SUPABASE_URL;
  if (!base || !url.startsWith(base)) return null;
  const c = logoCache.get(url);
  if (c && Date.now() - c.at < 3600_000) return c.v;
  let v: string | null = null;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (r.ok) {
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length < 900 * 1024) {
        v = await bake(buf, 300);
      }
    }
  } catch { v = null; }
  logoCache.set(url, { at: Date.now(), v });
  return v;
}

// 가운데 그림: none 이면 null, 아니면 워크스페이스 로고(받을 수 없으면 quiry 로고)
export async function centerLogo(mode: "workspace" | "none", wsLogo: string | null | undefined) {
  if (mode === "none") return null;
  return (await logoData(wsLogo)) ?? (await quiryLogoData());
}

export function qrSvg(text: string, logo: string | null, opts: { margin?: number } = {}) {
  const qr = QRCode.create(text, { errorCorrectionLevel: "H" });
  const n = qr.modules.size, m = opts.margin ?? 4, full = n + m * 2;
  // 로고 자리: 가운데 모듈 칸의 약 22%, 홀수 칸. 모듈은 다 그리고 로고 image(흰 바탕 구움)만 위에 겹친다
  let hole = logo ? Math.round(n * 0.22) : 0;
  if (hole && hole % 2 === 0) hole += 1;
  const lo = (n - hole) / 2;
  let d = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (qr.modules.get(r, c)) d += `M${c + m} ${r + m}h1v1h-1z`;
  }
  const pad = 0.6;
  const img = logo
    ? `<image x="${lo + m - pad / 2}" y="${lo + m - pad / 2}" width="${hole + pad}" height="${hole + pad}" href="${logo}" preserveAspectRatio="xMidYMid meet"/>`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${full} ${full}" shape-rendering="crispEdges"><rect width="${full}" height="${full}" fill="#FFFFFF"/><path d="${d}" fill="${INK}"/>${img}</svg>`;
}

export async function qrPng(text: string, logo: string | null, size = 1024) {
  const svg = qrSvg(text, logo);
  const full = Number(svg.match(/viewBox="0 0 (\d+)/)![1]);
  // SVG 한 칸이 1px 이라 density 로 목표 크기에 맞춰 그린다(로고까지 선명하게)
  return sharp(Buffer.from(svg), { density: Math.min(72 * size / full, 5000) }).resize(size, size).png().toBuffer();
}
