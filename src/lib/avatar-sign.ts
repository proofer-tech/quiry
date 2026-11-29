import "server-only";
import { db } from "./db";
import type { AvatarFields } from "./avatar";

// avatars 버킷은 비공개다. 화면으로 내려가는 사진 주소는 이 함수로 짧은 만료의 서명 주소로 바꾼다.
// 저장 형태는 둘이다: "storage:<경로>"(새 값)와 예전 공개 주소(.../object/public/avatars/<경로>). 그 밖의 https 주소(Google 사진)는 그대로 둔다.
export const AVATAR_TTL_SEC = 600;
const PATH_RE = /\/storage\/v1\/object\/(?:public|sign|authenticated)\/avatars\/([^?#]+)/;

// 저장소 경로(<account id>/<시각>.<확장자>) 또는 null. 서명 주소와 공개 주소도 받는다.
export function avatarPathOf(url: string | null | undefined): string | null {
  if (!url) return null;
  const p = url.startsWith("storage:") ? url.slice(8) : PATH_RE.exec(url)?.[1] ? decodeURIComponent(PATH_RE.exec(url)![1]) : null;
  return p && /^[0-9a-f-]{36}\/[\w.-]+$/i.test(p) ? p : null;
}

export async function signAvatarUrl(url: string | null | undefined): Promise<string | null> {
  if (!url) return null;
  const path = avatarPathOf(url);
  if (!path) return url;
  const r = await db().storage.from("avatars").createSignedUrl(path, AVATAR_TTL_SEC);
  return r.data?.signedUrl ?? null;
}

export async function signAvatar<T extends AvatarFields | null | undefined>(a: T): Promise<T> {
  return (a ? { ...a, avatar_url: await signAvatarUrl(a.avatar_url) } : a) as T;
}
