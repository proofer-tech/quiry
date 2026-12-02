// 고객에게 보이는 상담원 이름과 사진 방식. workspaces.settings 의 agent_display, agent_avatar 두 키를 읽는다.
// 서버와 브라우저가 함께 쓰므로 server-only 를 붙이지 않는다. 고객에게 내려가는 값은 반드시 이 함수를 거쳐 만든다.
import { avatarView, type AvatarFields } from "./avatar";

export type NameMode = "company" | "company_name" | "name";
export type AvatarMode = "logo" | "member";

export const readAgentDisplay = (settings: Record<string, unknown> | null | undefined): { name: NameMode; avatar: AvatarMode } => {
  const n = settings?.agent_display, a = settings?.agent_avatar;
  return { name: n === "company" || n === "company_name" ? n : "name", avatar: a === "logo" ? "logo" : "member" };
};

type Ws = { name: string; theme?: unknown; settings?: Record<string, unknown> | null };
// 고객이 위젯에서 보는 이름: 테마 이름, 없으면 워크스페이스 이름
export const companyName = (ws: Ws, override?: unknown) => {
  const n = (t: unknown) => { const v = (t as { name?: unknown } | null)?.name; return typeof v === "string" && v.trim() ? v.trim() : null; };
  return n(override) ?? n(ws.theme) ?? ws.name;
};
const logoUrl = (ws: Ws, override?: unknown) => {
  const l = (t: unknown) => (t as { logo?: { light?: unknown } } | null)?.logo?.light;
  const u = l(override) ?? l(ws.theme);
  return typeof u === "string" && /^https?:\/\//.test(u) ? u : null;
};

// 답한 멤버를 고객 화면에 보일 이름과 그림으로 바꾼다. 실명은 name 방식과 company_name 방식에서만 나간다.
// 회사명 방식에서 멤버가 지워졌거나 이름이 없어도 같은 모양이 되도록 real 은 비어 있을 수 있다.
// ai 답장: real 자리에 { name: 토큰 이름 }을 넘기고 ai 를 true 로 준다. 회사 방식과 이름 방식은 회사 이름, 회사와 이름 방식은 "회사 (토큰 이름)", 사진은 설정과 상관없이 로고.
export function customerView(ws: Ws, real: ({ name: string | null } & AvatarFields) | null | undefined, override?: unknown, ai = false) {
  const mode = readAgentDisplay(ws.settings), company = companyName(ws, override);
  const name = mode.name === "company" || !real?.name || (ai && mode.name === "name") ? company : mode.name === "company_name" ? `${company} (${real.name})` : real.name;
  if (ai || mode.avatar === "logo") return { name, avatar: logoUrl(ws, override), bg: null as string | null, letter: [...company][0] ?? "q" };
  const v = real ? avatarView(real) : null;
  return { name, avatar: v?.src ?? null, bg: v?.bg ?? null, letter: null as string | null };
}
