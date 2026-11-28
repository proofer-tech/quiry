// 운영자 기본 프로필: 색 10종 x 동물 10종. 서버와 브라우저가 함께 쓰므로 server-only 를 붙이지 않는다.
export const COLORS = [
  { key: "yellow", name: "노란", hex: "#FCE7A1" }, { key: "blue", name: "파란", hex: "#C3D0FB" },
  { key: "red", name: "빨간", hex: "#F9C2BC" }, { key: "pink", name: "분홍", hex: "#F8CFE0" },
  { key: "purple", name: "보라", hex: "#D9CEF5" }, { key: "green", name: "초록", hex: "#C6E6CD" },
  { key: "orange", name: "주황", hex: "#FCD3AE" }, { key: "sky", name: "하늘", hex: "#C7E6F8" },
  { key: "lime", name: "연두", hex: "#DCEDB6" }, { key: "mint", name: "민트", hex: "#BFEBDF" },
] as const;
export const ANIMALS = [
  { key: "otter", name: "수달" }, { key: "fox", name: "여우" }, { key: "rabbit", name: "토끼" },
  { key: "penguin", name: "펭귄" }, { key: "panda", name: "판다" }, { key: "deer", name: "사슴" },
  { key: "duck", name: "오리" }, { key: "seal", name: "물개" }, { key: "sparrow", name: "참새" }, { key: "giraffe", name: "기린" },
] as const;

const pick = <T,>(a: readonly T[], rand: () => number) => a[Math.floor(rand() * a.length) % a.length];

export const colorHex = (key: string | null | undefined) => COLORS.find((c) => c.key === key)?.hex ?? COLORS[7].hex;
export const isAnimal = (k: unknown): k is string => ANIMALS.some((a) => a.key === k);
export const isColor = (k: unknown): k is string => COLORS.some((c) => c.key === k);

// "노란 수달" 같은 이름과 같은 조합의 그림 키
export function randomDefault(rand: () => number = Math.random) {
  const color = pick(COLORS, rand), animal = pick(ANIMALS, rand);
  return { name: `${color.name} ${animal.name}`, avatar_animal: animal.key, avatar_color: color.key };
}
export const randomName = (rand: () => number = Math.random) => randomDefault(rand).name;

export type AvatarFields = { avatar_url?: string | null; avatar_animal?: string | null; avatar_color?: string | null };
// 화면에 그릴 그림. 올린 사진이나 Google 사진이 있으면 그것을, 없으면 기본 그림을 배경색 위에 얹는다.
export function avatarView(a: AvatarFields | null | undefined): { src: string | null; bg: string } {
  const bg = colorHex(a?.avatar_color);
  if (a?.avatar_url) return { src: a.avatar_url, bg };
  return { src: isAnimal(a?.avatar_animal) ? `/avatars/${a!.avatar_animal}.webp` : null, bg };
}

// 처음 계정을 만들 때 채울 값. Google 이 이름이나 사진을 주면 그것을 쓰고 나머지는 랜덤으로 채운다.
export function initialProfile(meta: { full_name?: string; name?: string; avatar_url?: string } | null | undefined, rand: () => number = Math.random) {
  const d = randomDefault(rand);
  const name = (meta?.full_name ?? meta?.name ?? "").trim().slice(0, 40);
  return { name: name || d.name, avatar_url: meta?.avatar_url || null, avatar_animal: d.avatar_animal, avatar_color: d.avatar_color };
}
