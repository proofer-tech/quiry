import { db, must } from "@/lib/db";
import { audit, done, settingsCtx } from "@/lib/settings";
import { sanitizeTheme } from "@/lib/settings/theme-validate";
import { mergeTheme, type Theme } from "@/lib/theme";
import ThemeEditor from "./ThemeEditor";

export const dynamic = "force-dynamic";

const LOGO_TYPES: Record<string, string> = { "image/png": "png", "image/svg+xml": "svg", "image/jpeg": "jpg", "image/webp": "webp" };

export default async function ThemePage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await settingsCtx(ws, "theme.manage", "settings/theme");

  async function saveTheme(raw: string): Promise<{ ok: boolean; errors?: string[] }> {
    "use server";
    const c = await settingsCtx(ws, "theme.manage", "settings/theme");
    let parsed: unknown;
    try { parsed = JSON.parse(raw); } catch { return { ok: false, errors: ["형식"] }; }
    const { theme, errors } = sanitizeTheme(parsed);
    if (errors.length) return { ok: false, errors };
    must(await db().from("workspaces").update({ theme }).eq("id", c.workspace.id).select("id").single());
    await audit(c, "workspace.theme_updated", "workspace", c.workspace.id, { keys: Object.keys(theme) });
    done(ws, "theme");
    return { ok: true };
  }

  async function uploadLogo(f: FormData): Promise<{ url?: string; error?: string }> {
    "use server";
    const c = await settingsCtx(ws, "theme.manage", "settings/theme");
    const file = f.get("file");
    const kind = String(f.get("kind")) === "dark" ? "dark" : "light";
    if (!(file instanceof File)) return { error: "파일이 없습니다" };
    const ext = LOGO_TYPES[file.type];
    if (!ext) return { error: "png, svg, jpg, webp 만 올릴 수 있습니다" };
    if (file.size > 800 * 1024) return { error: "800KB 이하만 올릴 수 있습니다" };
    const path = `${c.workspace.id}/logo-${kind}-${Date.now()}.${ext}`;
    const up = await db().storage.from("branding").upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type, upsert: false });
    if (up.error) return { error: up.error.message };
    return { url: db().storage.from("branding").getPublicUrl(path).data.publicUrl };
  }

  const first = await db().from("widgets").select("key").eq("workspace_id", ctx.workspace.id).order("created_at").limit(1).maybeSingle();
  const previewSrc = first.data?.key ? `/w/${ws}/${first.data.key}?preview=1` : null;

  return (
    <>
      <header className="q-head">
        <div>
          <h1>테마</h1>
          <p className="q-desc">이 워크스페이스의 모든 위젯과 콘솔에 적용돼요. 위젯 하나만 바꾸려면 위젯과 설치의 테마 덮어쓰기를 쓰세요.</p>
        </div>
      </header>
      <ThemeEditor initial={mergeTheme(ctx.workspace.theme) as Theme} previewSrc={previewSrc} saveTheme={saveTheme} uploadLogo={uploadLogo} />
    </>
  );
}
