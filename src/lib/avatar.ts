import { t, type Locale } from "./i18n";

// 운영자 기본 프로필: 색 10종 x 동물 10종. 서버와 브라우저가 함께 쓰므로 server-only 를 붙이지 않는다.
export const COLORS = [
  { key: "yellow", label: "settings.profile.color.yellow", hex: "#FCE7A1" }, { key: "blue", label: "settings.profile.color.blue", hex: "#C3D0FB" },
  { key: "red", label: "settings.profile.color.red", hex: "#F9C2BC" }, { key: "pink", label: "settings.profile.color.pink", hex: "#F8CFE0" },
  { key: "purple", label: "settings.profile.color.purple", hex: "#D9CEF5" }, { key: "green", label: "settings.profile.color.green", hex: "#C6E6CD" },
  { key: "orange", label: "settings.profile.color.orange", hex: "#FCD3AE" }, { key: "sky", label: "settings.profile.color.sky", hex: "#C7E6F8" },
  { key: "lime", label: "settings.profile.color.lime", hex: "#DCEDB6" }, { key: "mint", label: "settings.profile.color.mint", hex: "#BFEBDF" },
] as const;
export const ANIMALS = [
  { key: "otter", label: "settings.profile.animal.otter" }, { key: "fox", label: "settings.profile.animal.fox" }, { key: "rabbit", label: "settings.profile.animal.rabbit" },
  { key: "penguin", label: "settings.profile.animal.penguin" }, { key: "panda", label: "settings.profile.animal.panda" }, { key: "deer", label: "settings.profile.animal.deer" },
  { key: "duck", label: "settings.profile.animal.duck" }, { key: "seal", label: "settings.profile.animal.seal" }, { key: "sparrow", label: "settings.profile.animal.sparrow" }, { key: "giraffe", label: "settings.profile.animal.giraffe" },
] as const;

const pick = <T,>(a: readonly T[], rand: () => number) => a[Math.floor(rand() * a.length) % a.length];

export const colorHex = (key: string | null | undefined) => COLORS.find((c) => c.key === key)?.hex ?? COLORS[7].hex;
export const isAnimal = (k: unknown): k is string => ANIMALS.some((a) => a.key === k);
export const isColor = (k: unknown): k is string => COLORS.some((c) => c.key === k);

// "노란 수달" 같은 이름과 같은 조합의 그림 키
export function randomDefault(locale: Locale = "ko", rand: () => number = Math.random) {
  const color = pick(COLORS, rand), animal = pick(ANIMALS, rand);
  return { name: t(locale, "settings.profile.randomName", { color: t(locale, color.label), animal: t(locale, animal.label) }), avatar_animal: animal.key, avatar_color: color.key };
}
export const randomName = (locale: Locale = "ko", rand: () => number = Math.random) => randomDefault(locale, rand).name;

export type AvatarFields = { avatar_url?: string | null; avatar_animal?: string | null; avatar_color?: string | null };
// 화면에 그릴 그림. 올린 사진이나 Google 사진이 있으면 그것을, 없으면 기본 그림을 배경색 위에 얹는다.
export function avatarView(a: AvatarFields | null | undefined): { src: string | null; bg: string } {
  const bg = colorHex(a?.avatar_color);
  if (a?.avatar_url) return { src: a.avatar_url, bg };
  return { src: isAnimal(a?.avatar_animal) ? `/avatars/${a!.avatar_animal}.webp` : null, bg };
}

// 처음 계정을 만들 때 채울 값. Google 이 이름이나 사진을 주면 그것을 쓰고 나머지는 랜덤으로 채운다.
export function initialProfile(meta: { full_name?: string; name?: string; avatar_url?: string } | null | undefined, locale: Locale = "ko", rand: () => number = Math.random) {
  const d = randomDefault(locale, rand);
  const name = (meta?.full_name ?? meta?.name ?? "").trim().slice(0, 40);
  return { name: name || d.name, avatar_url: meta?.avatar_url || null, avatar_animal: d.avatar_animal, avatar_color: d.avatar_color };
}

// 공유 창 아바타 묶음: 앞 4명. 그림을 안 고른 계정은 id 로 정한 기본 그림으로 채워 인원수와 맞춘다
export function memberAvatars(accs: { id: string; avatar_animal: string | null; avatar_color: string | null }[], max = 4) {
  const h = (id: string) => [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
  const out: { animal: string; color: string }[] = [];
  for (const a of accs.slice(0, max)) out.push(isAnimal(a.avatar_animal) && isColor(a.avatar_color) ? { animal: a.avatar_animal, color: a.avatar_color } : { animal: ANIMALS[h(a.id) % ANIMALS.length].key, color: COLORS[(h(a.id) >>> 3) % COLORS.length].key });
  return out as import("@/components/AvatarStack").AvatarStackItem[];
}
