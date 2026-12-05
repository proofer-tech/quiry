// quiry link 클릭 기억(브라우저). 설치 코드가 없는 화면(form.quiry.me 단독 주소, quiry.me/c 문의 페이지)이 도착 주소의 qlk 를 읽어
// 이 기기에 30일(마지막 클릭부터) 두고 주소창에서 지운다. 돌려주는 값은 "처음,마지막" 이고 서버(link-attrib)가 검사한다.
// 사이트 팝업처럼 바깥 페이지의 설치 코드가 넘긴 값(k)이 있으면 그것을 쓴다.
const KEY = "quiry:qlk";
const DAY30 = 30 * 864e5;

export function takeQlk(passed?: string | null): string {
  if (typeof window === "undefined") return "";
  const p = new URLSearchParams(location.search);
  const lk = p.get("qlk");
  let st: { f?: string; l?: string; t?: number } = {};
  try { st = JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { st = {}; }
  const now = Date.now();
  let live = (st.t ?? 0) > now - DAY30;
  if (lk && /^[A-Za-z0-9]{10,16}$/.test(lk)) {
    st = { f: (live && st.f) || lk, l: lk, t: now };
    live = true;
    try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { /* 저장소가 막혀도 이번 화면에서는 쓴다 */ }
  }
  if (lk !== null) {
    p.delete("qlk");
    history.replaceState(history.state, "", location.pathname + (p.toString() ? `?${p}` : "") + location.hash);
  }
  if (passed && /^[A-Za-z0-9,]{10,40}$/.test(passed)) return passed;
  return live && st.f ? `${st.f},${st.l ?? st.f}` : "";
}
