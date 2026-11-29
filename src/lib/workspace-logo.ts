import "server-only";
import { db, must } from "./db";
import { t, type Locale } from "./i18n";
import { purgeWidgetConfig } from "./widget";

const LOGO_TYPES: Record<string, string> = { "image/png": "png", "image/svg+xml": "svg", "image/jpeg": "jpg", "image/webp": "webp" };

// 로고는 테마의 logo.light 와 같은 값이다. 콘솔과 MCP 가 같은 형식과 크기 규칙으로 올리거나 뺀다. file 이 null 이면 로고를 뺀다.
export async function storeLogo(ws: { id: string; slug: string }, locale: Locale, file: { type: string; size: number; bytes: () => Promise<Buffer> } | null): Promise<{ url?: string | null; error?: string }> {
  let url: string | null = null;
  if (file) {
    const ext = LOGO_TYPES[file.type];
    if (!ext) return { error: t(locale, "settings.validation.logoTypes") };
    if (file.size > 800 * 1024) return { error: t(locale, "settings.validation.logoSize") };
    const path = `${ws.id}/logo-light-${Date.now()}.${ext}`;
    const up = await db().storage.from("branding").upload(path, await file.bytes(), { contentType: file.type, upsert: false });
    if (up.error) return { error: t(locale, "settings.validation.uploadFailed") };
    url = db().storage.from("branding").getPublicUrl(path).data.publicUrl;
  }
  const cur = must(await db().from("workspaces").select("theme").eq("id", ws.id).single()) as { theme: { logo?: Record<string, unknown> } | null };
  const theme = { ...(cur.theme ?? {}), logo: { ...(cur.theme?.logo ?? {}), light: url } };
  must(await db().from("workspaces").update({ theme }).eq("id", ws.id).select("id").single());
  await purgeWidgetConfig(ws.slug);
  return { url };
}
