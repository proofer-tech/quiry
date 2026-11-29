// 서비스 주소의 단일 출처. 운영은 PUBLIC_BASE_URL 로 정하고 없으면 이 기본값을 쓴다.
export const DEFAULT_BASE_URL = "https://quiry.me";
export const baseUrl = () => process.env.PUBLIC_BASE_URL ?? DEFAULT_BASE_URL;
