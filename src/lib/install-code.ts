import { chatBaseUrl } from "./base-url";

// 사이트 설치 코드(설정 > 사이트 > 설치와 받은 문의 시작하기가 같은 값을 쓴다)
export function installCode(ws: string, site: string) {
  const stub = `<script>window.Quiry=window.Quiry||{q:[]};["open","close","identify","onReady","onError","onUnread"].forEach(function(m){Quiry[m]=Quiry[m]||function(){Quiry.q.push([m,arguments])}});</script>`;
  return `${stub}\n<script src="${chatBaseUrl()}/w.js" data-workspace="${ws}" data-widget="${site}" async></script>`;
}
