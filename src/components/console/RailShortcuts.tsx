import { Fragment } from "react";
import { SERVICES, type ConsoleId, type IntroKind, type Service } from "@/lib/services";
import { t } from "@/lib/i18n";
import Icon from "./Icon";
import RailIntro from "./RailIntro";

// 서비스 목록(src/lib/services.ts)을 돌며 레일 바로가기를 그린다. 자기 자신 서비스는 href 가 없어 빠진다.
export default function RailShortcuts({ on, L, slug, can }: { on: ConsoleId; L: Parameters<typeof t>[0]; slug: string; can: (key: string) => boolean }) {
  return (
    <>
      {(SERVICES as readonly Service[]).map((s) => {
        const href = s.href[on]?.(slug);
        if (!href) return null;
        const a = <a className={s.cls} href={href} title={t(L, s.tip)} aria-label={t(L, s.aria)}><Icon name={s.icon} /></a>;
        const title = s.introTitle[on], body = s.introBody[on];
        if (!title || !body || (s.can && !s.can(can))) return <Fragment key={s.id}>{a}</Fragment>;
        return <RailIntro key={s.id} kind={s.intro as IntroKind} icon={s.icon} accent={s.color} title={t(L, title)} body={t(L, body)} ok={t(L, "intro.ok")} go={t(L, s.go)} href={href}>{a}</RailIntro>;
      })}
    </>
  );
}
