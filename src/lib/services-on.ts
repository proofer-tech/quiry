import { SERVICES } from "@/lib/services";

// 워크스페이스가 켜 둔 quiry 서비스(폼, 링크, 센드). 값은 workspaces.settings.services 에 저장한다(시안 SettingsIntegrations).
// 끄면 들어가는 입구(레일, 첫 안내, 권한 묶음, 웹훅 이벤트, 짧은 링크)만 숨기고, 이미 생긴 기록과 데이터는 그대로 둔다.
// 기본은 폼과 링크 켜짐, 센드 꺼짐이다. 요금제별 제한, 사이트 단위 끄기, 꺼진 서비스의 API 와 MCP 차단은 정해지지 않아 하지 않는다.
export type ServiceId = "form" | "link" | "send" | "term";
export type ServicesOn = Record<ServiceId, boolean>;
// 연동 화면에 켜고 끄는 줄이 있는 서비스. term 은 값만 읽고, 화면 줄은 이후 티켓이 더한다.
export const SERVICE_IDS: readonly ("form" | "link" | "send")[] = ["form", "link", "send"];
export const SERVICE_DEFAULTS: ServicesOn = { form: true, link: true, send: false, term: false };

export function servicesOn(settings: Record<string, unknown> | null | undefined): ServicesOn {
  const raw = settings?.services;
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const pick = (id: ServiceId) => (typeof o[id] === "boolean" ? (o[id] as boolean) : SERVICE_DEFAULTS[id]);
  return { form: pick("form"), link: pick("link"), send: pick("send"), term: pick("term") };
}

// 권한 키가 꺼진 서비스의 것인지: 폼을 끄면 form.*, 센드를 끄면 send.* 묶음을 권한 화면에서 숨긴다(저장된 값은 건드리지 않는다)
export const permHidden = (key: string, on: ServicesOn) => (!on.form && key.startsWith("form.")) || (!on.send && key.startsWith("send."));

// 기능 id(예: send.ad)를 쓸 수 있는지. 그 기능을 필요로 하는 { service, feature } requires 가 가리키는 서비스가 모두 켜져 있어야 한다.
// 서비스 id 만 적은 requires 와 기능 requires 가 없는 기능은 막지 않는다.
export function featureAvailable(feature: string, on: ServicesOn): boolean {
  return (SERVICES as readonly { requires?: readonly (string | { service: string; feature: string })[] }[]).every((s) =>
    (s.requires ?? []).every((r) => typeof r === "string" || r.feature !== feature || on[r.service as ServiceId] === true));
}
