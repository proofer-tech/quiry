import { SERVICES, type Service } from "@/lib/services";
import { favoriteApps, availableApps, railApps, type AppId } from "@/lib/app-favorites";
import { readFavorites } from "@/lib/app-favorites-data";
import { t, type Locale } from "@/lib/i18n";
import { baseUrl } from "@/lib/base-url";
import Icon from "./Icon";
import AppSwitcher from "./AppSwitcher";

// 콘솔 레일 아래쪽: 즐겨찾기 버튼들 -> 앱 버튼(사분면) 순. 모든 콘솔 레이아웃이 이것만 쓴다(시안 CmpConsoleRail).
// 지금 있는 앱(current)은 즐겨찾기 버튼에서 빼고(재귀 방지), 연동에서 끈 앱과 쓸 권한이 없는 앱은 목록에서 뺀다.
export default async function AppRail({ current, L, ws, account, settings, can, forceInbox }: { current: AppId | null; L: Locale; ws: { id: string; slug: string }; account: string; settings: Record<string, unknown>; can: (key: string) => boolean; forceInbox?: boolean }) {
  const svc = (id: AppId) => (SERVICES as readonly Service[]).find((s) => s.id === id)!;
  const allowed = (id: AppId) => { const s = svc(id); return !(s.can && !s.can(can)); };
  const stored = (await readFavorites(ws.id, account, settings)).filter((a) => allowed(a));
  // 패밀리 레일은 문의가 늘 즐겨찾기 자리에 있다(시안 CmpConsoleRail mode="family")
  const favorites = forceInbox && allowed("inbox") && !stored.includes("inbox") ? [...stored, "inbox" as AppId] : stored;
  const apps = availableApps(settings).filter((a) => allowed(a));
  const name = (id: AppId) => t(L, svc(id).name);
  return (
    <>
      {railApps(favorites, current).map((id) => {
        const s = svc(id);
        return <a key={id} className={s.cls} href={s.href(ws.slug)} title={t(L, s.tip)} aria-label={t(L, "app.rail.fav", { app: name(id) })}><Icon name={s.icon} /></a>;
      })}
      <AppSwitcher
        current={current}
        favorites={favorites}
        apps={apps.map((id) => ({ id, name: name(id), icon: svc(id).icon, fg: svc(id).fg, bg: svc(id).bg, href: svc(id).href(ws.slug) }))}
        ws={ws.slug}
        more={`${baseUrl()}/family`}
        L={{ label: t(L, "app.nav.family"), ...Object.fromEntries(["open", "tip", "title", "hint", "foot", "more", "lock", "lockTip", "on", "off", "fail"].map((k) => [k, t(L, `app.switch.${k}`, { app: "{app}" })])) }}
      />
    </>
  );
}
