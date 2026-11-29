import MobileError from "./MobileError";

// /c 아래 없는 주소: 시안 MobileErrorServiceGone. HTTP 404 는 Next 가 유지한다
export default function CNotFound() {
  return <MobileError kind="gone" />;
}
