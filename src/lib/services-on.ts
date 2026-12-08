// 워크스페이스가 켜 둔 quiry 서비스(폼, 링크, 센드). 값은 workspaces.settings.services 에 저장한다(시안 SettingsIntegrations).
// 끄면 들어가는 입구(레일, 첫 안내, 권한 묶음, 웹훅 이벤트, 짧은 링크)만 숨기고, 이미 생긴 기록과 데이터는 그대로 둔다.
// 기본은 폼과 링크 켜짐, 센드 꺼짐이다. 요금제별 제한, 사이트 단위 끄기, 꺼진 서비스의 API 와 MCP 차단은 정해지지 않아 하지 않는다.
export type ServiceId = "form" | "link" | "send";
export type ServicesOn = Record<ServiceId, boolean>;
export const SERVICE_IDS: readonly ServiceId[] = ["form", "link", "send"];
export const SERVICE_DEFAULTS: ServicesOn = { form: true, link: true, send: false };

export function servicesOn(settings: Record<string, unknown> | null | undefined): ServicesOn {
  const raw = settings?.services;
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const pick = (id: ServiceId) => (typeof o[id] === "boolean" ? (o[id] as boolean) : SERVICE_DEFAULTS[id]);
  return { form: pick("form"), link: pick("link"), send: pick("send") };
}

// 권한 키가 꺼진 서비스의 것인지: 폼을 끄면 form.*, 센드를 끄면 send.* 묶음을 권한 화면에서 숨긴다(저장된 값은 건드리지 않는다)
export const permHidden = (key: string, on: ServicesOn) => (!on.form && key.startsWith("form.")) || (!on.send && key.startsWith("send."));
