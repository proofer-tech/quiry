import MobileError from "../MobileError";

// 서비스 워커가 오프라인 탐색 때 보여 주는 화면(설치 때 미리 저장한다)
export default function OfflinePage() {
  return <MobileError kind="offline" />;
}
