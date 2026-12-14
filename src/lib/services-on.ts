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

type Req = { service: string; feature: string };
const reqs = () => (SERVICES as readonly { id: string; requires?: readonly (string | Req)[] }[]).flatMap((s) => (s.requires ?? []).flatMap((r) => (typeof r === "string" ? [] : [{ owner: s.id, ...r }])));

// 기능을 켤 때: 그 기능에 필요한데 꺼져 있는 서비스. 비어 있지 않으면 함께 켤지 묻는다(수락하면 이 서비스들을 켠 뒤 기능을 켜고, 거절하면 기능은 꺼진 채 둔다).
export const enableNeeds = (feature: string, on: ServicesOn): ServiceId[] =>
  [...new Set(reqs().filter((r) => r.feature === feature && !on[r.service as ServiceId]).map((r) => r.service as ServiceId))];

// 서비스를 끌 때: 그 서비스가 필요한 기능 중 지금 쓰는 기능(inUse)과 그 기능을 가진 서비스가 켜져 있는 것. 비어 있으면 확인 없이 끈다.
export const disableStops = (service: ServiceId, on: ServicesOn, inUse: readonly string[]): string[] =>
  [...new Set(reqs().filter((r) => r.service === service && on[r.owner as ServiceId] && inUse.includes(r.feature)).map((r) => r.feature))];
