// 폼 앱 설정(새 설문 기본값)과 센드 앱 설정(보내는 사람, 수신 거부)의 정리 함수(순수 함수, 시험 대상).
// 폼 기본값은 workspaces.settings.form_defaults 에, 센드 값은 workspaces.send_sender 에 둔다. 워크스페이스 단위뿐이고 사이트별 값은 없다(결정 전).
export type FormDefaults = { header_source: "site" | "workspace"; done_message: string };
export const FORM_DONE_MAX = 300;

// 저장된 값을 읽는다: 모르는 값은 버리고 비면 undefined(새 설문이 기존 기본을 쓴다)
export function readFormDefaults(settings: unknown): Partial<FormDefaults> {
  const d = (settings as { form_defaults?: Record<string, unknown> } | null)?.form_defaults;
  if (!d || typeof d !== "object") return {};
  const out: Partial<FormDefaults> = {};
  if (d.header_source === "site" || d.header_source === "workspace") out.header_source = d.header_source;
  if (typeof d.done_message === "string" && d.done_message.trim()) out.done_message = d.done_message.trim().slice(0, FORM_DONE_MAX);
  return out;
}
export const cleanFormDefaults = (input: unknown): Partial<FormDefaults> => readFormDefaults({ form_defaults: input });

// 센드 설정 입력에서 들어온 키만 골라 정리한다. 들어오지 않은 키는 기존 값을 그대로 둔다(작성 화면의 보내는 사람 창과 같은 값을 나눠 쓴다)
export type SendSettings = {
  from_name?: string; btn_color?: string; reply_to?: string; unsub_text?: string; sms_free?: string;
  sms_numbers?: { number: string; default?: boolean }[];
};
const clip = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
export const PHONE = /^[0-9][0-9-]{6,14}[0-9]$/;
export function cleanSendSettings(input: Record<string, unknown>): SendSettings {
  const o: SendSettings = {};
  if ("from_name" in input) o.from_name = clip(input.from_name, 60);
  if ("btn_color" in input) { const v = clip(input.btn_color, 7); o.btn_color = /^#[0-9a-fA-F]{6}$/.test(v) ? v.toUpperCase() : ""; }
  if ("reply_to" in input) { const v = clip(input.reply_to, 120); o.reply_to = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v) ? v : ""; }
  if ("unsub_text" in input) o.unsub_text = clip(input.unsub_text, 200);
  if ("sms_free" in input) { const v = clip(input.sms_free, 20); o.sms_free = PHONE.test(v) ? v : ""; }
  if ("sms_numbers" in input) {
    const seen = new Set<string>();
    const list = (Array.isArray(input.sms_numbers) ? input.sms_numbers : []).flatMap((x) => {
      const n = clip((x as { number?: unknown })?.number, 20);
      if (!PHONE.test(n) || seen.has(n)) return [];
      seen.add(n);
      return [{ number: n, default: (x as { default?: unknown }).default === true }];
    }).slice(0, 10);
    let found = false; // 기본은 하나만
    for (const x of list) { if (x.default && !found) found = true; else x.default = false; }
    if (list.length && !found) list[0].default = true;
    o.sms_numbers = list;
  }
  return o;
}
