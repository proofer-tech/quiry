import { formConsoleTitle } from "@/lib/form-meta";
import SiteIcon from "@/components/console/SiteIcon";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { currentUser, requireAccount } from "@/lib/console-auth";
import { formSites, loadSiteForms, whenKo } from "@/lib/forms-data";
import { siteInstallStatus } from "@/lib/install-status";
import { installCode } from "@/lib/install-code";
import { Popover } from "@/components/console/Popover";
import Icon from "@/components/console/Icon";
import InstallChip from "../../../InstallChip";
import { Code, ModuleStep } from "./InstallSteps";
import "@/styles/q-base.css";
import "../../../form-list.css";
import "./install.css";

export async function generateMetadata({ params }: { params: Promise<{ ws: string; site: string }> }) {
  const p = await params;
  return formConsoleTitle(p.ws, "install", p.site);
}

export const dynamic = "force-dynamic";

// 사이트에 설치(시안 FormInstall): 설치 코드 확인, 설문 모듈 붙이기, 설문 띄우기, 오른쪽 모듈 목록
export default async function Page({ params }: { params: Promise<{ ws: string; site: string }> }) {
  const { ws, site: siteKey } = await params;
  if (!(await currentUser())) redirect(`/login?next=${encodeURIComponent(`/${ws}/${siteKey}/install`)}`);
  const ctx = await requireAccount(ws, undefined, { allowLocked: true });
  const sites = await formSites(ctx);
  const site = sites.find((s) => s.key === siteKey);
  if (!site) { if (sites[0]) redirect(`/${ctx.workspace.slug}/${sites[0].key}/install`); notFound(); }
  const base = `/${ctx.workspace.slug}`;
  const st = await siteInstallStatus(ctx, site.id);
  const coreAt = st?.core.seen_at ?? null;
  const chatAt = st?.modules.find((m) => m.name === "chat")?.seen_at ?? null;
  const formAt = st?.modules.find((m) => m.name === "form")?.seen_at ?? null;
  const forms = await loadSiteForms(ctx, site);
  const id = forms.find((f) => f.status === "open")?.id ?? "설문ID";
  const where = site.domain ?? site.name;
  const ai = `form.quiry.me/docs 를 읽고 quiry 설치 코드의 data-modules 에 form 을 더해 줘. 그리고 '상담 신청' 버튼을 누르면 설문 ${id} 를 모달로 열어 줘.`;
  const line = `<!-- 설치 코드의 data-modules 에 form 을 더해요 -->\n${installCode(ctx.workspace.slug, site.key, ["chat", "form"])}`;
  const btn = `<button data-quiry-form="${id}">\n  상담 신청\n</button>`;
  const open = `Quiry.form.open("${id}", {\n  mode: "modal",\n  values: { email: user.email }\n});`;
  const step3Now = !!formAt;

  return (
    <div className="qf-shell">
      <header className="qf-top">
        <Popover className="qf-sitepick-wrap" summary={<summary className="qf-sitepick" aria-label={`사이트 고르기, 지금 ${site.name}`} aria-haspopup="menu">
          <SiteIcon src={site.icon} name={site.name} /><span>{site.name}</span>{site.domain && <small>{site.domain}</small>}<Icon name="down" /></summary>}>
          <div className="qf-menu qf-sites" role="menu">{sites.map((s) => <Link key={s.id} className="qf-menu-item" role="menuitem" aria-current={s.key === site.key ? "page" : undefined} href={`${base}/${s.key}/install`}><SiteIcon src={s.icon} name={s.name} /><span>{s.name}</span>{s.domain && <small>{s.domain}</small>}</Link>)}</div>
        </Popover>
        <InstallChip href={`${base}/${site.key}/install`} ok={!!coreAt && !!formAt} here />
      </header>
      <main className="qf-content"><div className="qf-wrap" style={{ gap: 24 }}>
        <header className="qf-head"><div><Link className="qf-back" href={`${base}/${site.key}`}><Icon name="left" />설문</Link><h1>사이트에 설치</h1><p className="qf-sub">{site.name} 사이트{site.domain ? `(${site.domain})` : ""} 안에서 설문을 띄우는 방법이에요. 단독 주소와 QR은 설치하지 않아도 돼요.</p></div></header>
        <div className="qi-g2">
          <ol className="qi-steps">
            <li className={`qi-step ${coreAt ? "done" : "now"}`}>
              <span className="qi-no" aria-label={coreAt ? "끝남" : undefined}>{coreAt ? <Icon name="checkForm" /> : "1"}</span>
              <div className="qi-bd">
                <div className="qi-hd"><h2>quiry 설치 코드</h2>
                  <span className={`qf-chip ${coreAt ? "ok" : "memo"}`}>{coreAt ? `${where} 에서 확인 · ${whenKo(coreAt, new Date(), true)}` : "아직 확인 못 함"}</span>
                  <a className="qf-link qi-end" href={`https://quiry.me/console/${ctx.workspace.slug}/settings/sites/${site.key}/install`}>코드 보기</a></div>
                <p className="qf-sub">문의 위젯을 쓰고 있다면 이미 넣어 둔 코드예요. 모든 모듈은 이 코드 위에서 움직여요.</p>
              </div>
            </li>
            <ModuleStep ai={ai} code={line} seen={!!formAt} no="2" now={!!coreAt} chip={formAt ? `확인됨 · ${whenKo(formAt, new Date(), true)}` : "아직 확인 못 함"} />
            <li className={`qi-step ${step3Now ? "now" : ""}`}>
              <span className="qi-no">3</span>
              <div className="qi-bd">
                <div className="qi-hd"><h2>설문 띄우기</h2></div>
                <p className="qf-sub">둘 중 편한 쪽을 쓰세요. 설문마다 코드는 설문의 공유 창에서도 복사할 수 있어요.</p>
                <div className="qi-two">
                  <div className="qi-opt"><b>버튼에 달기 (코드 없이)</b><Code text={btn} /></div>
                  <div className="qi-opt"><b>스크립트로 열기</b><Code text={open} /></div>
                </div>
              </div>
            </li>
          </ol>
          <aside className="qi-side" aria-labelledby="qi-mods">
            <h3 id="qi-mods">quiry 는 모듈로 더해 써요</h3>
            <p>설치 코드 하나가 바탕이고, 쓰고 싶은 기능만 한 줄씩 더해요. 필요 없는 기능은 사이트에 싣지 않아요.</p>
            <div className="qi-mods">
              <div className="qi-mod"><span className={`qf-chip ${chatAt ? "ok" : "memo"}`} style={{ padding: "0 6px" }}>{chatAt ? <Icon name="checkForm" /> : "!"}</span><span className="qi-t"><b>문의 위젯</b><small className="qi-mono">data-modules: chat</small></span></div>
              <div className="qi-mod"><span className={`qf-chip ${formAt ? "ok" : "memo"}`} style={{ padding: "0 6px" }}>{formAt ? <Icon name="checkForm" /> : "!"}</span><span className="qi-t"><b>설문</b><small className="qi-mono">data-modules: form</small></span></div>
            </div>
            <p>설치 상태는 사이트에서 코드가 마지막으로 불린 때를 보고 알려 드려요.</p>
          </aside>
        </div>
      </div></main>
    </div>
  );
}
