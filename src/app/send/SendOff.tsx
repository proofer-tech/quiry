import { t } from "@/lib/i18n";
import { baseUrl } from "@/lib/base-url";

// 센드를 끈 워크스페이스에서 주소로 직접 들어왔을 때: 메뉴에는 입구가 없고, 여기서는 켜는 곳(설정 > 연동)만 알려 준다.
export function SendOff({ L, slug }: { L: Parameters<typeof t>[0]; slug: string }) {
  return (
    <div className="sd-shell"><main className="sd-content"><div className="sd-wrap">
      <header className="sd-head"><div><h1>{t(L, "send.off.title")}</h1><p className="sd-sub">{t(L, "send.off.body")}</p></div></header>
      <a className="sd-btn" style={{ alignSelf: "flex-start" }} href={`${baseUrl()}/console/${slug}/settings/integrations`}>{t(L, "send.off.go")}</a>
    </div></main></div>
  );
}

