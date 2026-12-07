import { Fragment } from "react";
import { SERVICES, type ConsoleId, type IntroKind, type Service } from "@/lib/services";
import { t } from "@/lib/i18n";
import Icon from "./Icon";
import RailIntro from "./RailIntro";
import type { ServicesOn } from "@/lib/services-on";

// 서비스 목록(src/lib/services.ts)을 돌며 레일 바로가기를 그린다. 자기 자신 서비스는 href 가 없어 빠진다.
export default function RailShortcuts({ on, L, slug, can, services }: { on: ConsoleId; L: Parameters<typeof t>[0]; slug: string; can: (key: string) => boolean; services: ServicesOn }) {
  // 한 화면에 안내는 하나: 이 레일의 안내를 출시일 순(같으면 목록 순)으로 세워 앞선 kind 를 각 안내에 넘긴다
  // 워크스페이스가 끈 서비스(연동 설정)는 바로가기와 첫 안내를 모두 그리지 않는다. 받은 문의는 끌 수 없다
  const list = (SERVICES as readonly Service[]).filter((s) => services[s.id as keyof ServicesOn] !== false);
  const shown = list.filter((s) => s.href[on] && s.introTitle[on] && s.introBody[on] && !(s.can && !s.can(can)));
  const order = shown.map((s, i) => [s, i] as const).sort((a, b) => a[0].since.localeCompare(b[0].since) || a[1] - b[1]).map(([s]) => s.intro);
  return (
    <>
      {list.map((s) => {
        const href = s.href[on]?.(slug);
        if (!href || (!s.introTitle[on] && s.can && !s.can(can))) return null;
        const a = <a className={s.cls} href={href} title={t(L, s.tip)} aria-label={t(L, s.aria)}><Icon name={s.icon} /></a>;
        const title = s.introTitle[on], body = s.introBody[on];
        if (!title || !body || (s.can && !s.can(can))) return <Fragment key={s.id}>{a}</Fragment>;
        return <RailIntro key={s.id} kind={s.intro as IntroKind} icon={s.icon} accent={s.color} title={t(L, title)} body={t(L, body)} ok={t(L, "intro.ok")} go={t(L, s.go)} href={href} before={order.slice(0, order.indexOf(s.intro))}>{a}</RailIntro>;
      })}
    </>
  );
}
