import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { db } from "@/lib/db";
import { colorHex, isAnimal } from "@/lib/avatar";
import { avatarPathOf } from "@/lib/avatar-sign";

// 메일 안 운영자 사진용 공개 주소: /api/avatar/<account id>.png
// 올린 사진이나 Google 사진이 있으면 그 주소로 보내고, 없으면 배경색 위에 동물 그림을 얹은 원형 PNG 를 합성한다(메일 클라이언트는 webp 를 못 그린다).
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id.replace(/\.png$/i, "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response(null, { status: 404 });
  const { data } = await db().from("accounts").select("avatar_url,avatar_animal,avatar_color").eq("id", id).maybeSingle();
  const a = data as { avatar_url: string | null; avatar_animal: string | null; avatar_color: string | null } | null;
  if (!a) return new Response(null, { status: 404 });
  // 비공개 저장소 사진은 메일에 쓰지 않는다(공개 주소가 되므로). 기본 그림으로 내려간다
  if (a.avatar_url && /^https:\/\//.test(a.avatar_url) && !avatarPathOf(a.avatar_url)) return Response.redirect(a.avatar_url, 302);
  if (!isAnimal(a.avatar_animal)) return new Response(null, { status: 404 });
  const S = 128;
  const file = await readFile(path.join(process.cwd(), "public/avatars", `${a.avatar_animal}.webp`));
  const art = await sharp(file).resize(S, S, { fit: "cover" }).toBuffer();
  const png = await sharp({ create: { width: S, height: S, channels: 4, background: colorHex(a.avatar_color) } })
    .composite([{ input: art }, { input: Buffer.from(`<svg width="${S}" height="${S}"><circle cx="${S / 2}" cy="${S / 2}" r="${S / 2}"/></svg>`), blend: "dest-in" }])
    .png().toBuffer();
  return new Response(new Uint8Array(png), { headers: { "content-type": "image/png", "cache-control": "public, max-age=3600" } });
}
