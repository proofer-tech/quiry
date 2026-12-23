import { baseUrl } from "./base-url";

// 설치 코드 새 형식의 단일 출처: 코어 core.js 한 줄. 모듈은 data-modules 로 코어가 불러온다.
// 이 형식으로 내보내는 곳은 모두 이 함수를 쓴다(설정 설치 탭, 시작하기, 빈 받은함, 폼 설치).
// 옛 w.js, /m.js, /m/form.js 설치는 그대로 동작하지만 새로 내보내지 않는다.
export const coreSrc = () => `${baseUrl()}/core.js`;
export function installCode(ws: string, site: string, modules: string[] = ["chat"], ref?: string) {
  return `<script src="${coreSrc()}" data-workspace="${ws}" data-modules="${modules.join(",")}" data-widget="${site}"${ref ? ` data-ref="${ref}"` : ""} async></script>`;
}
